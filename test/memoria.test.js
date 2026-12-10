import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../src/config/config.js';
import { leerContadorLarry, leerSoul, leerMemoriaUsuario, registrarInteraccion, registrarLogro } from '../src/memoria/memoria.js';
import { atenderMencion, corregirNegacion, esCanalSinArroba } from '../src/mencion/mencion.js';
import { seleccionarMemoria } from '../src/memoria/enrutador.js';
import { compactarTexto } from '../src/memoria/compactador.js';
import { listarHerramientas } from '../src/herramientas/herramientas.js';
import { elegirReaccion } from '../src/mencion/reacciones.js';
test('memoria por usuario: recopila lo que escribió, acotada a las últimas 50 entradas', async () => {
  const id = '999000111222333444';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  const soulAntes = await readFile(join(process.cwd(), 'memoria', 'soul.md'), 'utf8');
  try {
    for (let i = 1; i <= 55; i++) {
      await registrarInteraccion({ usuarioId: id, username: 'Tester', canal: 'general', texto: `mensaje ${i}` });
    }
    const memoria = await leerMemoriaUsuario(id);
    const entradas = memoria.split('\n').filter((l) => l.startsWith('- 20'));
    assert.equal(entradas.length, 50);
    assert.ok(entradas[0].includes('mensaje 6'));
    assert.ok(entradas[49].includes('mensaje 55'));
    const guardada = await registrarInteraccion({ usuarioId: id, username: 'Tester', canal: 'general', texto: 'mensaje final' });
    assert.match(guardada.usuario, /mensaje final/);
    assert.match(guardada.general, /mensaje final/);
    const logro = await registrarLogro({ usuarioId: id, username: 'Tester', canal: 'general', texto: 'borró 2 mensajes propios' });
    assert.match(logro.usuario, /LOGRO: borró 2 mensajes propios/);
    assert.match(await leerMemoriaUsuario(id), /LOGRO: borró 2 mensajes propios/);
    const carpetas = await readdir(join(process.cwd(), 'memoria', 'usuarios'));
    assert.ok(carpetas.some((c) => c === `${id}-tester`));
    assert.match(guardada.usuario, /Resumen automático/);
    assert.match(guardada.usuario, /mensaje \(6\)/);
    assert.match(await leerSoul(), /Poppa-BOT/);
    assert.equal(await readFile(join(process.cwd(), 'memoria', 'soul.md'), 'utf8'), soulAntes);
    assert.match(await leerSoul(), /Yo \(Poppa-BOT\)/);
    assert.match(await leerSoul(), /conversación casual/);
    assert.match(await leerSoul(), /en qué te puedo ayudar/);
    assert.match(await leerSoul(), /UNA sola frase/);
    assert.match(await leerSoul(), /nada de bromas ni sarcasmo/);
    assert.match(await leerSoul(), /nunca inventes que no puedes por Discord/);
    assert.match(await leerSoul(), /Nunca te nombres a ti mismo/);
    assert.match(await leerSoul(), /emojis de vez en cuando/);
    assert.match(await leerSoul(), /Hanz/);
    assert.match(await leerSoul(), /acosador/);
    assert.match(await leerSoul(), /manda lo más reciente/);
  } finally {
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(id)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
    await writeFile(rutaGeneral, generalAntes, 'utf8');
  }
});

