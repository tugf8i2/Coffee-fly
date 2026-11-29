import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import MapaAbierto from './MapaAbierto';
import { edadGps, textoSenal } from '../../servicios/flotaGps';
import { RUNNING_IN_EXPO_GO } from '../../configuracion/mapasNativos';

export default function MapaViaje({
  markers,
  route,
  position,
  destinationName,
  routeName,
  fitKey,
  mapTheme,
  fallback,
  routeColor,
  style,
}) {
  const [follow, setFollow] = useState(true);
  const [revision, setRevision] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [zoomCommand, setZoomCommand] = useState(null);
  const [expanded, setExpanded] = useState(true);
  const dark = mapTheme === 'dark';
  const surface = { backgroundColor: dark ? '#14241e' : '#fff' };
  const ink = { color: dark ? '#fff' : '#18362b', fontWeight: '700' };
  const vehicle = markers.find((m) => m.kind === 'vehicle');
  const age = edadGps(position.point?.registrada_en);
  const live = age != null && !position.stale && !position.degraded;
  const control = (title, label, action) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={action}
      style={[
        surface,
        {
          borderRadius: 18,
          minHeight: 38,
          minWidth: 38,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 10,
        },
      ]}
    >
      <Text style={ink}>{title}</Text>
    </Pressable>
  );
  const zoom = (delta) => {
    setFollow(false);
    setZoomCommand((value) => ({ id: (value?.id || 0) + 1, delta }));
  };
  return (
    <View>
      <View style={[{ width: '100%', height: 430, overflow: 'hidden', borderRadius: 14 }, style]}>
        <MapaAbierto
          style={{ flex: 1 }}
          mapTheme={mapTheme}
          route={route}
          routeColor={routeColor}
          markers={markers}
          fallback={fallback}
          camera={{
            fitMode: route.length > 1 ? 'route' : 'markers',
            fitKey: fitKey + ':' + revision,
            follow: follow && Boolean(vehicle),
            followMarkerId: 'vehicle',
            pitch,
            zoomCommand,
            zoom: 16,
            maxZoom: 17,
            padding: 42,
          }}
          onVehicleSelect={() => {
            setExpanded(true);
            setFollow(true);
          }}
          onManualMove={() => setFollow(false)}
        />
        <Text
          style={[
            surface,
            ink,
            {
              position: 'absolute',
              left: 10,
              top: 10,
              borderRadius: 14,
              paddingHorizontal: 10,
              paddingVertical: 7,
            },
          ]}
        >
          {textoSenal(age, live)}
        </Text>
        <View style={{ position: 'absolute', right: 10, top: 10, gap: 6 }}>
          {control('Ruta', 'Encuadrar ruta completa', () => {
            setFollow(false);
            setRevision((r) => r + 1);
          })}
          {(!RUNNING_IN_EXPO_GO || Platform.OS === 'web') &&
            control(pitch ? '2D' : '3D', 'Cambiar perspectiva', () => setPitch(pitch ? 0 : 45))}
          {Platform.OS !== 'web' && (
            <>
              {control('＋', 'Acercar mapa', () => zoom(1))}
              {control('−', 'Alejar mapa', () => zoom(-1))}
            </>
          )}
          {vehicle && !follow && control('Centrar', 'Centrar vehículo', () => setFollow(true))}
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel="Detalle del viaje"
        onPress={() => setExpanded((v) => !v)}
        style={[surface, { padding: 12, gap: 4, borderRadius: 12 }]}
      >
        <Text style={ink}>
          {vehicle?.title || 'Vehículo asignado'} · {expanded ? 'Plegar detalle' : 'Ver detalle'}
        </Text>
        {expanded && (
          <>
            <Text style={ink}>
              {routeName || 'Recolección'} → {destinationName || 'Destino pendiente'}
            </Text>
            <Text style={{ color: dark ? '#cbded4' : '#39594c' }}>{position.status}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}
