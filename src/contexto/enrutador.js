// Enrutador de contexto: indexa la memoria (general + de la persona) en
// fragmentos y, por cada mensaje, selecciona solo los relevantes para
// ese mensaje, en vez de cargar siempre el mismo bloque fijo. Así el
// contexto no crece con el historial y un dato viejo pero relevante
// (por ejemplo un gusto mencionado hace semanas) sí puede aparecer.
// Es determinista (coincidencia de palabras): no usa otra llamada a la IA,
// y el indexado por mensaje es barato porque los archivos están acotados.

const STOP = new Set([
  'de', 'la', 'el', 'en', 'y', 'a', 'los', 'las', 'un', 'una', 'que', 'es',
  'me', 'te', 'se', 'lo', 'al', 'del', 'por', 'para', 'con', 'sin', 'mi',
  'tu', 'su', 'este', 'esta', 'esto', 'eso', 'hoy', 'ayer', 'ando',
]);

export function normalizar(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function terminos(s) {
  return new Set(
    (normalizar(s).match(/[a-z0-9]+/g) || []).filter((t) => t.length > 2 && !STOP.has(t)),
  );
}

// Convierte un archivo de memoria en fragmentos indexados: una entrada
// de las listas (notas y registro) por fragmento.
export function indexarMemoria(texto, origen) {
  const fragmentos = [];
  let seccion = 'Memoria';
  let orden = 0;
  for (const linea of String(texto || '').split('\n')) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('# ')) continue;
    if (limpia.startsWith('##')) {
      seccion = limpia.replace(/^#+\s*/, '');
      continue;
    }
    const cuerpo = limpia.startsWith('- ') ? limpia.slice(2).trim() : (seccion !== 'Registro reciente' ? limpia : '');
    if (!cuerpo || cuerpo.startsWith('Todavía sin') || cuerpo.startsWith('Define aquí')) continue;
    const base = seccion === 'Notas' ? (origen === 'general' ? 2 : 1) : 0;
    fragmentos.push({
      origen,
      seccion,
      texto: cuerpo,
      terminos: terminos(cuerpo),
      base,
      orden: orden++,
    });
  }
  return fragmentos;
}

// Elige los fragmentos a inyectar para este mensaje: el más reciente de
// la persona (continuidad) + los que más coinciden con el mensaje,
// hasta agotar el presupuesto de caracteres. Devuelve '' si no hay nada.
export function seleccionarMemoria({ mensaje, general, usuario, maxChars = 1200, maxFragmentos = 5 } = {}) {
  const fragmentos = [
    ...indexarMemoria(general, 'general'),
    ...indexarMemoria(usuario, 'persona'),
  ];
  if (!fragmentos.length) return '';

  const normMensaje = normalizar(mensaje).trim();
  const esActual = (f) => normMensaje.length >= 3 && normalizar(f.texto).includes(normMensaje);
  const candidatos = fragmentos.filter((f) => !esActual(f));
  if (!candidatos.length) return '';

  const elegidos = [];
  let chars = 0;
  const cabe = (f) => elegidos.length < maxFragmentos && chars + f.texto.length + 20 <= maxChars;
  const agregar = (f) => {
    elegidos.push(f);
    chars += f.texto.length + 20;
  };

  // Continuidad: siempre el registro más reciente de la persona.
  const dePersona = candidatos.filter((f) => f.origen === 'persona');
  if (dePersona.length) {
    const reciente = dePersona[dePersona.length - 1];
    if (cabe(reciente)) agregar(reciente);
  }

  // Relevancia para el mensaje actual (las notas parten con ventaja).
  const delMensaje = terminos(mensaje);
  const puntuados = candidatos
    .map((f) => {
      let puntos = f.base;
      for (const t of f.terminos) if (delMensaje.has(t)) puntos++;
      return { f, puntos };
    })
    .filter((x) => x.puntos > 0 && !elegidos.includes(x.f))
    .sort((a, b) => b.puntos - a.puntos || b.f.orden - a.f.orden);

  for (const { f } of puntuados) {
    if (cabe(f)) agregar(f);
  }

  if (!elegidos.length) return '';
  const lineas = elegidos.map((f) => `[${f.origen}] ${f.texto}`);
  return 'Memoria recuperada por relevancia para este mensaje (contexto breve, no la cites como archivo):\n' + lineas.join('\n');
}