import { config } from '../config/config.js';
import { limpiarThinking, preguntarNIMChat, soportaToolsNativos } from '../ia/cliente.js';
import {
  TOOLS_CANALES,
  ejecutarToolCanal,
  guiaHerramientasCanales,
} from './2-pedidos.js';
import { canalesCache } from './catalogo-discord.js';

const MAX_PASOS = 4;

function extraerToolCallsTexto(texto) {
  const calls = [];
  const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  let m;
  while ((m = regex.exec(texto)) !== null) {
    try {
      const parsed = JSON.parse(m[1]);
      if (parsed?.name) {
        calls.push({
          id: `txt_${calls.length + 1}`,
          name: parsed.name,
          arguments: parsed.arguments ?? {},
        });
      }
    } catch {}
  }
  return calls;
}

function limpiarSalida(texto) {
  return limpiarThinking(texto)
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
    .trim();
}

function resumenCanalesRapido(guild, canalActual) {
  if (!guild) return '';
  const canales = canalesCache(guild).slice(0, 20).map((c) => `#${c.name}`);
  return `Servidor: ${guild.name || 'Discord'} | Canal actual: #${canalActual || 'general'} | Canales (muestra): ${canales.join(', ') || 'ninguno'}`;
}

const REGLAS_FORMATO_DISCORD = [
  'Formato obligatorio de salida para Discord:',
  '- Adapta siempre el formato al chat de Discord (negritas **texto**, viñetas •, menciones #canal, código `texto`).',
  '- NUNCA uses tablas Markdown con barras "| col | col |" porque Discord no las renderiza.',
  '- Si necesitas mostrar una tabla, usa un bloque ```text ... ``` corto y alineado; si no piden tabla explícita, usa listas limpias con viñetas.',
].join('\n');

// Construye el bloque dinámico de personalidad/comportamiento a partir de
// soul.md, archivos .md personalizados y notas de memory.md, respetando un
// presupuesto de caracteres para mantenerse amigable con el contexto del modelo.
export function inyectarConfiguracionPrompts({
  soul = '',
  notasMemoria = '',
  personalizados = [],
  maxChars = 4200,
} = {}) {
  const bloques = [];
  let usado = 0;

  const agregar = (titulo, contenido) => {
    const limpio = String(contenido || '').trim();
    if (!limpio) return;
    const restante = maxChars - usado;
    if (restante <= 80) return;
    const bloque = `${titulo}\n${limpio.slice(0, restante)}`;
    bloques.push(bloque);
    usado += bloque.length;
  };

  agregar('[SOUL — Personalidad e identidad definida por el owner]', soul);
  for (const p of personalizados || []) {
    agregar(`[Prompt Markdown: ${p.nombre}]`, p.cuerpo);
  }
  agregar('[Instrucciones y notas persistentes de memory.md]', notasMemoria);

  return bloques.join('\n\n');
}

