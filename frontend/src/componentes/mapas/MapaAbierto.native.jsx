import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { OPEN_MAP_DARK_STYLE_URL, OPEN_MAP_STYLE_URL } from '../../configuracion/mapaAbierto';
import { RUNNING_IN_EXPO_GO } from '../../configuracion/mapasNativos';

import MapaAbiertoWebView from './MapaAbiertoWebView.native';

const EMPTY_ROUTE = [];

let MapLibre;
let CapaVehiculos;
if (!RUNNING_IN_EXPO_GO) {
  try {
    MapLibre = require('@maplibre/maplibre-react-native');
    CapaVehiculos = require('./CapaVehiculos.native').default;
  } catch {
    MapLibre = null;
  }
}

const valid = (coordinate) => Number.isFinite(Number(coordinate?.latitude))
  && Number.isFinite(Number(coordinate?.longitude))
  && Number(coordinate.latitude) >= -90 && Number(coordinate.latitude) <= 90
  && Number(coordinate.longitude) >= -180 && Number(coordinate.longitude) <= 180;
const lngLat = (coordinate) => [Number(coordinate.longitude), Number(coordinate.latitude)];

function MapaNativo({ camera = {}, completedRoute = EMPTY_ROUTE, mapStyleUrl, mapTheme = 'day', showNavigationControls = true, markers = [], onVehicleSelect, onError, onManualMove, onMapPress, rotateEnabled = true, route = EMPTY_ROUTE, routeColor = '#3214d6', routeWidth = 6, style }) {
  const cameraRef = useRef(null);
  const appliedFitKeyRef = useRef(null);
  const appliedZoomCommandRef = useRef(null);
  const currentZoomRef = useRef(Number(camera.zoom) || 15);
  const [loaded, setLoaded] = useState(false);
  const routeCoordinates = useMemo(() => route.filter(valid).map(lngLat), [route]);
  const completedCoordinates = useMemo(() => completedRoute.filter(valid).map(lngLat), [completedRoute]);
  const followed = markers.find((marker) => String(marker.id) === String(camera.followMarkerId) && valid(marker.coordinate));
  const padding = useMemo(() => {
    if (typeof camera.padding !== 'number') return camera.padding;
    const margin = camera.padding;
    return { top: margin, bottom: margin, left: margin, right: margin };
  }, [camera.padding]);
  const routeShape = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: routeCoordinates },
  };
  const completedShape = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: completedCoordinates },
  };

  useEffect(() => {
    if (!loaded || !cameraRef.current) return;
    if (camera.follow && followed) {
      appliedFitKeyRef.current = camera.fitKey;
      cameraRef.current.easeTo({
        center: lngLat(followed.coordinate),
        zoom: camera.zoom || 17,
        bearing: Number(camera.bearing || 0),
        pitch: Number(camera.pitch || 0),
        padding: camera.followPadding || padding,
        duration: 250,
      });
      return;
    }
    const positions = camera.fitMode === 'markers' ? markers.filter(m => valid(m.coordinate)).map(m => lngLat(m.coordinate)) : routeCoordinates;
    if (positions.length && appliedFitKeyRef.current !== camera.fitKey) {
      appliedFitKeyRef.current = camera.fitKey;
      if (positions.length === 1) {
        cameraRef.current.easeTo({ center: positions[0], zoom: camera.zoom || 15, duration: 300 });
        return;
      }
      const longitudes = positions.map(([longitude]) => longitude);
      const latitudes = positions.map(([, latitude]) => latitude);
      cameraRef.current.fitBounds(
        [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)],
        { padding, duration: 500 },
      );
    }
  }, [camera.bearing, camera.fitKey, camera.fitMode, camera.follow, camera.followPadding, padding, camera.pitch, camera.zoom, followed, loaded, markers, routeCoordinates]);

  useEffect(() => {
    const command = camera.zoomCommand;
    if (!loaded || !cameraRef.current || !command || appliedZoomCommandRef.current === command.id) return;
    appliedZoomCommandRef.current = command.id;
    const nextZoom = Math.max(3, Math.min(19, currentZoomRef.current + Number(command.delta || 0)));
    currentZoomRef.current = nextZoom;
    cameraRef.current.zoomTo(nextZoom, { duration: 180 });
  }, [camera.zoomCommand, loaded]);

  useEffect(() => {
    if (loaded && camera.pitch != null) cameraRef.current?.easeTo({ pitch: camera.pitch || 0, duration: 240 });
  }, [loaded, camera.pitch, camera.fitMode]);
  const initial = followed?.coordinate || route.find(valid) || markers.find((marker) => valid(marker.coordinate))?.coordinate;
  const { Camera, GeoJSONSource, Layer, Map, Marker } = MapLibre;
  return <Map
    style={style}
    mapStyle={mapStyleUrl || (mapTheme === 'dark' ? OPEN_MAP_DARK_STYLE_URL : OPEN_MAP_STYLE_URL)}
    attribution
    logo={false}
    compass={showNavigationControls}
    dragPan
    touchZoom
    doubleTapZoom
    doubleTapHoldZoom
    touchRotate={rotateEnabled}
    touchPitch
    androidView="surface"
    onTouchStart={() => onManualMove?.('touch')}
    onPress={(event) => {
      const coordinate = event.nativeEvent?.lngLat;
      if (coordinate) onMapPress?.({ longitude: coordinate[0], latitude: coordinate[1] });
    }}
    onRegionWillChange={(event) => {
      if (event.nativeEvent?.userInteraction || event.userInteraction) onManualMove?.('move');
    }}
    onRegionDidChange={(event) => {
      const nextZoom = Number(event.nativeEvent?.zoom ?? event.zoom);
      if (Number.isFinite(nextZoom)) currentZoomRef.current = nextZoom;
    }}
    onDidFinishLoadingMap={() => setLoaded(true)}
    onDidFailLoadingMap={() => onError?.('No fue posible cargar las calles del mapa.')}
  >
    <Camera ref={cameraRef} initialViewState={{ center: initial ? lngLat(initial) : [-74.2973, 4.5709], zoom: initial ? 15 : 5 }} />
    {routeCoordinates.length > 1 ? <GeoJSONSource id="coffee-fly-route" data={routeShape}>
      <Layer id="coffee-fly-route-border" type="line" paint={{ 'line-color': '#fff', 'line-width': routeWidth + 4, 'line-opacity': 0.94 }} />
      <Layer id="coffee-fly-route-line" type="line" paint={{ 'line-color': routeColor, 'line-width': routeWidth }} />
    </GeoJSONSource> : null}
    {completedCoordinates.length > 1 ? <GeoJSONSource id="coffee-fly-completed-route" data={completedShape}>
      <Layer id="coffee-fly-completed-route-line" type="line" paint={{ 'line-color': '#7b8f80', 'line-width': 7, 'line-opacity': 0.95 }} />
    </GeoJSONSource> : null}
    {markers.some(m => m.kind === 'vehicle') && <CapaVehiculos markers={markers} onSelect={onVehicleSelect} />}
    {markers.filter(marker => marker.kind !== 'vehicle' && marker.id != null && valid(marker.coordinate)).map(marker => <Marker key={String(marker.id)} id={String(marker.id)} lngLat={lngLat(marker.coordinate)}>
      {marker.kind === 'destination' ? <Svg accessibilityLabel={marker.title || 'Destino'} width={44} height={58} viewBox="0 0 44 58"><Path d="M22 56S2 34 2 22a20 20 0 0 1 40 0c0 12-20 34-20 34Z" fill={marker.color || '#c7333b'} stroke="#fff" strokeWidth={3}/><Circle cx={22} cy={22} r={8} fill="#fff"/></Svg>
        : <View accessibilityLabel={marker.title || 'Destino'} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: marker.color || '#b42318', borderWidth: 3, borderColor: '#fff' }} />}
    </Marker>)}
  </Map>;
}

export default function MapaAbierto(props) {
  if (RUNNING_IN_EXPO_GO) return <MapaAbiertoWebView {...props} />;
  if (!MapLibre?.Map || props.markers?.some((marker) => marker.draggable)) return <MapaAbiertoWebView {...props} />;
  return <MapaNativo {...props} />;
}
