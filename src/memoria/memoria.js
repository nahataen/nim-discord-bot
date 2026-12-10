import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compactarTexto, deduplicarEntradas } from './compactador.js';

// Memoria en disco, fuera del código:
//   memoria/soul.md                  comportamiento (editable a mano)
//   memoria/memory.md                registro general recopilado
//   memoria/usuarios/<userId>/memory.md   lo que cada persona le ha escrito
// Todo se guarda acotado (entradas recientes, textos breves) y al hablar
// con un usuario solo se inyecta una parte al contexto: nunca se vuelca
// el historial completo, para no saturar al modelo.
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'memoria');
const GENERAL = join(RAIZ, 'memory.md');
const SOUL = join(RAIZ, 'soul.md');
const DIR_USUARIOS = join(RAIZ, 'usuarios');

const MAX_USUARIO = 50;
const MAX_GENERAL = 100;
const MAX_TEXTO = 240;

async function leerArchivo(ruta) {
  try {
    return await readFile(ruta, 'utf8');
  } catch {
    return '';
  }
}

// soul.md es manual y de solo lectura para el bot: ningún proceso lo
// escribe. La adaptación por persona vive en cada usuarios/<id>-<nombre>/memory.md.
let cacheSoul = { clave: '', texto: '' };

// El soul se lee en cada conversación, pero se cachea: solo se relee
// si el archivo cambió (fecha + tamaño), así editarlo a mano surte
// efecto sin reiniciar y sin leer disco en cada mensaje.
export async function leerSoul() {
  try {
    const st = await stat(SOUL);
    const clave = `${st.mtimeMs}:${st.size}`;
    if (cacheSoul.clave === clave) return cacheSoul.texto;
    const texto = await readFile(SOUL, 'utf8');
    cacheSoul = { clave, texto };
    return texto;
  } catch {
    return '';
  }
}

export async function leerMemoriaGeneral() {
  return leerArchivo(GENERAL);
}

function slugUsuario(username) {
  const limpio = String(username || 'usuario')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return limpio || 'usuario';
}

// Carpeta por usuario: <id>-<nombre>, para ubicarla de un vistazo sin
// abrirla (el ID va primero y sigue siendo la identidad estable). El
// nombre es el visible de quien escribe, detectado al registrar.
export function rutaMemoriaUsuario(userId, username = 'usuario') {
  return join(DIR_USUARIOS, `${userId}-${slugUsuario(username)}`, 'memory.md');
}

