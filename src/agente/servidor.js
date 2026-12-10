import {
  AutoModerationActionType,
  AutoModerationRuleEventType,
  AutoModerationRuleTriggerType,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  PermissionsBitField,
} from 'discord.js';
import { buscarCanalAsync, buscarPorNombre } from './buscar.js';
import { exigirPermisoBot } from '../permisos/permisos.js';

const F = PermissionsBitField.Flags;
const MOTIVO = 'Pedido por el admin';

// Tipos que maneja este dominio (los junta plan.js).
export const TIPOS = [
  'editar_servidor', 'crear_evento', 'editar_evento', 'borrar_evento',
  'crear_emoji', 'renombrar_emoji', 'borrar_emoji', 'crear_sticker', 'borrar_sticker',
  'crear_webhook', 'borrar_webhook', 'crear_regla_automod', 'borrar_regla_automod', 'ver_auditoria',
];

function fecha(valor, campo) {
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) throw new Error(`Fecha no válida en ${campo}. Usa formato ISO, por ejemplo 2026-12-24T20:00:00Z.`);
  return f;
}

async function buscarEnManager(manager, texto) {
  const enCache = buscarPorNombre([...manager.cache.values()], texto);
  if (enCache) return enCache;
  try {
    const todos = await manager.fetch();
    return buscarPorNombre([...todos.values()], texto);
  } catch {
    return null;
  }
}

