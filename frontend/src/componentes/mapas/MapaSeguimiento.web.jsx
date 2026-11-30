import MapaViaje from './MapaViaje';
import { trackingFitKey } from '../../servicios/presentacionSeguimiento';

export default function MapaSeguimiento({
  deliveryId,
  mapTheme,
  plate,
  routeName,
  destinationName,
  destinationLabel = 'Destino',
  destination,
  navigationRoute = [],
  position,
  coordinatorTheme = false,
  style,
}) {
  const trail = position.points.map((point) => ({
    latitude: Number(point.latitud),
    longitude: Number(point.longitud),
  }));
  const route = [
    ...trail,
    ...navigationRoute.filter(
      (point) => Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude),
    ),
  ];
  const last = position.point;
  const vehicle = last
    ? { latitude: Number(last.latitud), longitude: Number(last.longitud) }
    : null;
  const markers = [
    vehicle
      ? {
          id: 'vehicle',
          kind: 'vehicle',
          coordinate: vehicle,
          heading: last.rumbo_grados,
          title: plate || 'Conductor',
          stale: position.stale || position.degraded,
          color: position.stale || position.degraded ? '#b76a00' : '#155eef',
          description: `${vehicle.latitude.toFixed(6)}, ${vehicle.longitude.toFixed(6)}${last.precision_m != null ? ` · precisión ±${Math.round(last.precision_m)} m` : ''}${last.velocidad_m_s != null ? ` · ${(last.velocidad_m_s * 3.6).toFixed(1)} km/h` : ''}`,
        }
      : null,
    destination
      ? { id: 'destination', coordinate: destination, color: '#c5221f', title: destinationLabel }
      : null,
  ].filter(Boolean);

  return (
    <MapaViaje
      key={deliveryId}
      style={style}
      position={position}
      route={route}
      markers={markers}
      mapTheme={mapTheme}
      destinationName={destinationName}
      routeName={routeName}
      fitKey={trackingFitKey(deliveryId, destination)}
      routeColor={coordinatorTheme ? '#159447' : '#416fe0'}
    />
  );
}
