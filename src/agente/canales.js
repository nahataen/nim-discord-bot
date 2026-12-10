import { ChannelType, PermissionsBitField } from 'discord.js';
import { buscarCanalAsync, buscarMiembro, buscarPorNombre, limpiarNombreCanal, objetivoPermiso } from './buscar.js';
import { exigirPermisoBot } from '../permisos/permisos.js';

const F = PermissionsBitField.Flags;
const MOTIVO = 'Pedido por el admin';

// Tipos que maneja este dominio (los junta plan.js).
export const TIPOS = [
  'crear_categoria', 'crear_canal', 'renombrar_canal', 'mover_canal', 'editar_canal', 'borrar_canal',
  'permiso_canal', 'quitar_permiso_canal', 'sincronizar_canal', 'crear_hilo', 'crear_publicacion',
  'archivar_hilo', 'desbloquear_hilo', 'bloquear_hilo', 'anadir_miembro_hilo', 'quitar_miembro_hilo',
  'crear_escenario', 'cerrar_escenario', 'crear_invite', 'tocar_sonido',
];

const TIPOS_CANAL = {
  texto: ChannelType.GuildText,
  voz: ChannelType.GuildVoice,
  anuncios: ChannelType.GuildAnnouncement,
  foro: ChannelType.GuildForum,
  media: ChannelType.GuildMedia,
  escenario: ChannelType.GuildStageVoice,
};

async function canalOError(guild, texto) {
  const canal = await buscarCanalAsync(guild, texto);
  if (!canal) throw new Error(`No encontré el canal ${texto}.`);
  return canal;
}

function padreCategoria(guild, nombre) {
  return buscarPorNombre(
    [...guild.channels.cache.values()].filter((c) => c.type === ChannelType.GuildCategory),
    nombre,
  );
}

function duracionHilo(valor) {
  const permitidas = [60, 1440, 4320, 10080];
  const n = Number(valor);
  return permitidas.includes(n) ? n : 1440;
}

