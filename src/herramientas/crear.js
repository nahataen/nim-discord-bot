import { writeFile, mkdir, unlink, rmdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { preguntarNIMConSistema } from '../ia/cliente.js';

const ejecutar = promisify(execFile);

// Lo que una herramienta nueva NO puede hacer, por seguridad.
// Si el código que escribe la IA tiene alguna de estas cosas, se rechaza.
const PROHIBIDO = ['process.env', 'DISCORD_TOKEN', 'NVIDIA_API_KEY', '.env', 'child_process', 'exec(', 'spawn(', 'eval(', 'Function(', "require(", 'unlink', 'rmdir', 'writeFile', 'readFile', 'fs.'];

function limpiarNombreArchivo(nombre) {
  return String(nombre || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 50);
}

function extraerCodigo(texto) {
  const sinBloque = texto.replace(/```(?:js|javascript)?/gi, '').replace(/```/g, '');
  return sinBloque.trim();
}

// Le pide a la IA que escriba una herramienta nueva, la revisa y la guarda
// en src/herramientas/extras/<herramienta>/<herramienta>.js. Solo el dueño puede pedir esto.
// La herramienta solo recibe "ayuda" (métodos limitados, cada uno con su permiso), nada más.
export async function crearHerramienta(nombre, descripcion) {
  const limpio = limpiarNombreArchivo(nombre);
  if (!limpio) throw new Error('Ponle un nombre simple a la herramienta, por ejemplo: encuesta.');

  const sistema = `Escribe el código de una herramienta nueva para un bot de Discord, en JavaScript.
Devuelve SOLO el código, sin texto antes ni después.
El código debe tener exactamente esta forma:
export const herramienta = {
  nombre: '${limpio}',
  descripcion: '${descripcion.replace(/'/g, '')}',
  async ejecutar(ayuda) {
    // usa solo ayuda: crearCategoria(nombre), crearCanal(nombre, tipo, categoria), crearRol(nombre, color), darRol(u, r), quitarRol(u, r), editarCanal(c, cambios), borrarCanal(c), permisoCanal(c, objetivo, permisos), crearHilo(c, nombre, opciones), crearPublicacion(c, titulo, mensaje), archivarHilo(c), bloquearHilo(c), ponerApodo(u, apodo), silenciar(u, minutos), quitarSilencio(u), moverVoz(u, c), enviarMensaje(c, texto, mensajeId), borrarMensaje(c, id), fijarMensaje(c, id), reaccionar(c, id, emoji), crearEvento(nombre, inicioISO, finISO, opciones), crearEmoji(nombre, url), crearInvitacion(c), verAuditoria(cantidad)
    // devuelve un texto corto en español con lo que hizo
  },
};
Reglas: solo usa "ayuda" y nada más. No uses process, fs, child_process, eval, require, ni llaves. Borra solo si la descripcion lo pide expresamente. Máximo 40 líneas.`;

  const codigo = extraerCodigo(await preguntarNIMConSistema(sistema, `Crea la herramienta ${limpio}: ${descripcion}`, 0.2, 2048));

  for (const malo of PROHIBIDO) {
    if (codigo.includes(malo)) throw new Error(`La herramienta que escribió la IA no es segura (tiene ${malo}). No la guardé.`);
  }
  if (!codigo.includes('export const herramienta') || !codigo.includes('ejecutar')) {
    throw new Error('La IA no devolvió una herramienta válida. No la guardé.');
  }

  const carpeta = join(dirname(fileURLToPath(import.meta.url)), 'extras', limpio);
  await mkdir(carpeta, { recursive: true });
  const ruta = join(carpeta, `${limpio}.js`);
  await writeFile(ruta, codigo, 'utf8');

  try {
    await ejecutar('node', ['--check', ruta]);
  } catch {
    await unlink(ruta).catch(() => {});
    await rmdir(carpeta).catch(() => {});
    throw new Error('La herramienta tiene un error de escritura. No la guardé como válida y ya borré el archivo.');
  }

  return limpio;
}
