import { config } from '../config/config.js';

const URL_NIM = 'https://integrate.api.nvidia.com/v1/chat/completions';

const modelosSinTools = new Set();
const modelosSinTemplateKwargs = new Set();

export function limpiarThinking(texto) {
  return String(texto || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export function soportaToolsNativos(modelo = config.nimModel) {
  return !modelosSinTools.has(modelo);
}

// Cliente unificado multi-turno para NVIDIA NIM usando siempre config.nimModel.
export async function preguntarNIMChat({
  messages,
  tools,
  toolChoice = 'auto',
  temperature = 0.5,
  maxTokens = 1024,
  thinking = false,
} = {}) {
  if (!config.nimKey) {
    throw new Error('Falta NVIDIA_API_KEY en el entorno.');
  }

  const modelo = config.nimModel;
  const usarTools = Array.isArray(tools) && tools.length > 0 && !modelosSinTools.has(modelo);

  const cuerpo = {
    model: modelo,
    messages,
    temperature,
    max_tokens: thinking ? Math.max(maxTokens, 4096) : maxTokens,
  };
  if (!modelosSinTemplateKwargs.has(modelo)) {
    cuerpo.chat_template_kwargs = { enable_thinking: Boolean(thinking) };
  }
  if (usarTools) {
    cuerpo.tools = tools;
    cuerpo.tool_choice = toolChoice;
  }

  let reintentadoVacio = false;
  for (let intento = 1; intento <= 4; intento++) {
    const respuesta = await fetch(URL_NIM, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.nimKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(45000),
    });

    if (!respuesta.ok) {
      const texto = await respuesta.text();
      if ((respuesta.status === 400 || respuesta.status === 422) && cuerpo.tools && /tools|tool_choice|function calling|schema/i.test(texto)) {
        modelosSinTools.add(modelo);
        delete cuerpo.tools;
        delete cuerpo.tool_choice;
        return { fallbackSinTools: true, content: '', toolCalls: [] };
      }
      if ((respuesta.status === 400 || respuesta.status === 422) && /chat_template_kwargs|enable_thinking|Unsupported parameter/i.test(texto) && cuerpo.chat_template_kwargs) {
        modelosSinTemplateKwargs.add(modelo);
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
    const msg = datos?.choices?.[0]?.message || {};
    const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    const content = limpiarThinking(msg.content);

    if (toolCalls.length || content) {
      return {
        fallbackSinTools: false,
        content,
        toolCalls,
      };
    }

    if (!reintentadoVacio) {
      reintentadoVacio = true;
      continue;
    }
    throw new Error('NVIDIA no devolvió respuesta.');
  }

  throw new Error('NVIDIA no devolvió respuesta.');
}
