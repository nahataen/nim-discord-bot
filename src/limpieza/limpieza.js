import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { config, revisarConfig } from '../config/config.js';

// Este bot ya no usa comandos /: solo agente por lenguaje natural.
// Al arrancar borra de Discord cualquier comando / que hubiera quedado
// agonista registrado antes (de este bot), en el servidor fijo y global.
export async function quitarComandosSlash() {
  const faltan = revisarConfig().filter((x) => x !== 'NVIDIA_API_KEY');
  if (faltan.length) throw new Error('Faltan en el .env: ' + faltan.join(', '));
  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  if (config.guildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: [] });
  }
  await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
  return 'Comandos / eliminados de Discord (modo solo agente natural).';
}

// También se puede correr una sola vez a mano: node src/limpieza/limpieza.js
const esPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  quitarComandosSlash()
    .then((msg) => console.log(msg))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}