import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField } from 'discord.js';
import { buscarCanalAsync, buscarMensaje, buscarMiembro } from './buscar.js';
import { exigirPermisoBot } from '../permisos/permisos.js';

const F = PermissionsBitField.Flags;
const MOTIVO = 'Pedido por el admin';

// Tipos que maneja este dominio (los junta plan.js).
export const TIPOS = [
  'enviar_mensaje', 'editar_mensaje', 'borrar_mensaje', 'borrar_mensajes',
  'fijar_mensaje', 'desfijar_mensaje', 'reaccionar', 'crear_encuesta', 'enviar_dm', 'limpiar_mensajes_propios',
];

function exigirEnCanal(canal, permiso, nombre) {
  const yo = canal.guild?.members?.me;
  const p = yo && canal.permissionsFor?.(yo);
  if (p && !p.has(permiso)) throw new Error(`No tengo el permiso ${nombre} en el canal ${canal.name}.`);
}

export async function ejecutarMensajes(guild, a) {
  if (!TIPOS.includes(a.tipo)) return null;

  if (a.tipo === 'enviar_mensaje') {
    const canal = await buscarCanalAsync(guild, a.canal);
    if (!canal) throw new Error(`No encontré el canal ${a.canal}.`);
    if (typeof canal.send !== 'function') throw new Error(`El canal ${canal.name} no permite enviar mensajes.`);
    exigirEnCanal(canal, F.SendMessages, 'Enviar mensajes');
    const texto = String(a.texto || '').slice(0, 2000);
    if (!texto && !a.titulo && !a.descripcion) throw new Error('El mensaje está vacío.');
    const opciones = { content: texto || undefined };
    if (a.titulo || a.descripcion || a.color || a.url) {
      if (a.url && !/^https:\/\//i.test(String(a.url))) throw new Error('La URL del embed debe ser https://.');
      const embed = new EmbedBuilder();
      if (a.titulo) embed.setTitle(String(a.titulo).slice(0, 256));
      if (a.descripcion) embed.setDescription(String(a.descripcion).slice(0, 4096));
      if (a.color) embed.setColor(String(a.color));
      if (a.url) embed.setURL(String(a.url));
      opciones.embeds = [embed];
    }
    if (a.boton_texto && a.boton_url) {
      if (!/^https:\/\//i.test(String(a.boton_url))) throw new Error('La URL del botón debe ser https://.');
      opciones.components = [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel(String(a.boton_texto).slice(0, 80)).setURL(String(a.boton_url)).setStyle(ButtonStyle.Link),
      )];
    }
    if (a.adjunto_url) {
      if (!/^https:\/\//i.test(String(a.adjunto_url))) throw new Error('El adjunto debe ser una URL https://.');
      opciones.files = [new AttachmentBuilder(String(a.adjunto_url))];
    }
    const payload = (opciones.embeds || opciones.components || opciones.files) ? opciones : texto;
    if (a.mensaje) {
      const padre = await canal.messages.fetch(String(a.mensaje));
      await padre.reply(payload);
      return `Respuesta enviada en ${canal.name}.`;
    }
    await canal.send(payload);
    return `Mensaje enviado en ${canal.name}.`;
  }

  if (a.tipo === 'crear_encuesta') {
    const canal = await buscarCanalAsync(guild, a.canal);
    if (!canal) throw new Error(`No encontré el canal ${a.canal}.`);
    if (typeof canal.send !== 'function') throw new Error(`El canal ${canal.name} no permite crear encuestas (no es de texto).`);
    exigirEnCanal(canal, F.SendMessages, 'Enviar mensajes');
    const pregunta = String(a.pregunta || a.titulo || a.texto || '¿Qué opinas?').trim().slice(0, 300) || '¿Qué opinas?';
    const crudas = Array.isArray(a.respuestas) ? a.respuestas : String(a.respuestas || '').split(/[,;|]/);
    const respuestas = [...new Set(crudas.map((r) => {
      const limpio = String(r).trim().slice(0, 55);
      return /^(tú|tu)$/i.test(limpio) ? 'Yo (Poppa-BOT)' : limpio;
    }).filter(Boolean))].slice(0, 10);
    const finales = respuestas.length >= 2 ? respuestas : ['Sí', 'No'];
    const horas = Number(a.duracion_horas);
    const duracion = Number.isFinite(horas) ? Math.min(Math.max(Math.round(horas), 1), 768) : 24;
    await canal.send({
      poll: {
        question: { text: pregunta },
        answers: finales.map((text) => ({ text })),
        duration: duracion,
        allowMultiselect: Boolean(a.multiple),
      },
    });
    return `Encuesta creada en ${canal.name}: ${pregunta} (${finales.length} opciones).`;
  }

  if (a.tipo === 'enviar_dm') {
    const miembro = await buscarMiembro(guild, a.usuario);
    if (!miembro) throw new Error(`No encontré a ${a.usuario} en este servidor.`);
    const texto = String(a.texto || '').slice(0, 2000);
    if (!texto) throw new Error('El DM está vacío.');
    await miembro.user.send(texto);
    return `DM enviado a ${miembro.displayName}.`;
  }
  if (a.tipo === 'limpiar_mensajes_propios') {
    const canal = await buscarCanalAsync(guild, a.canal);
    if (!canal) throw new Error(`No encontré el canal ${a.canal}.`);
    const yoId = guild.members?.me?.id;
    if (!yoId) throw new Error('No sé cuál es mi ID para filtrar solo mis mensajes.');
    const limite = Math.min(Math.max(Number(a.limite || a.cantidad) || 100, 1), 500);
    let borrados = 0;
    let antes = null;
    for (let tanda = 0; tanda < 20 && borrados < limite; tanda++) {
      const opts = { limit: 100 };
      if (antes) opts.before = antes;
      const recientes = await canal.messages.fetch(opts);
      if (!recientes?.size) break;
      const ids = [...recientes.keys()];
      antes = ids[ids.length - 1];
      // Regla de oro: solo mensajes del propio bot, jamás de otros.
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
    return `Mensajes míos borrados en ${canal.name}: ${borrados}.`;
  }
  if (a.tipo === 'borrar_mensajes') {
    exigirPermisoBot(guild, F.ManageMessages, 'Gestionar mensajes');
    const canal = await buscarCanalAsync(guild, a.canal);
    if (!canal || typeof canal.bulkDelete !== 'function') throw new Error(`No puedo borrar mensajes en ${a.canal}.`);
    const pedida = Number(a.cantidad);
    const cantidad = Number.isFinite(pedida) && pedida > 0 ? Math.min(Math.floor(pedida), 100) : 100;
    const borrados = await canal.bulkDelete(cantidad, true);
    const n = borrados?.size ?? cantidad;
    return `Borrados ${n} mensajes en ${canal.name}.`;
  }

  // El resto trabaja sobre un mensaje concreto (canal + ID).
  const { canal, mensaje } = await buscarMensaje(guild, a.canal, a.mensaje);

  if (a.tipo === 'editar_mensaje') {
    const texto = String(a.texto || '').slice(0, 2000);
    if (!texto) throw new Error('El mensaje está vacío.');
    await mensaje.edit(texto);
    return `Mensaje ${mensaje.id} editado en ${canal.name}.`;
  }

  if (a.tipo === 'borrar_mensaje') {
    exigirPermisoBot(guild, F.ManageMessages, 'Gestionar mensajes');
    await mensaje.delete(MOTIVO);
    return `Mensaje ${mensaje.id} borrado en ${canal.name}.`;
  }

  if (a.tipo === 'fijar_mensaje' || a.tipo === 'desfijar_mensaje') {
    exigirPermisoBot(guild, F.PinMessages || F.ManageMessages, 'Fijar mensajes');
    if (a.tipo === 'fijar_mensaje') {
      await mensaje.pin(a.motivo || MOTIVO);
      return `Mensaje fijado en ${canal.name}.`;
    }
    await mensaje.unpin(a.motivo || MOTIVO);
    return `Mensaje desfijado en ${canal.name}.`;
  }

  if (a.tipo === 'reaccionar') {
    exigirPermisoBot(guild, F.AddReactions, 'Añadir reacciones');
    const emoji = String(a.emoji || '').trim().slice(0, 32);
    if (!emoji) throw new Error('Falta el emoji para reaccionar.');
    await mensaje.react(emoji);
    return `Reacción ${emoji} puesta en ${canal.name}.`;
  }

  return null;
}