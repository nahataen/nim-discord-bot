import { ChannelType, PermissionsBitField } from 'discord.js';
import {
  MOTIVO,
  TIPOS_CANAL_ACCION,
  nombreTipoCanal,
  normalizarAccionCanal,
  ejecutarAccionCanal,
} from './3-acciones.js';
import { buscarMensaje, canalOError, canalesCache } from './catalogo-discord.js';
import { exigirPermisoBot } from '../permisos/permisos.js';

const F = PermissionsBitField.Flags;

export const TIPOS_MENSAJE_CANAL = [
  'enviar',
  'borrar_varios',
  'limpiar_propios',
  'fijar',
  'desfijar',
];

async function ejecutarInspeccion(guild, args = {}, canalActual = '') {
  if (!guild) throw new Error('No hay servidor disponible para inspeccionar.');
  const que = String(args.que || 'canales').toLowerCase();
  const limite = Math.min(Math.max(Number(args.limite) || 25, 1), 50);

  if (que === 'mensajes') {
    const canal = await canalOError(guild, args.canal || canalActual);
    if (!canal.messages?.fetch) throw new Error(`El canal #${canal.name} no permite leer mensajes.`);
    const msgs = await canal.messages.fetch({ limit: Math.min(limite, 20) });
    const lineas = [...msgs.values()]
      .reverse()
      .map((m) => `• [id:${m.id}] ${m.author?.username || '?'}: ${String(m.content || '').replace(/\s+/g, ' ').slice(0, 160)}`);
    return lineas.length ? `Mensajes recientes en #${canal.name}:\n${lineas.join('\n')}` : `No hay mensajes recientes en #${canal.name}.`;
  }

  const canales = canalesCache(guild);
  if (que === 'resumen') {
    const categorias = canales.filter((c) => c.type === ChannelType.GuildCategory).length;
    return `Servidor: **${guild.name}** | Total canales/hilos: ${canales.length} | Categorías: ${categorias}`;
  }

  const lista = canales
    .slice(0, limite)
    .map((c) => `• #${c.name} (${nombreTipoCanal(c.type)}, id:${c.id}${c.parent?.name ? `, cat:${c.parent.name}` : ''})`);
  return lista.length ? `Canales (${lista.length}):\n${lista.join('\n')}` : 'No hay canales en caché.';
}

async function ejecutarMensajesCanal(guild, args = {}, canalActual = '') {
  if (!guild) throw new Error('Esta acción requiere estar dentro de un servidor de Discord.');
  const accion = String(args.accion || '').trim().toLowerCase();
  const destino = args.canal || canalActual;

  if (accion === 'enviar') {
    const canal = await canalOError(guild, destino);
    if (typeof canal.send !== 'function') throw new Error(`El canal #${canal.name} no permite enviar mensajes.`);
    const yo = canal.guild?.members?.me;
    const perm = yo && canal.permissionsFor?.(yo);
    if (perm && !perm.has(F.SendMessages)) throw new Error(`No tengo permiso Enviar mensajes en #${canal.name}.`);
    const texto = String(args.texto || '').trim().slice(0, 2000);
    if (!texto) throw new Error('El mensaje está vacío.');
    await canal.send(texto);
    return `Mensaje enviado en <#${canal.id}>.`;
  }

  if (accion === 'borrar_varios') {
    exigirPermisoBot(guild, F.ManageMessages, 'Gestionar mensajes');
    const canal = await canalOError(guild, destino);
    if (typeof canal.bulkDelete !== 'function') throw new Error(`No puedo borrar mensajes en #${canal.name}.`);
    const pedida = Number(args.cantidad);
    const cantidad = Number.isFinite(pedida) && pedida > 0 ? Math.min(Math.floor(pedida), 100) : 100;
    const borrados = await canal.bulkDelete(cantidad, true);
    return `Borrados ${borrados?.size ?? cantidad} mensajes en <#${canal.id}>.`;
  }

  if (accion === 'limpiar_propios') {
    const canal = await canalOError(guild, destino);
    const yoId = guild.members?.me?.id;
    if (!yoId) throw new Error('No pude identificar mi ID para limpiar mis mensajes.');
    const limite = Math.min(Math.max(Number(args.cantidad) || 100, 1), 300);
    let borrados = 0;
    let antes = null;
    for (let tanda = 0; tanda < 10 && borrados < limite; tanda++) {
      const opts = { limit: 100 };
      if (antes) opts.before = antes;
      const recientes = await canal.messages.fetch(opts);
      if (!recientes?.size) break;
      const ids = [...recientes.keys()];
      antes = ids[ids.length - 1];
      const propios = [...recientes.values()].filter((m) => m.author?.id === yoId);
      const objetivo = propios.slice(0, limite - borrados);
      const permisosYo = canal.permissionsFor?.(guild.members.me);
      if (objetivo.length > 1 && typeof canal.bulkDelete === 'function' && permisosYo?.has?.(F.ManageMessages)) {
        const r = await canal.bulkDelete(objetivo, false);
        borrados += r?.size ?? objetivo.length;
      } else {
        for (const m of objetivo) { await m.delete(); borrados++; }
      }
      if (recientes.size < 100) break;
    }
    return `Mensajes propios borrados en <#${canal.id}>: ${borrados}.`;
  }

  if (accion === 'fijar' || accion === 'desfijar') {
    exigirPermisoBot(guild, F.PinMessages || F.ManageMessages, 'Fijar mensajes');
    const { canal, mensaje } = await buscarMensaje(guild, destino, args.mensaje);
    if (accion === 'fijar') {
      await mensaje.pin(MOTIVO);
      return `Mensaje ${mensaje.id} fijado en <#${canal.id}>.`;
    }
    await mensaje.unpin(MOTIVO);
    return `Mensaje ${mensaje.id} desfijado en <#${canal.id}>.`;
  }

  throw new Error(`No tengo herramienta para la acción de mensajes "${accion}".`);
}

