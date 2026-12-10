import { ChannelType, Collection } from 'discord.js';

export function guildFake() {
  const llamadas = { canales: [], papeles: [], envios: [], timeouts: [], dms: [], sonido: null, posicion: null };
  const canalGeneral = {
    id: '1111111111111111', name: 'general', type: ChannelType.GuildText, guild: null,
    send: async (t) => { llamadas.envios.push(t); },
    bulkDelete: async (msgs) => { if (typeof msgs === 'number') { llamadas.bulkCantidad = msgs; return { size: msgs }; } llamadas.bulkIds = [...msgs].map((m) => m.id); return { size: llamadas.bulkIds.length }; },
    sendSoundboardSound: async (s) => { llamadas.sonido = s.name; },
    setPosition: async (p) => { llamadas.posicion = p; },
    messages: {
      fetch: async () => new Collection([
        ['8002', { id: '8002', author: { id: '5555555555555555' }, delete: async () => {} }],
        ['8001', { id: '8001', author: { id: '5555555555555555' }, delete: async () => {} }],
        ['8003', { id: '8003', author: { id: '9999999999999999' }, delete: async () => {} }],
      ]),
    },
    permissionsFor: () => ({ has: () => true }),
  };
  const categoria = { id: '2222222222222222', name: 'Juegos', type: ChannelType.GuildCategory };
  const miembroAna = {
    id: '9999999999999999', displayName: 'Ana', user: { username: 'ana', send: async (t) => { llamadas.dms.push(t); } },
    roles: { add: async () => {}, remove: async () => {} },
    timeout: async (ms) => { llamadas.timeouts.push(ms); },
    voice: { setChannel: async () => {}, setMute: async () => {}, setDeaf: async () => {} },
  };
  canalGeneral.guild = { members: { me: { id: '5555555555555555' } } };
  const guild = {
    name: 'Test',
    members: {
      me: { id: '5555555555555555', permissions: { has: () => true } },
      cache: new Map([[miembroAna.id, miembroAna]]),
      fetch: async () => miembroAna,
      ban: async () => {},
    },
    channels: {
      cache: new Map([[canalGeneral.id, canalGeneral], [categoria.id, categoria]]),
      create: async (opts) => { llamadas.canales.push(opts); return { id: '7777777777777777', name: opts.name, ...opts }; },
      fetch: async (id) => canalGeneral.id === id ? canalGeneral : categoria,
    },
    roles: {
      cache: new Map([['4444444444444444', { id: '4444444444444444', name: 'Mod' }]]),
      everyone: { id: '1', name: '@everyone' },
      create: async (opts) => { llamadas.papeles.push(opts); return { id: '8888888888888888', name: opts.name, ...opts }; },
    },
    scheduledEvents: { cache: new Map(), create: async (opts) => { llamadas.evento = opts; return { name: opts.name }; } },
    emojis: { cache: new Map(), create: async (opts) => ({ name: opts.name }) },
    stickers: { cache: new Map(), create: async () => ({ name: 'x' }) },
    autoModerationRules: { cache: new Map(), create: async (opts) => { llamadas.regla = opts; return { name: opts.name }; } },
    bans: { remove: async () => {} },
    stageInstances: { cache: new Map(), create: async () => {}, fetch: async () => null, delete: async () => {} },
    soundboardSounds: { cache: new Map([['1', { id: '1', name: 'Redoble' }]]), fetch: async () => new Map() },
  };
  canalGeneral.guild.members.me = guild.members.me;
  return { guild, llamadas };
}

