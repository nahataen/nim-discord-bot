import { pedirPlan } from './plan.js';
import { ejecutarUna } from './ejecutar.js';

// Acciones cuyo resultado ya se ve en Discord (la propia encuesta, el
// mensaje enviado, la reacción…): si todo salió bien, no se deja un
// mensaje de confirmación debajo. Si algo falla o se mezcla con otras
// acciones, sí se reporta.
const SILENCIOSOS = new Set([
  'crear_encuesta', 'enviar_mensaje', 'enviar_dm', 'reaccionar',
  'fijar_mensaje', 'desfijar_mensaje', 'tocar_sonido', 'limpiar_mensajes_propios',
]);

// Punto de entrada del modo admin: pide el plan a la IA y lo ejecuta
// paso a paso. Cada acción corre sola: si una falla, las demás siguen.
export async function ejecutarAdminDetallado(pedido, guild, canalActual = '', contextoConversacion = '') {
  const acciones = await pedirPlan(pedido, guild, canalActual, contextoConversacion);
  const hechos = [];
  const fallos = [];
  for (const a of acciones) {
    try {
      hechos.push(await ejecutarUna(guild, a));
    } catch (e) {
      fallos.push(`${a.tipo} ${a.nombre || a.titulo || a.rol || a.canal || a.usuario || a.evento || a.emoji || ''}: ${e.message}`);
    }
  }
  let texto = `Hice ${hechos.length} de ${acciones.length}:`;
  if (hechos.length) texto += `\n${hechos.map((h) => `• ${h}`).join('\n')}`;
  if (fallos.length) texto += `\nNo pude hacer ${fallos.length}:\n${fallos.map((f) => `• ${f}`).join('\n')}`;
  const silencioso = fallos.length === 0 && hechos.length > 0
    && acciones.every((a) => SILENCIOSOS.has(a.tipo));
  return { texto: texto.slice(0, 1900), silencioso, acciones: acciones.map((a) => a.tipo) };
}

export async function ejecutarAdmin(pedido, guild, canalActual = '', contextoConversacion = '') {
  return (await ejecutarAdminDetallado(pedido, guild, canalActual, contextoConversacion)).texto;
}