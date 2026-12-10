import { normalizar, terminos } from './enrutador.js';

// Auto-compactado de la memoria, determinista y sin llamar a la IA:
// cuando el registro se llena, las entradas más viejas no se pierden en
// silencio: sus temas más repetidos y ejemplos representativos se funden
// en UNA sola línea «Resumen automático» dentro de Notas, que se actualiza
// en cada compactación sin crecer sin límite.

const PREFIJO = 'Resumen automático:';
const MAX_LINEA = 600;

export function textoDeEntrada(linea) {
  const limpia = String(linea || '').replace(/^- /, '');
  const desde = limpia.indexOf(' en #');
  const idx = limpia.indexOf(': ', desde >= 0 ? desde : 0);
  return (idx >= 0 ? limpia.slice(idx + 2) : limpia).trim();
}

// Colapsa entradas repetidas (mismo texto normalizado), quedando la más
// reciente de cada una en su posición nueva.
export function deduplicarEntradas(entradas) {
  const mapa = new Map();
  for (const linea of entradas) {
    const clave = normalizar(textoDeEntrada(linea)).slice(0, 240);
    if (mapa.has(clave)) mapa.delete(clave);
    mapa.set(clave, linea);
  }
  return [...mapa.values()];
}

function leerResumen(linea) {
  const temas = new Map();
  const ejemplos = [];
  if (!linea) return { temas, ejemplos };
  const zonaTemas = linea.split('; ejemplos:')[0] || '';
  for (const m of zonaTemas.matchAll(/([a-z0-9]+) \((\d+)\)/g)) {
    temas.set(m[1], Number(m[2]));
  }
  for (const m of linea.matchAll(/"([^"]+)"/g)) {
    ejemplos.push(m[1].replace(/'/g, '"'));
  }
  return { temas, ejemplos };
}

function lineaResumen(temas, ejemplos) {
  const topTemas = [...temas.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([t, n]) => `${t} (${n})`);
  const ej = [...ejemplos].slice(-4);
  let linea = `- ${PREFIJO} temas: ${topTemas.join(', ')}; ejemplos: ${ej.map((e) => `"${e}"`).join(', ')}.`;
  while (linea.length > MAX_LINEA && ej.length > 1) {
    ej.pop();
    linea = `- ${PREFIJO} temas: ${topTemas.join(', ')}; ejemplos: ${ej.map((e) => `"${e}"`).join(', ')}.`;
  }
  while (linea.length > MAX_LINEA && topTemas.length > 3) {
    topTemas.pop();
    linea = `- ${PREFIJO} temas: ${topTemas.join(', ')}; ejemplos: ${ej.map((e) => `"${e}"`).join(', ')}.`;
  }
  return linea.slice(0, MAX_LINEA);
}

// Funde las entradas excedentes en la línea de resumen de Notas del
// contenido, reemplazándola si ya existe (nunca se duplican líneas).
export function compactarTexto(contenido, excedentes) {
  if (!excedentes.length) return contenido;
  const lineas = String(contenido).split('\n');
  const idxResumen = lineas.findIndex((l) => l.startsWith(`- ${PREFIJO}`));
  const { temas, ejemplos } = leerResumen(idxResumen >= 0 ? lineas[idxResumen] : '');

  for (const linea of excedentes) {
    for (const t of terminos(textoDeEntrada(linea))) {
      temas.set(t, (temas.get(t) || 0) + 1);
    }
  }

  const candidatos = excedentes
    .map((l) => textoDeEntrada(l).replace(/\s+/g, ' ').slice(0, 100))
    .filter(Boolean)
    .sort((a, b) => terminos(b).size - terminos(a).size)
    .slice(0, 3);
  const merged = [...ejemplos];
  for (const c of candidatos) {
    if (!merged.some((e) => normalizar(e) === normalizar(c))) merged.push(c);
  }

  const nueva = lineaResumen(temas, merged);
  if (idxResumen >= 0) {
    lineas[idxResumen] = nueva;
  } else {
    const idxNotas = lineas.findIndex((l) => l.startsWith('## Notas'));
    if (idxNotas >= 0) lineas.splice(idxNotas + 1, 0, nueva);
    else lineas.splice(1, 0, '', '## Notas', nueva);
  }
  return lineas.join('\n');
}