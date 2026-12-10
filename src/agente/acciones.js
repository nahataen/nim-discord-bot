import { ejecutarAdminDetallado } from './agente.js';
import { ejecutarUna } from './ejecutar.js';
import { ejecutarConfiguracion } from './configuracion.js';
import { listarHerramientas, buscarHerramienta } from '../herramientas/herramientas.js';
import { crearAyuda } from '../herramientas/ayuda.js';
import { detectarLimpiarPropios, limiteLimpiarPropios, pareceAccion } from './intencion.js';

export { ES_ACCION, pareceAccion } from './intencion.js';

// Modo admin para texto libre (menciones): SOLO si esAdmin ejecuta
// herramientas o acciones. Si no es admin, devuelve null y el llamador
// responde como chat normal. Nunca ejecuta aquí sin las dos llaves.
// Primero se responden las preguntas sobre herramientas/modelo (sin
// ejecutar nada); luego se ejecuta una herramienta si la nombran con
// un verbo de acción. El orden importa: «quién puede usar todas…» no
// debe ejecutar la herramienta llamada «todas» solo por el verbo «usar».
// Devuelve { texto, silencioso }: silencioso=true cuando Discord ya
// muestra el resultado (poll, mensaje enviado…) y no hay que responder.
function quiereEjecutarHerramienta(texto, nombre) {
  const t = texto.toLowerCase();
  const n = nombre.toLowerCase();
  if (!t.includes(n)) return false;
  if (t.replace(/[^\p{L}\p{N}_]/gu, '') === n) return true;
  return /\b(usa|usar|ejecuta|ejecutar|haz|corre|inicia|lanza|activa|prueba|llama)\b/.test(t);
}

function textoHerramientas(herramientas) {
  const extra = herramientas.length
    ? herramientas.map((x) => '• ' + x.nombre + ' — ' + x.descripcion).join('\n')
    : 'ninguna todavía';
  return 'Solo tú como admin puedes usar mis herramientas.\nIntegradas: canales e hilos/foro, roles, miembros y voz, mensajes, servidor/eventos/emojis/stickers/webhooks/automoderación/auditoría, modelos y configuración del bot.\nHerramientas extra guardadas:\n' + extra;
}

// ¿Parece una acción? Amplio a propósito: verbos en cualquier forma,
// pedidos con «quiero/necesito/puedes», o seguimientos cortos
// («haslo», «all», un número) cuando hay conversación reciente que
// los contextualiza. La interpretación fina la hace el plan con el
// contexto, no esta puerta: aquí solo se evita llamar al modelo en
// saludos y charla sin acción.


export async function intentarAccionAdminDetallado(texto, guild, esAdmin, canalActual = '', contextoConversacion = '') {
  if (!esAdmin) return null;

  const bajo = texto.toLowerCase();
  const necesitaHerramientas = /herramienta|extra|contexto|modelo/.test(bajo) || pareceAccion(texto, contextoConversacion) || texto.trim().length <= 40;
  const herramientas = necesitaHerramientas ? await listarHerramientas() : [];

  if (/herramienta/.test(bajo) && /(quién|quien)/.test(bajo) && /(puede|permiso|autorizado|acceso)/.test(bajo)) {
    return { texto: 'Solo el admin/dueño de este servidor (cuenta fija en el código) puede usar todas las herramientas, integradas y extra guardadas. Los demás solo pueden conversar conmigo.', silencioso: false };
  }
  const pideCatalogo = ((/herramienta/.test(bajo) || /\bextra/.test(bajo)) && /(qué|que|cuáles|cuales|dime|lista|muestra|revisa|checa|consulta|tienes|disponibles)/.test(bajo))
    || /(qué|que) puedes hacer/.test(bajo)
    || /cuáles son tus (herramientas|funciones|capacidades)/.test(bajo);
  if (pideCatalogo) return { texto: textoHerramientas(herramientas), silencioso: false };

  if (/contexto/.test(bajo) && /(más|mas|mayor)/.test(bajo)) {
    return { texto: await ejecutarConfiguracion(guild, { tipo: 'mayor_contexto' }), silencioso: false };
  }

  const h = herramientas.find((x) => quiereEjecutarHerramienta(texto, x.nombre));
  if (h) {
    const encontrada = await buscarHerramienta(h.nombre);
    if (encontrada) return { texto: String(await encontrada.ejecutar(crearAyuda(guild))).slice(0, 1900), silencioso: false };
  }

  const pideLimpiarPropios = detectarLimpiarPropios(texto);
  if (pideLimpiarPropios) {
    try {
      const resultado = await ejecutarUna(guild, { tipo: 'limpiar_mensajes_propios', canal: canalActual || undefined, limite: /\b(todos|todas|all)\b/.test(bajo) ? 500 : 100 });
      return { texto: `Hice 1 de 1:\n• ${resultado}`, silencioso: true, acciones: ['limpiar_mensajes_propios'] };
    } catch (e) {
      return { texto: `No pude limpiar mis mensajes: ${e.message}`, silencioso: false };
    }
  }

  if (!pareceAccion(texto, contextoConversacion)) return null;
  try {
    return await ejecutarAdminDetallado(texto, guild, canalActual, contextoConversacion);
  } catch (e) {
    // Si no era una acción de verdad, el llamador responde como chat.
    if (String(e.message || '').includes('no entendió')) return null;
    throw e;
  }
}

export async function intentarAccionAdmin(texto, guild, esAdmin, canalActual = '', contextoConversacion = '') {
  const resultado = await intentarAccionAdminDetallado(texto, guild, esAdmin, canalActual, contextoConversacion);
  return resultado?.texto ?? null;
}