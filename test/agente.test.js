import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config/config.js';
import { ejecutarAgente } from '../src/agente/1-habla-ia.js';
import { guildFake } from './guild-fake.js';

test('owner: selecciona y ejecuta herramientas de canales y confirma en formato Discord', async () => {
  const { guild, llamadas } = guildFake();
  config.nimKey = 'test-key';
  let paso = 0;
  let envioTools = false;

  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.tools) envioTools = true;
    paso++;
    if (paso === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: '',
              tool_calls: [{
                id: 'call_1',
                type: 'function',
                function: {
                  name: 'manipular_canal',
                  arguments: JSON.stringify({
                    acciones: [{ tipo: 'crear_canal', nombre: 'prueba', tipo_canal: 'texto' }],
                  }),
                },
              }],
            },
          }],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Listo, creé el canal <#prueba>.' } }],
      }),
    };
  };

  const res = await ejecutarAgente({
    texto: 'crea un canal prueba',
    esOwner: true,
    guild,
    canalActual: 'general',
    username: 'Owner',
    soul: 'Eres un bot directo.',
  });

  assert.equal(envioTools, true);
  assert.equal(llamadas.canales.length, 1);
  assert.equal(llamadas.canales[0].name, 'prueba');
  assert.deepEqual(res.acciones, ['manipular_canal']);
  assert.match(res.texto, /prueba/);
});

test('si el modelo no soporta tools OpenAI, cae automáticamente a <tool_call>', async () => {
  const { guild, llamadas } = guildFake();
  config.nimKey = 'test-key';
  let intento = 0;

  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    intento++;
    if (body.tools) {
      return { ok: false, status: 400, text: async () => 'Unsupported parameter: tools' };
    }
    if (intento === 2) {
      return {
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: '<tool_call>{"name":"manipular_canal","arguments":{"acciones":[{"tipo":"crear_categoria","nombre":"Eventos"}]}}</tool_call>',
            },
          }],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Categoría **Eventos** creada.' } }],
      }),
    };
  };

  const res = await ejecutarAgente({
    texto: 'crea la categoría Eventos',
    esOwner: true,
    guild,
    canalActual: 'general',
    username: 'Owner',
  });

  assert.equal(llamadas.canales.length, 1);
  assert.equal(llamadas.canales[0].name, 'Eventos');
  assert.match(res.texto, /Eventos/);
});

test('usuarios comunes nunca reciben ni ejecutan herramientas', async () => {
  const { guild, llamadas } = guildFake();
  config.nimKey = 'test-key';
  let recibioTools = false;

  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.tools) recibioTools = true;
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: '<tool_call>{"name":"manipular_canal","arguments":{"acciones":[{"tipo":"crear_canal","nombre":"hack"}]}}</tool_call>Solo el owner puede hacer eso.',
          },
        }],
      }),
    };
  };

  const res = await ejecutarAgente({
    texto: 'crea un canal hack',
    esOwner: false,
    guild,
    canalActual: 'general',
    username: 'Alguien',
  });

  assert.equal(recibioTools, false);
  assert.equal(llamadas.canales.length, 0);
  assert.deepEqual(res.acciones, []);
  assert.doesNotMatch(res.texto, /<tool_call>/);
  assert.match(res.texto, /Solo el owner/);
});

test('el prompt del owner indica explícitamente avisar cuando no existe herramienta para la petición', async () => {
  const { guild } = guildFake();
  config.nimKey = 'test-key';
  let sistema = '';

  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    sistema = body.messages[0].content;
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'No tengo herramienta para cambiar el modelo ni crear roles, solo manejo canales.' } }],
      }),
    };
  };

  const res = await ejecutarAgente({
    texto: 'crea un rol VIP',
    esOwner: true,
    guild,
    canalActual: 'general',
    username: 'Owner',
  });

  assert.match(sistema, /NO cuentas con esa herramienta/i);
  assert.match(sistema, /NUNCA uses tablas Markdown con barras/i);
  assert.match(res.texto, /No tengo herramienta/);
});

test('si el modelo repite la misma tool o alcanza el límite, fuerza cierre natural sin plantilla fija', async () => {
  const { guild } = guildFake();
  config.nimKey = 'test-key';
  let llamadas = 0;

  globalThis.fetch = async (_url, opts) => {
    llamadas++;
    const body = JSON.parse(opts.body);
    const ultimoUser = body.messages.at(-1)?.content || '';
    if (body.tool_choice === 'none' || /sin bloques <tool_call>|sin llamar más herramientas/i.test(ultimoUser)) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Aquí tienes los canales en lista limpia.' } }],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: body.tools ? '' : '<tool_call>{"name":"inspeccionar_canales","arguments":{"que":"canales"}}</tool_call>',
            tool_calls: body.tools ? [{
              id: `call_${llamadas}`,
              type: 'function',
              function: { name: 'inspeccionar_canales', arguments: JSON.stringify({ que: 'canales' }) },
            }] : undefined,
          },
        }],
      }),
    };
  };

  const res = await ejecutarAgente({
    texto: 'muestra los canales',
    esOwner: true,
    guild,
    canalActual: 'general',
    username: 'Owner',
  });

  assert.equal(llamadas, 3);
  assert.match(res.texto, /lista limpia/);
});

test('inyecta SOUL, prompts markdown personalizados y notas en el prompt del sistema de forma acotada', async () => {
  const { guild } = guildFake();
  config.nimKey = 'test-key';
  let sistema = '';

  globalThis.fetch = async (_url, opts) => {
    sistema = JSON.parse(opts.body).messages[0].content;
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };

  await ejecutarAgente({
    texto: 'hola',
    esOwner: false,
    guild,
    canalActual: 'general',
    username: 'Ana',
    promptsConfig: {
      soul: 'Tono pirata amigable.',
      notasMemoria: 'Regla del servidor: hablar en español.',
      personalizados: [{ nombre: 'prompts/estilo.md', cuerpo: 'Termina con buen humor.' }],
    },
  });

  assert.match(sistema, /Tono pirata amigable/);
  assert.match(sistema, /Prompt Markdown: prompts\/estilo\.md/);
  assert.match(sistema, /Termina con buen humor/);
  assert.match(sistema, /Regla del servidor: hablar en español/);
});