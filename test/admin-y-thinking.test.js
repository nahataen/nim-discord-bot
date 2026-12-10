import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ChannelType, Collection, GuildScheduledEventEntityType, GuildScheduledEventPrivacyLevel, PermissionsBitField } from 'discord.js';
import { guildFake } from './guild-fake.js';
import { ADMIN_ID, config } from '../src/config/config.js';
import { usuarioEsAdmin, puedeAdministrar, exigirPermisoBot } from '../src/permisos/permisos.js';
import { textoIdentidad } from '../src/ia/identidad.js';
import { preguntarNIM, preguntarNIMConSistema } from '../src/ia/cliente.js';
import { TIPOS, extraerJSON, normalizarAccion, pedirPlan, validarAccion } from '../src/agente/plan.js';
import { ejecutarUna } from '../src/agente/ejecutar.js';
import { intentarAccionAdmin, intentarAccionAdminDetallado, pareceAccion } from '../src/agente/acciones.js';
import { candidatoMayorContexto } from '../src/agente/configuracion.js';

test('solo el ID fijo es admin, ningún rol cuenta', () => {
  assert.equal(ADMIN_ID, '1319272465092051035');
  assert.equal(usuarioEsAdmin(ADMIN_ID), true);
  assert.equal(usuarioEsAdmin('999999999999999999'), false);
  assert.equal(usuarioEsAdmin(undefined), false);
  const conRol = { roles: { cache: new Map([['rol-admin', {}]]) } };
  assert.equal(puedeAdministrar({ user: { id: ADMIN_ID }, member: conRol }), true);
  assert.equal(puedeAdministrar({ user: { id: '999999999999999999' }, member: conRol }), false);
});

test('la IA sabe el modo: admin con herramientas, resto solo conversación', () => {
  assert.match(textoIdentidad(true, 'nahat'), /MODO ADMIN.*ES el admin/);
  assert.match(textoIdentidad(true, 'nahat'), /no hagas bromas/);
  assert.match(textoIdentidad(false, 'alguien'), /usuario normal.*NO es el admin/);
  assert.match(textoIdentidad(false), /SOLO responde mensajes/);
});

test('thinking=true en la llamada a NVIDIA, con tokens de sobra para pensar', async () => {
  config.nimKey = 'test-key';
  let cuerpo = null;
  globalThis.fetch = async (_url, opts) => {
    cuerpo = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };

  assert.equal(await preguntarNIMConSistema('sistema', 'hola', 0.2, 1024, true), 'ok');
  assert.equal(cuerpo.chat_template_kwargs.enable_thinking, true);
  assert.ok(cuerpo.max_tokens >= 4096);

  await preguntarNIM('hola', { esAdmin: true, nombre: 'nahat' });
  assert.match(cuerpo.messages[0].content, /ES el admin/);

  await preguntarNIM('hola', { esAdmin: false });
  assert.match(cuerpo.messages[0].content, /NO es el admin/);
});

test('si el modelo elegido no acepta thinking, se reintenta sin ese ajuste', async () => {
  config.nimKey = 'test-key';
  const cuerpos = [];
  let llamadas = 0;
  globalThis.fetch = async (_url, opts) => {
    llamadas++;
    cuerpos.push(JSON.parse(opts.body));
    if (llamadas === 1) return { ok: false, status: 400, text: async () => 'Unsupported parameter: chat_template_kwargs' };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };
  assert.equal(await preguntarNIMConSistema('sistema', 'hola', 0.2, 2048, true), 'ok');
  assert.equal(llamadas, 2);
  assert.equal(cuerpos[0].chat_template_kwargs.enable_thinking, true);
  assert.equal(cuerpos[1].chat_template_kwargs, undefined);
});

