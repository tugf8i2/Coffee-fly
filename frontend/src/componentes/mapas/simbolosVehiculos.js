export const truckImages = {
  camion: require('./camion.png'),
  'camion-atrasado': require('./camion-atrasado.png'),
};

export const truckLayout = {
  'icon-image': ['get', 'image'],
  'icon-size': ['get', 'scale'],
  'icon-rotate': ['get', 'heading'],
  'icon-rotation-alignment': 'map',
  'icon-allow-overlap': true,
  'symbol-sort-key': ['get', 'priority'],
};
export const plateLayout = {
  'text-field': ['get', 'plate'],
  'text-size': 13,
  'text-anchor': 'top',
  'text-offset': [0, 1.6],
  'symbol-sort-key': ['get', 'priority'],
};
export const platePaint = {
  'text-color': '#ffffff',
  'text-halo-color': '#15241f',
  'text-halo-width': 2,
};

export function vehicleFeatures(markers) {
  return {
    type: 'FeatureCollection',
    features: markers
      .filter(
        (m) =>
          m.kind === 'vehicle' &&
          m.id != null &&
          m.coordinate?.latitude != null &&
          m.coordinate?.longitude != null &&
          Math.abs(m.coordinate.latitude) <= 90 &&
          Math.abs(m.coordinate.longitude) <= 180,
      )
      .map((m) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [Number(m.coordinate.longitude), Number(m.coordinate.latitude)],
        },
        properties: {
          key: String(m.id),
          plate: m.title || '',
          description: m.description || '',
          heading: Number(m.heading) || 0,
          image: m.stale ? 'camion-atrasado' : 'camion',
          scale: (m.size || 42) / 80,
          priority: m.selected ? 0 : 1,
        },
      })),
  };
}
