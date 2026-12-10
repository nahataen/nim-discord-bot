import { PermissionsBitField } from 'discord.js';
import { buscarCanalAsync, buscarMiembro, resolverIdUsuario } from './buscar.js';
import { exigirPermisoBot } from '../permisos/permisos.js';
import { config } from '../config/config.js';

const F = PermissionsBitField.Flags;
const MOTIVO = 'Pedido por el admin';

// Tipos que maneja este dominio (los junta plan.js).
export const TIPOS = [
  'poner_apodo', 'silenciar', 'quitar_silencio', 'expulsar', 'banear', 'desbanear',
  'mover_voz', 'desconectar_voz', 'silenciar_voz', 'sordera_voz',
];

// Moderación nunca contra el admin principal ni contra el propio bot.
function guardarObjetivo(guild, miembro) {
  if (miembro.id === config.ownerId) throw new Error('No puedo aplicar moderación al admin principal.');
  if (miembro.id === guild.members?.me?.id) throw new Error('No puedo aplicar moderación a mí mismo.');
}

async function miembroOError(guild, texto) {
  const miembro = await buscarMiembro(guild, texto);
  if (!miembro) throw new Error(`No encontré a ${texto} en este servidor.`);
  guardarObjetivo(guild, miembro);
  return miembro;
}

export async function ejecutarMiembros(guild, a) {
  if (!TIPOS.includes(a.tipo)) return null;

  if (a.tipo === 'poner_apodo') {
    exigirPermisoBot(guild, F.ManageNicknames, 'Gestionar apodos');
    const miembro = await miembroOError(guild, a.usuario);
    const apodo = String(a.apodo || '').slice(0, 32) || null;
    await miembro.setNickname(apodo, a.motivo || MOTIVO);
    return apodo ? `${miembro.displayName} ahora se llama ${apodo}.` : `Apodo quitado a ${miembro.displayName}.`;
  }

  if (a.tipo === 'silenciar' || a.tipo === 'quitar_silencio') {
    exigirPermisoBot(guild, F.ModerateMembers, 'Silenciar miembros (timeout)');
    const miembro = await miembroOError(guild, a.usuario);
    if (a.tipo === 'quitar_silencio') {
      await miembro.timeout(null, a.motivo || MOTIVO);
      return `Silencio quitado a ${miembro.displayName}.`;
    }
    const minutos = Number(a.minutos);
    if (!Number.isFinite(minutos) || minutos <= 0 || minutos > 40320) {
      throw new Error('El silencio debe ser entre 1 y 40320 minutos (28 días).');
    }
    await miembro.timeout(Math.round(minutos * 60000), a.motivo || MOTIVO);
    return `${miembro.displayName} silenciado por ${minutos} minutos.`;
  }

  if (a.tipo === 'expulsar') {
    exigirPermisoBot(guild, F.KickMembers, 'Expulsar miembros');
    const miembro = await miembroOError(guild, a.usuario);
    const nombre = miembro.displayName;
    await miembro.kick(a.motivo || MOTIVO);
    return `${nombre} expulsado del servidor.`;
  }

  if (a.tipo === 'banear' || a.tipo === 'desbanear') {
    exigirPermisoBot(guild, F.BanMembers, 'Banear miembros');
    const id = await resolverIdUsuario(guild, a.usuario);
    if (!id || id === config.ownerId) throw new Error(`No pude resolver a quién banear/desbanear: ${a.usuario}.`);
    if (a.tipo === 'desbanear') {
      await guild.bans.remove(id, a.motivo || MOTIVO);
      return `Usuario desbaneado: ${a.usuario}.`;
    }
    const segundos = Number(a.segundos_borrar);
    await guild.members.ban(id, {
      deleteMessageSeconds: Number.isFinite(segundos) ? Math.min(Math.max(segundos, 0), 604800) : 0,
      reason: a.motivo || MOTIVO,
    });
    return `Usuario baneado: ${a.usuario}.`;
  }

  if (a.tipo === 'mover_voz' || a.tipo === 'desconectar_voz') {
    exigirPermisoBot(guild, F.MoveMembers, 'Mover miembros de voz');
    const miembro = await miembroOError(guild, a.usuario);
    if (a.tipo === 'desconectar_voz') {
      await miembro.voice.setChannel(null);
      return `${miembro.displayName} desconectado de voz.`;
    }
    const canal = await buscarCanalAsync(guild, a.canal);
    if (!canal) throw new Error(`No encontré el canal de voz ${a.canal}.`);
    await miembro.voice.setChannel(canal);
    return `${miembro.displayName} movido a ${canal.name}.`;
  }

  if (a.tipo === 'silenciar_voz' || a.tipo === 'sordera_voz') {
    exigirPermisoBot(guild, a.tipo === 'silenciar_voz' ? F.MuteMembers : F.DeafenMembers, a.tipo === 'silenciar_voz' ? 'Silenciar en voz' : 'Ensordercer en voz');
    const miembro = await miembroOError(guild, a.usuario);
    const valor = a.activar === undefined ? true : Boolean(a.activar);
    if (a.tipo === 'silenciar_voz') {
      await miembro.voice.setMute(valor);
      return `${miembro.displayName} ${valor ? 'silenciado' : 'con voz activada'} en voz.`;
    }
    await miembro.voice.setDeaf(valor);
    return `${miembro.displayName} ${valor ? 'ensordecido' : 'con audición activada'} en voz.`;
  }

  return null;
}