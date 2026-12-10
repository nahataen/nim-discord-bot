import { ChannelType } from 'discord.js';
import { buscarMiembro, buscarPorNombre, buscarRol, limpiarNombreCanal } from '../agente/buscar.js';
import { ejecutarCanales } from '../agente/canales.js';
import { ejecutarRoles } from '../agente/roles.js';
import { ejecutarMiembros } from '../agente/miembros.js';
import { ejecutarMensajes } from '../agente/mensajes.js';
import { ejecutarServidor } from '../agente/servidor.js';

const TIPOS_CANAL = {
  texto: ChannelType.GuildText,
  voz: ChannelType.GuildVoice,
  anuncios: ChannelType.GuildAnnouncement,
  foro: ChannelType.GuildForum,
  media: ChannelType.GuildMedia,
  escenario: ChannelType.GuildStageVoice,
};

// Lo que una herramienta puede hacer. Se lo pasamos como "ayuda": cada
// método llama a los dominios del agente, que ya verifican el permiso
// del bot. Así la herramienta no toca el servidor directamente ni lee
// llaves. Solo se ejecuta en modo admin (quien la invoca ya pasó el
// filtro de permisos); los métodos de crear devuelven el objeto creado
// y el resto devuelve un texto con el resultado.
export function crearAyuda(guild) {
  return {
    // --- Canales y roles (devuelven el objeto creado) ---
    async crearCategoria(nombre) {
      return guild.channels.create({ name: String(nombre).slice(0, 90), type: ChannelType.GuildCategory });
    },
    async crearCanal(nombre, tipo = 'texto', categoria = null) {
      let padre = null;
      if (categoria) {
        const cat = typeof categoria === 'string'
          ? buscarPorNombre([...guild.channels.cache.values()].filter((c) => c.type === ChannelType.GuildCategory), categoria)
          : categoria;
        padre = cat || null;
      }
      return guild.channels.create({
        name: limpiarNombreCanal(nombre),
        type: TIPOS_CANAL[String(tipo).toLowerCase()] || ChannelType.GuildText,
        parent: padre ? padre.id : null,
      });
    },
    async crearRol(nombre, color = null) {
      return guild.roles.create({ name: String(nombre).slice(0, 90), color: color || undefined });
    },
    async darRol(usuarioNombre, rolNombre) {
      const miembro = await buscarMiembro(guild, usuarioNombre);
      if (!miembro) throw new Error(`No encontré a ${usuarioNombre}.`);
      const rol = buscarRol(guild, rolNombre);
      if (!rol) throw new Error(`No encontré el rol ${rolNombre}.`);
      await miembro.roles.add(rol);
      return rol;
    },

    // --- El resto devuelve texto con el resultado (vía dominios del agente) ---
    async quitarRol(usuarioNombre, rolNombre) {
      return ejecutarRoles(guild, { tipo: 'quitar_rol', usuario: usuarioNombre, rol: rolNombre });
    },
    async editarCanal(canal, cambios = {}) {
      return ejecutarCanales(guild, { tipo: 'editar_canal', canal, ...cambios });
    },
    async borrarCanal(canal) {
      return ejecutarCanales(guild, { tipo: 'borrar_canal', canal });
    },
    async permisoCanal(canal, objetivo, permisos = {}) {
      return ejecutarCanales(guild, { tipo: 'permiso_canal', canal, objetivo, ...permisos });
    },
    async crearHilo(canal, nombre, opciones = {}) {
      return ejecutarCanales(guild, { tipo: 'crear_hilo', canal, nombre, privado: Boolean(opciones.privado), duracion_minutos: opciones.duracion_minutos });
    },
    async crearPublicacion(canal, titulo, mensaje) {
      return ejecutarCanales(guild, { tipo: 'crear_publicacion', canal, titulo, mensaje_texto: mensaje });
    },
    async archivarHilo(canal) {
      return ejecutarCanales(guild, { tipo: 'archivar_hilo', canal });
    },
    async bloquearHilo(canal) {
      return ejecutarCanales(guild, { tipo: 'bloquear_hilo', canal });
    },
    async ponerApodo(usuario, apodo) {
      return ejecutarMiembros(guild, { tipo: 'poner_apodo', usuario, apodo });
    },
    async silenciar(usuario, minutos) {
      return ejecutarMiembros(guild, { tipo: 'silenciar', usuario, minutos });
    },
    async quitarSilencio(usuario) {
      return ejecutarMiembros(guild, { tipo: 'quitar_silencio', usuario });
    },
    async moverVoz(usuario, canal) {
      return ejecutarMiembros(guild, { tipo: 'mover_voz', usuario, canal });
    },
    async enviarMensaje(canal, texto, mensajeId = null) {
      return ejecutarMensajes(guild, { tipo: 'enviar_mensaje', canal, texto, mensaje: mensajeId });
    },
    async borrarMensaje(canal, mensajeId) {
      return ejecutarMensajes(guild, { tipo: 'borrar_mensaje', canal, mensaje: mensajeId });
    },
    async fijarMensaje(canal, mensajeId) {
      return ejecutarMensajes(guild, { tipo: 'fijar_mensaje', canal, mensaje: mensajeId });
    },
    async reaccionar(canal, mensajeId, emoji) {
      return ejecutarMensajes(guild, { tipo: 'reaccionar', canal, mensaje: mensajeId, emoji });
    },
    async crearEvento(nombre, inicio, fin, opciones = {}) {
      return ejecutarServidor(guild, { tipo: 'crear_evento', nombre, inicio, fin, ...opciones });
    },
    async crearEmoji(nombre, imagenUrl) {
      return ejecutarServidor(guild, { tipo: 'crear_emoji', nombre, imagen_url: imagenUrl });
    },
    async crearInvitacion(canal) {
      return ejecutarCanales(guild, { tipo: 'crear_invite', canal });
    },
    async verAuditoria(cantidad = 5) {
      return ejecutarServidor(guild, { tipo: 'ver_auditoria', cantidad });
    },
  };
}
