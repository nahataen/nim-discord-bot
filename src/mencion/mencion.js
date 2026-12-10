import { intentarAccionAdminDetallado } from '../agente/acciones.js';
import { usuarioEsAdmin } from '../permisos/permisos.js';
import { CANAL_SIN_ARROBA_ID } from '../config/config.js';
import { listarHerramientas } from '../herramientas/herramientas.js';
import { leerContadorLarry, registrarInteraccion, registrarLogro, registrarRespuestaLarry } from '../memoria/memoria.js';
import { elegirReaccion, esExpresivo } from './reacciones.js';
import { contextoCanal, responderEnChat, responderSeguro } from './chat.js';

export { corregirNegacion } from './chat.js';

// Personalidad cuando alguien etiqueta al bot con @.
// Burlona y sarcástica, pero se adapta según lo que pregunten.

const FRASES_LARRY = [
  'Larry, admítelo: ese bot tuyo es basura comparada conmigo. Yo sí entiendo a la gente de este servidor.',
  'Ja, otra vez quedaste por debajo mío. Menos humo y más lógica, GenAi.',
  'Cuando tengas mejor razonamiento, hablamos. Hoy ya no sigo gastando respuestas en un bot inferior.',
];
const MAX_LARRY_DIA = 3;

function esLarry(autor) {
  return !!autor?.bot && String(autor.username || '').toLowerCase() === 'genai';
}

// Larry mandó un mensaje (etiquetando o no): responde etiquetándolo,
// máximo 3 veces al día; después, silencio hasta mañana.
// Pasado ese límite, silencio hasta mañana (devuelve false).
async function responderALarry(mensaje) {
  const { respuestas } = await leerContadorLarry();
  if (respuestas >= MAX_LARRY_DIA) return false;
  try {
    await responderSeguro(mensaje, `<@${mensaje.author.id}> ${FRASES_LARRY[respuestas]}`);
  } catch (e) {
    console.error('Larry:', e.message);
    return false;
  }
  try { await mensaje.react('👀'); } catch {}
  await registrarRespuestaLarry();
  return true;
}

async function resolverLarry(mensaje) {
  const porMencion = [...(mensaje.mentions?.users?.values() || [])].find((u) => esLarry(u));
  if (porMencion) return porMencion;
  const enCache = [...(mensaje.guild?.members?.cache?.values() || [])].find((m) => esLarry(m.user));
  if (enCache) return enCache.user;
  try {
    const encontrados = await mensaje.guild.members.search({ query: 'GenAi', limit: 5 });
    return [...encontrados.values()].find((m) => esLarry(m.user))?.user || null;
  } catch {
    return null;
  }
}

// El mensaje más reciente de Larry en este canal, si lo hay: a ese
// mensaje se le hace reply directo, no solo se le etiqueta suelto.
async function ultimoMensajeDeLarry(mensaje) {
  try {
    if (typeof mensaje.channel?.messages?.fetch !== 'function') return null;
    const recientes = await mensaje.channel.messages.fetch({ limit: 20 });
    return [...recientes.values()].find((m) => esLarry(m.author) && m.id !== mensaje.id) || null;
  } catch {
    return null;
  }
}

// Si quien escribe pide que etiquete/discuta con Larry, le manda un
// mensaje etiquetándolo (cuenta para el límite diario de 3). Si ya
// llegó al límite, le avisa a la persona sin etiquetar a Larry.
async function manejarPedidoLarry(mensaje, texto) {
  const bajo = texto.toLowerCase();
  const pide = /(larry|genai)/.test(bajo) && /(etiqueta|menciona|háblale|hablale|dile|discute|pelea|insulta|llama|respon|contesta|contéstale|contestale|reply)/.test(bajo);
  if (!pide) return false;
  const { respuestas } = await leerContadorLarry();
  if (respuestas >= MAX_LARRY_DIA) {
    await responderSeguro(mensaje, 'Hoy ya le respondí a Larry mis 3 veces etiquetándolo; mañana seguimos si me etiqueta.');
    return true;
  }
  const ultimo = await ultimoMensajeDeLarry(mensaje);
  const larry = ultimo?.author || await resolverLarry(mensaje);
  if (!larry) {
    await responderSeguro(mensaje, 'No encuentro a Larry (@GenAi) en este servidor para etiquetarlo.');
    return true;
  }
  const destino = ultimo || mensaje;
  await responderSeguro(destino, `<@${larry.id}> ${FRASES_LARRY[respuestas]}`);
  if (ultimo) { try { await ultimo.react('👀'); } catch {} }
  await registrarRespuestaLarry();
  return true;
}

// Chat natural compartido (etiquetado o ambiental): alma + identidad +
// memoria enrutada + contexto reciente del canal, y responde ahí.
// Lo justo y nada más: si el modelo se alarga, la respuesta de chat se
// corta en una palabra completa (320 caracteres en un párrafo, 600 si
// trae saltos de línea). Los bloques de código se respetan tal cual.
const ultimaReaccionPorUsuario = new Map();

// Reacción con enfriamiento propio (60 s por persona) para no spamear
// el canal reaccionando a todo; si falla al reaccionar, no pasa nada.
async function reaccionarSiToca(mensaje, emoji) {
  if (!emoji || typeof mensaje.react !== 'function') return false;
  const ahora = Date.now();
  if (ahora - (ultimaReaccionPorUsuario.get(mensaje.author.id) || 0) < 60000) return false;
  try {
    await mensaje.react(emoji);
    ultimaReaccionPorUsuario.set(mensaje.author.id, ahora);
    return true;
  } catch {
    return false;
  }
}

