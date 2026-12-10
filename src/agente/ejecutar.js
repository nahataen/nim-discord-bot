import { ejecutarCanales } from './canales.js';
import { ejecutarRoles } from './roles.js';
import { ejecutarMiembros } from './miembros.js';
import { ejecutarMensajes } from './mensajes.js';
import { ejecutarServidor } from './servidor.js';
import { ejecutarConfiguracion } from './configuracion.js';

// Cada dominio devuelve su texto si la acción era suya, o null si no.
// El primer dominio que la reconoce, la ejecuta.
const DOMINIOS = [ejecutarCanales, ejecutarRoles, ejecutarMiembros, ejecutarMensajes, ejecutarServidor, ejecutarConfiguracion];

export async function ejecutarUna(guild, a) {
  for (const dominio of DOMINIOS) {
    const resultado = await dominio(guild, a);
    if (resultado != null) return resultado;
  }
  throw new Error(`Acción no permitida: ${a.tipo}`);
}