import { ChannelType } from 'discord.js';
import { preguntarNIMConHerramientas, preguntarNIMConSistema } from '../ia/cliente.js';
import { TIPOS as TIPOS_CANALES } from './canales.js';
import { TIPOS as TIPOS_ROLES, PERMISOS_ROL } from './roles.js';
import { TIPOS as TIPOS_MIEMBROS } from './miembros.js';
import { TIPOS as TIPOS_MENSAJES } from './mensajes.js';
import { TIPOS as TIPOS_SERVIDOR } from './servidor.js';
import { TIPOS as TIPOS_CONFIGURACION } from './configuracion.js';
import { modeloActual } from '../ia/modelos.js';
import { listarHerramientas } from '../herramientas/herramientas.js';

export const TIPOS = new Set([
  ...TIPOS_CANALES, ...TIPOS_ROLES, ...TIPOS_MIEMBROS, ...TIPOS_MENSAJES, ...TIPOS_SERVIDOR, ...TIPOS_CONFIGURACION,
]);

export const MAX_ACCIONES = 10;

export function extraerJSON(texto) {
  const sinBloque = String(texto).replace(/```json/gi, '').replace(/```/g, '');
  const limpio = sinBloque.trim();
  if (limpio.startsWith('[')) {
    return { acciones: JSON.parse(limpio.slice(limpio.indexOf('['), limpio.lastIndexOf(']') + 1)) };
  }
  const inicio = sinBloque.indexOf('{');
  const fin = sinBloque.lastIndexOf('}');
  if (inicio === -1 || fin === -1 || fin <= inicio) throw new Error('La IA no devolvió un plan válido.');
  return JSON.parse(sinBloque.slice(inicio, fin + 1));
}

// Otros modelos pueden responder en inglés: se traduce lo más común.
const ALIAS = {
  create_channel: 'crear_canal', rename_channel: 'renombrar_canal', move_channel: 'mover_canal',
  delete_channel: 'borrar_canal', create_role: 'crear_rol', delete_role: 'borrar_rol',
  add_role: 'dar_rol', remove_role: 'quitar_rol', send_message: 'enviar_mensaje',
  delete_message: 'borrar_mensaje', pin_message: 'fijar_mensaje', kick: 'expulsar',
  ban: 'banear', unban: 'desbanear', timeout: 'silenciar', create_thread: 'crear_hilo',
  create_event: 'crear_evento', set_nickname: 'poner_apodo', list_models: 'ver_modelos',
  change_model: 'cambiar_modelo', list_tools: 'ver_herramientas', use_tool: 'usar_herramienta',
  create_tool: 'crear_herramienta',
};

// Valida y completa lo que el modelo dejó implícito: canal actual si
// no nombró canal, cantidad por defecto al borrar en masa. Así un
// plan usable no se cae por un campo omitido.
const TIPOS_CON_CANAL = new Set([
  'renombrar_canal', 'mover_canal', 'editar_canal', 'borrar_canal', 'permiso_canal', 'quitar_permiso_canal',
  'sincronizar_canal', 'crear_hilo', 'crear_publicacion', 'archivar_hilo', 'desbloquear_hilo', 'bloquear_hilo',
  'anadir_miembro_hilo', 'quitar_miembro_hilo', 'crear_escenario', 'cerrar_escenario', 'crear_invite', 'tocar_sonido',
  'enviar_mensaje', 'editar_mensaje', 'borrar_mensaje', 'borrar_mensajes', 'fijar_mensaje', 'desfijar_mensaje',
  'reaccionar', 'crear_encuesta', 'limpiar_mensajes_propios',
]);

export function normalizarAccion(a, canalActual = '') {
  const v = validarAccion(a);
  if (!v) return null;
  if (TIPOS_CON_CANAL.has(v.tipo) && !v.canal && canalActual) v.canal = canalActual;
  if (v.tipo === 'borrar_mensajes' && (v.cantidad === undefined || v.cantidad === null || v.cantidad === '')) v.cantidad = 100;
  return v;
}

