import 'dotenv/config';

// Lee la configuración del .env y dice qué falta, en palabras simples.
// No muestra ninguna llave, solo dice si está puesta o no.
// El único admin es esta cuenta, fijo en el código (no va en el .env).
// Un ID de Discord no es secreto; si cambia la cuenta, se cambia aquí.
export const ADMIN_ID = '1319272465092051035';

// Canal de pruebas (🚮・bot-testing): ahí el admin puede hablarle al
// bot sin etiquetarlo; solo cuentan sus mensajes (y los de sus hilos).
export const CANAL_SIN_ARROBA_ID = '1580482582217367622';

export const config = {
  discordToken: process.env.DISCORD_TOKEN || '',
  clientId: process.env.CLIENT_ID || '',
  guildId: process.env.GUILD_ID || '',
  ownerId: ADMIN_ID,
  canalSinArrobaId: CANAL_SIN_ARROBA_ID,
  nimKey: process.env.NVIDIA_API_KEY || '',
  nimModel: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
};

export function revisarConfig() {
  const faltan = [];
  if (!config.discordToken) faltan.push('DISCORD_TOKEN');
  if (!config.clientId) faltan.push('CLIENT_ID');
  if (!config.nimKey) faltan.push('NVIDIA_API_KEY');
  return faltan;
}
