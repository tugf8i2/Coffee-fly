import { coincideVehiculo, edadGps, marcadorFlota, textoSenal } from '../src/servicios/flotaGps';

const now = Date.parse('2026-11-29T18:00:00Z');
const vehicle = {
  entrega_id: 'e1',
  placa: 'CFL201',
  ruta: 'Ruta del Café',
  destino: 'Acopio Norte',
  estado_gps: 'actualizado',
  ultima_ubicacion: '2026-11-29T17:59:35',
  latitud: 4.7,
  longitud: -74.1,
};
test('la hora UTC original funciona con zonas explícitas o registros históricos', () => {
  expect(edadGps(vehicle.ultima_ubicacion, now)).toBe(25);
  expect(edadGps('2026-11-29T12:59:35-05:00', now)).toBe(25);
  expect(textoSenal(25, true)).toBe('En vivo · hace 25 s');
});
test('sin posición válida no se crea un vehículo ficticio', () => {
  for (const latitud of [null, undefined, NaN, 91])
    expect(marcadorFlota({ ...vehicle, latitud }, now)).toBeNull();
});
test('una carga sincronizada tarde no anima el vehículo y una futura no se anuncia en vivo', () => {
  expect(marcadorFlota(vehicle, now + 150000).stale).toBe(true);
  expect(marcadorFlota(vehicle, now - 60000).stale).toBe(true);
  expect(marcadorFlota(vehicle, now, 20).stale).toBe(true);
});
test.each(['CFL201', 'cafe', 'norte'])('busca %s en el resumen agrupado', (query) => {
  expect(coincideVehiculo(vehicle, query)).toBe(true);
});