test('al etiquetarlo lee la conversación reciente del canal y la memoria de la persona', async () => {
  const id = '999000111222333555';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  let cuerpo = null;
  globalThis.fetch = async (_url, opts) => {
    cuerpo = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'respuesta de prueba' } }] }) };
  };
  const previos = new Map([
    ['2', { author: { username: 'Ana' }, content: 'sí, sigamos con fútbol' }],
    ['1', { author: { username: 'Luis' }, content: 'ayer hablamos de fútbol' }],
  ]);
  let respuesta = '';
  const mensaje = {
    id: '3', guild: {},
    channel: { name: 'general', messages: { fetch: async (opts) => { assert.equal(opts.before, '3'); return previos; } } },
    author: { id, bot: false, username: 'Ana' },
    mentions: { has: () => true },
    content: '<@123> hola otra vez',
    reply: async (t) => { respuesta = t; },
  };
  try {
    await registrarInteraccion({ usuarioId: id, username: 'Ana', canal: 'general', texto: 'la vez pasada hablamos de fútbol' });
    assert.equal(await atenderMencion(mensaje, { user: { id: '123' } }), true);
    assert.equal(respuesta, 'respuesta de prueba');
    const sistema = cuerpo.messages[0].content;
    const prompt = cuerpo.messages[1].content;
    assert.match(sistema, /Poppa-BOT/);
    assert.match(sistema, /Memoria recuperada/);
    assert.match(sistema, /Herramientas disponibles/);
    assert.match(sistema, /Adapta tu tono y temas a esta persona/);
    assert.match(sistema, /la vez pasada hablamos de fútbol/);
    assert.match(prompt, /Lo más reciente del canal/);
    assert.ok(prompt.indexOf('Mensaje actual') < prompt.indexOf('Lo más reciente'));
    assert.ok(prompt.indexOf('ayer hablamos de fútbol') < prompt.indexOf('sí, sigamos con fútbol'));
    assert.match(prompt, /Mensaje actual de Ana \(responde a este, es lo prioritario\): hola otra vez/);
    assert.match(await leerMemoriaUsuario(id), /hola otra vez/);
  } finally {
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(id)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
    await writeFile(rutaGeneral, generalAntes, 'utf8');
  }
});
test('el enrutador indexa la memoria y solo carga fragmentos relevantes (+ el más reciente)', () => {
  const general = [
    '# Memoria general',
    '',
    '## Notas',
    '- El bot se usa etiquetándolo; no hay comandos /.',
    '',
    '## Registro reciente',
    '- 2026-01-01 en #general, Luis: ayer hablamos de tenis',
    '',
  ].join('\n');
  const usuario = [
    '# Memoria de Ana (1)',
    '',
    '## Notas',
    '- Le gusta el ajedrez',
    '',
    '## Registro reciente',
    '- 2026-01-01 en #general: mi comida favorita es la pizza',
    '- 2026-01-02 en #general: ayer jugué ajedrez con mi primo',
    '- 2026-01-03 en #general: tema nuevo de hoy',
    '',
  ].join('\n');

  const sel = seleccionarMemoria({ mensaje: '¿te acuerdas de mi comida favorita?', general, usuario });
  assert.match(sel, /pizza/);
  assert.match(sel, /tema nuevo de hoy/);
  assert.doesNotMatch(sel, /ajedrez con mi primo/);
  assert.doesNotMatch(sel, /hablamos de tenis/);

  const saludo = seleccionarMemoria({ mensaje: 'hola', general: '', usuario });
  assert.match(saludo, /tema nuevo de hoy/);
});
test('auto-compactado: funde lo viejo en una sola línea de resumen en Notas', () => {
  const txt = [
    '# Memoria de Ana (1)',
    '',
    '## Notas',
    '- Resumen automático: temas: pizza (1); ejemplos: "mi comida favorita es la pizza".',
    '',
    '## Registro reciente',
    '- 2026-01-01 en #general: mi perro se llama Rocky',
    '',
  ].join('\n');
  const una = compactarTexto(txt, [
    '- 2026-01-01 en #general: mi comida favorita es la pizza',
    '- 2026-01-02 en #general: mi perro se llama Rocky y tiene 3 años',
  ]);
  assert.match(una, /pizza \(2\)/);
  assert.match(una, /rocky/);
  const dos = compactarTexto(una, ['- 2026-01-03 en #general: a Rocky le gusta correr']);
  assert.equal((dos.match(/Resumen automático/g) || []).length, 1);
  assert.match(dos, /correr/);
});
