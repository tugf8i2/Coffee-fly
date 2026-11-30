// Solo los cambios entre reposo y actividad necesitan un nuevo render.
let pendientes = 0;
const oyentes = new Set();
export const haySolicitudes = () => pendientes > 0;
export function observarSolicitudes(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
export function cambiarPendientes(cambio) {
  const anterior = haySolicitudes();
  pendientes += cambio;
  if (anterior !== haySolicitudes()) oyentes.forEach((oyente) => oyente());
}
