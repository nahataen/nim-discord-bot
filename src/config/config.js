// === ARRANQUE: carga los datos privados guardados en el archivo .env ===
import 'dotenv/config';

// === ADMINISTRADOR: cuenta que controla el bot si no se indica otro dueño ===
export const ADMIN_ID = '1319272465092051035';

// === SALA DE PRUEBAS: aquí el administrador habla con el bot sin etiquetarlo ===
export const CANAL_SIN_ARROBA_ID = '1580482582217367622';

// === DUEÑOS: toma la lista separada por comas y quita espacios sobrantes ===
const envOwners = String(process.env.OWNER_ID || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// === CONFIGURACIÓN: reúne los datos que el bot necesita para funcionar ===
export const config = {
  discordToken: process.env.DISCORD_TOKEN || '',
  clientId: process.env.CLIENT_ID || '',
  guildId: process.env.GUILD_ID || '',
  ownerId: envOwners[0] || ADMIN_ID,
  ownerIds: envOwners.length ? envOwners : [ADMIN_ID],
  canalSinArrobaId: CANAL_SIN_ARROBA_ID,
  nimKey: process.env.NVIDIA_API_KEY || '',
  nimModel: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
};

// === REVISIÓN: avisa cuáles datos indispensables faltan por llenar ===
export function revisarConfig() {
  const faltan = [];
  if (!config.discordToken) faltan.push('DISCORD_TOKEN');
  if (!config.clientId) faltan.push('CLIENT_ID');
  if (!config.nimKey) faltan.push('NVIDIA_API_KEY');
  return faltan;
}