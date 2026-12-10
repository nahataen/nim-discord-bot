import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import { atenderMencion } from './src/mencion/mencion.js';
import { config, revisarConfig } from './src/config/config.js';
import { quitarComandosSlash } from './src/limpieza/limpieza.js';
import { modeloActual } from './src/ia/modelos.js';

const faltan = revisarConfig();
if (faltan.length) {
  console.error('No puedo arrancar. Faltan en el .env:', faltan.join(', '));
  console.error('Copia .env.example como .env y llena los valores.');
  process.exit(1);
}

// Sin comandos /: la única entrada es el mensaje etiquetando al bot,
// en lenguaje natural (src/mencion/mencion.js). Ahí el admin usa las
// herramientas y los demás solo conversan.
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
});

client.once('clientReady', async () => {
  try {
    console.log(await quitarComandosSlash());
  } catch (e) {
    console.error('No pude quitar los comandos / antiguos:', e.message);
  }
  console.log(`Agente listo como ${client.user.tag}. Modelo NIM: ${await modeloActual()}`);
});

client.on('messageCreate', async (message) => {
  try {
    await atenderMencion(message, client);
  } catch (e) {
    console.error('Error al atender el mensaje:', e);
  }
});

client.login(config.discordToken);