export function validarAccion(a) {
  if (!a || typeof a !== 'object') return null;
  const crudo = String(a.tipo || a.type || a.action || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const tipo = ALIAS[crudo] || crudo;
  if (!TIPOS.has(tipo)) return null;
  return { ...a, tipo };
}

// Esquema nativo para modelos con function calling: una sola
// herramienta `ejecutar_plan` cuyo argumento es la lista de acciones
// (el tipo va constreñido por enum; los demás campos pasan libres,
// porque cada acción tiene los suyos y los valida el ejecutor).
function herramientaPlan() {
  return [{
    type: 'function',
    function: {
      name: 'ejecutar_plan',
      description: 'Ejecuta el plan de acciones de administración de Discord del admin. Úsala siempre que el pedido implique hacer algo en el servidor; no expliques el plan en texto.',
      parameters: {
        type: 'object',
        required: ['acciones'],
        additionalProperties: false,
        properties: {
          acciones: {
            type: 'array', minItems: 1, maxItems: MAX_ACCIONES,
            items: { type: 'object', required: ['tipo'], additionalProperties: true, properties: { tipo: { type: 'string', enum: [...TIPOS] } } },
          },
        },
      },
    },
  }];
}

// Le pide a la IA un plan de cambios: primero por tool-calling nativo
// y, si el modelo no lo soporta, por JSON en texto. Solo llega aquí en modo admin,
// cuando el admin habla en lenguaje natural etiquetando al bot (acciones.js).
export async function pedirPlan(pedido, guild, canalActual = '', contextoConversacion = '') {
  const canales = [...guild.channels.cache.values()]
    .filter((c) => c.type !== ChannelType.DM)
    .slice(0, 25)
    .map((c) => `#${c.name} (${c.type})`);
  const roles = [...guild.roles.cache.values()].map((r) => r.name).filter((n) => n !== '@everyone').slice(0, 25);
  const miembros = [...guild.members.cache.values()].slice(0, 10).map((m) => m.displayName);
  const eventos = [...(guild.scheduledEvents?.cache?.values() || [])].slice(0, 10).map((e) => e.name);
  const emojis = [...(guild.emojis?.cache?.values() || [])].slice(0, 10).map((e) => e.name);
  const modelo = await modeloActual();
  const herramientas = (await listarHerramientas()).map((h) => `${h.nombre} (${h.descripcion})`);

  const sistema = `Eres un agente que planea cambios en un servidor de Discord. Es el modo admin: solo el admin puede pedir esto.
Devuelve SOLO un JSON, sin texto antes ni después, con esta forma:
{"acciones": [{"tipo": "crear_canal", "nombre": "anuncios", "tipo_canal": "texto", "categoria": "General"}, {"tipo": "crear_rol", "nombre": "Mod", "color": "#FF0000"}]}
Tipos permitidos y sus campos (usa solo estos nombres de campo):
CANALES: crear_categoria(nombre), crear_canal(nombre, tipo_canal texto|voz|anuncios|foro|media|escenario, categoria), renombrar_canal(canal, nuevo_nombre), mover_canal(canal, categoria; vacía saca el canal de su categoría), editar_canal(canal, tema, nsfw, intervalo_segundos, limite_usuarios, kbps, posicion), borrar_canal(canal, motivo), permiso_canal(canal, objetivo, ver, enviar, conectar, hablar), quitar_permiso_canal(canal, objetivo), sincronizar_canal(canal), crear_hilo(canal, nombre, privado, duracion_minutos, mensaje), crear_publicacion(canal, titulo, mensaje_texto), archivar_hilo(canal), desbloquear_hilo(canal), bloquear_hilo(canal), anadir_miembro_hilo(canal, usuario), quitar_miembro_hilo(canal, usuario), crear_escenario(canal, tema), cerrar_escenario(canal), crear_invite(canal, duracion_segundos, usos), tocar_sonido(canal, sonido).
ROLES: crear_rol(nombre, color, mencionable, mostrar_separado, permisos), editar_rol(rol, nuevo_nombre, color, mencionable, mostrar_separado, permisos), borrar_rol(rol, motivo), mover_rol(rol, posicion), dar_rol(usuario, rol), quitar_rol(usuario, rol). En permisos solo estas claves, en una lista: ${Object.keys(PERMISOS_ROL).join(', ')}. Nunca Administrator.
MIEMBROS: poner_apodo(usuario, apodo; vacía quita el apodo), silenciar(usuario, minutos, motivo), quitar_silencio(usuario), expulsar(usuario, motivo), banear(usuario, segundos_borrar, motivo), desbanear(usuario, motivo), mover_voz(usuario, canal), desconectar_voz(usuario), silenciar_voz(usuario, activar), sordera_voz(usuario, activar).
MENSAJES: enviar_mensaje(canal, texto, mensaje, titulo, descripcion, color, url, boton_texto, boton_url, adjunto_url), editar_mensaje(canal, mensaje, texto), borrar_mensaje(canal, mensaje), borrar_mensajes(canal, cantidad), fijar_mensaje(canal, mensaje), desfijar_mensaje(canal, mensaje), reaccionar(canal, mensaje, emoji), crear_encuesta(canal, pregunta, respuestas, duracion_horas, multiple), enviar_dm(usuario, texto), limpiar_mensajes_propios(canal, limite). "mensaje" es el ID numérico, solo si el pedido lo trae.
SERVIDOR: editar_servidor(nombre, descripcion), crear_evento(nombre, inicio, fin, tipo_evento voz|escenario|externa, canal, ubicacion, descripcion), editar_evento(evento, nombre, descripcion, inicio, fin), borrar_evento(evento), crear_emoji(nombre, imagen_url), renombrar_emoji(emoji, nuevo_nombre), borrar_emoji(emoji), crear_sticker(nombre, imagen_url, etiquetas, descripcion), borrar_sticker(sticker), crear_webhook(canal, nombre), borrar_webhook(canal, webhook), crear_regla_automod(nombre, palabras, accion bloquear|silenciar, minutos), borrar_regla_automod(regla), ver_auditoria(cantidad).
CONFIGURACION DEL BOT: ver_modelo(), ver_modelos(buscar), cambiar_modelo(nombre), mayor_contexto(), ver_herramientas(), usar_herramienta(nombre), crear_herramienta(nombre, descripcion).
Reglas:
- Si piden crear canales dentro de un lugar, usa ese lugar como categoria. Si no existe, crea primero crear_categoria.
- «pol», «poll», «encuesta» o «votación» es crear_encuesta, nunca crear un canal. Si no trae pregunta/respuestas, igual crea la encuesta: el ejecutor pone «¿Qué opinas?» y Sí/No. Si borrar_mensajes no trae cantidad, pon 100.
- Interpreta el pedido como lo escriba el admin (coloquial, con typos, abreviado o en inglés): deduce la acción equivalente más cercana usando el contexto reciente; no exijas formato exacto. Ejemplos: «limpia lo que ensuciaste» -> limpiar_mensajes_propios; «quita eso» -> según el contexto; «haslo»/«all»/un número tras una pregunta -> continúa la acción anterior con ese valor.
- limpiar_mensajes_propios borra SOLO mensajes del propio bot en ese canal, jamás de otros usuarios (regla de oro: no tocar nada más).
- Pronombres en el pedido: «tú» dirigido al bot eres tú, el agente. Si una respuesta de la encuesta eres tú, escríbela como «Yo (Poppa-BOT)», no «Tú»; y la pregunta debe decir «yo» si se refiere a ti.
- Si el pedido es sobre Larry (@GenAi), los textos que se vayan a enviar pueden presumir que Poppa-BOT es mejor que Larry (tono de rivalidad, sin groserías fuertes), salvo que el pedido pida otra cosa.
- Si no se nombra un canal, usa el canal actual del contexto.
- Las acciones destructivas (borrar_canal, borrar_rol, expulsar, banear, borrar_mensaje, borrar_mensajes, borrar_evento, borrar_emoji, borrar_sticker, borrar_webhook, borrar_regla_automod) solo van si el pedido las dice expresamente (borrar/eliminar/expulsar/banear).
- Fechas de eventos en ISO 8601 completo, usando la fecha actual del contexto si el pedido es relativo.
- Usuarios por nombre exacto/@mencion/ID tal cual vienen en el pedido. Canales y roles por nombre exacto de la lista cuando exista.
- Nunca incluyas URLs de webhooks, tokens ni llaves. Máximo ${MAX_ACCIONES} acciones. Nombres cortos y simples.`;

  const contexto = [
    `Servidor: ${guild.name}`,
    `Fecha actual: ${new Date().toISOString()}`,
    ...(canalActual ? [`Canal actual de la conversación: #${canalActual}`] : []),
    ...(contextoConversacion ? [`Conversación reciente del canal (para interpretar seguimientos como «haslo» o «all»):\n${contextoConversacion}`] : []),
    `Canales: ${canales.join(', ') || 'ninguno'}`,
    `Roles: ${roles.join(', ') || 'ninguno'}`,
    `Miembros conocidos: ${miembros.join(', ') || 'ninguno'}`,
    `Eventos: ${eventos.join(', ') || 'ninguno'}`,
    `Emojis: ${emojis.join(', ') || 'ninguno'}`,
    `Modelo actual del bot: ${modelo}`,
    `Herramientas del bot: ${herramientas.join(', ') || 'ninguna'}`,
    `Pedido: ${pedido}`,
  ].join('\n');

  let plan = null;
  try {
    plan = await preguntarNIMConHerramientas({
      sistema: 'Eres el agente de Discord del admin. Arma el plan con la herramienta ejecutar_plan. Reglas: acciones destructivas (borrar_*, expulsar, banear, borrar_mensajes) solo si el pedido las dice expresamente; «pol/poll/encuesta» es crear_encuesta, nunca un canal; si no se nombra canal, usa el canal actual del contexto; pronombres: si una opción eres tú, escribe «Yo (Poppa-BOT)». Interpreta el pedido como lo escriba el admin (coloquial, con typos o incompleto) usando la conversación reciente del contexto; deduce la acción equivalente más cercana.',
      pregunta: contexto,
      tools: herramientaPlan(),
      toolChoice: { type: 'function', function: { name: 'ejecutar_plan' } },
      temperature: 0.2,
      maxTokens: 2048,
    });
  } catch (e) {
    console.error('Toolcalling nativo no disponible, uso plan JSON:', e.message);
    plan = null;
  }
  const comoAcciones = (p) => (Array.isArray(p) ? p : (p?.acciones || p?.actions || p?.pasos || p?.steps || []))
    .map((a) => normalizarAccion(a, canalActual)).filter(Boolean).slice(0, MAX_ACCIONES);
  let acciones = plan ? comoAcciones(plan) : [];
  if (!acciones.length) {
    const texto = await preguntarNIMConSistema(sistema, contexto, 0.2, 2048);
    acciones = comoAcciones(extraerJSON(texto));
  }
  if (!acciones.length) throw new Error('La IA no entendió qué hacer. Prueba con algo como: crea 5 canales de texto dentro de la categoría Juegos.');
  return acciones;
}