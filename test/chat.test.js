import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../src/config/config.js';
import { asegurarMemoriaGeneral } from '../src/contexto/contexto.js';
import { atenderMencion, dividirParaDiscord, esCanalSinArroba } from '../src/mencion/mencion.js';

test('no responde a bots ni a mensajes sin mención fuera del canal sin arroba', async () => {
  const deBot = { guild: {}, author: { id: '1', bot: true }, mentions: { has: () => true }, content: 'hola' };
  assert.equal(await atenderMencion(deBot, { user: { id: '123' } }), false);

  const sinMencion = {
    guild: {},
    channel: { id: '999' },
    author: { id: '2', bot: false },
    mentions: { has: () => false },
    content: 'hola a todos',
  };
  assert.equal(await atenderMencion(sinMencion, { user: { id: '123' } }), false);
});

test('en el canal de pruebas solo el owner no necesita etiquetar; otros usuarios sí', () => {
  const canal = '1580482582217367622';
  assert.equal(esCanalSinArroba({ author: { id: '1319272465092051035' }, channel: { id: canal } }), true);
  assert.equal(esCanalSinArroba({ author: { id: '1319272465092051035' }, channel: { id: '999', parentId: canal } }), true);
  assert.equal(esCanalSinArroba({ author: { id: '999000111222333444' }, channel: { id: canal } }), false);
  assert.equal(esCanalSinArroba({ author: { id: '1319272465092051035' }, channel: { id: '123' } }), false);
});

test('dividirParaDiscord divide listas largas limpiamente sin exceder 1900 caracteres', () => {
  const linea = '• **crear_canal** — Crea un canal nuevo dentro o fuera de una categoría.\n';
  const partes = dividirParaDiscord(linea.repeat(45));
  assert.ok(partes.length >= 2);
  assert.ok(partes.every((p) => p.length <= 1900));
  assert.doesNotMatch(partes[0], /…$/);
});

test('si el mensaje al que respondía ya fue borrado, responde sin referencia en el canal', async () => {
  await asegurarMemoriaGeneral();
  const idBorrado = '999000111222333121';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) });
  let enviado = '';
  const mensaje = {
    id: '71',
    guild: {},
    channel: { name: 'general', messages: { fetch: async () => new Map() }, send: async (t) => { enviado = t; } },
    author: { id: idBorrado, bot: false, username: 'Lua' },
    mentions: { has: () => true },
    content: '<@123> hola',
    reply: async () => { throw new Error('Invalid Form Body message_reference[MESSAGE_REFERENCE_UNKNOWN_MESSAGE]: Unknown message'); },
  };
  try {
    assert.equal(await atenderMencion(mensaje, { user: { id: '123' } }), true);
    assert.equal(enviado, 'ok');
  } finally {
    await writeFile(rutaGeneral, generalAntes, 'utf8');
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(idBorrado)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
  }
});