import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Lee las herramientas guardadas en extras/: una carpeta por herramienta
// (extras/<nombre>/<nombre>.js). También acepta archivos .js sueltos
// antiguos en extras/ para no perder herramientas ya creadas.
// Cada herramienta es un archivo con export herramienta = { nombre, descripcion, ejecutar }.
// El listado se cachea por cambios (mtime+tamaño): releer el directorio
// es barato, reimportar cada módulo en cada mensaje no.
let cache = { clave: '', lista: [] };

export async function listarHerramientas() {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), 'extras');
  let entradas = [];
  try {
    entradas = await readdir(raiz, { withFileTypes: true });
  } catch {
    return [];
  }
  entradas.sort((a, b) => a.name.localeCompare(b.name));

  const partes = [];
  const pendientes = [];
  for (const entrada of entradas) {
    const esCarpeta = entrada.isDirectory();
    const archivo = esCarpeta ? `${entrada.name}.js` : entrada.name;
    if (!esCarpeta && !archivo.endsWith('.js')) continue;
    const ruta = esCarpeta ? `${entrada.name}/${archivo}` : archivo;
    pendientes.push(ruta);
    const destino = join(raiz, ruta);
    try {
      const st = await stat(destino);
      partes.push(`${ruta}:${st.mtimeMs}:${st.size}`);
    } catch {
      partes.push(`${ruta}:sin-archivo`);
    }
  }
  const clave = partes.join('|');
  if (cache.clave === clave) return cache.lista;

  const lista = [];
  for (const ruta of pendientes) {
    try {
      const mod = await import(`./extras/${ruta}?v=${Date.now()}`);
      const h = mod.herramienta;
      if (h && h.nombre && h.descripcion && typeof h.ejecutar === 'function') {
        lista.push({ nombre: h.nombre, descripcion: h.descripcion, archivo: ruta, ejecutar: h.ejecutar });
      }
    } catch (e) {
      console.error(`Herramienta rota ${ruta}:`, e.message);
    }
  }
  cache = { clave, lista };
  return lista;
}

export async function buscarHerramienta(nombre) {
  const lista = await listarHerramientas();
  const n = String(nombre || '').toLowerCase().trim();
  return lista.find((h) => h.nombre.toLowerCase() === n) || null;
}