test('thinking siempre encendido, también en mensajes simples', async () => {
  config.nimKey = 'test-key';
  const cuerpos = [];
  globalThis.fetch = async (_url, opts) => {
    cuerpos.push(JSON.parse(opts.body));
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };
  await preguntarNIMConSistema('sistema', 'hola', 0.7, 1024);
  assert.equal(cuerpos.at(-1).chat_template_kwargs.enable_thinking, true);
  assert.ok(cuerpos.at(-1).max_tokens >= 4096);
});
test('el plan acepta herramientas de todos los dominios y rechaza tipos desconocidos', () => {
  for (const tipo of ['crear_canal', 'crear_rol', 'silenciar', 'banear', 'enviar_mensaje', 'crear_evento', 'crear_emoji', 'ver_auditoria', 'ver_modelo', 'mayor_contexto', 'crear_herramienta', 'crear_encuesta', 'enviar_dm', 'tocar_sonido']) {
    assert.ok(TIPOS.has(tipo), tipo);
    assert.equal(validarAccion({ tipo }).tipo, tipo);
  }
  assert.equal(validarAccion({ type: 'create-channel' }).tipo, 'crear_canal');
  assert.deepEqual(extraerJSON('[{"tipo":"crear_canal"}]').acciones, [{ tipo: 'crear_canal' }]);
  assert.equal(candidatoMayorContexto(['nvidia/nemotron-3-ultra-550b-a55b', 'nvidia/nemotron-3.5-lightning-30b-a3b']).id, 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.equal(candidatoMayorContexto(['mistralai/mistral-large-4-1t-a52b']).contexto, '262K');
  assert.equal(candidatoMayorContexto(['z-ai/glm-5.3-flash']), null);
  assert.equal(normalizarAccion({ tipo: 'enviar_mensaje', texto: 'hola' }, 'general').canal, 'general');
  assert.equal(normalizarAccion({ tipo: 'borrar_mensajes' }, 'general').cantidad, 100);
  assert.equal(validarAccion({ tipo: 'hackear_todo' }), null);
  assert.ok(TIPOS.size >= 50);
});

test('exigirPermisoBot corta con mensaje claro si falta el permiso', () => {
  const guild = { members: { me: { permissions: { has: () => false } } } };
  assert.throws(() => exigirPermisoBot(guild, PermissionsBitField.Flags.BanMembers, 'Banear miembros'), /permiso Banear miembros/);
});

test('el agente ejecuta herramientas de canales, roles, miembros, mensajes y servidor', async () => {
  const { guild, llamadas } = guildFake();

  const foro = await ejecutarUna(guild, { tipo: 'crear_canal', nombre: 'Mi Foro', tipo_canal: 'foro', categoria: 'Juegos' });
  assert.match(foro, /Canal creado: mi-foro/);
  assert.equal(llamadas.canales[0].type, ChannelType.GuildForum);

  await ejecutarUna(guild, { tipo: 'crear_rol', nombre: 'VIP', color: '#00FF00', permisos: ['enviar_mensajes', 'ver_canales'] });
  assert.equal(llamadas.papeles[0].permissions, PermissionsBitField.Flags.SendMessages | PermissionsBitField.Flags.ViewChannel);

  await ejecutarUna(guild, { tipo: 'silenciar', usuario: 'Ana', minutos: 10 });
  assert.deepEqual(llamadas.timeouts, [600000]);

  await ejecutarUna(guild, { tipo: 'enviar_mensaje', canal: 'general', texto: 'hola admin' });
  assert.deepEqual(llamadas.envios, ['hola admin']);

  await ejecutarUna(guild, { tipo: 'crear_encuesta', canal: 'general', pregunta: '¿Pizza o tacos?', respuestas: ['Pizza', 'Tacos'] });
  assert.equal(llamadas.envios[1].poll.question.text, '¿Pizza o tacos?');
  assert.equal(llamadas.envios[1].poll.answers.length, 2);
  assert.equal(llamadas.envios[1].poll.duration, 24);
  await ejecutarUna(guild, { tipo: 'crear_encuesta', canal: 'general' });
  assert.equal(llamadas.envios[2].poll.question.text, '¿Qué opinas?');
  assert.deepEqual(llamadas.envios[2].poll.answers.map((a) => a.text), ['Sí', 'No']);
  await ejecutarUna(guild, { tipo: 'crear_encuesta', canal: '#general', pregunta: '¿Con numeral?', respuestas: ['Sí', 'No'] });
  assert.equal(llamadas.envios[3].poll.question.text, '¿Con numeral?');
  await ejecutarUna(guild, { tipo: 'crear_encuesta', canal: 'general', pregunta: '¿Quién es mejor?', respuestas: ['Larry', 'Tú'] });
  assert.equal(llamadas.envios[4].poll.answers[1].text, 'Yo (Poppa-BOT)');
  await ejecutarUna(guild, { tipo: 'enviar_dm', usuario: 'Ana', texto: 'hola por DM' });
  assert.deepEqual(llamadas.dms, ['hola por DM']);
  await ejecutarUna(guild, { tipo: 'tocar_sonido', canal: 'general', sonido: 'Redoble' });
  assert.equal(llamadas.sonido, 'Redoble');
  await ejecutarUna(guild, { tipo: 'editar_canal', canal: 'general', posicion: 3 });
  assert.equal(llamadas.posicion, 3);
  await ejecutarUna(guild, { tipo: 'limpiar_mensajes_propios', canal: 'general' });
  assert.deepEqual([...llamadas.bulkIds].sort(), ['8001', '8002']);
  await ejecutarUna(guild, { tipo: 'borrar_mensajes', canal: 'general' });
  assert.equal(llamadas.bulkCantidad, 100);
  const todos = await intentarAccionAdminDetallado('elimina los mensajes de este canal no de otros', guild, true, 'general');
  assert.equal(todos.silencioso, true);
  assert.match(todos.texto, /Mensajes míos borrados en general: 2/);
  const ingles = await intentarAccionAdminDetallado('delete the mesagge of this channel dont touch others', guild, true, 'general');
  assert.equal(ingles.silencioso, true);

  await ejecutarUna(guild, {
    tipo: 'crear_evento', nombre: 'Noche de juegos', inicio: '2026-12-24T20:00:00Z', fin: '2026-12-24T22:00:00Z',
    tipo_evento: 'voz', canal: 'general',
  });
  assert.equal(llamadas.evento.entityType, GuildScheduledEventEntityType.Voice);
  assert.equal(llamadas.evento.privacyLevel, GuildScheduledEventPrivacyLevel.GuildOnly);
  assert.equal(llamadas.evento.channel.name, 'general');

  await assert.rejects(() => ejecutarUna(guild, { tipo: 'accion_inexistente' }), /no permitida/);
});

test('modo conversación: sin ser admin no se ejecuta ninguna herramienta', async () => {
  const carpeta = join(process.cwd(), 'src', 'herramientas', 'extras', 'prueba-fiesta');
  const codigo = [
    'export const herramienta = {',
    "  nombre: 'prueba-fiesta',",
    "  descripcion: 'Crea un canal de prueba',",
    '  async ejecutar(ayuda) {',
    "    const c = await ayuda.crearCanal('prueba', 'texto');",
    "    return 'Hecha: ' + c.name;",
    '  },',
    '};',
    '',
  ].join('\n');
  await mkdir(carpeta, { recursive: true });
  await writeFile(join(carpeta, 'prueba-fiesta.js'), codigo);
  try {
    const { guild, llamadas } = guildFake();
    assert.equal(await intentarAccionAdmin('haz la prueba-fiesta', guild, false), null);
    assert.equal(llamadas.canales.length, 0);
    const texto = await intentarAccionAdmin('haz la prueba-fiesta', guild, true);
    assert.match(texto, /Hecha: prueba/);
    assert.equal(llamadas.canales.length, 1);
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
});

test('configuración en lenguaje natural: ver modelo y herramientas, cambiar a uno inexistente falla', async () => {
  const { guild } = guildFake();
  assert.match(await ejecutarUna(guild, { tipo: 'ver_modelo' }), /Modelo actual:/);
  assert.match(await ejecutarUna(guild, { tipo: 'ver_herramientas' }), /todas/);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: [{ id: 'modelo-real' }] }) });
  await assert.rejects(() => ejecutarUna(guild, { tipo: 'cambiar_modelo', nombre: 'no/existe' }), /no salió en la lista/);
});