function urlImagen(valor) {
  const url = String(valor || '').trim();
  if (!/^https:\/\//i.test(url)) throw new Error('La imagen debe ser una URL https://.');
  return url;
}

export async function ejecutarServidor(guild, a) {
  if (!TIPOS.includes(a.tipo)) return null;

  if (a.tipo === 'editar_servidor') {
    exigirPermisoBot(guild, F.ManageGuild, 'Administrar el servidor');
    const cambios = {};
    if (a.nombre) cambios.name = String(a.nombre).slice(0, 100);
    if (a.descripcion !== undefined) cambios.description = String(a.descripcion).slice(0, 300);
    if (!Object.keys(cambios).length) throw new Error('No dijiste qué cambiar del servidor (nombre o descripcion).');
    await guild.edit({ ...cambios, reason: MOTIVO });
    return 'Servidor actualizado.';
  }

  if (a.tipo === 'crear_evento' || a.tipo === 'editar_evento' || a.tipo === 'borrar_evento') {
    if (a.tipo === 'crear_evento') {
      exigirPermisoBot(guild, F.CreateEvents, 'Crear eventos');
      const tiposEvento = {
        voz: GuildScheduledEventEntityType.Voice,
        escenario: GuildScheduledEventEntityType.StageInstance,
        externa: GuildScheduledEventEntityType.External,
      };
      const tipoEvento = String(a.tipo_evento || 'voz').toLowerCase();
      const entityType = tiposEvento[tipoEvento] || tiposEvento.voz;
      const opciones = {
        name: String(a.nombre || '').slice(0, 100),
        scheduledStartTime: fecha(a.inicio, 'inicio'),
        privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
        entityType,
        description: a.descripcion ? String(a.descripcion).slice(0, 1000) : undefined,
        reason: MOTIVO,
      };
      if (!opciones.name) throw new Error('El evento necesita un nombre.');
      if (entityType === GuildScheduledEventEntityType.External) {
        if (!a.fin) throw new Error('Un evento externo necesita fecha de fin (fin).');
        if (!a.ubicacion) throw new Error('Un evento externo necesita una ubicación (ubicacion).');
        opciones.scheduledEndTime = fecha(a.fin, 'fin');
        opciones.entityMetadata = { location: String(a.ubicacion).slice(0, 100) };
      } else {
        const canal = await buscarCanalAsync(guild, a.canal);
        if (!canal) throw new Error(`No encontré el canal del evento: ${a.canal}.`);
        opciones.channel = canal;
        if (a.fin) opciones.scheduledEndTime = fecha(a.fin, 'fin');
      }
      const evento = await guild.scheduledEvents.create(opciones);
      return `Evento creado: ${evento.name}.`;
    }

    exigirPermisoBot(guild, F.ManageEvents, 'Gestionar eventos');
    const evento = await buscarEnManager(guild.scheduledEvents, a.evento);
    if (!evento) throw new Error(`No encontré el evento ${a.evento}.`);
    if (a.tipo === 'borrar_evento') {
      const nombre = evento.name;
      await evento.delete(MOTIVO);
      return `Evento borrado: ${nombre}.`;
    }
    const cambios = {};
    if (a.nombre) cambios.name = String(a.nombre).slice(0, 100);
    if (a.descripcion !== undefined) cambios.description = String(a.descripcion).slice(0, 1000);
    if (a.inicio) cambios.scheduledStartTime = fecha(a.inicio, 'inicio');
    if (a.fin) cambios.scheduledEndTime = fecha(a.fin, 'fin');
    if (!Object.keys(cambios).length) throw new Error('No dijiste qué cambiar del evento.');
    await evento.edit({ ...cambios, reason: MOTIVO });
    return `Evento actualizado: ${evento.name}.`;
  }

  if (a.tipo === 'crear_emoji' || a.tipo === 'renombrar_emoji' || a.tipo === 'borrar_emoji') {
    exigirPermisoBot(guild, F.ManageGuildExpressions, 'Gestionar emojis');
    if (a.tipo === 'crear_emoji') {
      const nombre = String(a.nombre || '').trim();
      if (!/^[\w-]{2,32}$/.test(nombre)) throw new Error('El nombre del emoji debe tener 2-32 letras, números o guión bajo.');
      const emoji = await guild.emojis.create({ attachment: urlImagen(a.imagen_url), name: nombre, reason: MOTIVO });
      return `Emoji creado: ${emoji.name}`;
    }
    const emoji = await buscarEnManager(guild.emojis, a.emoji);
    if (!emoji) throw new Error(`No encontré el emoji ${a.emoji}.`);
    if (a.tipo === 'renombrar_emoji') {
      await emoji.setName(String(a.nuevo_nombre).slice(0, 32));
      return `Emoji renombrado a ${a.nuevo_nombre}.`;
    }
    const nombre = emoji.name;
    await emoji.delete(MOTIVO);
    return `Emoji borrado: ${nombre}.`;
  }

  if (a.tipo === 'crear_sticker' || a.tipo === 'borrar_sticker') {
    exigirPermisoBot(guild, F.ManageGuildExpressions, 'Gestionar stickers');
    if (a.tipo === 'crear_sticker') {
      const nombre = String(a.nombre || '').trim().slice(0, 30);
      if (!nombre) throw new Error('El sticker necesita un nombre.');
      const respuesta = await fetch(urlImagen(a.imagen_url));
      if (!respuesta.ok) throw new Error('No pude descargar la imagen del sticker.');
      const datos = Buffer.from(await respuesta.arrayBuffer());
      if (datos.byteLength > 512 * 1024) throw new Error('La imagen del sticker supera 512 KB.');
      const sticker = await guild.stickers.create({
        file: datos,
        name: nombre,
        tags: String(a.etiquetas || '🤖').slice(0, 200),
        description: a.descripcion ? String(a.descripcion).slice(0, 100) : undefined,
        reason: MOTIVO,
      });
      return `Sticker creado: ${sticker.name}.`;
    }
    const sticker = await buscarEnManager(guild.stickers, a.sticker);
    if (!sticker) throw new Error(`No encontré el sticker ${a.sticker}.`);
    const nombre = sticker.name;
    await sticker.delete(MOTIVO);
    return `Sticker borrado: ${nombre}.`;
  }

  if (a.tipo === 'crear_webhook' || a.tipo === 'borrar_webhook') {
    exigirPermisoBot(guild, F.ManageWebhooks, 'Gestionar webhooks');
    const canal = await buscarCanalAsync(guild, a.canal);
    if (!canal) throw new Error(`No encontré el canal ${a.canal}.`);
    if (a.tipo === 'crear_webhook') {
      const webhook = await canal.createWebhook({ name: String(a.nombre || 'bot').slice(0, 80), reason: MOTIVO });
      // La URL del webhook es una llave: nunca se devuelve por chat.
      return `Webhook creado en ${canal.name}: ${webhook.name} (su URL no se muestra por seguridad).`;
    }
    if (typeof canal.fetchWebhooks !== 'function') throw new Error(`No puedo listar webhooks en ${canal.name}.`);
    const lista = await canal.fetchWebhooks();
    const webhook = buscarPorNombre([...lista.values()], a.webhook);
    if (!webhook) throw new Error(`No encontré el webhook ${a.webhook} en ${canal.name}.`);
    await webhook.delete(MOTIVO);
    return `Webhook borrado en ${canal.name}: ${a.webhook}.`;
  }

  if (a.tipo === 'crear_regla_automod' || a.tipo === 'borrar_regla_automod') {
    exigirPermisoBot(guild, F.ManageGuild, 'Administrar el servidor');
    if (a.tipo === 'borrar_regla_automod') {
      const regla = await buscarEnManager(guild.autoModerationRules, a.regla);
      if (!regla) throw new Error(`No encontré la regla ${a.regla}.`);
      const nombre = regla.name;
      await regla.delete(MOTIVO);
      return `Regla borrada: ${nombre}.`;
    }
    const palabras = (Array.isArray(a.palabras) ? a.palabras : String(a.palabras || '').split(','))
      .map((s) => String(s).trim()).filter(Boolean).slice(0, 100);
    if (!palabras.length) throw new Error('La regla necesita al menos una palabra (palabras).');
    const silenciar = String(a.accion || 'bloquear').toLowerCase() === 'silenciar';
    const accion = { type: silenciar ? AutoModerationActionType.Timeout : AutoModerationActionType.BlockMessage };
    if (silenciar) {
      const minutos = Number(a.minutos) > 0 && Number(a.minutos) <= 40320 ? Number(a.minutos) : 10;
      accion.metadata = { durationSeconds: Math.round(minutos * 60) };
    }
    const regla = await guild.autoModerationRules.create({
      name: String(a.nombre || 'Palabras bloqueadas').slice(0, 100),
      enabled: true,
      eventType: AutoModerationRuleEventType.Message,
      triggerType: AutoModerationRuleTriggerType.Keyword,
      triggerMetadata: { keywordFilter: palabras },
      actions: [accion],
      reason: MOTIVO,
    });
    return `Regla creada: ${regla.name} (${palabras.length} palabras).`;
  }

  if (a.tipo === 'ver_auditoria') {
    exigirPermisoBot(guild, F.ViewAuditLog, 'Ver la auditoría');
    const limite = Math.min(Math.max(Number(a.cantidad) || 5, 1), 20);
    const logs = await guild.fetchAuditLogs({ limit: limite });
    const lineas = [...logs.entries.values()].slice(0, limite).map(
      (e) => `• ${e.action} — objetivo ${e.target?.id || '?'} por ${e.executor?.username || '?'}`,
    );
    return `Auditoría reciente:\n${lineas.join('\n') || 'sin registros'}`;
  }

  return null;
}