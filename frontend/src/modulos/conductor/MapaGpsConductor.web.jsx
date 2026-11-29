import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import MapaAbierto from '../../componentes/mapas/MapaAbierto';
import RoutePreview from '../../componentes/mapas/VistaPreviaRuta';

export default function MapaGpsConductor({
  plate,
  controlsRef,
  route = [],
  destination,
  vehicle,
  heading,
  deliveryId,
  mapTheme = 'day',
  offline = false,
}) {
  const [follow, setFollow] = useState(true);
  const [fitRevision, setFitRevision] = useState(0);
  const commands = useRef(null);
  const anchorRef = useRef(null);
  const headingRef = useRef(heading);
  headingRef.current = heading;
  anchorRef.current = vehicle || route.find((point) => Number.isFinite(Number(point?.latitude)) && Number.isFinite(Number(point?.longitude)));
  useEffect(() => setFollow(true), [deliveryId]);
  useEffect(() => {
    controlsRef.current = {
      zoomIn: () => commands.current?.zoomIn?.(),
      zoomOut: () => commands.current?.zoomOut?.(),
      north: () => commands.current?.north?.(),
      center: () => {
        setFollow(true);
        commands.current?.centerAt?.(anchorRef.current, headingRef.current);
      },
      explore: () => setFollow(false),
      fit: () => {
        setFollow(false);
        setFitRevision((current) => current + 1);
      },
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef]);
  return (
    <View style={{ flex: 1 }}>
    <MapaAbierto
      style={{ flex: 1 }}
      controlsRef={commands}
      showNavigationControls={false}
      route={route}
      routeColor="#0878ff"
      routeWidth={13}
      markers={[
        vehicle
          ? {
              id: 'navigation-anchor',
              kind: 'vehicle',
              title: plate || 'Mi vehículo',
              coordinate: anchorRef.current,
              heading,
              color: '#0878ff',
            }
          : null,
        destination
          ? {
              id: 'destination',
              kind: 'destination',
              coordinate: destination,
              color: '#c7333b',
              title: 'Destino actual',
            }
          : null,
      ].filter(Boolean)}
      camera={{
        fitMode: 'route',
        fitKey: `${deliveryId}:${fitRevision}`,
        follow,
        followMarkerId: 'navigation-anchor',
        bearing: heading,
        zoom: 17,
        pitch: 15,
        padding: { top: 190, right: 85, bottom: 160, left: 40 },
      }}
      onManualMove={() => setFollow(false)}
      onMultiTouchStart={() => setFollow(true)}
      mapTheme={mapTheme}
      fallback={<View style={{ flex: 1, justifyContent: 'center', padding: 12 }}>
        <RoutePreview route={route} vehicle={vehicle} destination={destination} />
        <Text style={{ color: '#36523b', textAlign: 'center', marginTop: 12 }}>
          No hay calles guardadas para esta zona. Conéctate y abre el mapa antes de iniciar el viaje.
        </Text>
      </View>}
    />
    {offline ? <Text style={{ position: 'absolute', left: 12, right: 12, bottom: 12, color: '#153b62', backgroundColor: '#fffffff0', padding: 7, borderRadius: 8, textAlign: 'center' }}>
      Sin Internet: se muestran las calles descargadas para la ruta o abiertas previamente.
    </Text> : null}
    </View>
  );
}
