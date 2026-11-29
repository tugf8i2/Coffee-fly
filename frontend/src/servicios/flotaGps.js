// Los registros históricos del servidor son UTC, incluso cuando llegan sin sufijo.
export function horaGps(value) {
  if (typeof value !== 'string') return NaN;
  return Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z');
}

export function edadGps(value, now = Date.now()) {
  const time = horaGps(value);
  if (!Number.isFinite(time) || time > now + 5000) return null;
  return Math.max(0, Math.floor((now - time) / 1000));
}

export function textoSenal(seconds, live) {
  if (seconds == null) return 'Esperando primer reporte GPS';
  const age =
    seconds < 60
      ? seconds + ' s'
      : seconds < 3600
        ? Math.floor(seconds / 60) + ' min'
        : Math.floor(seconds / 3600) + ' h';
  return (live ? 'En vivo' : 'Última señal') + ' · hace ' + age;
}

export function marcadorFlota(v, now, staleAfterSeconds = 120) {
  if (v.latitud == null || v.longitud == null) return null;
  const latitude = Number(v.latitud),
    longitude = Number(v.longitud);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    return null;
  const age = edadGps(v.ultima_ubicacion, now);
  const live = v.estado_gps === 'actualizado' && age != null && age <= staleAfterSeconds;
  return {
    id: v.entrega_id,
    kind: 'vehicle',
    coordinate: { latitude, longitude },
    heading: v.rumbo_grados,
    title: v.placa,
    stale: !live,
    description: textoSenal(age, live),
  };
}

export function coincideVehiculo(v, query) {
  const normalize = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  return normalize([v.placa, v.ruta, v.destino].filter(Boolean).join(' ')).includes(
    normalize(query.trim()),
  );
}
