import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import CapaVehiculos from './CapaVehiculos.web';
const EMPTY_ROUTE = [];

import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  MAPLIBRE_WORKER_URL,
  OPEN_MAP_STYLE_URL,
  OPEN_MAP_DARK_STYLE_URL,
} from '../../configuracion/mapaAbierto';

const validCoordinate = (coordinate) => Number.isFinite(Number(coordinate?.latitude))
  && Number.isFinite(Number(coordinate?.longitude))
  && Number(coordinate.latitude) >= -90 && Number(coordinate.latitude) <= 90
  && Number(coordinate.longitude) >= -180 && Number(coordinate.longitude) <= 180;
const lngLat = (coordinate) => [Number(coordinate.longitude), Number(coordinate.latitude)];
const markerSignature = (marker) => [marker.kind, marker.size, marker.color, marker.draggable, Boolean(marker.title || marker.description)].join('|');
const MAX_LOAD_RETRIES = 2;

export default function MapaAbierto({ camera = {}, controlsRef, mapTheme = 'day', showNavigationControls = true, fallback, markers = [], onVehicleSelect, onError, onManualMove, onMultiTouchStart, onMultiTouchEnd, onBearingChange, onMapPress, onMarkerDragEnd, route = EMPTY_ROUTE, routeColor = '#3214d6', routeWidth = 7, style }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const loadedMapRef = useRef(null);
  const markerRecordsRef = useRef(new Map());
  const routeFitKeyRef = useRef(null);
  const markerFitKeyRef = useRef(null);
  const lastFollow = useRef(null);
  const animationRef = useRef(null);
  const startAnimationRef = useRef(() => {});
  const reportedFatalRef = useRef('');
  const callbackRef = useRef({ onError, onManualMove, onMultiTouchStart, onMultiTouchEnd, onBearingChange, onMapPress, onMarkerDragEnd });
  const navigationAnchorRef = useRef(null);
  navigationAnchorRef.current = markers.find((item) => String(item.id) === String(camera.followMarkerId))?.coordinate;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [fatalError, setFatalError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  callbackRef.current = { onError, onManualMove, onMultiTouchStart, onMultiTouchEnd, onBearingChange, onMapPress, onMarkerDragEnd };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    let disposed = false;
    loadedMapRef.current = null;
    let loaded = false;
    let failed = false;
    let map;
    let retryTimer;
    let transientErrorTimer;
    let lastReportedError = '';
    let lastReportedAt = 0;
    const initialCoordinate = [...route].reverse().find(validCoordinate)
      || markers.find((item) => validCoordinate(item.coordinate))?.coordinate;
    const reportFatal = (failure) => {
      if (disposed || failed) return;
      failed = true;
      const message = failure?.message || failure || 'No fue posible cargar el mapa abierto.';
      if (reportedFatalRef.current !== message) {
        reportedFatalRef.current = message;
        callbackRef.current.onError?.(message);
      }
      if (retryCount < MAX_LOAD_RETRIES) {
        setError(`${message} Reintentando...`);
        retryTimer = setTimeout(() => {
          if (!disposed) setRetryCount((value) => value + 1);
        }, 1000 * (retryCount + 1));
      } else {
        setError('');
        setFatalError(message);
      }
    };
    try {
      // Expo exporta el bundle principal, pero no el worker calculado por el
      // import.meta.url de MapLibre. Fijar una URL publica evita que Nginx
      // responda index.html al solicitar maplibre-gl-worker.mjs.
      maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);
      map = new maplibregl.Map({
        container: containerRef.current,
        style: mapTheme === 'dark' ? OPEN_MAP_DARK_STYLE_URL : OPEN_MAP_STYLE_URL,
        center: initialCoordinate ? lngLat(initialCoordinate) : DEFAULT_MAP_CENTER,
        zoom: initialCoordinate ? 15 : DEFAULT_MAP_ZOOM,
        touchZoomRotate: camera.followMarkerId === 'navigation-anchor' ? false : true,
        touchPitch: camera.followMarkerId === 'navigation-anchor' ? false : true,
        attributionControl: false,
      });
    } catch (mapError) {
      reportFatal(mapError?.message || 'Este navegador no pudo iniciar el mapa.');
      return () => { disposed = true; clearTimeout(retryTimer); };
    }
    setReady(false);
    setError('');
    setFatalError('');
    lastFollow.current = null;
    routeFitKeyRef.current = null;
    markerFitKeyRef.current = null;
    const loadTimer = setTimeout(() => reportFatal('No fue posible cargar el mapa abierto.'), 12000);
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© OpenStreetMap contributors · OpenFreeMap' }));
    if (showNavigationControls) map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), 'bottom-right');
    [
      ['.maplibregl-ctrl-zoom-in', 'Acercar mapa'],
      ['.maplibregl-ctrl-zoom-out', 'Alejar mapa'],
      ['.maplibregl-ctrl-compass', 'Restablecer orientación del mapa'],
    ].forEach(([selector, label]) => {
      const control = containerRef.current?.querySelector(selector);
      control?.setAttribute('aria-label', label);
      control?.setAttribute('title', label);
    });
    map.getCanvas().setAttribute('aria-label', 'Superficie interactiva del mapa');
    map.on('load', () => {
      loadedMapRef.current = map;
      loaded = true;
      failed = false;
      clearTimeout(loadTimer);
      clearTimeout(retryTimer);
      setReady(true);
      setError('');
      setFatalError('');
      reportedFatalRef.current = '';
    });
    map.on('click', (event) => callbackRef.current.onMapPress?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng }));
    let multiTouch = false;
    let restoreDragPan = false;
    let gesture = null;
    const canvas = map.getCanvas();
    const blockNativeGesture = (event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const startMultiTouch = (event) => {
      if (camera.followMarkerId !== 'navigation-anchor' || event.touches.length < 2 || multiTouch) return;
      multiTouch = true;
      map.stop();
      restoreDragPan = map.dragPan.isEnabled();
      if (restoreDragPan) map.dragPan.disable();
      const [first, second] = event.touches;
      gesture = {
        distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
        middleY: (first.clientY + second.clientY) / 2,
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
      };
      if (validCoordinate(navigationAnchorRef.current)) map.jumpTo({ center: lngLat(navigationAnchorRef.current) });
      callbackRef.current.onMultiTouchStart?.();
      blockNativeGesture(event);
    };
    const moveMultiTouch = (event) => {
      if (!multiTouch) return;
      if (!gesture || event.touches.length < 2) {
        blockNativeGesture(event);
        return;
      }
      const [first, second] = event.touches;
      const distance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
      const middleY = (first.clientY + second.clientY) / 2;
      const anchor = navigationAnchorRef.current;
      map.jumpTo({
        center: validCoordinate(anchor) ? lngLat(anchor) : map.getCenter(),
        zoom: Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), gesture.zoom + Math.log2(Math.max(distance, 1) / Math.max(gesture.distance, 1)))),
        pitch: Math.max(map.getMinPitch(), Math.min(map.getMaxPitch(), gesture.pitch + (gesture.middleY - middleY) * 0.12)),
        bearing: gesture.bearing,
      });
      blockNativeGesture(event);
    };
    const finishMultiTouch = (event) => {
      if (!multiTouch) return;
      blockNativeGesture(event);
      if (event.touches.length) return;
      multiTouch = false;
      gesture = null;
      if (restoreDragPan) map.dragPan.enable();
      restoreDragPan = false;
      callbackRef.current.onMultiTouchEnd?.();
    };
    containerRef.current.addEventListener('touchstart', startMultiTouch, { capture: true, passive: false });
    containerRef.current.addEventListener('touchmove', moveMultiTouch, { capture: true, passive: false });
    containerRef.current.addEventListener('touchend', finishMultiTouch, { capture: true, passive: false });
    containerRef.current.addEventListener('touchcancel', finishMultiTouch, { capture: true, passive: false });
    map.on('dragstart', () => { if (!multiTouch) callbackRef.current.onManualMove?.('drag'); });
    map.on('zoomstart', (event) => { if (event.originalEvent && !multiTouch) callbackRef.current.onManualMove?.('zoom'); });
    map.on('rotatestart', (event) => { if (event.originalEvent && !multiTouch) callbackRef.current.onManualMove?.('rotate'); });
    map.on('rotate', () => callbackRef.current.onBearingChange?.(map.getBearing()));
    map.on('error', (event) => {
      const message = event.error?.message || 'No fue posible actualizar el mapa.';
      if (!loaded) return;
      const now = Date.now();
      if (message === lastReportedError && now - lastReportedAt < 10000) return;
      lastReportedError = message;
      lastReportedAt = now;
      callbackRef.current.onError?.(message);
      setError('Algunos datos del mapa no se pudieron cargar. Se seguirá intentando.');
      clearTimeout(transientErrorTimer);
      if (restoreDragPan) map.dragPan.enable();
      transientErrorTimer = setTimeout(() => { if (!disposed) setError(''); }, 5000);
    });
    mapRef.current = map;
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => map.resize());
    resizeObserver?.observe(containerRef.current);
    let lastFrame = 0;
    const animate = (time) => {
      let moving = false;
      const factor = Math.min(1, (time - lastFrame) / 280);
      markerRecordsRef.current.forEach((record) => {
        const longitudeDelta = record.target[0] - record.current[0];
        const latitudeDelta = record.target[1] - record.current[1];
        if (Math.abs(longitudeDelta) < 0.0000001 && Math.abs(latitudeDelta) < 0.0000001) {
          record.current = record.target;
          record.marker.setLngLat(record.current);
          return;
        }
        moving = true;
        record.current = [
          record.current[0] + longitudeDelta * factor,
          record.current[1] + latitudeDelta * factor,
        ];
        record.marker.setLngLat(record.current);
      });
      lastFrame = time;
      animationRef.current = moving ? requestAnimationFrame(animate) : null;
    };
    startAnimationRef.current = () => {
      if (animationRef.current != null) return;
      lastFrame = performance.now();
      animationRef.current = requestAnimationFrame(animate);
    };
    return () => {
      disposed = true;
      containerRef.current?.removeEventListener('touchstart', startMultiTouch, true);
      containerRef.current?.removeEventListener('touchmove', moveMultiTouch, true);
      containerRef.current?.removeEventListener('touchend', finishMultiTouch, true);
      containerRef.current?.removeEventListener('touchcancel', finishMultiTouch, true);
      resizeObserver?.disconnect();
      clearTimeout(loadTimer);
      clearTimeout(retryTimer);
      clearTimeout(transientErrorTimer);
      if (animationRef.current != null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
      startAnimationRef.current = () => {};
      markerRecordsRef.current.clear();
      map.remove();
      mapRef.current = null;
      if (loadedMapRef.current === map) loadedMapRef.current = null;
    };
  }, [retryCount, mapTheme]);

  useEffect(() => {
    if (!ready || !controlsRef || !mapRef.current) return undefined;
    const map=mapRef.current;
    controlsRef.current={
      zoomIn:()=>{callbackRef.current.onManualMove?.('zoom');map.zoomIn();},
      zoomOut:()=>{callbackRef.current.onManualMove?.('zoom');map.zoomOut();},
      north:()=>{callbackRef.current.onManualMove?.('rotate');map.resetNorth();},
      centerAt:(coordinate, bearing, preserveZoom=false)=>{
        if (!validCoordinate(coordinate)) return;
        map.easeTo({ center: lngLat(coordinate), zoom: preserveZoom ? map.getZoom() : Math.max(map.getZoom(), 17), bearing: Number(bearing || 0), duration: 450, essential: true });
      },
    };
    return () => {controlsRef.current=null;};
  },[ready,controlsRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || loadedMapRef.current !== map) return;
    const coordinates = route.filter(validCoordinate).map(lngLat);
    const data = coordinates.length > 1
      ? { type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: {} }
      : { type: 'FeatureCollection', features: [] };
    if (map.getSource('coffee-fly-route')) map.getSource('coffee-fly-route').setData(data);
    else {
      map.addSource('coffee-fly-route', { type: 'geojson', data });
      map.addLayer({ id: 'coffee-fly-route-border', type: 'line', source: 'coffee-fly-route', paint: { 'line-color': '#fff', 'line-width': 11, 'line-opacity': 0.94 } });
      map.addLayer({ id: 'coffee-fly-route-line', type: 'line', source: 'coffee-fly-route', paint: { 'line-color': routeColor, 'line-width': 7 } });
    }
    map.setPaintProperty('coffee-fly-route-line', 'line-color', routeColor);
    map.setPaintProperty('coffee-fly-route-line', 'line-width', routeWidth);
    map.setPaintProperty('coffee-fly-route-border', 'line-width', routeWidth + 4);
    if (!camera.follow && camera.fitMode === 'route' && coordinates.length > 1 && routeFitKeyRef.current !== camera.fitKey) {
      routeFitKeyRef.current = camera.fitKey;
      const bounds = coordinates.reduce((value, coordinate) => value.extend(coordinate), new maplibregl.LngLatBounds(coordinates[0], coordinates[0]));
      map.fitBounds(bounds, { padding: camera.padding || 60, maxZoom: camera.maxZoom || 18, duration: 500 });
    }
  }, [camera.fitKey, camera.fitMode, camera.maxZoom, camera.padding, ready, route, routeColor, routeWidth]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || loadedMapRef.current !== map) return;
    const visible = markers.filter((item) => item.id != null && validCoordinate(item.coordinate));
    const active = new Set(visible.map((item) => String(item.id)));
    markerRecordsRef.current.forEach((record, id) => {
      if (!active.has(id)) { record.marker.remove(); markerRecordsRef.current.delete(id); }
    });
    visible.filter(item => item.kind !== 'vehicle').forEach((item) => {
      const id = String(item.id);
      const coordinate = lngLat(item.coordinate);
      let record = markerRecordsRef.current.get(id);
      if (record && record.signature !== markerSignature(item)) {
        record.marker.remove(); markerRecordsRef.current.delete(id); record = null;
      }
      if (!record) {
        const element = document.createElement('div');
        if (item.kind === 'vehicle-location') {
          // Conserva la coordenada para el seguimiento de cámara sin dibujar un segundo cursor.
          element.style.cssText = 'width:1px;height:1px;opacity:0;pointer-events:none';
        } else if (item.kind === 'destination') {
          element.style.cssText = 'width:44px;height:58px;filter:drop-shadow(0 2px 4px #0004)';
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 44 58');
          const pin = document.createElementNS(svg.namespaceURI, 'path');
          pin.setAttribute('d', 'M22 56S2 34 2 22a20 20 0 0 1 40 0c0 12-20 34-20 34Z');
          pin.setAttribute('fill', item.color || '#c7333b'); pin.setAttribute('stroke', '#fff'); pin.setAttribute('stroke-width', '3');
          const center = document.createElementNS(svg.namespaceURI, 'circle');
          center.setAttribute('cx', '22'); center.setAttribute('cy', '22'); center.setAttribute('r', '8'); center.setAttribute('fill', '#fff');
          svg.append(pin, center); element.appendChild(svg);
        } else {
          const size = item.kind === 'selected' ? 28 : 22;
          element.style.cssText = `width:${size}px;height:${size}px;border:3px solid #fff;border-radius:50%;background:${item.color || '#b42318'};box-shadow:0 2px 7px #0006`;
        }
        const interactive = Boolean(item.draggable || item.title || item.description);
        element.setAttribute('role', interactive ? 'button' : 'img');
        element.setAttribute('aria-label', `${item.title || 'Punto del mapa'}${item.draggable ? ', marcador arrastrable' : ''}`);
        if (interactive) element.tabIndex = 0;
        const marker = new maplibregl.Marker({ element, anchor: item.kind === 'destination' ? 'bottom' : 'center', draggable: Boolean(item.draggable) }).setLngLat(coordinate).addTo(map);
        let titleElement;
        let descriptionElement;
        if (item.title || item.description) {
          const content = document.createElement('div');
          titleElement = document.createElement('strong'); titleElement.textContent = item.title || ''; content.appendChild(titleElement);
          descriptionElement = document.createElement('div'); descriptionElement.textContent = item.description || ''; content.appendChild(descriptionElement);
          marker.setPopup(new maplibregl.Popup({ offset: 18 }).setDOMContent(content));
          element.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); marker.togglePopup(); }
          });
        }
        if (item.draggable) marker.on('dragend', () => {
          const value = marker.getLngLat();
          record.current = [value.lng, value.lat];
          record.target = record.current;
          callbackRef.current.onMarkerDragEnd?.(item.id, { latitude: value.lat, longitude: value.lng });
        });
        record = { marker, element, titleElement, descriptionElement, current: coordinate, target: coordinate, signature: markerSignature(item) };
        markerRecordsRef.current.set(id, record);
      } else {
        record.target = coordinate;
        startAnimationRef.current();
      }
      if (record.titleElement) record.titleElement.textContent = item.title || '';
      if (record.descriptionElement) record.descriptionElement.textContent = item.description || '';
    });
    const coordinates = visible.map((item) => lngLat(item.coordinate));
    if (camera.fitMode === 'markers' && coordinates.length && markerFitKeyRef.current !== camera.fitKey) {
      markerFitKeyRef.current = camera.fitKey;
      if (coordinates.length === 1) map.easeTo({ center: coordinates[0], zoom: camera.zoom || 15, duration: 450 });
      else {
        const bounds = coordinates.reduce((value, coordinate) => value.extend(coordinate), new maplibregl.LngLatBounds(coordinates[0], coordinates[0]));
        map.fitBounds(bounds, { padding: camera.padding || 45, maxZoom: camera.maxZoom || 16, duration: 500 });
      }
    }
    const followed = visible.find(m => String(m.id) === String(camera.followMarkerId));
    if (camera.follow && followed) routeFitKeyRef.current = camera.fitKey;
    const followKey = camera.follow && followed ? [followed.id, ...lngLat(followed.coordinate), camera.bearing, camera.zoom, camera.pitch].join('|') : null;
    if (followKey && lastFollow.current !== followKey) map.easeTo({
      center: lngLat(followed.coordinate),
      zoom: Math.max(camera.zoom || 17, map.getZoom()),
      bearing: Number(camera.bearing || 0),
      pitch: camera.pitch ?? map.getPitch(),
      duration: 250,
      essential: false,
    });
    lastFollow.current = followKey;
  }, [camera.bearing, camera.fitKey, camera.fitMode, camera.follow, camera.followMarkerId, camera.maxZoom, camera.padding, camera.pitch, camera.zoom, markers, ready]);

  useEffect(() => {
    if (ready && camera.pitch != null) mapRef.current?.easeTo({ pitch: camera.pitch || 0, duration: 240 });
  }, [ready, camera.pitch, camera.fitMode]);

  return <View style={[{ width: '100%', overflow: 'hidden' }, style]}>
    <div ref={containerRef} role="region" tabIndex={0} aria-label="Mapa abierto interactivo de Coffee Fly. Usa los controles para acercar, alejar y orientar." style={{ width: '100%', height: '100%', background: '#e8efe9' }} />
    {ready && loadedMapRef.current && markers.some(m => m.kind === 'vehicle') && <CapaVehiculos map={loadedMapRef.current} markers={markers} onSelect={onVehicleSelect} onError={setError} />}
    {error ? <Text accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 12, bottom: 12, color: '#a02b1f', backgroundColor: '#fff', padding: 6 }}>{error}</Text> : null}
    {fatalError ? <View style={{ position: 'absolute', inset: 0, backgroundColor: '#e8efe9', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      {fallback || <Text style={{ color: '#526451', textAlign: 'center' }}>Mapa sin conexión. Las coordenadas GPS continúan disponibles.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Reintentar cargar el mapa" onPress={() => { reportedFatalRef.current = ''; setFatalError(''); setRetryCount(0); }} style={{ marginTop: 12, backgroundColor: '#386641', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 }}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>Reintentar mapa</Text>
      </Pressable>
    </View> : null}
  </View>;
}
