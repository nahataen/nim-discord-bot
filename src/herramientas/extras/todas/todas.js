// Herramienta creada a pedido del admin: reúne todas las herramientas
// integradas (los métodos de `ayuda`) en una sola referencia ejecutable.
// Al usarla no cambia nada del servidor: devuelve el catálogo completo
// de métodos disponibles para las herramientas guardadas.
export const herramienta = {
  nombre: 'todas',
  descripcion: 'Catálogo de todas las herramientas integradas disponibles para el admin (métodos de ayuda).',
  async ejecutar(ayuda) {
    const metodos = Object.keys(ayuda).sort();
    return `Todas las herramientas integradas (solo admin): ${metodos.join(', ')}. Pídeme cualquier acción en lenguaje natural y la ejecuto con la que corresponda.`;
  },
};