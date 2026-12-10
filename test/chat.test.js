import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../src/config/config.js';
import { leerContadorLarry } from '../src/memoria/memoria.js';
import { atenderMencion, corregirNegacion, esCanalSinArroba } from '../src/mencion/mencion.js';
import { elegirReaccion } from '../src/mencion/reacciones.js';
import { listarHerramientas } from '../src/herramientas/herramientas.js';

test('Larry: responde etiquetado máximo 3 veces al día y un usuario puede pedir que lo etiquete', async () => {
  const rutaContador = join(process.cwd(), 'memoria', 'contador-larry.json');
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const contadorAntes = await readFile(rutaContador, 'utf8').catch(() => null);
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  const idAna = '999000111222333777';
  const larryUser = { id: '999888777666555444', bot: true, username: 'GenAi' };
  try {
    await writeFile(rutaContador, JSON.stringify({ fecha: new Date().toISOString().slice(0, 10), respuestas: 2 }));
    let aviso = '';
    const deLarry = {
      id: '10', guild: {}, channel: { name: 'general' },
      author: larryUser, mentions: { has: () => true },
      content: '<@123> soy mejor que tú', reply: async (t) => { aviso = t; },
    };
    assert.equal(await atenderMencion(deLarry, { user: { id: '123' } }), true);
    assert.match(aviso, /^<@999888777666555444> /);
    assert.match(aviso, /mejor razonamiento/);
    aviso = '';
    assert.equal(await atenderMencion(deLarry, { user: { id: '123' } }), false);
    assert.equal(aviso, '');

    await writeFile(rutaContador, JSON.stringify({ fecha: new Date().toISOString().slice(0, 10), respuestas: 0 }));
    aviso = '';
    let respuestaALarry = '';
    const mensajeDeLarry = { id: '9', author: larryUser, content: 'yo soy mejor', reply: async (t) => { respuestaALarry = t; } };
    const deUsuario = {
      id: '11',
      guild: { members: { cache: new Map([['x', { user: larryUser }]]) } },
      channel: { name: 'general', messages: { fetch: async () => new Map([['9', mensajeDeLarry]]) } },
      author: { id: idAna, bot: false, username: 'Ana' },
      mentions: { has: () => true, users: new Map() },
      content: '<@123> etiqueta a Larry y respóndele algo',
      reply: async (t) => { aviso = t; },
    };
    assert.equal(await atenderMencion(deUsuario, { user: { id: '123' } }), true);
    assert.equal(aviso, '');
    assert.match(respuestaALarry, /^<@999888777666555444> /);
    assert.equal((await leerContadorLarry()).respuestas, 1);

    await writeFile(rutaContador, JSON.stringify({ fecha: new Date().toISOString().slice(0, 10), respuestas: 2 }));
    aviso = '';
    const deLarrySinEtiqueta = { ...deLarry, mentions: { has: () => false } };
    assert.equal(await atenderMencion(deLarrySinEtiqueta, { user: { id: '123' } }), true);
    assert.match(aviso, /mejor razonamiento/);
    aviso = '';
    assert.equal(await atenderMencion(deLarrySinEtiqueta, { user: { id: '123' } }), false);
    assert.equal(aviso, '');
  } finally {
    if (contadorAntes === null) await rm(rutaContador, { force: true });
    else await writeFile(rutaContador, contadorAntes, 'utf8');
    await writeFile(rutaGeneral, generalAntes, 'utf8');
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(idAna)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
  }
});
test('sin etiqueta solo responde si el tema es interesante, y no insiste en cooldown', async () => {
  const idAmbient = '999000111222333888';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  let cuerpo = null;
  globalThis.fetch = async (_url, opts) => {
    cuerpo = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'respuesta ambiental' } }] }) };
  };
  let aviso = '';
  const mensaje = {
    id: '21', guild: {},
    channel: { id: 'canal-ambient-1', name: 'general', messages: { fetch: async () => new Map() } },
    author: { id: idAmbient, bot: false, username: 'Lua' },
    mentions: { has: () => false, users: new Map() },
    content: 'Poppa, ¿qué opinan ustedes? ¿cuál es el mejor lenguaje para empezar?',
    reply: async (t) => { aviso = t; },
  };
  try {
    assert.equal(await atenderMencion(mensaje, { user: { id: '123' } }), true);
    assert.equal(aviso, 'respuesta ambiental');
    assert.match(cuerpo.messages[1].content, /mejor lenguaje/);

    aviso = '';
    const otro = { ...mensaje, id: '22', content: 'Poppa, ¿y cuál es el peor error que puede cometer un principiante?' };
    assert.equal(await atenderMencion(otro, { user: { id: '123' } }), false);
    assert.equal(aviso, '');
  } finally {
    await writeFile(rutaGeneral, generalAntes, 'utf8');
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(idAmbient)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
  }
});
test('las respuestas de chat no se alargan: se cortan a lo justo', async () => {
  const idLargo = '999000111222333999';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  const largo = 'Esta es una respuesta casual pero demasiado larga. '.repeat(20).trim();
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: largo } }] }) });
  let aviso = '';
  const mensaje = {
    id: '31', guild: {},
    channel: { name: 'general', messages: { fetch: async () => new Map() } },
    author: { id: idLargo, bot: false, username: 'Lua' },
    mentions: { has: () => true, users: new Map() },
    content: '<@123> Poppa cuéntame algo',
    reply: async (t) => { aviso = t; },
  };
  try {
    assert.equal(await atenderMencion(mensaje, { user: { id: '123' } }), true);
    assert.ok(aviso.length <= 200);
    assert.ok(aviso.endsWith('.'));
    assert.equal((aviso.match(/demasiado larga/g) || []).length, 2);
  } finally {
    await writeFile(rutaGeneral, generalAntes, 'utf8');
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(idLargo)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
  }
});
test('reacciona a mensajes según el contexto, como una persona', async () => {
  assert.equal(elegirReaccion('jaja me mató'), '😂');
  assert.equal(elegirReaccion('esto quedó épico 🔥'), '🔥');
  assert.equal(elegirReaccion('me siento triste hoy'), '🫂');
  assert.equal(elegirReaccion('hola'), null);

  const idOx = '999000111222333666';
  const reacciones = [];
  const mensaje = {
    id: '41', guild: {},
    channel: { id: 'canal-reacc-1', name: 'general', messages: { fetch: async () => new Map() } },
    author: { id: idOx, bot: false, username: 'Lua' },
    mentions: { has: () => false, users: new Map() },
    content: 'JAJA esto me mató 😂',
    react: async (e) => { reacciones.push(e); },
    reply: async () => {},
  };
  assert.equal(await atenderMencion(mensaje, { user: { id: '123' } }), true);
  assert.deepEqual(reacciones, ['😂']);
});
test('en el chat no se nombra a sí mismo en tercera persona', async () => {
  const idNombre = '999000111222333121';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'Poppa-BOT ya te dijo que no. Yo no me hago amigo de la competencia. ¿Qué pasa?' } }] }),
  });
  let aviso = '';
  const mensaje = {
    id: '51', guild: {},
    channel: { name: 'general', messages: { fetch: async () => new Map() } },
    author: { id: idNombre, bot: false, username: 'Lua' },
    mentions: { has: () => true, users: new Map() },
    content: '<@123> Poppa, ¿qué piensas de eso?',
    reply: async (t) => { aviso = t; },
  };
  try {
    assert.equal(await atenderMencion(mensaje, { user: { id: '123' } }), true);
    assert.doesNotMatch(aviso, /poppa-bot/i);
    assert.match(aviso, /Yo no me hago amigo de la competencia/);
    assert.match(aviso, /¿Qué pasa\?/);
  } finally {
    await writeFile(rutaGeneral, generalAntes, 'utf8');
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(idNombre)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
  }
});
test('el listado de herramientas se cachea hasta que cambian los archivos', async () => {
  const a = await listarHerramientas();
  const b = await listarHerramientas();
  assert.equal(a, b);
  assert.ok(a.some((h) => h.nombre === 'todas'));
});
test('con Hanz y Fairy aplica el trato de broma propio de cada uno', async () => {
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  let cuerpo = null;
  globalThis.fetch = async (_url, opts) => {
    cuerpo = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };
  const base = (id, username) => ({
    id: '61', guild: {},
    channel: { name: 'general', messages: { fetch: async () => new Map() } },
    author: { id, bot: false, username },
    mentions: { has: () => true, users: new Map() },
    content: '<@123> hola',
    reply: async () => {},
  });
  try {
    assert.equal(await atenderMencion(base('999000111222333777', 'Hanz'), { user: { id: '123' } }), true);
    assert.match(cuerpo.messages[0].content, /La persona que te escribe es Hanz/);
    assert.match(cuerpo.messages[0].content, /denigrándolo en broma/);
    assert.equal(await atenderMencion(base('999000111222333778', 'Fairy'), { user: { id: '123' } }), true);
    assert.match(cuerpo.messages[0].content, /La persona que te escribe es Fairy/);
    assert.match(cuerpo.messages[0].content, /acosador/);
  } finally {
    await writeFile(rutaGeneral, generalAntes, 'utf8');
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith('999000111222333777') || c.startsWith('999000111222333778')) {
        await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
      }
    }
  }
});
test('si el chat niega una capacidad que sí existe, se corrige (solo admin)', async () => {
  assert.match(corregirNegacion('No puedo borrar mensajes, perdón.', true), /sí lo puedo ejecutar como admin/);
  assert.equal(corregirNegacion('No puedo borrar mensajes, perdón.', false), 'No puedo borrar mensajes, perdón.');
  assert.equal(corregirNegacion('No puedo volar, lo siento.', true), 'No puedo volar, lo siento.');
});

test('en el canal de pruebas el admin no necesita etiquetar; otros usuarios sí', async () => {
  const canal = '1580482582217367622';
  assert.equal(esCanalSinArroba({ author: { id: '1319272465092051035' }, channel: { id: canal } }), true);
  assert.equal(esCanalSinArroba({ author: { id: '1319272465092051035' }, channel: { id: '999', parentId: canal } }), true);
  assert.equal(esCanalSinArroba({ author: { id: '999000111222333444' }, channel: { id: canal } }), false);
  assert.equal(esCanalSinArroba({ author: { id: '1319272465092051035' }, channel: { id: '123' } }), false);
});
test('si el mensaje al que respondía ya fue borrado, responde sin referencia en el canal', async () => {
  const idBorrado = '999000111222333121';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  config.nimKey = 'test-key';
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) });
  let enviado = '';
  const mensaje = {
    id: '71', guild: {},
    channel: { name: 'general', messages: { fetch: async () => new Map() }, send: async (t) => { enviado = t; } },
    author: { id: idBorrado, bot: false, username: 'Lua' },
    mentions: { has: () => true, users: new Map() },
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