// Agente principal:
// 1. Revisa primero si quien escribe es el owner verificado por ID o un usuario común.
// 2. Usuario común: modo SOLO CHAT con soul.md + prompts markdown + memoria (cero herramientas).
// 3. Owner: selecciona y ejecuta la herramienta de canales que haga match con su petición;
//    si no existe herramienta para lo solicitado, responde explícitamente que no la tiene.
export async function ejecutarAgente({
  texto,
  esOwner = false,
  guild = null,
  canalActual = '',
  username = 'usuario',
  soul = '',
  promptsConfig = null,
  memoriaContexto = '',
  contextoCanal = '',
} = {}) {
  const bloquePrompts = inyectarConfiguracionPrompts({
    soul: promptsConfig?.soul ?? soul,
    notasMemoria: promptsConfig?.notasMemoria || '',
    personalizados: promptsConfig?.personalizados || [],
  });

  // --- 1. USUARIO COMÚN: SOLO CHAT, ZERO TOOLS ---
  if (!esOwner) {
    const sistemaChat = [
      bloquePrompts,
      `Usuario actual: ${username} (usuario común, NO es el owner).`,
      'Regla de permisos: estás en modo SOLO CHAT. No tienes ninguna herramienta ni permiso para alterar canales o el servidor de Discord. Si te piden crear, editar, mover o borrar canales u otras acciones administrativas, diles que solo el owner puede hacerlo.',
      REGLAS_FORMATO_DISCORD,
      memoriaContexto,
    ].filter(Boolean).join('\n\n');

    const promptUsuario = [
      `Mensaje actual de ${username}: ${texto}`,
      contextoCanal,
    ].filter(Boolean).join('\n\n');

    const res = await preguntarNIMChat({
      messages: [
        { role: 'system', content: sistemaChat },
        { role: 'user', content: promptUsuario },
      ],
      temperature: 0.7,
      maxTokens: 700,
      thinking: false,
    });

    return {
      texto: limpiarSalida(res.content),
      acciones: [],
    };
  }

  // --- 2. OWNER VERIFICADO: AGENTE DE CANALES DE DISCORD ---
  const guia = guiaHerramientasCanales();
  const resumenGuild = resumenCanalesRapido(guild, canalActual);

  const protocoloTexto = [
    'Si necesitas ejecutar una herramienta, responde ÚNICAMENTE con bloques:',
    '<tool_call>{"name":"nombre_tool","arguments":{...}}</tool_call>',
  ].join('\n');

  const construirSistema = (usarFallbackTexto) => [
    bloquePrompts,
    `Usuario actual: ${username} (OWNER verificado por ID).`,
    [
      'Instrucciones del agente para el owner:',
      '- Si el owner conversa o hace una pregunta normal, respóndele directamente siguiendo tu soul.',
      '- Si pide una acción sobre canales de Discord (inspeccionar, crear, editar, renombrar, mover, borrar, permisos, hilos, publicaciones, invitaciones o mensajes de canal), elige la herramienta exacta que hace match y úsala para cumplirlo.',
      '- Si el owner pide una acción o capacidad para la cual NO tienes herramienta (por ejemplo: roles, expulsiones/baneos, cambiar modelo de IA, buscar en internet, generar imágenes, música, etc.), NO inventes ni llames otra herramienta que no corresponde: responde explícitamente que no cuentas con esa herramienta.',
    ].join('\n'),
    REGLAS_FORMATO_DISCORD,
    guia,
    usarFallbackTexto ? protocoloTexto : '',
    resumenGuild,
    memoriaContexto,
  ].filter(Boolean).join('\n\n');

  let modoTexto = !soportaToolsNativos(config.nimModel);
  const messages = [
    { role: 'system', content: construirSistema(modoTexto) },
    {
      role: 'user',
      content: [
        `Mensaje del owner (${username}): ${texto}`,
        contextoCanal,
      ].filter(Boolean).join('\n\n'),
    },
  ];

  const accionesEjecutadas = [];
  let ultimaFirma = '';
  let forzarCierre = false;

  for (let paso = 0; paso < MAX_PASOS; paso++) {
    const res = await preguntarNIMChat({
      messages,
      tools: modoTexto ? undefined : TOOLS_CANALES,
      toolChoice: modoTexto ? undefined : 'auto',
      temperature: paso === 0 ? 0.3 : 0.45,
      maxTokens: 1500,
      thinking: false,
    });

    if (res.fallbackSinTools) {
      modoTexto = true;
      messages[0] = { role: 'system', content: construirSistema(true) };
      paso--;
      continue;
    }

    if (res.toolCalls.length > 0) {
      const firmaActual = JSON.stringify(res.toolCalls.map((tc) => [tc.function?.name, tc.function?.arguments]));
      messages.push({
        role: 'assistant',
        content: res.content || null,
        tool_calls: res.toolCalls,
      });

      for (const tc of res.toolCalls) {
        const nombre = tc.function?.name;
        let salida = '';
        try {
          salida = await ejecutarToolCanal({
            nombre,
            argumentos: tc.function?.arguments || '{}',
            esOwner: true,
            guild,
            canalActual,
          });
          accionesEjecutadas.push(nombre);
        } catch (e) {
          salida = `ERROR: ${e.message}`;
        }
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: nombre,
          content: String(salida).slice(0, 3000),
        });
      }
      if (firmaActual === ultimaFirma) {
        forzarCierre = true;
        break;
      }
      ultimaFirma = firmaActual;
      continue;
    }

    const callsTexto = extraerToolCallsTexto(res.content);
    if (callsTexto.length > 0) {
      const firmaActual = JSON.stringify(callsTexto.map((tc) => [tc.name, tc.arguments]));
      messages.push({ role: 'assistant', content: res.content });
      const observaciones = [];
      for (const tc of callsTexto) {
        try {
          const salida = await ejecutarToolCanal({
            nombre: tc.name,
            argumentos: tc.arguments,
            esOwner: true,
            guild,
            canalActual,
          });
          accionesEjecutadas.push(tc.name);
          observaciones.push(`[${tc.name}] -> ${String(salida).slice(0, 2000)}`);
        } catch (e) {
          observaciones.push(`[${tc.name}] -> ERROR: ${e.message}`);
        }
      }
      messages.push({
        role: 'user',
        content: `Resultados de herramientas:\n${observaciones.join('\n')}\nResponde al owner en formato Discord.`,
      });
      if (firmaActual === ultimaFirma) {
        forzarCierre = true;
        break;
      }
      ultimaFirma = firmaActual;
      continue;
    }

    const final = limpiarSalida(res.content);
    if (final) {
      return { texto: final, acciones: accionesEjecutadas };
    }
  }

  if (forzarCierre || messages.length > 2) {
    messages[0] = { role: 'system', content: construirSistema(false) };
    messages.push({
      role: 'user',
      content: 'Responde ahora directamente al owner en formato Discord, sin bloques <tool_call> ni llamar más herramientas.',
    });
    const cierre = await preguntarNIMChat({
      messages,
      tools: modoTexto ? undefined : TOOLS_CANALES,
      toolChoice: modoTexto ? undefined : 'none',
      temperature: 0.45,
      maxTokens: 1500,
      thinking: false,
    });
    const textoFinal = limpiarSalida(cierre.content);
    if (textoFinal) {
      return { texto: textoFinal, acciones: accionesEjecutadas };
    }
  }

  return {
    texto: 'No pude generar una respuesta en este intento.',
    acciones: accionesEjecutadas,
  };
}
