import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config/config.js';
import { pedirPlan } from '../src/agente/plan.js';
import { pareceAccion } from '../src/agente/acciones.js';
import { guildFake } from './guild-fake.js';

test('el plan usa tool-calling nativo y cae a JSON si el modelo no lo soporta', async () => {
  const { guild } = guildFake();
  config.nimKey = 'test-key';
  let modo = 'nativo';
  let vioTools = false;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.tools) vioTools = true;
    if (modo === 'nativo' && body.tools) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { tool_calls: [{ type: 'function', function: { name: 'ejecutar_plan', arguments: JSON.stringify({ acciones: [{ tipo: 'crear_canal', nombre: 'prueba', tipo_canal: 'texto' }] }) } }] } }],
        }),
      };
    }
    if (body.tools) return { ok: false, status: 400, text: async () => 'Unsupported parameter: tools' };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"acciones":[{"tipo":"crear_canal","nombre":"prueba","tipo_canal":"texto"}]}' } }] }) };
  };

  const nativo = await pedirPlan('crea un canal prueba', guild, 'general');
  assert.equal(vioTools, true);
  assert.equal(nativo[0].tipo, 'crear_canal');
  assert.equal(nativo[0].nombre, 'prueba');

  modo = 'sin-tools';
  const respaldo = await pedirPlan('crea un canal prueba', guild, 'general');
  assert.equal(respaldo[0].tipo, 'crear_canal');
});
test('interpreta pedidos del admin en cualquier forma, no solo palabras exactas', async () => {
  assert.equal(pareceAccion('limpia lo que ensuciaste'), true);
  assert.equal(pareceAccion('pon una encuesta de pizza o tacos'), true);
  assert.equal(pareceAccion('quiero que quites eso de ahí'), true);
  assert.equal(pareceAccion('hola'), false);
  assert.equal(pareceAccion('haslo'), true);
  assert.equal(pareceAccion('haslo', 'Bot: ¿cuántos borro?'), true);
  assert.equal(pareceAccion('all', 'Bot: ¿cuántos borro?'), true);
});