export async function ejecutarCanales(guild, a) {
  if (!TIPOS.includes(a.tipo)) return null;

  if (a.tipo === 'crear_categoria') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await guild.channels.create({ name: String(a.nombre).slice(0, 90), type: ChannelType.GuildCategory, reason: MOTIVO });
    return `Categoría creada: ${c.name}`;
  }

  if (a.tipo === 'crear_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const nombre = limpiarNombreCanal(a.nombre);
    if (!nombre) throw new Error('Nombre de canal vacío.');
    let padre = a.categoria ? padreCategoria(guild, a.categoria) : null;
    if (a.categoria && !padre) {
      padre = await guild.channels.create({ name: String(a.categoria).slice(0, 90), type: ChannelType.GuildCategory, reason: MOTIVO });
    }
    const c = await guild.channels.create({
      name: nombre,
      type: TIPOS_CANAL[String(a.tipo_canal || 'texto').toLowerCase()] || ChannelType.GuildText,
      parent: padre ? padre.id : null,
      reason: MOTIVO,
    });
    return `Canal creado: ${c.name}${padre ? ` dentro de ${padre.name}` : ''}`;
  }

  if (a.tipo === 'renombrar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const nuevo = c.isThread?.() ? String(a.nuevo_nombre || '').slice(0, 100) : limpiarNombreCanal(a.nuevo_nombre);
    if (!nuevo) throw new Error('El nuevo nombre quedó vacío.');
    await c.setName(nuevo);
    const enCache = guild.channels.cache.get?.(c.id);
    if (enCache) enCache.name = nuevo;
    return `Canal renombrado a ${nuevo}.`;
  }

  if (a.tipo === 'mover_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    if (!a.categoria) {
      await c.setParent(null);
      return `Canal ${c.name} sacado de su categoría.`;
    }
    const categoria = padreCategoria(guild, a.categoria);
    if (!categoria) throw new Error(`No encontré la categoría ${a.categoria}.`);
    await c.setParent(categoria.id);
    return `Canal ${c.name} movido a ${categoria.name}.`;
  }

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
    if (!cambios.length) throw new Error('No dijiste qué cambiar del canal (tema, nsfw, intervalo_segundos, limite_usuarios o kbps).');
    return `Canal ${c.name} actualizado: ${cambios.join(', ')}.`;
  }

  if (a.tipo === 'borrar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const nombre = c.name;
    await c.delete(a.motivo || MOTIVO);
    return `Canal borrado: ${nombre}.`;
  }

  if (a.tipo === 'permiso_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const objetivo = await objetivoPermiso(guild, a.objetivo);
    const overwrites = {};
    if (typeof a.ver === 'boolean') overwrites.ViewChannel = a.ver;
    if (typeof a.enviar === 'boolean') overwrites.SendMessages = a.enviar;
    if (typeof a.conectar === 'boolean') overwrites.Connect = a.conectar;
    if (typeof a.hablar === 'boolean') overwrites.Speak = a.hablar;
    if (!Object.keys(overwrites).length) throw new Error('No dijiste qué permiso cambiar (ver, enviar, conectar o hablar).');
    await c.permissionOverwrites.create(objetivo, overwrites, { reason: MOTIVO });
    return `Permisos de ${c.name} actualizados para ${objetivo.name || objetivo.displayName || a.objetivo}.`;
  }

  if (a.tipo === 'quitar_permiso_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const objetivo = await objetivoPermiso(guild, a.objetivo);
    await c.permissionOverwrites.delete(objetivo.id, MOTIVO);
    return `Permiso especial quitado en ${c.name} para ${objetivo.name || objetivo.displayName || a.objetivo}.`;
  }

  if (a.tipo === 'sincronizar_canal') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    if (typeof c.lockPermissions !== 'function') throw new Error(`El canal ${c.name} no se puede sincronizar con su categoría.`);
    await c.lockPermissions();
    return `Permisos de ${c.name} sincronizados con su categoría.`;
  }

  if (a.tipo === 'crear_hilo' || a.tipo === 'crear_publicacion') {
    const c = await canalOError(guild, a.canal);
    const nombre = String(a.titulo || a.nombre || '').trim().slice(0, 100);
    if (!nombre) throw new Error('El hilo/publicación necesita un título o nombre.');
    const esForo = c.type === ChannelType.GuildForum || c.type === ChannelType.GuildMedia;
    if (a.tipo === 'crear_publicacion' && !esForo) throw new Error(`El canal ${c.name} no es foro ni media.`);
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
      return `Publicación creada en ${c.name}: ${hilo.name}.`;
    }

    if (a.mensaje) {
      const padre = await c.messages.fetch(String(a.mensaje));
      const hilo = await padre.startThread({ name: nombre, autoArchiveDuration: duracionHilo(a.duracion_minutos), reason: MOTIVO });
      return `Hilo creado desde un mensaje en ${c.name}: ${hilo.name}.`;
    }
    if (!c.threads?.create) throw new Error(`El canal ${c.name} no permite crear hilos.`);
    const hilo = await c.threads.create({
      name: nombre,
      type: a.privado ? ChannelType.PrivateThread : ChannelType.PublicThread,
      autoArchiveDuration: duracionHilo(a.duracion_minutos),
      reason: MOTIVO,
    });
    return `Hilo creado en ${c.name}: ${hilo.name}.`;
  }

  if (a.tipo === 'archivar_hilo' || a.tipo === 'desbloquear_hilo' || a.tipo === 'bloquear_hilo') {
    exigirPermisoBot(guild, F.ManageThreads, 'Gestionar hilos');
    const c = await canalOError(guild, a.canal);
    if (a.tipo === 'archivar_hilo') { await c.setArchived(true, MOTIVO); return `Hilo archivado: ${c.name}.`; }
    if (a.tipo === 'bloquear_hilo') { await c.setLocked(true, MOTIVO); return `Hilo bloqueado: ${c.name}.`; }
    await c.setArchived(false, MOTIVO);
    return `Hilo desbloqueado: ${c.name}.`;
  }

  if (a.tipo === 'anadir_miembro_hilo' || a.tipo === 'quitar_miembro_hilo') {
    exigirPermisoBot(guild, F.ManageThreads, 'Gestionar hilos');
    const c = await canalOError(guild, a.canal);
    const miembro = await buscarMiembro(guild, a.usuario);
    if (!miembro) throw new Error(`No encontré a ${a.usuario} en este servidor.`);
    if (a.tipo === 'anadir_miembro_hilo') {
      await c.members.add(miembro.id);
      return `${miembro.displayName} añadido al hilo ${c.name}.`;
    }
    await c.members.remove(miembro.id);
    return `${miembro.displayName} quitado del hilo ${c.name}.`;
  }

  if (a.tipo === 'crear_escenario') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    const yaHay = [...(guild.stageInstances?.cache?.values() || [])].find((i) => i.channelId === c.id);
    if (yaHay) throw new Error(`Ya hay un escenario activo en ${c.name}.`);
    await guild.stageInstances.create(c, { topic: String(a.tema || c.name).slice(0, 1024), sendNotification: false, reason: MOTIVO });
    return `Escenario iniciado en ${c.name}.`;
  }

  if (a.tipo === 'cerrar_escenario') {
    exigirPermisoBot(guild, F.ManageChannels, 'Gestionar canales');
    const c = await canalOError(guild, a.canal);
    let instancia = [...(guild.stageInstances?.cache?.values() || [])].find((i) => i.channelId === c.id) || null;
    if (!instancia) {
      try { instancia = await guild.stageInstances.fetch(c); } catch { instancia = null; }
    }
    if (!instancia) throw new Error(`No hay escenario activo en ${c.name}.`);
    await guild.stageInstances.delete(c);
    return `Escenario cerrado en ${c.name}.`;
  }

  if (a.tipo === 'tocar_sonido') {
    exigirPermisoBot(guild, F.UseExternalSounds || F.Speak, 'Usar sonidos en voz');
    const c = await canalOError(guild, a.canal);
    if (typeof c.sendSoundboardSound !== 'function') throw new Error(`El canal ${'${c.name}'} no es de voz.`);
    const buscado = String(a.sonido || '').trim();
    let sonido = [...(guild.soundboardSounds?.cache?.values() || [])].find((s) => s.id === buscado || s.name.toLowerCase() === buscado.toLowerCase()) || null;
    if (!sonido && typeof guild.soundboardSounds?.fetch === 'function') {
      try { const todos = await guild.soundboardSounds.fetch(); sonido = [...todos.values()].find((s) => s.id === buscado || s.name.toLowerCase().includes(buscado.toLowerCase())) || null; } catch {}
    }
    if (!sonido) throw new Error(`No encontré el sonido ${'${a.sonido}'} en este servidor.`);
    await c.sendSoundboardSound(sonido);
    return `Sonido ${'${sonido.name}'} reproducido en ${'${c.name}'}.`;
  }

  if (a.tipo === 'crear_invite') {
    exigirPermisoBot(guild, F.CreateInstantInvite, 'Crear invitaciones');
    const c = await canalOError(guild, a.canal);
    if (typeof c.createInvite !== 'function') throw new Error(`No puedo crear invitación en ${c.name}.`);
    const invite = await c.createInvite({
      maxAge: Number(a.duracion_segundos) > 0 ? Number(a.duracion_segundos) : 86400,
      maxUses: Number(a.usos) > 0 ? Number(a.usos) : 0,
      unique: true,
      reason: MOTIVO,
    });
    return `Invitación creada para ${c.name}: ${invite.url}`;
  }

  return null;
}