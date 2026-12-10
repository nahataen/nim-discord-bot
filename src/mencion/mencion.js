import { CANAL_SIN_ARROBA_ID } from '../config/config.js';
import { usuarioEsAdmin } from '../permisos/permisos.js';
import {
  cargarConfiguracionPrompts,
  leerMemoriaGeneral,
  leerMemoriaUsuario,
  registrarInteraccion,
} from '../contexto/contexto.js';
import { seleccionarMemoria } from '../contexto/enrutador.js';
import { ejecutarAgente } from '../agente/1-habla-ia.js';

// Lee los últimos mensajes del canal para seguir el hilo sin inflar el contexto.
export async function contextoCanal(mensaje) {
  try {
    if (typeof mensaje.channel?.messages?.fetch !== 'function') return '';
    const previos = await mensaje.channel.messages.fetch({ limit: 6, before: mensaje.id });
    const lineas = [...previos.values()]
      .reverse()
      .map((m) => {
        const texto = String(m.content || '').replace(/\s+/g, ' ').trim().slice(0, 260);
        return texto ? `${m.author?.username || '?'}: ${texto}` : '';
      })
      .filter(Boolean);
    if (!lineas.length) return '';
    const recientes = lineas.slice(-3);
    const anteriores = lineas.slice(0, -3);
    return (
      'Lo más reciente del canal:\n' +
      recientes.join('\n') +
      (anteriores.length ? '\nAntes en el canal:\n' + anteriores.join('\n') : '')
    );
  } catch {
    return '';
  }
}

export function dividirParaDiscord(texto, max = 1900) {
  const limpio = String(texto || '').trim();
  if (!limpio) return [];
  if (limpio.length <= max) return [limpio];

  const partes = [];
  let resto = limpio;
  while (resto.length > max && partes.length < 3) {
    let corte = resto.lastIndexOf('\n', max);
    if (corte < Math.floor(max * 0.4)) corte = resto.lastIndexOf(' ', max);
    if (corte < Math.floor(max * 0.3)) corte = max;
    partes.push(resto.slice(0, corte).trimEnd());
    resto = resto.slice(corte).trimStart();
  }
  if (resto) {
    partes.push(resto.length > max ? resto.slice(0, max - 1).trimEnd() + '…' : resto);
  }
  return partes.filter(Boolean);
}

// Responde con referencia al mensaje; si ya fue borrado mientras pensaba,
// envía al canal y divide respuestas largas sin cortarlas a la mitad.
export async function responderSeguro(mensaje, texto) {
  const partes = dividirParaDiscord(texto);
  if (!partes.length) return false;

  const [primera, ...siguientes] = partes;
  try {
    await mensaje.reply(primera);
  } catch (e) {
    if (/UNKNOWN_MESSAGE|Unknown message/i.test(e.message || '') && typeof mensaje.channel?.send === 'function') {
      await mensaje.channel.send(primera);
    } else {
      throw e;
    }
  }

  for (const parte of siguientes) {
    if (typeof mensaje.channel?.send === 'function') {
      await mensaje.channel.send(parte);
    }
  }
  return true;
}

// En el canal de pruebas configurado, solo los mensajes del owner cuentan sin @.
export function esCanalSinArroba(mensaje) {
  const canalId = mensaje.channel?.id;
  const padreId = mensaje.channel?.parentId;
  return (canalId === CANAL_SIN_ARROBA_ID || padreId === CANAL_SIN_ARROBA_ID)
    && usuarioEsAdmin(mensaje.author?.id);
}

// Punto de entrada único para mensajes de Discord:
// - Ignora bots y DMs.
// - Revisa primero si el autor es el owner (por ID) o usuario común.
// - Owner: acceso al agente con herramientas de canales.
// - Usuario común: solo chat con soul.md + prompts markdown + memoria.
export async function atenderMencion(mensaje, cliente) {
  if (!mensaje.guild || mensaje.author?.bot) return false;
  if (!mensaje.mentions?.has(cliente.user) && !esCanalSinArroba(mensaje)) return false;

  const texto = String(mensaje.content || '').replace(/<@!?\d+>/g, '').trim();
  if (!texto) return false;

  const esOwner = usuarioEsAdmin(mensaje.author.id);
  const username = mensaje.member?.displayName || mensaje.author.globalName || mensaje.author.username || 'usuario';
  const canal = mensaje.channel?.name || 'general';

  try {
    try { Promise.resolve(mensaje.channel?.sendTyping?.()).catch(() => {}); } catch {}

    const [guardada, promptsConfig, contexto] = await Promise.all([
      registrarInteraccion({ usuarioId: mensaje.author.id, username, canal, texto }).catch(() => null),
      cargarConfiguracionPrompts({ esOwner, canal }),
      contextoCanal(mensaje),
    ]);

    const [general, memoriaUsuario] = await Promise.all([
      guardada?.general ?? leerMemoriaGeneral(),
      guardada?.usuario ?? leerMemoriaUsuario(mensaje.author.id),
    ]);

    const memoriaContexto = seleccionarMemoria({
      mensaje: texto,
      general,
      usuario: memoriaUsuario,
      maxChars: 900,
      maxFragmentos: 5,
    });

    const resultado = await ejecutarAgente({
      texto,
      esOwner,
      guild: mensaje.guild,
      canalActual: canal,
      username,
      promptsConfig,
      memoriaContexto,
      contextoCanal: contexto,
    });

    if (resultado.texto) {
      await responderSeguro(mensaje, resultado.texto);
    }
    return true;
  } catch (e) {
    console.error('Error mención:', e.message);
    try {
      const avisoError = esOwner
        ? `No pude completar la petición: ${String(e.message || 'error inesperado').slice(0, 300)}`
        : 'Hubo un problema al procesar tu mensaje, inténtalo de nuevo en un momento.';
      await responderSeguro(mensaje, avisoError);
    } catch {}
    return false;
  }
}