async function carpetasDeUsuarios() {
  try {
    const entradas = await readdir(DIR_USUARIOS, { withFileTypes: true });
    return entradas.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

// Al registrar: usa la carpeta <id>-<nombre> actual; si la persona
// tenía la carpeta vieja solo con su ID (o cambió de nombre), la
// renombra tal cual para no perder su memoria.
async function carpetaParaRegistrar(userId, username) {
  const deseada = `${userId}-${slugUsuario(username)}`;
  const existentes = await carpetasDeUsuarios();
  if (existentes.includes(deseada)) return join(DIR_USUARIOS, deseada);
  const previa = existentes.find((n) => n === String(userId)) || existentes.find((n) => n.startsWith(`${userId}-`));
  const destino = join(DIR_USUARIOS, deseada);
  if (previa) {
    await mkdir(DIR_USUARIOS, { recursive: true });
    await rename(join(DIR_USUARIOS, previa), destino).catch(() => {});
  }
  return destino;
}

export async function leerMemoriaUsuario(userId) {
  const existentes = await carpetasDeUsuarios();
  const carpeta = existentes.find((n) => n === String(userId)) || existentes.find((n) => n.startsWith(`${userId}-`));
  if (!carpeta) return '';
  return leerArchivo(join(DIR_USUARIOS, carpeta, 'memory.md'));
}

function plantillaUsuario(username, userId) {
  return `# Memoria de ${username} (${userId})\n\n## Notas\nTodavía sin notas.\n\n## Registro reciente\nTodavía sin registros.\n`;
}

function plantillaGeneral() {
  return `# Memoria general\n\n## Notas\n- El bot se usa etiquetándolo en el servidor; no hay comandos /.\n- El único admin con herramientas es el dueño (ID fijo en el código); el resto solo conversación.\n\n## Registro reciente\nTodavía sin registros.\n`;
}

// Escrituras en cola por archivo: dos mensajes seguidos no se pisan
// entre sí al leer-modificar-escribir el mismo registro.
const colas = new Map();
function enCola(ruta, tarea) {
  const previa = colas.get(ruta) || Promise.resolve();
  const siguiente = previa.catch(() => {}).then(tarea);
  colas.set(ruta, siguiente.catch(() => {}));
  return siguiente;
}

// Agrega una entrada al registro de un archivo y lo poda a las últimas
// `max` entradas. La sección de Notas no se toca. Devuelve el contenido
// ya actualizado, para reusarlo en el prompt sin releer el archivo.
async function agregarRegistro(ruta, entrada, max, plantilla) {
  return enCola(ruta, async () => {
    await mkdir(dirname(ruta), { recursive: true });
    const actual = (await leerArchivo(ruta)) || plantilla;
    const marca = '## Registro reciente';
    const corte = actual.indexOf(marca);
    const cabeza = corte >= 0
      ? actual.slice(0, corte + marca.length) + '\n'
      : actual.trimEnd() + '\n\n' + marca + '\n';
    const previas = corte >= 0
      ? actual.slice(corte + marca.length).split('\n').filter((l) => l.startsWith('- '))
      : [];
    const todas = deduplicarEntradas([...previas, entrada]);
    const excedentes = todas.slice(0, Math.max(0, todas.length - max));
    const entradas = todas.slice(-max);
    let contenido = cabeza + entradas.join('\n') + '\n';
    if (excedentes.length) contenido = compactarTexto(contenido, excedentes);
    await writeFile(ruta, contenido, 'utf8');
    return contenido;
  });
}

// Registra un mensaje dirigido al bot: en la memoria de esa persona y en
// el registro general. Solo se guarda lo que la persona escribió al bot.
export async function registrarInteraccion({ usuarioId, username, canal, texto } = {}) {
  const limpio = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXTO);
  if (!usuarioId || !limpio) return null;
  const fecha = new Date().toISOString();
  const canalTxt = String(canal || 'canal').replace(/\s+/g, ' ').slice(0, 60);
  const carpetaUsuario = await carpetaParaRegistrar(usuarioId, username);
  const rutaUsuario = join(carpetaUsuario, 'memory.md');
  let [usuario, general] = await Promise.all([
    agregarRegistro(
      rutaUsuario,
      `- ${fecha} en #${canalTxt}: ${limpio}`,
      MAX_USUARIO,
      plantillaUsuario(username || 'usuario', usuarioId),
    ),
    agregarRegistro(
      GENERAL,
      `- ${fecha} en #${canalTxt}, ${username || usuarioId}: ${limpio}`,
      MAX_GENERAL,
      plantillaGeneral(),
    ),
  ]);
  const tituloNuevo = `# Memoria de ${username || 'usuario'} (${usuarioId})`;
  if (usuario.startsWith('# Memoria de ') && !usuario.startsWith(tituloNuevo)) {
    usuario = tituloNuevo + usuario.slice(usuario.indexOf('\n'));
    await writeFile(rutaUsuario, usuario, 'utf8');
  }
  return { usuario, general };
}

// Guarda lo que el bot logró hacer (no solo lo que le pidieron): la
// misma entrada breve va a la memoria de la persona y a la general,
// para que recuerde cómo lo hizo la próxima vez.
export async function registrarLogro({ usuarioId, username, canal, texto } = {}) {
  const limpio = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  if (!usuarioId || !limpio) return null;
  const fecha = new Date().toISOString();
  const canalTxt = String(canal || 'canal').replace(/\s+/g, ' ').slice(0, 60);
  const carpetaUsuario = await carpetaParaRegistrar(usuarioId, username);
  const [usuario, general] = await Promise.all([
    agregarRegistro(
      join(carpetaUsuario, 'memory.md'),
      `- ${fecha} en #${canalTxt}: LOGRO: ${limpio}`,
      MAX_USUARIO,
      plantillaUsuario(username || 'usuario', usuarioId),
    ),
    agregarRegistro(
      GENERAL,
      `- ${fecha} en #${canalTxt}, ${username || usuarioId}: LOGRO: ${limpio}`,
      MAX_GENERAL,
      plantillaGeneral(),
    ),
  ]);
  return { usuario, general };
}
// Contador diario de respuestas a Larry: máximo 3 por día etiquetándolo,
// persistido en disco para que un reinicio no lo resetee.
const CONTADOR_LARRY = join(RAIZ, 'contador-larry.json');
const MAX_LARRY_DIA = 3;

function hoyUtc() {
  return new Date().toISOString().slice(0, 10);
}

export async function leerContadorLarry() {
  try {
    const d = JSON.parse(await readFile(CONTADOR_LARRY, 'utf8'));
    if (d.fecha === hoyUtc() && Number.isInteger(d.respuestas)) {
      return { fecha: d.fecha, respuestas: Math.min(Math.max(d.respuestas, 0), MAX_LARRY_DIA) };
    }
  } catch {}
  return { fecha: hoyUtc(), respuestas: 0 };
}

export async function registrarRespuestaLarry() {
  return enCola(CONTADOR_LARRY, async () => {
    const actual = await leerContadorLarry();
    const nuevo = { fecha: hoyUtc(), respuestas: Math.min(actual.respuestas + 1, MAX_LARRY_DIA) };
    await mkdir(RAIZ, { recursive: true });
    await writeFile(CONTADOR_LARRY, JSON.stringify(nuevo, null, 2) + '\n', 'utf8');
    return nuevo;
  });
}