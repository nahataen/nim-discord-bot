// Catálogo de componentes de Discord: el inventario vivo del servidor. Aquí
// se encuentran y se entregan canales, categorías, roles, personas y mensajes
// por nombre o número largo (ID), consultando en ese momento lo que Discord
// tiene guardado — no es una wiki de textos, trae la pieza real. Nadie crea,
// borra ni envía nada desde aquí: los demás archivos piden algo, el catálogo
// lo busca y lo entrega.

import { ChannelType } from 'discord.js';

// Prepara el nombre de un canal antes de guardarlo, como lavar y pelar un
// ingrediente antes de meterlo al catálogo: lo paso a minúsculas, quito
// espacios y símbolos raros (los espacios se vuelven guiones) y lo recorto a
// 90 caracteres. Ej.: "Mi Canal!" -> "mi-canal". Devuelve "" si no queda nada
// usable. Solo aplica a canales de texto/voz; las categorías y los hilos
// conservan espacios y mayúsculas.
export function limpiarNombreCanal(nombre) {
  return String(nombre || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 90);
}

// Busca en un estante de cosas con nombre (uso interno del catálogo):
// primero coincide el nombre completo y, si no, acepta una coincidencia
// parcial, como pedir "salsa" y encontrar "salsa de tomate". No distingue
// mayúsculas. Si el nombre viene vacío o nada coincide, devuelve null;
// quien llama decide qué hacer con ese vacío.
function buscarPorNombre(lista, nombre) {
  const n = String(nombre || '').toLowerCase().trim();
  if (!n) return null;
  return lista.find((x) => x.name.toLowerCase() === n) || lista.find((x) => x.name.toLowerCase().includes(n)) || null;
}

