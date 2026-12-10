import { ChannelType, PermissionsBitField } from 'discord.js';
import { buscarCategoria, canalOError, limpiarNombreCanal, objetivoPermiso } from './catalogo-discord.js';
import { exigirPermisoBot } from '../permisos/permisos.js';

// === PERMISOS: atajos para pedir permisos al bot al gestionar canales ===
const F = PermissionsBitField.Flags;
export const MOTIVO = 'Acción de canal solicitada por el owner';
// === ACCIONES: lista de acciones de canal que el bot sabe ejecutar ===
export const TIPOS_CANAL_ACCION = [
  'crear_categoria',
  'crear_canal',
  'renombrar_canal',
  'mover_canal',
  'editar_canal',
  'borrar_canal',
  'permiso_canal',
  'quitar_permiso_canal',
  'sincronizar_canal',
  'crear_hilo',
  'crear_publicacion',
  'archivar_hilo',
  'desbloquear_hilo',
  'bloquear_hilo',
  'crear_invite',
];

// === TIPOS DE CANAL: traduce nombres simples a tipos usados por Discord ===
const TIPOS_CANAL_DISCORD = {
  texto: ChannelType.GuildText,
  voz: ChannelType.GuildVoice,
  anuncios: ChannelType.GuildAnnouncement,
  foro: ChannelType.GuildForum,
  media: ChannelType.GuildMedia,
  escenario: ChannelType.GuildStageVoice,
};

// === ALIAS: acepta nombres en inglés o variantes y los unifica ===
const ALIAS_ACCION = {
  create_category: 'crear_categoria',
  crear_categorias: 'crear_categoria',
  create_channel: 'crear_canal',
  crear_canales: 'crear_canal',
  rename_channel: 'renombrar_canal',
  move_channel: 'mover_canal',
  edit_channel: 'editar_canal',
  delete_channel: 'borrar_canal',
  eliminar_canal: 'borrar_canal',
  channel_permissions: 'permiso_canal',
  set_channel_permissions: 'permiso_canal',
  remove_channel_permissions: 'quitar_permiso_canal',
  sync_channel: 'sincronizar_canal',
  create_thread: 'crear_hilo',
  create_post: 'crear_publicacion',
  archive_thread: 'archivar_hilo',
  unlock_thread: 'desbloquear_hilo',
  lock_thread: 'bloquear_hilo',
  create_invite: 'crear_invite',
};

// === NOMBRE DE TIPO: devuelve en español el tipo de un canal ===
export function nombreTipoCanal(type) {
  if (type === ChannelType.GuildCategory) return 'categoría';
  if (type === ChannelType.GuildVoice) return 'voz';
  if (type === ChannelType.GuildAnnouncement) return 'anuncios';
  if (type === ChannelType.GuildForum) return 'foro';
  if (type === ChannelType.GuildStageVoice) return 'escenario';
  if (type === ChannelType.GuildMedia) return 'media';
  return 'texto';
}

// === DURACIÓN DEL HILO: usa minutos permitidos o un día por defecto ===
function duracionHilo(valor) {
  const permitidas = [60, 1440, 4320, 10080];
  const n = Number(valor);
  return permitidas.includes(n) ? n : 1440;
}

