import 'dotenv/config';
import { createServer } from 'node:http';
import { Client, GatewayIntentBits, REST, Routes } from 'discord.js';
import { atenderMencion } from './src/mencion/mencion.js';
import { config, revisarConfig } from './src/config/config.js';
import { asegurarMemoriaGeneral } from './src/contexto/contexto.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const faltan = revisarConfig();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
});

let botError = '';

async function limpiarComandosSlash() {
  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  if (config.guildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: [] });
  }
  await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
}

client.once('clientReady', async () => {
  try {
    await limpiarComandosSlash();
  } catch (e) {
    console.error('No pude quitar comandos / antiguos:', e.message);
  }
  console.log(`Agente listo como ${client.user.tag}. Modelo NIM: ${config.nimModel}`);
});

client.on('messageCreate', async (message) => {
  try {
    await atenderMencion(message, client);
  } catch (e) {
    console.error('Error al atender el mensaje:', e);
  }
});

client.on('error', (e) => {
  botError = e.message;
  console.error('Error de Discord:', e.message);
});

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      service: 'nim-discord-bot',
      botConnected: client.isReady(),
      missingEnv: faltan,
    }));
    return;
  }

  const botTag = client.isReady() ? client.user?.tag : null;
  const estado = botTag
    ? `Conectado como ${botTag}`
    : faltan.length
      ? `Esperando configuración (.env): faltan ${faltan.join(', ')}`
      : botError
        ? `Error de conexión: ${botError}`
        : 'Iniciando conexión con Discord...';

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NIM Discord Bot</title>
  <meta name="description" content="Agente de Discord conectado a NVIDIA NIM para gestión de canales por el owner.">
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 680px; margin: 48px auto; padding: 0 20px; line-height: 1.6; color: #1f2937; background: #f9fafb; }
    main { background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 24px; }
    h1 { margin-top: 0; font-size: 1.5rem; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    .box { background: #f3f4f6; padding: 12px 16px; border-radius: 6px; margin: 16px 0; }
  </style>
</head>
<body>
  <main>
    <h1>Agente de Discord + NVIDIA NIM</h1>
    <p>Agente en lenguaje natural para Discord. El owner verificado puede manipular canales; el resto de usuarios solo conversa.</p>
    <div class="box">
      <div><strong>Estado:</strong> ${escapeHtml(estado)}</div>
      <div><strong>Modelo NIM:</strong> <code>${escapeHtml(config.nimModel)}</code></div>
    </div>
  </main>
</body>
</html>`);
});

asegurarMemoriaGeneral().catch((e) => console.error('Memoria general:', e.message));

server.listen(PORT, HOST, () => {
  console.log(`Servidor HTTP escuchando en http://${HOST}:${PORT}`);
});

if (faltan.length) {
  console.warn('Bot de Discord en espera. Faltan:', faltan.join(', '));
} else {
  client.login(config.discordToken).catch((e) => {
    botError = e.message;
    console.error('No se pudo conectar a Discord:', e.message);
  });
}