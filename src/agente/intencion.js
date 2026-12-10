// Puerta de intención del modo admin: decide si un mensaje parece pedir
// una acción (y debe ir al plan) o es conversación (y va al chat).
// Es amplia a propósito —verbos en cualquier forma, pedidos con
// «quiero/necesito/puedes», seguimientos cortos con contexto reciente—
// porque la interpretación fina la hace el plan con el contexto del
// canal, no esta puerta. Aquí solo se evita gastar una llamada al plan
// en saludos y charla sin acción.

export const ES_ACCION = /\b(crea|crear|haz|hacer|cambia|cambiar|renombra|renombrar|mueve|mover|edita|editar|dale|dar|quita|quitar|pon|poner|agrega|agregar|anade|añade|abre|borra|borrar|elimina|eliminar|limpia|limpiar|delete|clean|remove|erase|expulsa|expulsar|banea|banear|desbanea|silencia|silenciar|apodo|fija|fijar|desfija|reacciona|envia|envía|responde|evento|emoji|sticker|webhook|regla|invita|invitacion|invitación|hilo|publicacion|publicación|escenario|sincroniza|permiso|permite|bloquea|bloquear|archiva|timeout|modelo|herramienta|contexto|configuracion|configuración|desaparece|oculta|esconde|arregla|convierte|transforma|revisa|checa|genera|arma|prepara|saca|mete|tira|haslo|hazlo|make|fix|send|post|moder)\w*\b/i;

export function pareceAccion(texto, contexto = '') {
  if (ES_ACCION.test(texto)) return true;
  const bajo = texto.toLowerCase();
  if (/(quiero|necesito|puedes|podes)/.test(bajo)) return true;
  const palabras = bajo.trim().split(/\s+/).filter(Boolean);
  if (palabras.length <= 4 && contexto) {
    const limpio = bajo.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/^(haslo|hazlo|hacelo|si|dale|va|all|todo|todos|eso|lo mismo|\d+)\b/.test(limpio)) return true;
  }
  return false;
}

// ¿Pide borrar solo los mensajes propios del bot en este canal?
export function detectarLimpiarPropios(texto) {
  const bajo = String(texto || '').toLowerCase();
  const verbo = /\b(elimina|borra|limpia|limpiar|quita|remueve|delete|clean|remove|erase)\b/.test(bajo);
  const alcance = /(tus (propios )?mensajes|mensajes tuyos|mensaje que acabas de mandar|(mensajes|mesagges?|messages?) (de|of|from) (este|this) (canal|channel))/.test(bajo);
  return verbo && alcance;
}

export function limiteLimpiarPropios(texto) {
  return /\b(todos|todas|all)\b/.test(String(texto || '').toLowerCase()) ? 500 : 100;
}