test('preguntar quién usa las herramientas y cuáles hay se responde sin ejecutar nada', async () => {
  const { guild, llamadas } = guildFake();
  assert.match(await intentarAccionAdmin('quien es el unico que puede usar todas las herramientas', guild, true), /Solo el admin/);
  assert.match(await intentarAccionAdmin('las extra no, dime cuales tienes ahorita en forma de lista', guild, true), /todas/);
  assert.match(await intentarAccionAdmin('revisa tus herramientas', guild, true), /Herramientas extra guardadas/);
  assert.equal(llamadas.canales.length, 0);
});
test('una poll creada en modo admin es silenciosa; un canal creado no', async () => {
  const { guild, llamadas } = guildFake();
  config.nimKey = 'test-key';
  let planJson = '{"acciones":[{"tipo":"crear_encuesta","canal":"general","pregunta":"¿Pizza?","respuestas":["Sí","No"]}]}';
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: planJson } }] }) });

  const poll = await intentarAccionAdminDetallado('crea una pol', guild, true, 'general');
  assert.equal(poll.silencioso, true);
  assert.match(poll.texto, /Encuesta creada/);
  assert.equal(llamadas.envios.length, 1);
  assert.equal(llamadas.envios[0].poll.question.text, '¿Pizza?');

  planJson = '{"acciones":[{"tipo":"crear_canal","nombre":"prueba","tipo_canal":"texto"}]}';
  const canal = await intentarAccionAdminDetallado('crea un canal prueba', guild, true, 'general');
  assert.equal(canal.silencioso, false);
  assert.match(canal.texto, /Canal creado/);

  planJson = '{"acciones":[{"tipo":"limpiar_mensajes_propios","canal":"general"}]}';
  const limpia = await intentarAccionAdminDetallado('limpia tus mensajes', guild, true, 'general');
  assert.equal(limpia.silencioso, true);
  const directa = await intentarAccionAdminDetallado('elimina tus propios mensajes de este canal', guild, true, 'general');
  assert.equal(directa.silencioso, true);
  assert.match(directa.texto, /Mensajes míos borrados en general: 2/);
});
