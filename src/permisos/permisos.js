import { PermissionsBitField } from 'discord.js';
import { config } from '../config/config.js';

// ¿Esta persona es el admin? Solo la cuenta fija de config/config.js (ADMIN_ID).
// Ningún rol da permisos de admin.
export function usuarioEsAdmin(userId) {
  if (!userId) return false;
  const id = String(userId).trim();
  if (id === config.ownerId) return true;
  return Boolean(process.env.OWNER_ID && Array.isArray(config.ownerIds) && config.ownerIds.includes(id));
}

export function puedeAdministrar(interaction) {
  return usuarioEsAdmin(interaction.user?.id);
}

// ¿El bot puede hacer esto en este servidor? Revisa sus permisos de Discord.
export function botPuede(interaction, permiso) {
  const yo = interaction.guild?.members?.me;
  if (!yo) return false;
  return yo.permissions.has(permiso);
}

// Igual que botPuede, pero para el agente: si falta el permiso, corta con
// un mensaje claro de qué permiso hay que activar en el rol del bot.
export function exigirPermisoBot(guild, permiso, nombre) {
  const yo = guild?.members?.me;
  if (!yo?.permissions.has(permiso)) {
    throw new Error('No tengo el permiso ' + nombre + ' en Discord. Actívalo en el rol del bot.');
  }
  return yo;
}

export { PermissionsBitField };