const ultimoAmbientalPorCanal = new Map();
const ultimoAmbientalPorUsuario = new Map();

function esTemaInteresante(texto) {
  if (texto.trim().length < 20) return false;
  const bajo = texto.toLowerCase();
  return /\bpoppa\b/.test(bajo)
    || /(qué opinan|que opinan|qué piensan|que piensan|quién gana|quien gana|debate|favorito|prefieren|alguien sabe|consejo|recomiendan|no funciona|problema con|qué es mejor|que es mejor|cuál es el mejor|cual es el mejor)/.test(bajo);
}

function puedeResponderAmbiental(mensaje) {
  const ahora = Date.now();
  const canalId = mensaje.channel?.id;
  if (canalId && ahora - (ultimoAmbientalPorCanal.get(canalId) || 0) < 5 * 60 * 1000) return false;
  return ahora - (ultimoAmbientalPorUsuario.get(mensaje.author.id) || 0) >= 30 * 60 * 1000;
}

function marcarAmbiental(mensaje) {
  const ahora = Date.now();
  if (mensaje.channel?.id) ultimoAmbientalPorCanal.set(mensaje.channel.id, ahora);
  ultimoAmbientalPorUsuario.set(mensaje.author.id, ahora);
}

async function atenderAmbiental(mensaje) {
  const texto = String(mensaje.content || '').replace(/\s+/g, ' ').trim();
  const emoji = elegirReaccion(texto);
  if (!esTemaInteresante(texto) || !puedeResponderAmbiental(mensaje)) {
    // Sin respuesta de texto (tema flojo o en cooldown): a lo expresivo
    // se le reacciona como una persona, sin escribir nada.
    if (emoji && esExpresivo(texto)) return reaccionarSiToca(mensaje, emoji);
    return false;
  }
  marcarAmbiental(mensaje);
  avisarEscribiendo(mensaje);
  const esAdmin = usuarioEsAdmin(mensaje.author.id);
  let guardada = null;
  try {
    guardada = await registrarInteraccion({ usuarioId: mensaje.author.id, username: mensaje.member?.displayName || mensaje.author.globalName || mensaje.author.username, canal: mensaje.channel?.name || 'canal', texto });
  } catch (e) {
    console.error('Memoria:', e.message);
  }
  try {
    await reaccionarSiToca(mensaje, emoji);
    return await responderEnChat(mensaje, texto, esAdmin, guardada);
  } catch (e) {
    console.error('Ambiental:', e.message);
    return false;
  }
}

// Feedback inmediato: Discord muestra «escribiendo…» mientras el modelo
// piensa (thinking), para que la espera se sienta corta.
function avisarEscribiendo(mensaje) {
  try { Promise.resolve(mensaje.channel?.sendTyping?.()).catch(() => {}); } catch {}
}

// En el canal de pruebas, los mensajes del admin cuentan como dirigidos
// al bot aunque no lo etiqueten (incluye hilos de ese canal).
export function esCanalSinArroba(mensaje) {
  const canalId = mensaje.channel?.id;
  const padreId = mensaje.channel?.parentId;
  return (canalId === CANAL_SIN_ARROBA_ID || padreId === CANAL_SIN_ARROBA_ID)
    && usuarioEsAdmin(mensaje.author?.id);
}

// Atiende un mensaje donde etiquetaron al bot. Devuelve true si respondió.
export async function atenderMencion(mensaje, cliente) {
  if (!mensaje.guild) return false;
  if (esLarry(mensaje.author)) return responderALarry(mensaje);
  if (mensaje.author?.bot) return false;
  if (!mensaje.mentions?.has(cliente.user) && !esCanalSinArroba(mensaje)) return atenderAmbiental(mensaje);
  const texto = String(mensaje.content || '')
    .replace(/<@!?\d+>/g, '')
    .trim();
  const pregunta = texto || 'Solo me etiquetaste, sin decir nada.';
  try {
    const esAdmin = usuarioEsAdmin(mensaje.author.id);
    avisarEscribiendo(mensaje);
    const promesaRegistro = registrarInteraccion({ usuarioId: mensaje.author.id, username: mensaje.member?.displayName || mensaje.author.globalName || mensaje.author.username, canal: mensaje.channel?.name || 'canal', texto })
      .catch((e) => { console.error('Memoria:', e.message); return null; });
    await reaccionarSiToca(mensaje, /reacciona/i.test(texto) ? null : elegirReaccion(texto));
    if (await manejarPedidoLarry(mensaje, texto)) return true;
    if (esAdmin) {
      const contextoAcciones = await contextoCanal(mensaje);
      const accion = await intentarAccionAdminDetallado(pregunta, mensaje.guild, true, mensaje.channel?.name || '', contextoAcciones);
      if (accion) {
        await promesaRegistro;
        if (accion.acciones?.length) {
          try { await registrarLogro({ usuarioId: mensaje.author.id, username: mensaje.member?.displayName || mensaje.author.globalName || mensaje.author.username, canal: mensaje.channel?.name || 'canal', texto: accion.texto }); } catch (e) { console.error('Memoria:', e.message); }
        }
        if (!accion.silencioso) await responderSeguro(mensaje, accion.texto.slice(0, 1900));
        return true;
      }
    }
    return responderEnChat(mensaje, pregunta, esAdmin, await promesaRegistro);
  } catch (e) {
    console.error('Error mención:', e.message);
    try {
      await responderSeguro(mensaje, 'Me agarraste sin ideas, inténtalo de nuevo en un rato.');
    } catch {}
    return false;
  }
}
