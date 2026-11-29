import { useEffect, useRef, useState } from 'react';
import { Asset } from 'expo-asset';
import { Popup } from 'maplibre-gl';
import { plateLayout, platePaint, truckImages, truckLayout } from './simbolosVehiculos';
import useVehicleSymbols from './usarSimbolosVehiculos';

export default function CapaVehiculos({ map, markers, onSelect, onError }) {
  const data = useVehicleSymbols(markers);
  const select = useRef(onSelect);
  select.current = onSelect;
  const [activeMap, setActiveMap] = useState(null);
  useEffect(() => {
    let disposed = false;
    let popup;
    const hit = (event) => {
      const feature = event.features[0];
      if (!feature) return;
      if (select.current) {
        select.current(feature.properties.key);
        return;
      }
      popup?.remove();
      popup = new Popup({ offset: 18 })
        .setLngLat(feature.geometry.coordinates)
        .setText(
          [feature.properties.plate, feature.properties.description].filter(Boolean).join(' · '),
        )
        .addTo(map);
    };
    async function install() {
      const images = await Promise.all(
        Object.entries(truckImages).map(async ([id, asset]) => {
          const image = await map.loadImage(Asset.fromModule(asset).uri);
          return [id, image.data];
        }),
      );
      if (disposed) return;
      for (const [id, image] of images) if (!map.hasImage(id)) map.addImage(id, image);
      map.addSource('cf-vehiculos', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'cf-camiones',
        source: 'cf-vehiculos',
        type: 'symbol',
        layout: truckLayout,
      });
      map.addLayer({
        id: 'cf-placas',
        source: 'cf-vehiculos',
        type: 'symbol',
        layout: plateLayout,
        paint: platePaint,
      });
      map.on('click', 'cf-camiones', hit);
      map.on('click', 'cf-placas', hit);
      setActiveMap(map);
    }
    install().catch(() => {
      if (!disposed) onError('No se pudieron cargar los vehículos en el mapa.');
    });
    return () => {
      disposed = true;
      popup?.remove();
      if (!map.getStyle()) return;
      for (const id of ['cf-camiones', 'cf-placas']) {
        map.off('click', id, hit);
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource('cf-vehiculos')) map.removeSource('cf-vehiculos');
    };
  }, [map, onError]);
  useEffect(() => {
    if (map === activeMap) map.getSource('cf-vehiculos')?.setData(data);
  }, [activeMap, data, map]);
  return null;
}