// Revisa si un texto traído por el cliente es en realidad el número largo
// (ID) de algo del servidor, como el código de barras de un producto. Quita
// la envoltura típica de Discord (<#...>, <@...>) y los espacios; solo acepta
// números de 10 o más dígitos. Si no parece un número, devuelve null y el
// texto se trata como nombre, no como código.
function idLimpio(texto) {
  const t = String(texto || '').trim().replace(/[<@!#>]/g, '');
  return /^\d{10,}$/.test(t) ? t : null;
}

// Busca un canal solo en lo que Discord ya tiene a la mano en el servidor
// (los estantes visibles), sin salir a preguntar: si dan el número largo lo
// toma de ahí, y si dan un nombre lo busca con o sin el símbolo '#' inicial
// (como buscar "general" o "#general"). Devuelve el canal o null. La versión
// que sí sale a preguntar a Discord es buscarCanalAsync.
function buscarCanal(guild, texto) {
  const id = idLimpio(texto);
  if (id) {
    const porId = guild.channels.cache.get?.(id);
    if (porId) return porId;
  }
  const limpio = String(texto || '').trim().replace(/^#+/, '').trim();
  return buscarPorNombre([...guild.channels.cache.values()], limpio);
}

// Como buscarCanal, pero si el canal no está en los estantes visibles y dan
// su número largo, sale a preguntar directo a Discord y lo trae; si solo dan
// un nombre y no está en los estantes, no inventa y devuelve null. Es la
// puerta que usan los demás archivos para conseguir un canal entregado en
// mano.
export async function buscarCanalAsync(guild, texto) {
  const enCache = buscarCanal(guild, texto);
  if (enCache) return enCache;
  const id = idLimpio(texto);
  if (!id) return null;
  try {
    return await guild.channels.fetch(id);
  } catch {
    return null;
  }
}

// Hace el inventario completo de canales que Discord tiene a la mano en el
// servidor, como contar todo lo que hay en los estantes, pero deja fuera los
// chats privados (DM) porque esos no son cuartos del servidor. Si el servidor
// no está disponible, devuelve una lista vacía en vez de fallar. Lo usan
// 2-pedidos.js para listar canales y este mismo catálogo para buscar categorías.
export function canalesCache(guild) {
  return [...(guild.channels?.cache?.values() || [])].filter((c) => c.type !== ChannelType.DM);
}

// Pide un canal al catálogo y lo entrega en mano, o falla con aviso claro si
// no existe. Es la versión estricta de buscarCanalAsync: en vez de devolver
// null, obliga a quien llama a atender el error.
export async function canalOError(guild, texto) {
  const canal = await buscarCanalAsync(guild, texto);
  if (!canal) throw new Error(`No encontré el canal ${texto}.`);
  return canal;
}

// Busca una categoría (las carpetas que ordenan los canales) por nombre,
// recorriendo solo el pasillo de categorías del inventario, como buscar la
// caja etiquetada en ese pasillo. Devuelve la categoría o null si no está;
// decidir si se crea una nueva es trabajo de quien ejecuta los cambios, no del catálogo.
export function buscarCategoria(guild, nombre) {
  return buscarPorNombre(
    canalesCache(guild).filter((c) => c.type === ChannelType.GuildCategory),
    nombre,
  );
}

// Busca un rol (un grupo con nombre, como "mods") en los estantes del
// servidor, por número largo o por nombre. Si piden "todos", "@everyone" o
// no dicen nada, entrega el rol de todo el mundo, el comodín del servidor.
// Devuelve el rol o null. Es uso interno: quien pide permisos usa
// objetivoPermiso, que primero intenta como rol.
function buscarRol(guild, texto) {
  const t = String(texto || '').trim();
  if (!t || ['@everyone', 'everyone', 'todos'].includes(t.toLowerCase())) return guild.roles.everyone || null;
  const id = idLimpio(t);
  if (id) {
    const porId = guild.roles.cache.get?.(id);
    if (porId) return porId;
  }
  return buscarPorNombre([...guild.roles.cache.values()], t);
}

// Busca a una persona del servidor, como buscar al compañero que toca
// atender: si dan su número largo (con <@...> incluido) lo trae directo de
// Discord; si dan un nombre, busca primero coincidencia exacta y luego
// parcial contra su nombre de usuario y su apodo visible en el servidor, y
// si no aparece en los estantes, pregunta a Discord por el nombre. Devuelve
// la persona o null. Es uso interno de objetivoPermiso.
async function buscarMiembro(guild, texto) {
  const t = String(texto || '').trim().replace(/[<@!>]/g, '');
  const id = idLimpio(t);
  if (id) {
    try {
      return await guild.members.fetch(id);
    } catch {
      return null;
    }
  }
  if (!t) return null;
  const bajo = t.toLowerCase();
  const lista = [...guild.members.cache.values()];
  const exacto = lista.find((m) => m.user.username.toLowerCase() === bajo || m.displayName.toLowerCase() === bajo);
  if (exacto) return exacto;
  const parcial = lista.find(
    (m) => m.user.username.toLowerCase().includes(bajo) || m.displayName.toLowerCase().includes(bajo),
  );
  if (parcial) return parcial;
  if (typeof guild.members.search === 'function') {
    try {
      const r = await guild.members.search({ query: t, limit: 1 });
      return r.first?.() || null;
    } catch {
      return null;
    }
  }
  return null;
}

// Decide a quién se le da o quita un permiso en un canal: primero se busca
// como rol (un grupo) y, si no aparece, como persona, como
// cuando un pedido puede ir a nombre del grupo o de alguien concreto. Si no
// existe ni como rol ni como persona, falla con aviso claro en vez de
// adivinar.
export async function objetivoPermiso(guild, texto) {
  const rol = buscarRol(guild, texto);
  if (rol) return rol;
  const miembro = await buscarMiembro(guild, texto);
  if (miembro) return miembro;
  throw new Error(`No encontré a ${texto} como rol ni como usuario.`);
}

// Trae un mensaje concreto, como pedir la nota exacta que alguien dejó en un
// canal: primero consigue el canal (por nombre o número, y falla si no
// existe), luego exige el número largo del mensaje y lo lee de ese canal.
// Devuelve { canal, mensaje } para que quien llama fije o desfije la nota.
export async function buscarMensaje(guild, canalTexto, idMensaje) {
  const canal = await canalOError(guild, canalTexto);
  if (!canal.messages?.fetch) throw new Error(`El canal ${canal.name} no permite leer mensajes.`);
  const id = String(idMensaje || '').trim();
  if (!/^\d{10,}$/.test(id)) throw new Error('Necesito el ID numérico del mensaje.');
  return { canal, mensaje: await canal.messages.fetch(id) };
}