// === NORMALIZAR: ordena nombres y datos recibidos de la IA ===
export function normalizarAccionCanal(a, canalActual = '') {
  if (!a || typeof a !== 'object') return null;
  const crudo = String(a.tipo || a.type || a.action || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const tipo = ALIAS_ACCION[crudo] || crudo;
  if (!TIPOS_CANAL_ACCION.includes(tipo)) return null;

  const out = { ...a, tipo };
  if (out.nombre === undefined) out.nombre = out.name ?? out.channel_name ?? out.category_name;
  if (out.nuevo_nombre === undefined) out.nuevo_nombre = out.new_name ?? out.nuevoNombre;
  if (out.canal === undefined) out.canal = out.channel ?? out.channel_id ?? out.canal_id;
  if (out.categoria === undefined) out.categoria = out.category ?? out.parent;
  if (out.tipo_canal === undefined) out.tipo_canal = out.channel_type ?? out.type_channel;
  if (out.objetivo === undefined) out.objetivo = out.target ?? out.role ?? out.user;
  if (out.titulo === undefined) out.titulo = out.title;
  if (out.mensaje_texto === undefined) out.mensaje_texto = out.text ?? out.content;
  if (out.motivo === undefined) out.motivo = out.reason;
  // === CANAL ACTUAL: si falta canal, usa el canal actual ===
  if (tipo !== 'crear_categoria' && tipo !== 'crear_canal' && !out.canal && canalActual) {
    out.canal = canalActual;
  }
  return out;
}

// === EJECUCIÓN: valida la acción y llama la herramienta de Discord correcta ===
export async function ejecutarAccionCanal(guild, a) {
  if (!guild) throw new Error('Esta acción requiere estar dentro de un servidor de Discord.');
  if (!TIPOS_CANAL_ACCION.includes(a?.tipo)) {
    throw new Error(`No tengo herramienta para la acción "${a?.tipo || 'desconocida'}".`);
  }

  // === CREAR CATEGORÍA: crea una categoría nueva con el nombre pedido ===
  if (a.tipo === 'crear_categoria') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const nombre = String(a.nombre || '').trim().slice(0, 90);
    if (!nombre) throw new Error('La categoría necesita un nombre.');
    const c = await guild.channels.create({ name: nombre, type: ChannelType.GuildCategory, reason: MOTIVO });
    return `Categoría creada: **${c.name}** (id: ${c.id})`;
  }

  // === CREAR CANAL: crea el canal y su categoría si falta ===
  if (a.tipo === 'crear_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const nombre = a.nombre ? limpiarNombreCanal(a.nombre) : '';
    if (!nombre) throw new Error('El canal necesita un nombre válido.');
    let padre = a.categoria ? buscarCategoria(guild, a.categoria) : null;
    if (a.categoria && !padre) {
      padre = await guild.channels.create({
        name: String(a.categoria).trim().slice(0, 90),
        type: ChannelType.GuildCategory,
        reason: MOTIVO,
      });
    }
    const c = await guild.channels.create({
      name: nombre,
      type: TIPOS_CANAL_DISCORD[String(a.tipo_canal || 'texto').toLowerCase()] || ChannelType.GuildText,
      parent: padre ? padre.id : null,
      reason: MOTIVO,
    });
    return `Canal creado: <#${c.id}> (${c.name})${padre ? ` dentro de **${padre.name}**` : ''}`;
  }

  // === RENOMBRAR: cambia el nombre del canal o hilo elegido ===
  if (a.tipo === 'renombrar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const nuevo = c.isThread?.() ? String(a.nuevo_nombre || '').trim().slice(0, 100) : limpiarNombreCanal(a.nuevo_nombre);
    if (!nuevo) throw new Error('El nuevo nombre del canal quedó vacío.');
    await c.setName(nuevo);
    const enCache = guild.channels.cache.get?.(c.id);
    if (enCache) enCache.name = nuevo;
    return `Canal renombrado a <#${c.id}> (${nuevo}).`;
  }

  // === MOVER: mueve el canal a otra categoría o lo saca ===
  if (a.tipo === 'mover_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    if (!a.categoria) {
      await c.setParent(null);
      return `Canal <#${c.id}> sacado de su categoría.`;
    }
    const categoria = buscarCategoria(guild, a.categoria);
    if (!categoria) throw new Error(`No encontré la categoría ${a.categoria}.`);
    await c.setParent(categoria.id);
    return `Canal <#${c.id}> movido a **${categoria.name}**.`;
  }

  // === EDITAR: aplica solo los cambios de canal indicados ===
  if (a.tipo === 'editar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const cambios = [];
    if (a.tema !== undefined && c.setTopic) { await c.setTopic(String(a.tema).slice(0, 1024) || null); cambios.push('tema'); }
    if (a.nsfw !== undefined && c.setNSFW) { await c.setNSFW(Boolean(a.nsfw)); cambios.push('nsfw'); }
    if (a.intervalo_segundos !== undefined && c.setRateLimitPerUser) { await c.setRateLimitPerUser(Number(a.intervalo_segundos)); cambios.push('modo lento'); }
    if (a.limite_usuarios !== undefined && c.setUserLimit) { await c.setUserLimit(Number(a.limite_usuarios)); cambios.push('límite de usuarios'); }
    if (a.kbps !== undefined && c.setBitrate) { await c.setBitrate(Number(a.kbps) * 1000); cambios.push('bitrate'); }
    if (a.posicion !== undefined && c.setPosition) { await c.setPosition(Number(a.posicion)); cambios.push('posición'); }
    if (!cambios.length) throw new Error('Indica qué cambiar del canal (tema, nsfw, intervalo_segundos, limite_usuarios, kbps o posicion).');
    return `Canal <#${c.id}> actualizado: ${cambios.join(', ')}.`;
  }

  // === BORRAR: borra el canal guardando su nombre para responder ===
  if (a.tipo === 'borrar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const nombre = c.name;
    await c.delete(a.motivo || MOTIVO);
    return `Canal borrado: #${nombre}.`;
  }

  // === PERMISOS DEL CANAL: pone permisos especiales a un rol o usuario ===
  if (a.tipo === 'permiso_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const objetivo = await objetivoPermiso(guild, a.objetivo);
    const overwrites = {};
    if (typeof a.ver === 'boolean') overwrites.ViewChannel = a.ver;
    if (typeof a.enviar === 'boolean') overwrites.SendMessages = a.enviar;
    if (typeof a.conectar === 'boolean') overwrites.Connect = a.conectar;
    if (typeof a.hablar === 'boolean') overwrites.Speak = a.hablar;
    if (!Object.keys(overwrites).length) throw new Error('Indica qué permiso cambiar (ver, enviar, conectar o hablar).');
    await c.permissionOverwrites.create(objetivo, overwrites, { reason: MOTIVO });
    return `Permisos de <#${c.id}> actualizados para **${objetivo.name || objetivo.displayName || a.objetivo}**.`;
  }

  // === QUITAR PERMISO: elimina los permisos especiales de ese objetivo ===
  if (a.tipo === 'quitar_permiso_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const objetivo = await objetivoPermiso(guild, a.objetivo);
    await c.permissionOverwrites.delete(objetivo.id, MOTIVO);
    return `Permiso especial quitado en <#${c.id}> para **${objetivo.name || objetivo.displayName || a.objetivo}**.`;
  }

  // === SINCRONIZAR: iguala los permisos del canal con su categoría ===
  if (a.tipo === 'sincronizar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    if (typeof c.lockPermissions !== 'function') throw new Error(`El canal #${c.name} no se puede sincronizar con su categoría.`);
    await c.lockPermissions();
    return `Permisos de <#${c.id}> sincronizados con su categoría.`;
  }

  // === HILOS Y PUBLICACIONES: crea hilos o publicaciones según el canal ===
  if (a.tipo === 'crear_hilo' || a.tipo === 'crear_publicacion') {
    const c = await canalOError(guild, a.canal);
    const nombre = String(a.titulo || a.nombre || '').trim().slice(0, 100);
    if (!nombre) throw new Error('El hilo o publicación necesita un título o nombre.');
    const esForo = c.type === ChannelType.GuildForum || c.type === ChannelType.GuildMedia;
    if (a.tipo === 'crear_publicacion' && !esForo) throw new Error(`El canal #${c.name} no es foro ni media.`);
    if (a.tipo === 'crear_hilo' && a.privado) exigirPermisoBot(guild, F.CreatePrivateThreads, 'Crear hilos privados');
    else exigirPermisoBot(guild, F.CreatePublicThreads, 'Crear hilos públicos');

    if (a.tipo === 'crear_publicacion' || esForo) {
      const creado = await c.createThread({
        name: nombre,
        message: { content: String(a.mensaje_texto || a.mensaje || a.descripcion || nombre).slice(0, 2000) },
        autoArchiveDuration: duracionHilo(a.duracion_minutos),
        reason: MOTIVO,
      });
      const hilo = creado.thread || creado;
      return `Publicación creada en <#${c.id}>: **${hilo.name}**.`;
    }

    if (a.mensaje) {
      const padre = await c.messages.fetch(String(a.mensaje));
      const hilo = await padre.startThread({ name: nombre, autoArchiveDuration: duracionHilo(a.duracion_minutos), reason: MOTIVO });
      return `Hilo creado en <#${c.id}>: **${hilo.name}**.`;
    }
    if (!c.threads?.create) throw new Error(`El canal #${c.name} no permite crear hilos.`);
    const hilo = await c.threads.create({
      name: nombre,
      type: a.privado ? ChannelType.PrivateThread : ChannelType.PublicThread,
      autoArchiveDuration: duracionHilo(a.duracion_minutos),
      reason: MOTIVO,
    });
    return `Hilo creado en <#${c.id}>: **${hilo.name}**.`;
  }

  // === ESTADO DEL HILO: archiva, bloquea o desbloquea el hilo pedido ===
  if (a.tipo === 'archivar_hilo' || a.tipo === 'desbloquear_hilo' || a.tipo === 'bloquear_hilo') {
    exigirPermisoBot(guild, F.ManageThreads, 'Gestionar hilos');
    const c = await canalOError(guild, a.canal);
    if (a.tipo === 'archivar_hilo') { await c.setArchived(true, MOTIVO); return `Hilo archivado: **${c.name}**.`; }
    if (a.tipo === 'bloquear_hilo') { await c.setLocked(true, MOTIVO); return `Hilo bloqueado: **${c.name}**.`; }
    await c.setArchived(false, MOTIVO);
    return `Hilo desbloqueado: **${c.name}**.`;
  }

  // === INVITACIÓN: crea un enlace para invitar gente al canal ===
  if (a.tipo === 'crear_invite') {
    exigirPermisoBot(guild, F.CreateInstantInvite, 'Crear invitaciones');
    const c = await canalOError(guild, a.canal);
    if (typeof c.createInvite !== 'function') throw new Error(`No puedo crear invitación en #${c.name}.`);
    const invite = await c.createInvite({
      maxAge: Number(a.duracion_segundos) > 0 ? Number(a.duracion_segundos) : 86400,
      maxUses: Number(a.usos) > 0 ? Number(a.usos) : 0,
      unique: true,
      reason: MOTIVO,
    });
    return `Invitación creada para <#${c.id}>: ${invite.url}`;
  }

  throw new Error(`No tengo herramienta para la acción "${a.tipo}".`);
}
