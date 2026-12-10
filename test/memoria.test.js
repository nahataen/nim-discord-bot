import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../src/config/config.js';
import {
  asegurarMemoriaGeneral,
  cargarConfiguracionPrompts,
  extraerNotasMarkdown,
  leerMemoriaGeneral,
  leerMemoriaUsuario,
  leerPromptsPersonalizados,
  leerSoul,
  parsearFrontmatter,
  registrarInteraccion,
} from '../src/contexto/contexto.js';
import { atenderMencion } from '../src/mencion/mencion.js';
import { seleccionarMemoria } from '../src/contexto/enrutador.js';
import { compactarTexto } from '../src/contexto/compactador.js';

test('memoria por usuario: recopila lo que escribió, acotada a las últimas 50 entradas', async () => {
  await asegurarMemoriaGeneral();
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
    const carpetas = await readdir(join(process.cwd(), 'memoria', 'usuarios'));
    assert.ok(carpetas.some((c) => c === `${id}-tester`));
    assert.match(guardada.usuario, /Resumen automático/);
    assert.match(guardada.usuario, /mensaje \(6\)/);

    const soul = await leerSoul();
    assert.equal(soul, soulAntes.trim());
    assert.match(soul, /owner/);
  } finally {
    for (const c of await readdir(join(process.cwd(), 'memoria', 'usuarios')).catch(() => [])) {
      if (c.startsWith(id)) await rm(join(process.cwd(), 'memoria', 'usuarios', c), { recursive: true, force: true });
    }
    await writeFile(rutaGeneral, generalAntes, 'utf8');
  }
});

test('carga dinámica de SOUL, prompts markdown personalizados y notas de memory.md con recarga en vivo', async () => {
  await asegurarMemoriaGeneral();
  const dirPrompts = join(process.cwd(), 'memoria', 'prompts');
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');

  assert.deepEqual(parsearFrontmatter('---\nscope: owner\nchannel: general\n---\nRegla clave'), {
    meta: { scope: 'owner', channel: 'general' },
    cuerpo: 'Regla clave',
  });
  assert.equal(extraerNotasMarkdown('# Memoria general\n\n## Notas\nUsa tono cercano.\n\n## Registro reciente\n- 2026'), 'Usa tono cercano.');

  await mkdir(dirPrompts, { recursive: true });
  const fOwner = join(dirPrompts, '01-owner.md');
  const fUser = join(dirPrompts, '02-user.md');
  const fCanal = join(dirPrompts, '03-canal.md');
  const fApagado = join(dirPrompts, '04-off.md');

  try {
    await writeFile(fOwner, '---\nscope: owner\n---\nRegla exclusiva para owner.');
    await writeFile(fUser, '---\nscope: user\n---\nRegla exclusiva para usuarios.');
    await writeFile(fCanal, '---\nchannel: soporte\n---\nContexto solo en soporte.');
    await writeFile(fApagado, '---\nenabled: false\n---\nNo debe cargarse.');
    await writeFile(rutaGeneral, '# Memoria general\n\n## Notas\nRegla persistente del servidor.\n\n## Registro reciente\nTodavía sin registros.\n');

    const paraOwnerGeneral = await cargarConfiguracionPrompts({ esOwner: true, canal: 'general' });
    assert.match(paraOwnerGeneral.notasMemoria, /Regla persistente del servidor/);
    assert.ok(paraOwnerGeneral.personalizados.some((p) => p.cuerpo.includes('Regla exclusiva para owner')));
    assert.ok(!paraOwnerGeneral.personalizados.some((p) => p.cuerpo.includes('Regla exclusiva para usuarios')));
    assert.ok(!paraOwnerGeneral.personalizados.some((p) => p.cuerpo.includes('soporte')));
    assert.ok(!paraOwnerGeneral.personalizados.some((p) => p.cuerpo.includes('No debe cargarse')));

    const paraUsuarioSoporte = await leerPromptsPersonalizados({ esOwner: false, canal: 'soporte' });
    assert.ok(paraUsuarioSoporte.some((p) => p.cuerpo.includes('Regla exclusiva para usuarios')));
    assert.ok(paraUsuarioSoporte.some((p) => p.cuerpo.includes('Contexto solo en soporte')));
    assert.ok(!paraUsuarioSoporte.some((p) => p.cuerpo.includes('Regla exclusiva para owner')));

    // Recarga dinámica en caliente al editar el archivo
    await writeFile(fOwner, '---\nscope: owner\n---\nRegla actualizada en caliente.');
    const recargado = await leerPromptsPersonalizados({ esOwner: true, canal: 'general' });
    assert.ok(recargado.some((p) => p.cuerpo.includes('Regla actualizada en caliente')));
  } finally {
    await rm(fOwner, { force: true });
    await rm(fUser, { force: true });
    await rm(fCanal, { force: true });
    await rm(fApagado, { force: true });
    await writeFile(rutaGeneral, generalAntes, 'utf8');
  }
});

test('al etiquetarlo lee la conversación reciente del canal, soul.md y la memoria del usuario', async () => {
  await asegurarMemoriaGeneral();
  const id = '999000111222333555';
  const rutaGeneral = join(process.cwd(), 'memoria', 'memory.md');
  const generalAntes = await readFile(rutaGeneral, 'utf8');
  const soulAntes = await readFile(join(process.cwd(), 'memoria', 'soul.md'), 'utf8');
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
    id: '3',
    guild: {},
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
    assert.equal(cuerpo.tools, undefined);
    assert.ok(sistema.includes(soulAntes.trim().slice(0, 30)));
    assert.match(sistema, /Memoria recuperada/);
    assert.match(sistema, /SOLO CHAT/);
    assert.match(sistema, /la vez pasada hablamos de fútbol/);
    assert.match(prompt, /Lo más reciente del canal/);
    assert.ok(prompt.indexOf('Mensaje actual') < prompt.indexOf('Lo más reciente'));
    assert.ok(prompt.indexOf('ayer hablamos de fútbol') < prompt.indexOf('sí, sigamos con fútbol'));
    assert.match(prompt, /Mensaje actual de Ana: hola otra vez/);
    assert.match(await leerMemoriaUsuario(id), /hola otra vez/);
    assert.ok((await leerMemoriaGeneral()).includes('hola otra vez'));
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
    '- Contexto general del servidor.',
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
