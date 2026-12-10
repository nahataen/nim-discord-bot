import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config/config.js';

const URL_MODELOS = 'https://integrate.api.nvidia.com/v1/models';
const ARCHIVO_MODELO = join(process.cwd(), 'modelo.json');

// Lista los modelos que NVIDIA tiene disponibles para tu llave.
// Hace fetch a la API de NVIDIA, no usa una lista fija.
export async function listarModelosNIM() {
  if (!config.nimKey) throw new Error('Falta la llave de NVIDIA en el .env (NVIDIA_API_KEY).');
  const respuesta = await fetch(URL_MODELOS, {
    headers: { Authorization: `Bearer ${config.nimKey}` },
    signal: AbortSignal.timeout(30000),
  });
  if (!respuesta.ok) throw new Error(`NVIDIA respondió con error ${respuesta.status}. Revisa la llave.`);
  const datos = await respuesta.json();
  const ids = (datos?.data || []).map((m) => m.id).filter(Boolean).sort();
  return ids;
}

// El modelo que está usando el bot ahora: lo que elegiste con /modelo,
// o el del .env si aún no elegiste nada.
let cacheModelo = { clave: '', modelo: null };

async function leerModeloArchivo() {
  try {
    const st = await stat(ARCHIVO_MODELO);
    const clave = `${st.mtimeMs}:${st.size}`;
    if (cacheModelo.clave === clave) return cacheModelo.modelo;
    const datos = JSON.parse(await readFile(ARCHIVO_MODELO, 'utf8'));
    cacheModelo = { clave, modelo: datos.modelo || null };
    return cacheModelo.modelo;
  } catch {
    return null;
  }
}

export async function modeloActual() {
  return (await leerModeloArchivo()) || config.nimModel;
}

// Guarda el modelo que elegiste, para que quede después de reiniciar.
export async function elegirModelo(nombre) {
  const limpio = String(nombre || '').trim();
  if (!limpio) throw new Error('Pon el nombre exacto del modelo, por ejemplo: nvidia/nemotron-3.5-lightning-30b-a3b.');
  await writeFile(ARCHIVO_MODELO, JSON.stringify({ modelo: limpio }, null, 2), 'utf8');
  return limpio;
}
