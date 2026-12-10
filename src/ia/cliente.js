import { config } from '../config/config.js';
import { textoIdentidad } from './identidad.js';
import { modeloActual } from './modelos.js';

const URL_NIM = 'https://integrate.api.nvidia.com/v1/chat/completions';

// Pregunta a NVIDIA NIM y devuelve solo el texto de la respuesta.
// El modelo corre en la nube de NVIDIA, no en este servidor.
export async function preguntarNIM(pregunta, { esAdmin = false, nombre = '' } = {}) {
  return preguntarNIMConSistema(
    'Eres un ayudante para un servidor de Discord. Responde en español, con palabras simples y cortas, sin palabras raras. Si te piden borrar algo, expulsar a alguien o cambiar permisos peligrosos, no lo hagas: explica qué comando debe usar el dueño. ' + textoIdentidad(esAdmin, nombre),
    pregunta,
    0.7,
    1024,
  );
}

// Misma llamada, pero con instrucciones propias. La usa el agente /admin
// para que el modelo devuelva un plan en JSON, no texto libre.
export async function preguntarNIMConSistema(sistema, pregunta, temperature = 0.2, maxTokens = 2048) {
  if (!config.nimKey) {
    throw new Error('Falta la llave de NVIDIA en el .env (NVIDIA_API_KEY).');
  }

  const modelo = await modeloActual();
  // Thinking activado siempre: el modelo piensa antes de contestar,
  // así que el mínimo de tokens sube a 4096 para que no se quede sin
  // tokens pensando y devuelva la respuesta vacía.
  const cuerpo = {
    model: modelo,
    messages: [
      { role: 'system', content: sistema },
      { role: 'user', content: pregunta },
    ],
    temperature,
    max_tokens: Math.max(maxTokens, 4096),
    chat_template_kwargs: { enable_thinking: true },
  };

  // Si la respuesta viene vacía se reintenta una vez. Si NVIDIA no acepta
  // el ajuste de pensar, se reintenta sin él sin contar como reintento.
  let reintentadoVacio = false;
  while (true) {
    const respuesta = await fetch(URL_NIM, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.nimKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(120000),
    });

    if (!respuesta.ok) {
      const texto = await respuesta.text();
      if (respuesta.status === 400 && /max_tokens|max completion tokens/i.test(texto) && cuerpo.max_tokens > 1024) {
        cuerpo.max_tokens = 1024;
        continue;
      }
      // Si NVIDIA no acepta el ajuste de "pensar", se reintenta sin él.
      if (respuesta.status === 400 && /chat_template_kwargs|Unsupported parameter/i.test(texto) && cuerpo.chat_template_kwargs) {
        delete cuerpo.chat_template_kwargs;
        continue;
      }
      throw new Error(`NVIDIA respondió con error ${respuesta.status}: ${texto.slice(0, 200)}`);
    }

    const datos = await respuesta.json();
    const texto = datos?.choices?.[0]?.message?.content?.trim();
    if (texto) return texto;
    if (!reintentadoVacio) {
      reintentadoVacio = true;
      continue;
    }
    throw new Error('NVIDIA no devolvió texto.');
  }
}

const modelosSinTools = new Set();

// Llamada con tool-calling nativo (tools/tool_choice de OpenAI): devuelve
// los argumentos ya parseados, o null si el modelo no lo soporta (400),
// no llamó a la herramienta, o vinieron argumentos inválidos. El llamador
// decide el respaldo (plan JSON por prompt). Se recuerda por modelo qué
// endpoints no soportan tools para no reintentar en cada petición.
export async function preguntarNIMConHerramientas({ sistema, pregunta, tools, toolChoice, temperature = 0.2, maxTokens = 2048 } = {}) {
  if (!config.nimKey) throw new Error('Falta la llave de NVIDIA en el .env (NVIDIA_API_KEY).');
  const modelo = await modeloActual();
  if (modelosSinTools.has(modelo)) return null;
  const cuerpo = {
    model: modelo,
    messages: [
      { role: 'system', content: sistema },
      { role: 'user', content: pregunta },
    ],
    temperature,
    max_tokens: Math.max(maxTokens, 4096),
    chat_template_kwargs: { enable_thinking: true },
    tools,
    tool_choice: toolChoice,
  };
  for (let intento = 1; intento <= 2; intento++) {
    const respuesta = await fetch(URL_NIM, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.nimKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(120000),
    });
    if (!respuesta.ok) {
      const texto = await respuesta.text();
      if (respuesta.status === 400 && /tools|tool_choice|function calling/i.test(texto)) {
        modelosSinTools.add(modelo);
        return null;
      }
      if (respuesta.status === 400 && /chat_template_kwargs|Unsupported parameter/i.test(texto) && cuerpo.chat_template_kwargs) {
        delete cuerpo.chat_template_kwargs;
        continue;
      }
      if (respuesta.status === 400 && /max_tokens|max completion tokens/i.test(texto) && cuerpo.max_tokens > 1024) {
        cuerpo.max_tokens = 1024;
        continue;
      }
      throw new Error(`NVIDIA respondió con error ${respuesta.status}: ${texto.slice(0, 200)}`);
    }
    const datos = await respuesta.json();
    const llamada = datos?.choices?.[0]?.message?.tool_calls?.[0];
    if (!llamada) return null;
    try {
      return JSON.parse(llamada.function?.arguments || '{}');
    } catch {
      return null;
    }
  }
  return null;
}
