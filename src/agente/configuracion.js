import { elegirModelo, listarModelosNIM, modeloActual } from '../ia/modelos.js';
import { buscarHerramienta, listarHerramientas } from '../herramientas/herramientas.js';
import { crearHerramienta } from '../herramientas/crear.js';
import { crearAyuda } from '../herramientas/ayuda.js';

// Tipos que maneja este dominio (los junta plan.js). Son las cosas del
// propio bot que antes se hacían con comandos / y ahora se piden en
// lenguaje natural, solo en modo admin.
export const TIPOS = [
  'ver_modelo', 'ver_modelos', 'cambiar_modelo', 'mayor_contexto',
  'ver_herramientas', 'usar_herramienta', 'crear_herramienta',
];

// Modelos de contexto grande (fichas oficiales de NVIDIA), en orden de
// preferencia: primero los de 1M (el máximo del catálogo) del menor al
// mayor tamaño, y de respaldo los de 262K. Solo se elige uno que esté
// en la lista real de la llave del dueño.
export const CANDIDATOS_MAYOR_CONTEXTO = [
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', contexto: '1M' },
  { id: 'thinkingmachines/inkling-2-mini', contexto: '1M' },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b', contexto: '1M' },
  { id: 'thinkingmachines/inkling-2-small', contexto: '1M' },
  { id: 'mistralai/mistral-large-4-1t-a52b', contexto: '262K' },
  { id: 'minimaxai/minimax-m3.1-flash', contexto: '262K' },
];

export function candidatoMayorContexto(ids) {
  const disponibles = new Set(ids || []);
  return CANDIDATOS_MAYOR_CONTEXTO.find((c) => disponibles.has(c.id)) || null;
}

export async function ejecutarConfiguracion(guild, a) {
  if (!TIPOS.includes(a.tipo)) return null;

  if (a.tipo === 'mayor_contexto') {
    const elegido = candidatoMayorContexto(await listarModelosNIM());
    if (!elegido) throw new Error('Ningún modelo de contexto grande de la lista conocida está en tu llave. Pide «lista los modelos» para ver los tuyos.');
    await elegirModelo(elegido.id);
    return `Ahora uso ${elegido.id} (contexto ${elegido.contexto}, el máximo disponible en tu llave).`;
  }

  if (a.tipo === 'ver_modelo') {
    return `Modelo actual: ${await modeloActual()}.`;
  }

  if (a.tipo === 'ver_modelos') {
    const buscar = String(a.buscar || '').toLowerCase();
    const lista = (await listarModelosNIM()).filter((m) => !buscar || m.toLowerCase().includes(buscar));
    if (!lista.length) return 'No salió ningún modelo con ese texto.';
    const muestra = lista.slice(0, 20);
    return `Modelos (${lista.length} en total, te muestro ${muestra.length}):\n${muestra.map((m) => `• ${m}`).join('\n')}\nPídeme uno con su nombre exacto.`;
  }

  if (a.tipo === 'cambiar_modelo') {
    const nombre = String(a.nombre || a.modelo || '').trim();
    const lista = await listarModelosNIM();
    if (!lista.includes(nombre)) throw new Error(`Ese modelo no salió en la lista de NVIDIA. Hay ${lista.length} disponibles; pide «lista los modelos» para verlos.`);
    await elegirModelo(nombre);
    return `Listo, ahora uso el modelo: ${nombre}.`;
  }

  if (a.tipo === 'ver_herramientas') {
    const lista = await listarHerramientas();
    if (!lista.length) return 'No tengo herramientas extra todavía. Pídeme crear una en lenguaje natural.';
    return `Mis herramientas:\n${lista.map((h) => `• ${h.nombre} — ${h.descripcion}`).join('\n')}`;
  }

  if (a.tipo === 'usar_herramienta') {
    const h = await buscarHerramienta(a.nombre || a.herramienta);
    if (!h) {
      const lista = await listarHerramientas();
      throw new Error(`No tengo esa herramienta. Tengo estas: ${lista.map((x) => x.nombre).join(', ') || 'ninguna'}.`);
    }
    return String(await h.ejecutar(crearAyuda(guild))).slice(0, 1900);
  }

  if (a.tipo === 'crear_herramienta') {
    const creado = await crearHerramienta(a.nombre, a.descripcion || a.texto || '');
    return `Herramienta creada: ${creado}. Pídela por su nombre y la uso.`;
  }

  return null;
}