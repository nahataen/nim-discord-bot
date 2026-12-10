import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, PermissionsBitField } from 'discord.js';
import { guildFake } from './guild-fake.js';
import { ADMIN_ID, config } from '../src/config/config.js';
import { usuarioEsAdmin, puedeAdministrar, exigirPermisoBot } from '../src/permisos/permisos.js';
import { limpiarThinking, preguntarNIMChat } from '../src/ia/cliente.js';
import {
  TIPOS_CANAL_ACCION,
  normalizarAccionCanal,
  ejecutarAccionCanal,
} from '../src/agente/3-acciones.js';
import { ejecutarToolCanal } from '../src/agente/2-pedidos.js';

test('solo el ID del owner es admin, ningún rol cuenta', () => {
  assert.equal(ADMIN_ID, '1319272465092051035');
  assert.equal(usuarioEsAdmin(ADMIN_ID), true);
  assert.equal(usuarioEsAdmin('999999999999999999'), false);
  assert.equal(usuarioEsAdmin(undefined), false);
  const conRol = { roles: { cache: new Map([['rol-admin', {}]]) } };
  assert.equal(puedeAdministrar({ user: { id: ADMIN_ID }, member: conRol }), true);
  assert.equal(puedeAdministrar({ user: { id: '999999999999999999' }, member: conRol }), false);
});

test('preguntarNIMChat desactiva thinking por defecto y cachea chat_template_kwargs si falla', async () => {
  config.nimKey = 'test-key';
  const cuerpos = [];
  let llamadas = 0;
  globalThis.fetch = async (_url, opts) => {
    llamadas++;
    cuerpos.push(JSON.parse(opts.body));
    if (llamadas === 1) return { ok: false, status: 400, text: async () => 'Unsupported parameter: chat_template_kwargs' };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '<think>interno</think>ok' } }] }) };
  };

  const res = await preguntarNIMChat({ messages: [{ role: 'user', content: 'hola' }] });
  assert.equal(res.content, 'ok');
  assert.equal(llamadas, 2);
  assert.equal(cuerpos[0].chat_template_kwargs.enable_thinking, false);
  assert.equal(cuerpos[1].chat_template_kwargs, undefined);
  assert.equal(limpiarThinking('<think>abc</think>hola'), 'hola');
});

test('exigirPermisoBot corta con mensaje claro si falta el permiso', () => {
  const guild = { members: { me: { permissions: { has: () => false } } } };
  assert.throws(() => exigirPermisoBot(guild, PermissionsBitField.Flags.ManageChannels, 'Gestionar canales'), /permiso Gestionar canales/);
});

test('herramientas de canales validan tipos, bloquean no-owner y rechazan acciones inexistentes', async () => {
  for (const tipo of ['crear_canal', 'crear_categoria', 'renombrar_canal', 'mover_canal', 'editar_canal', 'borrar_canal', 'permiso_canal', 'crear_hilo', 'crear_invite']) {
    assert.ok(TIPOS_CANAL_ACCION.includes(tipo), tipo);
  }
  assert.equal(normalizarAccionCanal({ type: 'create_channel', name: 'juegos', channel_type: 'texto', category: 'General' }).nombre, 'juegos');
  assert.equal(normalizarAccionCanal({ tipo: 'crear_rol' }), null);

  const { guild, llamadas } = guildFake();
  await assert.rejects(
    () => ejecutarToolCanal({ nombre: 'inspeccionar_canales', argumentos: { que: 'canales' }, esOwner: false, guild }),
    /Acceso denegado/,
  );

  const canales = await ejecutarToolCanal({ nombre: 'inspeccionar_canales', argumentos: { que: 'canales' }, esOwner: true, guild });
  assert.match(canales, /#general/);

  const foro = await ejecutarAccionCanal(guild, { tipo: 'crear_canal', nombre: 'Mi Foro', tipo_canal: 'foro', categoria: 'Juegos' });
  assert.match(foro, /Canal creado:/);
  assert.equal(llamadas.canales[0].type, ChannelType.GuildForum);

  await ejecutarAccionCanal(guild, { tipo: 'editar_canal', canal: 'general', posicion: 3 });
  assert.equal(llamadas.posicion, 3);

  await ejecutarToolCanal({ nombre: 'mensajes_canal', argumentos: { accion: 'enviar', canal: 'general', texto: 'hola canal' }, esOwner: true, guild });
  assert.deepEqual(llamadas.envios, ['hola canal']);

  await ejecutarToolCanal({ nombre: 'mensajes_canal', argumentos: { accion: 'limpiar_propios', canal: 'general' }, esOwner: true, guild });
  assert.deepEqual([...llamadas.bulkIds].sort(), ['8001', '8002']);

  await assert.rejects(() => ejecutarAccionCanal(guild, { tipo: 'crear_rol' }), /No tengo herramienta/);
  await assert.rejects(() => ejecutarToolCanal({ nombre: 'otra_tool', argumentos: {}, esOwner: true, guild }), /No tengo la herramienta/);
});
