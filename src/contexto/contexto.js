import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compactarTexto, deduplicarEntradas } from './compactador.js';

// Carpeta dedicada de personalidad y memoria editable por el owner:
//   memoria/soul.md                           personalidad e identidad principal
//   memoria/prompts/*.md                      prompts markdown modulares por alcance/canal
//   memoria/memory.md                         memoria general y notas persistentes
//   memoria/usuarios/<id>-<nombre>/memory.md  registro por usuario
const PROYECTO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAIZ = join(PROYECTO, 'memoria');
const GENERAL = join(RAIZ, 'memory.md');
const SOUL = join(RAIZ, 'soul.md');
const DIR_PROMPTS = join(RAIZ, 'prompts');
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

export function parsearFrontmatter(contenido = '') {
  const texto = String(contenido || '').replace(/\r\n/g, '\n');
  const match = texto.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, cuerpo: texto.trim() };
  }
  const meta = {};
  for (const linea of match[1].split('\n')) {
    const idx = linea.indexOf(':');
    if (idx <= 0) continue;
    const clave = linea.slice(0, idx).trim().toLowerCase();
    const valor = linea.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    meta[clave] = valor;
  }
  return { meta, cuerpo: match[2].trim() };
}

// soul.md es definido por el owner: se cachea por ruta+fecha+tamaño para que
// cualquier edición manual surta efecto inmediato sin reiniciar.
let cacheSoul = { clave: '', texto: '' };

async function resolverRutaSoul() {
  try {
    const st = await stat(SOUL);
    if (st.isFile()) return { ruta: SOUL, st };
  } catch {}
  return null;
}

export async function leerSoul() {
  const hallado = await resolverRutaSoul();
  if (!hallado) return '';
  const clave = `${hallado.ruta}:${hallado.st.mtimeMs}:${hallado.st.size}`;
  if (cacheSoul.clave === clave) return cacheSoul.texto;
  const raw = await readFile(hallado.ruta, 'utf8');
  const { meta, cuerpo } = parsearFrontmatter(raw);
  const texto = String(meta.enabled || 'true').toLowerCase() === 'false' ? '' : cuerpo;
  cacheSoul = { clave, texto };
  return texto;
}

let cachePrompts = { clave: '', archivos: [] };

async function listarArchivosMd(dir) {
  try {
    const entradas = await readdir(dir, { withFileTypes: true });
    return entradas
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

// Carga archivos .md personalizados desde la carpeta dedicada memoria/prompts/
// (y memoria/*.md excluyendo soul.md y memory.md). Cacheado por mtime+tamaño.
export async function leerPromptsPersonalizados({ esOwner = false, canal = '' } = {}) {
  const [enRaiz, enPrompts] = await Promise.all([
    listarArchivosMd(RAIZ),
    listarArchivosMd(DIR_PROMPTS),
  ]);

  const rutas = [
    ...enRaiz
      .filter((n) => !['soul.md', 'memory.md'].includes(n.toLowerCase()))
      .map((n) => ({ nombre: n, ruta: join(RAIZ, n) })),
    ...enPrompts.map((n) => ({ nombre: `prompts/${n}`, ruta: join(DIR_PROMPTS, n) })),
  ];

  const stats = await Promise.all(
    rutas.map(async (item) => {
      try {
        const st = await stat(item.ruta);
        return { ...item, sig: `${item.ruta}:${st.mtimeMs}:${st.size}` };
      } catch {
        return null;
      }
    }),
  );
  const validos = stats.filter(Boolean);
  const clave = validos.map((v) => v.sig).join('|');

  if (cachePrompts.clave !== clave) {
    const cargados = await Promise.all(
      validos.map(async (v) => {
        const raw = await readFile(v.ruta, 'utf8');
        const { meta, cuerpo } = parsearFrontmatter(raw);
        return { nombre: v.nombre, meta, cuerpo };
      }),
    );
    cachePrompts = { clave, archivos: cargados.filter((a) => a.cuerpo) };
  }

  const canalNorm = String(canal || '').trim().toLowerCase();
  return cachePrompts.archivos.filter(({ meta }) => {
    if (String(meta.enabled || 'true').toLowerCase() === 'false') return false;
    const scope = String(meta.scope || 'all').toLowerCase();
    if (scope === 'owner' && !esOwner) return false;
    if ((scope === 'user' || scope === 'usuario') && esOwner) return false;
    if (meta.channel) {
      const permitidos = String(meta.channel).split(',').map((c) => c.trim().toLowerCase().replace(/^#/, '')).filter(Boolean);
      if (permitidos.length && !permitidos.includes(canalNorm)) return false;
    }
    return true;
  });
}

export function extraerNotasMarkdown(contenido = '') {
  const texto = String(contenido || '').replace(/\r\n/g, '\n');
  const idxReg = texto.indexOf('## Registro reciente');
  const bloque = (idxReg >= 0 ? texto.slice(0, idxReg) : texto)
    .replace(/^#\s*Memoria general\s*/i, '')
    .replace(/^##\s*Notas\s*$/gim, '')
    .replace(/Define aquí contexto o reglas persistentes del servidor\.?/gi, '')
    .replace(/Todavía sin notas\.?/gi, '')
    .trim();
  return bloque;
}

export async function cargarConfiguracionPrompts({ esOwner = false, canal = '' } = {}) {
  const [soul, general, personalizados] = await Promise.all([
    leerSoul(),
    leerArchivo(GENERAL),
    leerPromptsPersonalizados({ esOwner, canal }),
  ]);
  return {
    soul,
    notasMemoria: extraerNotasMarkdown(general),
    personalizados,
  };
}

function plantillaGeneral() {
  return '# Memoria general\n\n## Notas\nDefine aquí contexto o reglas persistentes del servidor.\n\n## Registro reciente\nTodavía sin registros.\n';
}

function plantillaUsuario(username, userId) {
  return `# Memoria de ${username} (${userId})\n\n## Notas\nTodavía sin notas.\n\n## Registro reciente\nTodavía sin registros.\n`;
}

export async function asegurarMemoriaGeneral() {
  await mkdir(DIR_PROMPTS, { recursive: true });
  const actual = await leerArchivo(GENERAL);
  if (actual) return actual;
  const base = plantillaGeneral();
  await writeFile(GENERAL, base, 'utf8');
  return base;
}

export async function leerMemoriaGeneral() {
  return (await leerArchivo(GENERAL)) || plantillaGeneral();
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

const colas = new Map();
function enCola(ruta, tarea) {
  const previa = colas.get(ruta) || Promise.resolve();
  const siguiente = previa.catch(() => {}).then(tarea);
  colas.set(ruta, siguiente.catch(() => {}));
  return siguiente;
}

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