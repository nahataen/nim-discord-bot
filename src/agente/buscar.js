// Helpers compartidos del agente para encontrar cosas del servidor por
// nombre o ID, sin importar en qué dominio se usen.

// Limpia un nombre para canal de texto/voz (minúsculas, guiones).
export function limpiarNombreCanal(nombre) {
  return String(nombre || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 90);
}

// Busca exacto primero, luego por coincidencia parcial.
export function buscarPorNombre(lista, nombre) {
  const n = String(nombre || '').toLowerCase().trim();
  if (!n) return null;
  return lista.find((x) => x.name.toLowerCase() === n) || lista.find((x) => x.name.toLowerCase().includes(n)) || null;
}

function idLimpio(texto) {
  const t = String(texto || '').trim().replace(/[<@!#>]/g, '');
  return /^\d{10,}$/.test(t) ? t : null;
}

export function buscarCanal(guild, texto) {
  const id = idLimpio(texto);
  if (id) {
    const porId = guild.channels.cache.get?.(id);
    if (porId) return porId;
  }
  const limpio = String(texto || '').trim().replace(/^#+/, '').trim();
  return buscarPorNombre([...guild.channels.cache.values()], limpio);
}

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

export function buscarRol(guild, texto) {
  const t = String(texto || '').trim();
  if (!t || ['@everyone', 'everyone', 'todos'].includes(t.toLowerCase())) return guild.roles.everyone || null;
  const id = idLimpio(t);
  if (id) {
    const porId = guild.roles.cache.get?.(id);
    if (porId) return porId;
  }
  return buscarPorNombre([...guild.roles.cache.values()], t);
}

export async function buscarMiembro(guild, texto) {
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

// ID de usuario desde un texto: tal cual si ya es un ID, o vía el miembro.
export async function resolverIdUsuario(guild, texto) {
  const id = idLimpio(texto);
  if (id) return id;
  const miembro = await buscarMiembro(guild, texto);
  return miembro?.id || null;
}

// Objetivo de un permiso de canal: un rol o un usuario.
export async function objetivoPermiso(guild, texto) {
  const rol = buscarRol(guild, texto);
  if (rol) return rol;
  const miembro = await buscarMiembro(guild, texto);
  if (miembro) return miembro;
  throw new Error(`No encontré a ${texto} como rol ni como usuario.`);
}

// Canal + mensaje por nombre/ID de canal e ID de mensaje.
export async function buscarMensaje(guild, canalTexto, idMensaje) {
  const canal = await buscarCanalAsync(guild, canalTexto);
  if (!canal) throw new Error(`No encontré el canal ${canalTexto}.`);
  if (!canal.messages?.fetch) throw new Error(`El canal ${canal.name} no permite leer mensajes.`);
  const id = String(idMensaje || '').trim();
  if (!/^\d{10,}$/.test(id)) throw new Error('Necesito el ID numérico del mensaje.');
  return { canal, mensaje: await canal.messages.fetch(id) };
}