// Herramientas OpenAI compactas y exclusivas para manipular canales de Discord.
export const TOOLS_CANALES = [
  {
    type: 'function',
    function: {
      name: 'inspeccionar_canales',
      description: 'Lista canales/categorías/hilos del servidor o lee mensajes recientes de un canal.',
      parameters: {
        type: 'object',
        required: ['que'],
        additionalProperties: false,
        properties: {
          que: { type: 'string', enum: ['resumen', 'canales', 'mensajes'] },
          canal: { type: 'string', description: 'Nombre o ID del canal (para mensajes).' },
          limite: { type: 'integer', description: 'Cantidad máxima (1-50).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manipular_canal',
      description: 'Crea, renombra, mueve, edita, borra o configura permisos, hilos, publicaciones o invitaciones de canales de Discord.',
      parameters: {
        type: 'object',
        required: ['acciones'],
        additionalProperties: false,
        properties: {
          acciones: {
            type: 'array',
            minItems: 1,
            maxItems: 10,
            items: {
              type: 'object',
              required: ['tipo'],
              additionalProperties: true,
              properties: {
                tipo: { type: 'string', enum: TIPOS_CANAL_ACCION },
              },
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mensajes_canal',
      description: 'Envía, fija, desfija o borra mensajes dentro de un canal de Discord.',
      parameters: {
        type: 'object',
        required: ['accion'],
        additionalProperties: false,
        properties: {
          accion: { type: 'string', enum: TIPOS_MENSAJE_CANAL },
          canal: { type: 'string' },
          texto: { type: 'string' },
          cantidad: { type: 'integer' },
          mensaje: { type: 'string', description: 'ID del mensaje (para fijar/desfijar).' },
        },
      },
    },
  },
];

export function guiaHerramientasCanales() {
  return [
    'Herramientas disponibles (EXCLUSIVAS del owner, únicamente para canales de Discord):',
    '1. inspeccionar_canales(que: resumen|canales|mensajes, canal?, limite?)',
    '2. manipular_canal(acciones: [{ tipo, ... }]):',
    '   • crear_categoria(nombre)',
    '   • crear_canal(nombre, tipo_canal: texto|voz|anuncios|foro|media|escenario, categoria?)',
    '   • renombrar_canal(canal, nuevo_nombre)',
    '   • mover_canal(canal, categoria)',
    '   • editar_canal(canal, tema?, nsfw?, intervalo_segundos?, limite_usuarios?, kbps?, posicion?)',
    '   • borrar_canal(canal, motivo?)',
    '   • permiso_canal(canal, objetivo, ver?, enviar?, conectar?, hablar?)',
    '   • quitar_permiso_canal(canal, objetivo)',
    '   • sincronizar_canal(canal)',
    '   • crear_hilo(canal, nombre, privado?, duracion_minutos?, mensaje?)',
    '   • crear_publicacion(canal, titulo, mensaje_texto?)',
    '   • archivar_hilo(canal), desbloquear_hilo(canal), bloquear_hilo(canal)',
    '   • crear_invite(canal, duracion_segundos?, usos?)',
    '3. mensajes_canal(accion: enviar|borrar_varios|limpiar_propios|fijar|desfijar, canal?, texto?, cantidad?, mensaje?)',
  ].join('\n');
}

export async function ejecutarToolCanal({ nombre, argumentos, esOwner, guild, canalActual = '' } = {}) {
  if (!esOwner) {
    throw new Error('Acceso denegado: solo el owner verificado puede usar herramientas de Discord.');
  }
  const args = typeof argumentos === 'string' ? JSON.parse(argumentos || '{}') : (argumentos || {});

  if (nombre === 'inspeccionar_canales') {
    return ejecutarInspeccion(guild, args, canalActual);
  }
  if (nombre === 'mensajes_canal') {
    return ejecutarMensajesCanal(guild, args, canalActual);
  }
  if (nombre === 'manipular_canal') {
    const lista = Array.isArray(args.acciones) ? args.acciones : (args.tipo ? [args] : []);
    if (!lista.length) throw new Error('No recibí acciones de canal para ejecutar.');
    const resultados = [];
    for (const cruda of lista.slice(0, 10)) {
      const normalizada = normalizarAccionCanal(cruda, canalActual);
      if (!normalizada) {
        const pedida = cruda?.tipo || cruda?.type || cruda?.action || 'desconocida';
        resultados.push({ ok: false, tipo: pedida, error: `No tengo herramienta para la acción "${pedida}".` });
        continue;
      }
      try {
        const detalle = await ejecutarAccionCanal(guild, normalizada);
        resultados.push({ ok: true, tipo: normalizada.tipo, detalle });
      } catch (e) {
        resultados.push({ ok: false, tipo: normalizada.tipo, error: e.message });
      }
    }
    return JSON.stringify(resultados);
  }

  throw new Error(`No tengo la herramienta "${nombre}".`);
}
