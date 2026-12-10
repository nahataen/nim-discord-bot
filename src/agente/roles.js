import { PermissionsBitField } from 'discord.js';
import { buscarMiembro, buscarRol } from './buscar.js';
import { exigirPermisoBot } from '../permisos/permisos.js';

const F = PermissionsBitField.Flags;
const MOTIVO = 'Pedido por el admin';

// Tipos que maneja este dominio (los junta plan.js).
export const TIPOS = ['crear_rol', 'editar_rol', 'borrar_rol', 'mover_rol', 'dar_rol', 'quitar_rol'];

// Permisos que el agente puede dar a un rol. A propósito NO incluye
// Administrator: ningún rol creado por la IA escala privilegios.
export const PERMISOS_ROL = {
  ver_canales: F.ViewChannel,
  enviar_mensajes: F.SendMessages,
  leer_historial: F.ReadMessageHistory,
  gestionar_canales: F.ManageChannels,
  gestionar_roles: F.ManageRoles,
  gestionar_mensajes: F.ManageMessages,
  mencionar_todos: F.MentionEveryone,
  gestionar_hilos: F.ManageThreads,
  conectar: F.Connect,
  hablar: F.Speak,
};

function resolverPermisos(lista) {
  if (lista === undefined) return undefined;
  if (!Array.isArray(lista)) throw new Error('Los permisos del rol deben venir en una lista.');
  const bits = lista.map((k) => {
    const clave = String(k).trim().toLowerCase();
    if (clave === 'administrator' || clave === 'administrador') {
      throw new Error('No doy el permiso Administrator a través del agente.');
    }
    if (!(clave in PERMISOS_ROL)) throw new Error(`Permiso de rol no permitido: ${k}. Permitidos: ${Object.keys(PERMISOS_ROL).join(', ')}.`);
    return PERMISOS_ROL[clave];
  });
  return PermissionsBitField.resolve(bits);
}

function colorValido(color) {
  if (color === undefined || color === null || color === '') return undefined;
  if (!/^#?[0-9a-f]{6}$/i.test(String(color))) throw new Error(`Color no válido: ${color}. Usa formato #RRGGBB.`);
  return color;
}

export async function ejecutarRoles(guild, a) {
  if (!TIPOS.includes(a.tipo)) return null;
  exigirPermisoBot(guild, F.ManageRoles, 'Gestionar roles');

  if (a.tipo === 'crear_rol') {
    const r = await guild.roles.create({
      name: String(a.nombre || '').slice(0, 90),
      color: colorValido(a.color),
      mentionable: a.mencionable === undefined ? undefined : Boolean(a.mencionable),
      hoist: a.mostrar_separado === undefined ? undefined : Boolean(a.mostrar_separado),
      permissions: resolverPermisos(a.permisos),
      reason: MOTIVO,
    });
    return `Rol creado: ${r.name}`;
  }

  if (a.tipo === 'editar_rol') {
    const r = buscarRol(guild, a.rol);
    if (!r) throw new Error(`No encontré el rol ${a.rol}.`);
    const cambios = {};
    if (a.nuevo_nombre) cambios.name = String(a.nuevo_nombre).slice(0, 90);
    const color = colorValido(a.color);
    if (color) cambios.color = color;
    if (a.mencionable !== undefined) cambios.mentionable = Boolean(a.mencionable);
    if (a.mostrar_separado !== undefined) cambios.hoist = Boolean(a.mostrar_separado);
    const permisos = resolverPermisos(a.permisos);
    if (permisos !== undefined) cambios.permissions = permisos;
    if (!Object.keys(cambios).length) throw new Error('No dijiste qué cambiar del rol.');
    await r.edit({ ...cambios, reason: MOTIVO });
    const enCache = guild.roles.cache.get?.(r.id);
    if (enCache && cambios.name) enCache.name = cambios.name;
    return `Rol cambiado: ${cambios.name || r.name}`;
  }

  if (a.tipo === 'borrar_rol') {
    const r = buscarRol(guild, a.rol);
    if (!r || r.id === guild.roles.everyone?.id) throw new Error(`No encontré el rol ${a.rol} para borrar.`);
    const nombre = r.name;
    await r.delete(a.motivo || MOTIVO);
    return `Rol borrado: ${nombre}.`;
  }

  if (a.tipo === 'mover_rol') {
    const r = buscarRol(guild, a.rol);
    if (!r) throw new Error(`No encontré el rol ${a.rol}.`);
    const posicion = Number(a.posicion);
    if (!Number.isInteger(posicion) || posicion < 0) throw new Error('La posición del rol debe ser un número entero.');
    await r.setPosition(posicion, { reason: MOTIVO });
    return `Rol ${r.name} movido a la posición ${posicion}.`;
  }

  // dar_rol / quitar_rol
  const miembro = await buscarMiembro(guild, a.usuario);
  if (!miembro) throw new Error(`No encontré a ${a.usuario} en este servidor.`);
  const rol = buscarRol(guild, a.rol);
  if (!rol || rol.id === guild.roles.everyone?.id) throw new Error(`No encontré el rol ${a.rol}.`);
  if (a.tipo === 'dar_rol') {
    await miembro.roles.add(rol);
    return `Le di el rol ${rol.name} a ${miembro.displayName}.`;
  }
  await miembro.roles.remove(rol);
  return `Le quité el rol ${rol.name} a ${miembro.displayName}.`;
}