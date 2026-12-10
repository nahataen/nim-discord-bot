// Reacciones contextuales deterministas: eligen UN emoji según el tono
// del mensaje, como haría una persona en el chat. Sin llamada a la IA:
// coincidencia de palabras clave, en orden de especificidad.
const REGLAS = [
  [['💀'], '💀'],
  [['jaja', 'xd', 'lol', '😂', '🤣'], '😂'],
  [['🔥', 'épico', 'epico', 'increíble', 'increible', 'grande', 'vamos!'], '🔥'],
  [['❤️', '❤', 'corazón', 'corazon', 'lindo', 'tierno'], '❤️'],
  [['triste', 'llora', 'llorando', '😢', '😭', ':(', 'me siento mal'], '🫂'],
  [['wtf', 'omg', '😮', 'no manches', 'sorpresa'], '😮'],
  [['👀'], '👀'],
  [['gracias', '👍', 'perfecto', 'genial'], '👍'],
];

export function elegirReaccion(texto = '') {
  const t = String(texto || '').toLowerCase();
  for (const [claves, emoji] of REGLAS) {
    if (claves.some((c) => t.includes(c))) return emoji;
  }
  if (t.includes('?')) return '🤔';
  return null;
}

// Mensajes cortos y expresivos: ameritan reacción sin respuesta de texto
// (un «jaja», un emoji suelto, un «gracias»), como una persona.
export function esExpresivo(texto = '') {
  const t = String(texto || '').trim();
  if (!t) return false;
  if (/^[\s\p{Extended_Pictographic}\uFE0F]+$/u.test(t)) return true;
  return /(jaja|xd|lol|😂|🤣|💀|🔥|❤️|😮|👀|😢|😭|gracias|genial|épico|epico)/i.test(t);
}