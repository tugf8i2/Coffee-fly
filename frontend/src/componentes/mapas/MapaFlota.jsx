import { useMemo, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { RUNNING_IN_EXPO_GO } from '../../configuracion/mapasNativos';
import MapaAbierto from './MapaAbierto';
import { coincideVehiculo, marcadorFlota } from '../../servicios/flotaGps';
import usePolling from '../../ganchos/usarSondeo';

const button = {
  paddingVertical: 8,
  paddingHorizontal: 12,
  borderRadius: 16,
  backgroundColor: '#213b32',
};
const lightText = { color: '#fff', fontWeight: '700' };

function Action({ children, onPress }) {
  return (
    <Pressable accessibilityRole="button" style={button} onPress={onPress}>
      <Text style={lightText}>{children}</Text>
    </Pressable>
  );
}

export default function MapaFlota({
  vehicles = [],
  height = 460,
  staleAfterSeconds,
  mapTheme = 'day',
  onDetail,
}) {
  const [selected, setSelected] = useState(null);
  const [follow, setFollow] = useState(false);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [pitch, setPitch] = useState(0);
  const [zoomCommand, setZoomCommand] = useState(null);
  const [now, setNow] = useState(Date.now);
  usePolling(() => setNow(Date.now()), 5000);
  const { width } = useWindowDimensions();
  const compact = height < 300;
  const sidebar = width >= 850 && !compact;
  const dark = mapTheme === 'dark';
  const ink = { color: dark ? '#eef6f0' : '#17372d' };
  const surface = { backgroundColor: dark ? '#14241e' : '#fff' };
  const filtered = useMemo(
    () => vehicles.filter((v) => coincideVehiculo(v, query)),
    [vehicles, query],
  );
  const markers = useMemo(
    () =>
      filtered
        .map((v) => marcadorFlota(v, now, staleAfterSeconds))
        .filter(Boolean)
        .map((m) => ({ ...m, selected: String(m.id) === selected })),
    [filtered, now, selected, staleAfterSeconds],
  );
  const current = filtered.find((v) => String(v.entrega_id) === selected);
  const marker = markers.find((m) => m.selected);
  const select = (id) => {
    setSelected(String(id));
    setFollow(true);
    setExpanded(true);
  };
  const reset = () => {
    setQuery('');
    setSelected(null);
    setFollow(false);
    setExpanded(false);
    setRevision((r) => r + 1);
  };
  const zoom = (delta) => {
    setFollow(false);
    setZoomCommand((c) => ({ id: (c?.id || 0) + 1, delta }));
  };
  const panel = (
    <View style={[surface, { width: sidebar ? 255 : '100%', padding: compact ? 4 : 12, gap: 8 }]}>
      {!compact && (
        <TextInput
          accessibilityLabel="Buscar por placa, ruta o destino"
          placeholder="Buscar placa, ruta o destino"
          placeholderTextColor={dark ? '#afc9be' : '#55675f'}
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setExpanded(true);
            setSelected(null);
            setFollow(false);
            setRevision((r) => r + 1);
          }}
          style={[ink, { borderWidth: 1, borderColor: '#81998b', borderRadius: 10, padding: 9 }]}
        />
      )}
      {current && expanded ? (
        <>
          <Text style={[ink, { fontWeight: '800' }]}>
            {current.placa} · {current.estado_entrega || 'En camino'}
          </Text>
          <Text style={ink}>
            {current.ruta || 'Ruta sin nombre'} · {current.destino || 'Destino pendiente'}
          </Text>
          <Text style={ink}>{marker?.description || 'Esperando primer reporte GPS'}</Text>
          <Action onPress={() => setExpanded(false)}>Plegar detalle</Action>
          {onDetail && <Action onPress={() => onDetail(current.entrega_id)}>Ver viaje</Action>}
        </>
      ) : (
        !compact && (
          <Action onPress={() => setExpanded(!expanded)}>
            {current
              ? 'Ver ' + current.placa
              : (expanded ? 'Ocultar vehículos' : 'Ver vehículos') + ' (' + filtered.length + ')'}
          </Action>
        )
      )}
      {expanded &&
        !current &&
        filtered.slice(0, 8).map((v) => (
          <Action key={v.entrega_id} onPress={() => select(v.entrega_id)}>
            {v.placa} · {v.destino || 'Destino pendiente'}
          </Action>
        ))}
      {expanded && !current && filtered.length > 8 && (
        <Text style={ink}>Busca por placa para acotar los resultados.</Text>
      )}
    </View>
  );
  return (
    <View
      style={{
        width: '100%',
        flexDirection: sidebar ? 'row' : 'column',
        overflow: 'hidden',
        borderRadius: 14,
      }}
    >
      <View style={{ height, minWidth: 0, ...(sidebar ? { flex: 1 } : {}) }}>
        <MapaAbierto
          style={{ flex: 1 }}
          mapTheme={mapTheme}
          markers={markers}
          onVehicleSelect={select}
          onManualMove={() => setFollow(false)}
          camera={{
            fitMode: 'markers',
            fitKey: 'flota-' + revision,
            follow: follow && Boolean(marker),
            followMarkerId: selected,
            pitch,
            zoom: 15,
            zoomCommand,
            maxZoom: 16,
            padding: 48,
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: 10,
            left: 10,
            right: 10,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
          }}
          pointerEvents="box-none"
        >
          <Text style={[lightText, button]}>
            {marker
              ? marker.description
              : markers.length
                ? markers.filter((m) => !m.stale).length + ' con señal reciente'
                : 'Sin posiciones GPS'}
          </Text>
          <Action onPress={reset}>Encuadrar flota</Action>
        </View>
        {!compact && (
          <View
            style={{
              position: 'absolute',
              bottom: Platform.OS === 'web' ? 113 : 36,
              right: 10,
              gap: 6,
            }}
          >
            {(Platform.OS === 'web' || !RUNNING_IN_EXPO_GO) && (
              <Action onPress={() => setPitch(pitch ? 0 : 45)}>
                {pitch ? 'Vista 2D' : 'Vista 3D'}
              </Action>
            )}
            {Platform.OS !== 'web' && (
              <>
                <Action onPress={() => zoom(1)}>＋</Action>
                <Action onPress={() => zoom(-1)}>−</Action>
              </>
            )}
          </View>
        )}
      </View>
      {(!compact || current) && panel}
    </View>
  );
}
