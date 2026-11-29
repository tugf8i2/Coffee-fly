import FeedbackMessage from '../../componentes/comunes/MensajeRetroalimentacion';
import FotoConductor from '../../componentes/comunes/FotoConductor';
import { readDriverValue, writeDriverValue } from '../conductor/almacenConductor';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';

import MapaViaje from '../../componentes/mapas/MapaViaje';
import RoutePreview from '../../componentes/mapas/VistaPreviaRuta';
import DriverEventReporter from '../../componentes/entregas/ReportadorNovedadConductor';
import { API_BASE_URL, fetchApi } from '../../configuracion';
import { RUNNING_IN_EXPO_GO } from '../../configuracion/mapasNativos';
import usePolling from '../../ganchos/usarSondeo';
import useTrackingPosition from '../../ganchos/usarPosicionSeguimiento';
import useKeepNavigationAwake from '../../ganchos/usarPantallaActiva';
import useNavigationSensors from '../../ganchos/usarSensoresNavegacion';
import {
  detenerRastreoSegundoPlano,
  iniciarRastreoSegundoPlano,
  obtenerEstadoGps,
  procesarLecturaGps,
  suscribirLecturasNavegacion,
} from '../../servicios/ubicacionSegundoPlano';
import { canStartTrackingFromGpsResult } from '../../servicios/calidadGps';
import { estaEnLinea, guardarRutaEntrega, obtenerRutaEntrega } from '../../servicios/sinConexion';
import { createOfflineNavigationPackage } from '../../servicios/paqueteNavegacionOffline';
import { styles as defaultStyles } from './SeguimientoVehiculo.styles';
import { conductorModuleStyles } from '../conductor/Conductor.styles';
import { applyTrackingMessage, connectTrackingSocket } from '../../servicios/seguimientoTiempoReal';
import { canCompleteTrip, realtimeLabel, trackingModeLabel } from '../../servicios/presentacionSeguimiento';
import { formatDistance, formatDuration, navigationGreeting, normalizeRouteInstructions, spanishVoiceCapability } from '../../servicios/navegacionVoz';
import { instructionIndexForProgress } from '../conductor/presentacionGps';
import { obtenerCalleActual } from '../../servicios/calleActual';
import { createNavigationEngine } from '../../servicios/motorNavegacionGps';
import { NAVIGATION_STATES, navigationStateLabel, navigationStateReducer } from '../../servicios/estadoNavegacion';
import { apiErrorMessage } from '../../servicios/mensajesApi';
import { createLatestRequestController } from '../../servicios/controlSolicitudes';
import VistaGpsConductor from '../conductor/VistaGpsConductor';
import MapaGpsConductor from '../conductor/MapaGpsConductor';
import { navigationSensorLabel, speedKmhLabel } from '../../servicios/sensoresNavegacion';

const toCoordinate = (latitud, longitud) => ({ latitude: Number(latitud), longitude: Number(longitud) });
const distanceMeters = (first, second) => {
  if (!first || !second) return null;
  const toRadians = (value) => value * Math.PI / 180;
  const deltaLatitude = toRadians(second.latitude - first.latitude);
  const deltaLongitude = toRadians(second.longitude - first.longitude);
  const value = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(toRadians(first.latitude)) * Math.cos(toRadians(second.latitude))
    * Math.sin(deltaLongitude / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, value))));
};
const logGpsStage = (stage, details = {}) => {
  if (__DEV__) console.info(`[Coffee Fly GPS] ${stage}`, details);
};
const voiceProgressKey = (userId, tripId, deliveryId, stage) => (
  `coffee-fly:voice-progress:${userId || 'driver'}:${tripId || 'trip'}:${deliveryId || 'delivery'}:${stage || 'stage'}`
);

export default function SeguimientoVehiculo({ go, token, user, connectionStatus, onDriverRoute, onDriverAction, requestedDelivery, navigationVisible = true, darkMode = false }) {
  const gpsControlsRef = useRef(null);
  const [delivery, setDelivery] = useState(null);
  const [activeDeliveries, setActiveDeliveries] = useState([]);
  const [activeTrip, setActiveTrip] = useState(null);
  const [tracking, setTracking] = useState(null);
  const [route, setRoute] = useState(null);
  const [message, setMessageText] = useState('');
  const [messageType, setMessageType] = useState('info');
  const setMessage = (text, type = 'error') => { setMessageText(text); setMessageType(type); };
  const [gpsState, setGpsState] = useState(null);
  const [realtimeState, setRealtimeState] = useState('disconnected');
  const [confirmingPickup, setConfirmingPickup] = useState(false);
  const [completingTrip, setCompletingTrip] = useState(false);
  const [tripCompleted, setTripCompleted] = useState(false);
  const [navigationStarting, setNavigationStarting] = useState(false);
  const [navigationState, dispatchNavigation] = useReducer(navigationStateReducer, NAVIGATION_STATES.IDLE);
  const [navigationError, setNavigationError] = useState('');
  const [instructionIndex, setInstructionIndex] = useState(0);
  const [followVehicle, setFollowVehicle] = useState(true);
  const [routeFitRequest, setRouteFitRequest] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceIdentifier, setVoiceIdentifier] = useState(null);
  const [voiceStatus, setVoiceStatus] = useState('Comprobando voz en español…');
  const [mapTheme, setMapTheme] = useState(darkMode ? 'dark' : 'day');
  const [currentRoad, setCurrentRoad] = useState('Localizando calle actual...');
  const [navigationPosition, setNavigationPosition] = useState(null);
  const [navigationEngine] = useState(() => createNavigationEngine());
  const automaticStartRef = useRef(null);
  const greetingRef = useRef(null);
  const lastVoicePointRef = useRef(null);
  const announcedInstructionRef = useRef(null);
  const maneuverProgressRef = useRef({ index: 0, minimumDistance: Number.POSITIVE_INFINITY });
  const roadLookupRef = useRef({ requestedAt: 0, coordinate: null, id: 0 });
  const rerouteRef = useRef(0);
  const arrivedTargetRef = useRef(null);
  const completionRef = useRef(false);
  const serverTripLoadedRef = useRef(false);
  const deliveryRef = useRef(requestedDelivery || null);
  const trackingRequestsRef = useRef(null);
  const routeRequestsRef = useRef(null);
  if (!trackingRequestsRef.current) trackingRequestsRef.current = createLatestRequestController();
  if (!routeRequestsRef.current) routeRequestsRef.current = createLatestRequestController();
  const role = String(user?.rol || '').toLowerCase();
  useEffect(() => setMapTheme(darkMode ? 'dark' : 'day'), [darkMode]);
  useKeepNavigationAwake(role === 'conductor' && navigationVisible && Boolean(tracking));
  const navigationSensors = useNavigationSensors({
    active: role === 'conductor' && navigationVisible && Boolean(tracking),
    gpsHeading: navigationPosition?.headingDeg,
    speedMps: navigationPosition?.speedMps,
  });
  const styles = role === 'conductor' ? { ...defaultStyles, ...conductorModuleStyles } : defaultStyles;
  useEffect(() => { if (route?.proveedor) onDriverRoute?.(route); }, [route, onDriverRoute]);
  const pickup = tracking?.recoleccion_latitud != null && tracking?.recoleccion_longitud != null
    ? toCoordinate(tracking.recoleccion_latitud, tracking.recoleccion_longitud)
    : null;
  const cooperative = tracking?.cooperativa_latitud != null && tracking?.cooperativa_longitud != null
    ? toCoordinate(tracking.cooperativa_latitud, tracking.cooperativa_longitud)
    : null;
  const destination = tracking?.destino_latitud != null && tracking?.destino_longitud != null
    ? toCoordinate(tracking.destino_latitud, tracking.destino_longitud)
    : null;

  const selectDelivery = useCallback((id) => {
    if (deliveryRef.current !== id) {
      setTracking(null);
      routeRequestsRef.current.invalidate();
      setRoute(null);
      setRouteFitRequest(0);
    }
    deliveryRef.current = id;
    setDelivery(id);
  }, []);

  useEffect(() => {
    if (role !== 'conductor') return undefined;
    let active = true;
    const key = `coffee-fly:driver-summary:${user.id || user.id_usuario}`;
    readDriverValue(key).then((value) => {
      if (!active || !value || serverTripLoadedRef.current) return;
      const saved = JSON.parse(value);
      if (!saved.active) return;
      setActiveTrip((current) => current || saved.active);
      const first = saved.active.cargas?.find((item) => !item.carga_recogida_en) || saved.active.cargas?.at(-1);
      if (first && !deliveryRef.current) selectDelivery(first.id_entrega);
      if (saved.tracking) setTracking((current) => current || saved.tracking);
    }).catch(() => {});
    return () => { active = false; };
  }, [role, selectDelivery, user.id, user.id_usuario]);

  const loadTracking = useCallback(async (id, apply = true) => {
    const request = trackingRequestsRef.current.start();
    const cacheKey = `coffee-fly:driver-tracking:${user.id || user.id_usuario}:${id}`;
    try {
      const response = await fetchApi(`${API_BASE_URL}/entregas/${id}/seguimiento`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: request.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 404 && apply && deliveryRef.current === id) setTracking(null);
        const error = Error(apiErrorMessage(data, 'No se pudo obtener la ubicación.'));
        error.status = response.status;
        throw error;
      }
      if (apply && trackingRequestsRef.current.isCurrent(request) && deliveryRef.current === id) setTracking(data);
      if (role === 'conductor') writeDriverValue(cacheKey, JSON.stringify({ ...data, conductor_foto_perfil: null })).catch(() => {});
      return trackingRequestsRef.current.isCurrent(request) ? data : null;
    } catch (error) {
      if (!trackingRequestsRef.current.isCurrent(request)) return null;
      if (role === 'conductor' && (!error.status || error.status >= 500)) {
        const cached = await readDriverValue(cacheKey).catch(() => null);
        if (cached) {
          try {
            const data = JSON.parse(cached);
            if (apply && deliveryRef.current === id) setTracking(data);
            return data;
          } catch { /* Una copia dañada no debe ocultar el error original. */ }
        }
      }
      throw error;
    }
  }, [token, role, user.id, user.id_usuario]);

  const refreshGpsState = useCallback(async () => {
    if (role === 'conductor') setGpsState(await obtenerEstadoGps());
  }, [role]);

  const load = useCallback(async () => {
    try {
      const headers = { Authorization: `Bearer ${token}` };
      if (role === 'caficultor') {
        const response = await fetchApi(`${API_BASE_URL}/solicitudes/mis-solicitudes`, { headers });
        const data = await response.json();
        if (!response.ok) throw Error(apiErrorMessage(data, 'No se pudieron consultar tus recolecciones activas.'));
        const available = (data.solicitudes_activas || [])
          .filter((item) => item.entrega_id && item.estado_solicitud === 'en camino')
          .map((item) => ({ ...item, id_entrega: item.entrega_id }));
        if (!available.length) {
          setActiveDeliveries([]);
          selectDelivery(null); trackingRequestsRef.current.invalidate(); setTracking(null);
          setMessage('No hay un vehículo asignado para seguir actualmente.', 'info');
          return;
        }
        setActiveDeliveries(available);
        const selected = available.find((item) => item.id_entrega === deliveryRef.current) || available[0];
        selectDelivery(selected.id_entrega);
        await loadTracking(selected.id_entrega);
        setMessage('');
        return;
      }
      if (role === 'conductor') {
        const response = await fetchApi(`${API_BASE_URL}/viajes/mi-activo`, { headers });
        const rows = await response.json();
        if (!response.ok) {
          if (response.status === 404) {
            setActiveTrip(null); selectDelivery(null); trackingRequestsRef.current.invalidate(); setTracking(null);
            await detenerRastreoSegundoPlano();
          }
          throw Error(apiErrorMessage(rows, 'No se pudo cargar el viaje activo.'));
        }
        const trip = rows[0];
        if (!trip) {
          serverTripLoadedRef.current = true;
          setActiveTrip(null); selectDelivery(null); trackingRequestsRef.current.invalidate(); setTracking(null);
          await detenerRastreoSegundoPlano();
          await refreshGpsState();
          setMessage('No tienes un viaje en camino. Inícialo desde Recolecciones asignadas.', 'info');
          return;
        }
        serverTripLoadedRef.current = true;
        setActiveTrip(trip);
        setTripCompleted(false);
        const selected = trip.cargas.find((item) => item.id_entrega === deliveryRef.current && !item.carga_recogida_en)
          || trip.cargas.find((item) => !item.carga_recogida_en)
          || trip.cargas[trip.cargas.length - 1];
        selectDelivery(selected.id_entrega);
        await loadTracking(selected.id_entrega);
        await refreshGpsState();
        setMessage('');
        return;
      }
      const response = await fetchApi(`${API_BASE_URL}/entregas/historial?estado=en%20camino`, { headers });
      const data = await response.json();
      if (!response.ok) throw Error(apiErrorMessage(data, 'No se pudo consultar los vehículos en camino.'));
      if (!data.items?.length) {
        setActiveDeliveries([]); selectDelivery(null); trackingRequestsRef.current.invalidate(); setTracking(null);
        setMessage('No hay vehículos en camino actualmente.', 'info');
        return;
      }
      if (requestedDelivery && deliveryRef.current === requestedDelivery &&
          !data.items.some(item => item.id_entrega === requestedDelivery)) {
        const detail = await loadTracking(requestedDelivery);
        if (detail?.estado_entrega === 'en camino') {
          setActiveDeliveries([{ id_entrega: requestedDelivery, vehiculo_placa: detail.vehiculo_placa }, ...data.items]);
          selectDelivery(requestedDelivery);
          return;
        }
      }
      setActiveDeliveries(data.items);
      const selected = data.items.find((item) => item.id_entrega === deliveryRef.current) || data.items[0];
      selectDelivery(selected.id_entrega);
      await loadTracking(selected.id_entrega);
      setMessage('');
    } catch (error) {
      const offline = role === 'conductor' && connectionStatus !== 'online';
      setMessage(offline ? 'Sin conexión: seguimos usando los datos del viaje guardados en este dispositivo.' : error.message, offline ? 'warning' : 'error');
    }
  }, [connectionStatus, loadTracking, refreshGpsState, requestedDelivery, role, selectDelivery, token]);

  usePolling(load, 30000, navigationVisible || (role === 'conductor' && !activeTrip));

  useEffect(() => () => {
    trackingRequestsRef.current.invalidate();
    routeRequestsRef.current.invalidate();
  }, []);

  useEffect(() => {
    if (!delivery || !token || !navigationVisible) return undefined;
    return connectTrackingSocket({
      deliveryId: delivery,
      token,
      onMessage: (event) => {
        if (deliveryRef.current === delivery) setTracking((current) => applyTrackingMessage(current, event));
      },
      onStatus: setRealtimeState,
    });
  }, [delivery, token, navigationVisible]);

  useEffect(() => () => { Speech.stop(); }, []);

  useEffect(() => {
    let disposed = false;
    Speech.getAvailableVoicesAsync().then((voices) => {
      if (disposed) return;
      const capability = spanishVoiceCapability(voices);
      setVoiceIdentifier(capability.voice?.identifier || null);
      setVoiceStatus(capability.label);
      if (!capability.voice) setVoiceEnabled(false);
    }).catch(() => {
      if (!disposed) setVoiceStatus('No fue posible comprobar la voz; las indicaciones visuales siguen disponibles.');
    });
    return () => { disposed = true; };
  }, []);

  const speak = useCallback((text) => {
    if (!text) return;
    Speech.speak(text, {
      language: 'es-CO',
      rate: 0.92,
      ...(voiceIdentifier ? { voice: voiceIdentifier } : {}),
      onError: () => {
        setMessageText('La voz no está disponible. Continúa usando las indicaciones visuales.');
        setMessageType('warning');
      },
    });
  }, [voiceIdentifier]);

  useEffect(() => {
    if (role !== 'conductor') return undefined;
    return suscribirLecturasNavegacion((position) => {
      const output = navigationEngine.pushLocation(position);
      if (output.accepted) setNavigationPosition(output);
    });
  }, [navigationEngine, role]);

  useEffect(() => {
    routeRequestsRef.current.invalidate();
    setRoute(null);
    setRouteFitRequest(0);
    navigationEngine.reset();
    dispatchNavigation('RESET');
    setNavigationPosition(null);
    setInstructionIndex(0);
    announcedInstructionRef.current = null;
    maneuverProgressRef.current = { index: 0, minimumDistance: Number.POSITIVE_INFINITY };
  }, [delivery, destination?.latitude, destination?.longitude, navigationEngine, tracking?.etapa_viaje]);

  useEffect(() => {
    if (route?.puntos?.length > 1) navigationEngine.setRoute(route.puntos);
  }, [navigationEngine, route?.puntos]);

  useEffect(() => {
    if (!route?.instrucciones?.length || !Number.isFinite(navigationPosition?.routeDistanceM)) return;
    const restoredIndex = instructionIndexForProgress(
      route.instrucciones,
      navigationPosition.routeDistanceM,
    );
    setInstructionIndex((current) => Math.max(current, restoredIndex));
  }, [navigationPosition?.routeDistanceM, route?.instrucciones]);

  useEffect(() => {
    if (role !== 'conductor') return undefined;
    const timer = setInterval(() => {
      const predicted = navigationEngine.predictDisplay();
      if (predicted?.predicted) setNavigationPosition(predicted);
    }, 150);
    return () => clearInterval(timer);
  }, [navigationEngine, role]);

  const cargarRuta = async (origin, routeDestination = destination, stage = tracking?.etapa_viaje || 'hacia_finca', routeDeliveryId = delivery) => {
    if (!routeDeliveryId || !routeDestination) {
      throw Error(stage === 'hacia_cooperativa'
        ? 'La cooperativa no tiene una ubicación registrada.'
        : 'El caficultor todavía no ha guardado la ubicación de su finca.');
    }
    const routeRequest = routeRequestsRef.current.start();
    const routeKey = `${routeDeliveryId}:${stage}`;
    const saved = await obtenerRutaEntrega(routeKey);
    if (!routeRequestsRef.current.isCurrent(routeRequest)) return null;
    const online = await estaEnLinea();
    if (!routeRequestsRef.current.isCurrent(routeRequest)) return null;
    if (!online) {
      if (saved) {
        const instructions = normalizeRouteInstructions(saved.instrucciones);
        const supportsVoice = instructions.every((instruction) => instruction.coordenada);
        const normalized = { ...saved, instrucciones: supportsVoice ? instructions : [] };
        if (routeRequestsRef.current.isCurrent(routeRequest)) {
          setRoute(normalized);
          dispatchNavigation('ROUTE_READY');
          setMessage(supportsVoice
            ? 'Sin internet: navegación por voz usando la ruta guardada.'
            : 'Sin internet: mostrando una ruta visual antigua. La voz se reactivará al actualizar la ruta.', 'warning');
        }
        return normalized;
      }
      const directRoute = { puntos: [origin, routeDestination], instrucciones: [], etapa: stage };
      if (routeRequestsRef.current.isCurrent(routeRequest)) {
        setRoute(directRoute);
        dispatchNavigation('ROUTE_READY');
        setMessage('Sin internet y sin una ruta guardada: se muestra la dirección directa al destino.', 'warning');
      }
      return directRoute;
    }
    try {
      const response = await fetchApi(`${API_BASE_URL}/entregas/${routeDeliveryId}/ruta-navegacion`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitud_origen: origin.latitude, longitud_origen: origin.longitude }),
        signal: routeRequest.signal,
        timeoutMs: 12000,
        retries: 0,
      });
      const data = await response.json();
      if (!routeRequestsRef.current.isCurrent(routeRequest)) return null;
      if (!response.ok || !data.puntos?.length) throw Error(apiErrorMessage(data, 'No se encontró una ruta vial para estas coordenadas.'));
      const next = createOfflineNavigationPackage({
        route: data,
        tripId: activeTrip?.id_viaje,
        deliveryId: routeDeliveryId,
        stage,
        origin,
        destination: routeDestination,
      });
      if (JSON.stringify(next).length <= 1024 * 1024) await guardarRutaEntrega(routeKey, next);
      if (!routeRequestsRef.current.isCurrent(routeRequest)) return null;
      setRoute(next);
      dispatchNavigation('ROUTE_READY');
      setMessage('Ruta vial cargada y guardada para usarla también sin internet.', 'success');
      return next;
    } catch (error) {
      if (!routeRequestsRef.current.isCurrent(routeRequest)) return null;
      if (saved) {
        const instructions = normalizeRouteInstructions(saved.instrucciones);
        const supportsVoice = instructions.every((instruction) => instruction.coordenada);
        const normalized = { ...saved, instrucciones: supportsVoice ? instructions : [] };
        setRoute(normalized);
        dispatchNavigation('ROUTE_READY');
        setMessage(supportsVoice
          ? 'No se pudo actualizar la ruta; continúa la navegación con la copia guardada.'
          : 'Se muestra una ruta visual antigua; las indicaciones habladas requieren conexión para actualizarla.', 'warning');
        return normalized;
      }
      const directRoute = { puntos: [origin, routeDestination], instrucciones: [], etapa: stage };
      setRoute(directRoute);
      dispatchNavigation('FAIL');
      setMessage(error.message);
      return directRoute;
    }
  };

  const obtainCurrentPosition = async ({ allowLastKnown = true, timeoutMs = 15000 } = {}) => {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    logGpsStage('servicios_consultados', { enabled: servicesEnabled });
    if (!servicesEnabled) {
      throw Error('Activa la ubicación del celular antes de iniciar el GPS.');
    }
    const permission = await Location.requestForegroundPermissionsAsync();
    logGpsStage('permiso_primer_plano', { status: permission.status });
    if (permission.status !== 'granted') {
      throw Error('Debes permitir la ubicación precisa mientras usas Coffee Fly.');
    }
    let timeoutId;
    try {
      return await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(Error('GPS_TIMEOUT')), timeoutMs);
        }),
      ]);
    } catch {
      logGpsStage('lectura_actual_no_disponible');
      if (!allowLastKnown) {
        throw Error(`El GPS no entregó una ubicación nueva en ${Math.round(timeoutMs / 1000)} segundos. Sal a un lugar despejado e inténtalo de nuevo.`);
      }
      const saved = await Location.getLastKnownPositionAsync({ maxAge: 30000, requiredAccuracy: 100 });
      if (!saved) {
        throw Error(`El GPS no entregó una lectura en ${Math.round(timeoutMs / 1000)} segundos. Activa la ubicación precisa, sal a un lugar despejado e inténtalo de nuevo.`);
      }
      logGpsStage('ultima_lectura_recuperada');
      return saved;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const confirmPickup = async () => {
    if (connectionStatus !== 'online') return setMessage('La confirmación de recogida necesita conexión con el servidor. Conserva el GPS activo e inténtalo al volver la red.', 'warning');
    if (!delivery || !pickup) return setMessage('No hay un punto de recolección válido.');
    if (!cooperative) return setMessage('La entrega no tiene una cooperativa de destino con ubicación.');
    if (confirmingPickup) return;
    setConfirmingPickup(true);
    try {
      setMessage('Verificando tu ubicación en el punto de recolección…', 'info');
      const current = await obtainCurrentPosition();
      const origin = toCoordinate(current.coords.latitude, current.coords.longitude);
      const distance = distanceMeters(origin, pickup);
      const confirmationRadius = Number(tracking?.radio_confirmacion_m || 250);
      if (distance == null || distance > confirmationRadius) {
        throw Error(`Debes estar a menos de ${confirmationRadius} m del caficultor. Distancia actual: ${Math.round(distance || 0)} m.`);
      }
      await procesarLecturaGps(delivery, current, token, { force: true });
      const response = await fetchApi(`${API_BASE_URL}/entregas/${delivery}/confirmar-carga`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok) throw Error(apiErrorMessage(result, 'No se pudo confirmar la recogida de la carga.'));
      setRoute(null);
      const remainingLoad = activeTrip?.cargas.find((item) => item.id_entrega !== delivery && !item.carga_recogida_en);
      setActiveTrip((current) => current ? {
        ...current,
        cargas: current.cargas.map((item) => item.id_entrega === delivery
          ? { ...item, carga_recogida_en: result.carga_recogida_en }
          : item),
      } : current);
      if (remainingLoad) {
        const nextTracking = await loadTracking(remainingLoad.id_entrega, false);
        if (!nextTracking) return;
        if (nextTracking.destino_latitud == null || nextTracking.destino_longitud == null) {
          throw Error('La siguiente finca no tiene una ubicación registrada.');
        }
        selectDelivery(remainingLoad.id_entrega);
        setTracking(nextTracking);
        setMessage('Carga confirmada. Continúa hacia la siguiente finca.', 'success');
      } else {
        const updated = await loadTracking(delivery);
        if (!updated) return;
        const nextDestination = toCoordinate(updated.cooperativa_latitud, updated.cooperativa_longitud);
        await cargarRuta(origin, nextDestination, 'hacia_cooperativa');
        setMessage('Todas las cargas fueron recogidas. Continúa hacia la cooperativa.', 'success');
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setConfirmingPickup(false);
    }
  };

  const startGps = async () => {
    if (navigationStarting) return;
    logGpsStage('inicio_solicitado', { hasDelivery: Boolean(delivery), hasDestination: Boolean(destination) });
    if (!delivery) return setMessage('Primero carga una entrega asignada.');
    if (!tracking) return setMessage('Espera a que termine de cargar la entrega antes de iniciar el GPS.');
    if (tracking?.estado_entrega === 'pendiente' && connectionStatus !== 'online') return setMessage('Necesitas conexión para iniciar este viaje por primera vez. Después podrás continuar el GPS sin red.', 'warning');
    if (!destination) return setMessage(tracking?.etapa_viaje === 'hacia_cooperativa'
      ? 'La cooperativa debe tener coordenadas para continuar el viaje.'
      : 'La finca debe tener coordenadas antes de iniciar el viaje.');
    try {
      setNavigationStarting(true);
      dispatchNavigation('PREPARE');
      setNavigationError('');
      setMessage('Buscando una ubicación GPS precisa…', 'info');
      const current = await obtainCurrentPosition();
      logGpsStage('lectura_inicial_obtenida', { hasAccuracy: current?.coords?.accuracy != null });
      const origin = toCoordinate(current.coords.latitude, current.coords.longitude);
      if (tracking?.estado_entrega === 'pendiente') {
        const response = await fetchApi(`${API_BASE_URL}/entregas/${delivery}/estado`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ estado_entrega: 'en camino', modificado_en: new Date().toISOString() }),
        });
        const data = await response.json();
        if (!response.ok) throw Error(apiErrorMessage(data, 'No se pudo iniciar el viaje.'));
        await loadTracking(delivery);
      }
      const navigationRoute = await cargarRuta(origin);
      const initial = await procesarLecturaGps(delivery, current, token, { force: true });
      logGpsStage('lectura_inicial_procesada', { accepted: initial.accepted, reason: initial.quality?.reason || null });
      // Una lectura válida puede omitirse por ser igual al último punto. Eso evita
      // duplicados, pero no debe impedir reactivar el servicio de seguimiento.
      if (!canStartTrackingFromGpsResult(initial)) {
        throw Error(initial.quality?.reason || 'El GPS no entregó una lectura válida.');
      }
      const mode = await iniciarRastreoSegundoPlano(delivery, token, { requestBackground: true });
      dispatchNavigation('START');
      logGpsStage('rastreo_iniciado', { background: mode.background, batteryOptimization: mode.batteryOptimization });
      await refreshGpsState();
      if (mode.background) {
        const batteryWarning = mode.batteryOptimization
          ? ' Android tiene optimización de batería activa; usa “Sin restricciones” para mayor continuidad.'
          : '';
        setMessage(`GPS activo en segundo plano.${batteryWarning}`, 'success');
      } else {
        setMessage(mode.message, 'warning');
      }
      const greetingKey = `${activeTrip?.id_viaje}:${delivery}:${tracking?.etapa_viaje}`;
      const progressKey = voiceProgressKey(
        user.id || user.id_usuario,
        activeTrip?.id_viaje,
        delivery,
        tracking?.etapa_viaje,
      );
      const savedVoiceProgress = await readDriverValue(progressKey).then((value) => {
        try { return value ? JSON.parse(value) : null; } catch { return null; }
      }).catch(() => null);
      if (savedVoiceProgress?.greeted) {
        greetingRef.current = greetingKey;
        announcedInstructionRef.current = Number.isInteger(savedVoiceProgress.lastInstructionIndex)
          ? savedVoiceProgress.lastInstructionIndex
          : null;
      } else if (voiceEnabled && greetingRef.current !== greetingKey) {
        greetingRef.current = greetingKey;
        setInstructionIndex(0);
        announcedInstructionRef.current = 0;
        maneuverProgressRef.current = { index: 0, minimumDistance: Number.POSITIVE_INFINITY };
        await Speech.stop();
        const greeting = navigationGreeting(
          user?.nombre || user?.nombre_usuario,
          tracking?.destino,
          navigationRoute?.distancia_m,
          navigationRoute?.duracion_s,
        );
        const firstInstruction = navigationRoute?.instrucciones?.[0];
        speak(firstInstruction?.texto ? `${greeting} ${firstInstruction.texto}` : greeting);
        writeDriverValue(progressKey, JSON.stringify({ greeted: true, lastInstructionIndex: 0 })).catch(() => {});
      }
    } catch (error) {
      setMessage(error.message);
      setNavigationError(error.message);
      dispatchNavigation('FAIL');
    } finally {
      setNavigationStarting(false);
    }
  };

  useEffect(() => {
    const key = `${activeTrip?.id_viaje || ''}:${delivery || ''}:${tracking?.etapa_viaje || ''}`;
    if (role !== 'conductor' || !activeTrip || !delivery || tracking?.entrega_id !== delivery || !destination || automaticStartRef.current === key) return;
    automaticStartRef.current = key;
    startGps();
  }, [activeTrip?.id_viaje, delivery, destination?.latitude, destination?.longitude, role, tracking?.etapa_viaje]);

  const retryNavigation = () => {
    automaticStartRef.current = null;
    setNavigationError('');
    startGps();
  };

  const allLoadsPicked = canCompleteTrip(activeTrip?.cargas);
  const confirmTripCompletion = () => new Promise((resolve) => Alert.alert(
    'Completar viaje',
    '¿Confirmas que entregaste todas las cargas en la cooperativa?',
    [
      { text: 'Volver', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Completar viaje', onPress: () => resolve(true) },
    ],
    { cancelable: true, onDismiss: () => resolve(false) },
  ));
  const completeTrip = async () => {
    if (connectionStatus !== 'online') return setMessage('La entrega final necesita conexión para confirmarse con la cooperativa. Sigue registrando el GPS e inténtalo al volver la red.', 'warning');
    if (!activeTrip || !allLoadsPicked || completionRef.current || !(await confirmTripCompletion())) return;
    completionRef.current = true;
    setCompletingTrip(true);
    try {
      setMessage('Obteniendo una ubicación GPS nueva para verificar la llegada…', 'info');
      const current = await obtainCurrentPosition({ allowLastKnown: false });
      const gpsResult = await procesarLecturaGps(delivery, current, token, { force: true });
      if (!canStartTrackingFromGpsResult(gpsResult)) {
        throw Error(gpsResult.quality?.reason || 'La ubicación GPS nueva no es válida para completar el viaje.');
      }
      const response = await fetchApi(`${API_BASE_URL}/viajes/${activeTrip.id_viaje}/completar`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw Error(apiErrorMessage(data, 'No se pudo completar el viaje.'));
      await detenerRastreoSegundoPlano();
      setActiveTrip(null); setTracking(null); selectDelivery(null); trackingRequestsRef.current.invalidate();
      setTripCompleted(true);
      dispatchNavigation('COMPLETE');
      setMessage('Viaje completado. El vehículo quedó disponible para su siguiente asignación.', 'success');
    } catch (error) { setMessage(error.message); }
    finally { completionRef.current = false; setCompletingTrip(false); }
  };

  const points = tracking?.puntos || [];
  const remotePosition = useTrackingPosition(points);
  const last = role === 'conductor' ? points[points.length - 1] : remotePosition.point;
  const rawVehicle = last ? toCoordinate(last.latitud, last.longitud) : null;
  const vehicle = role === 'conductor' && navigationPosition?.display ? navigationPosition.display : rawVehicle;
  const exactVehicle = role === 'conductor' && navigationPosition?.raw ? navigationPosition.raw : rawVehicle;
  const vehicleHeading = role === 'conductor' && navigationSensors.headingDeg != null
    ? navigationSensors.headingDeg
    : role === 'conductor' && navigationPosition?.headingDeg != null
      ? navigationPosition.headingDeg : last?.rumbo_grados;
  const currentSpeedMps = navigationPosition?.speedMps ?? last?.velocidad_m_s;
  const vehicleTimestamp = navigationPosition?.timestampMs || (last ? Date.parse(last.registrada_en) : null);
  const distanceToPickup = distanceMeters(exactVehicle, pickup);
  const displayedRoute = role === 'conductor'
    ? route?.puntos || points.map((point) => toCoordinate(point.latitud, point.longitud))
    : remotePosition.points.map((point) => toCoordinate(point.latitud, point.longitud));
  const completedRoute = route?.puntos?.length && navigationPosition?.segmentIndex != null
    ? [...route.puntos.slice(0, navigationPosition.segmentIndex + 1), vehicle].filter(Boolean)
    : [];
  const pendingGps = gpsState?.synchronization?.gpsPendientes || 0;
  const trackingMode = trackingModeLabel({
    taskStarted: gpsState?.taskStarted,
    deliveryId: gpsState?.tracking?.deliveryId,
    runningInExpoGo: RUNNING_IN_EXPO_GO,
  });
  const lastAgeSeconds = vehicleTimestamp ? Math.max(0, (Date.now() - vehicleTimestamp) / 1000) : null;
  const canConfirmPickup = tracking?.estado_entrega === 'en camino'
    && !tracking?.carga_recogida_en
    && distanceToPickup != null
    && distanceToPickup <= Number(tracking?.radio_confirmacion_m || 250)
    && lastAgeSeconds <= 300;
  const locationFreshness = lastAgeSeconds == null
    ? 'Sin ubicación'
    : lastAgeSeconds <= 90 ? 'Actualizada' : `Desactualizada (${Math.round(lastAgeSeconds / 60)} min)`;
  const currentInstruction = route?.instrucciones?.[instructionIndex] || null;

  useEffect(() => {
    if (role !== 'conductor' || !exactVehicle || !destination || navigationPosition?.predicted) return;
    const targetKey = `${delivery || ''}:${tracking?.etapa_viaje || ''}:${destination.latitude}:${destination.longitude}`;
    const arrivalRadius = Math.min(100, Math.max(35, Number(tracking?.radio_confirmacion_m || 60)));
    if (distanceMeters(exactVehicle, destination) > arrivalRadius || arrivedTargetRef.current === targetKey) return;
    arrivedTargetRef.current = targetKey;
    dispatchNavigation('ARRIVE');
  }, [delivery, destination?.latitude, destination?.longitude, exactVehicle?.latitude, exactVehicle?.longitude, navigationPosition?.predicted, role, tracking?.etapa_viaje, tracking?.radio_confirmacion_m]);

  useEffect(() => {
    if (!vehicle || !currentInstruction?.coordenada || !vehicleTimestamp || navigationPosition?.predicted) return;
    if (lastVoicePointRef.current === vehicleTimestamp) return;
    lastVoicePointRef.current = vehicleTimestamp;
    const distance = distanceMeters(vehicle, currentInstruction.coordenada);
    if (distance == null) return;
    if (maneuverProgressRef.current.index !== instructionIndex) {
      maneuverProgressRef.current = { index: instructionIndex, minimumDistance: distance };
    } else {
      maneuverProgressRef.current.minimumDistance = Math.min(maneuverProgressRef.current.minimumDistance, distance);
    }
    if (voiceEnabled && distance <= 300 && announcedInstructionRef.current !== instructionIndex) {
      announcedInstructionRef.current = instructionIndex;
      speak(`En ${formatDistance(distance)}, ${currentInstruction.texto}`);
      writeDriverValue(voiceProgressKey(
        user.id || user.id_usuario,
        activeTrip?.id_viaje,
        delivery,
        tracking?.etapa_viaje,
      ), JSON.stringify({ greeted: true, lastInstructionIndex: instructionIndex })).catch(() => {});
    }
    const passedManeuver = maneuverProgressRef.current.minimumDistance <= 100
      && distance >= maneuverProgressRef.current.minimumDistance + 35;
    if (distance <= 35 || passedManeuver) setInstructionIndex((current) => current + 1);
  }, [activeTrip?.id_viaje, currentInstruction, delivery, instructionIndex, navigationPosition?.predicted, speak, tracking?.etapa_viaje, user.id, user.id_usuario, vehicle?.latitude, vehicle?.longitude, vehicleTimestamp, voiceEnabled]);


  useEffect(() => {
    if (!vehicle || role !== 'conductor') return;
    const previous = roadLookupRef.current;
    const moved = distanceMeters(previous.coordinate, vehicle);
    if (Date.now() - previous.requestedAt < 20000 || (moved != null && moved < 50)) return;
    const requestId = previous.id + 1;
    roadLookupRef.current = { requestedAt: Date.now(), coordinate: vehicle, id: requestId };
    obtenerCalleActual(vehicle.latitude, vehicle.longitude).then((road) => {
      if (roadLookupRef.current.id === requestId) setCurrentRoad(road || 'Vía sin nombre registrado');
    }).catch(() => {
      if (roadLookupRef.current.id === requestId) setCurrentRoad('Calle no disponible');
    });
  }, [role, vehicle?.latitude, vehicle?.longitude]);

  useEffect(() => {
    if (!navigationPosition?.rerouteSuggested || !vehicle || !destination) return;
    const online = connectionStatus === 'online';
    dispatchNavigation({ type: 'OFF_ROUTE', online });
    if (!online) {
      setMessage('Fuera de la ruta. Sin conexión para recalcular; se conserva la ruta anterior.', 'warning');
      return;
    }
    if (Date.now() - rerouteRef.current < 30000) return;
    rerouteRef.current = Date.now();
    dispatchNavigation('RECALCULATE');
    cargarRuta(vehicle, destination, tracking?.etapa_viaje, delivery).then(() => {
      setInstructionIndex(0);
      announcedInstructionRef.current = null;
      maneuverProgressRef.current = { index: 0, minimumDistance: Number.POSITIVE_INFINITY };
      dispatchNavigation('REROUTED');
      setMessage('Ruta recalculada después de detectar una salida del recorrido.', 'warning');
    }).catch((error) => { dispatchNavigation('FAIL'); setMessage(error.message); });
  }, [connectionStatus, delivery, destination?.latitude, destination?.longitude, navigationPosition?.rerouteSuggested, tracking?.etapa_viaje, vehicle?.latitude, vehicle?.longitude]);

  const nextInstruction = route?.instrucciones?.[instructionIndex + 1] || null;
  const allInstructions = route?.instrucciones || [];
  const remainingInstructions = allInstructions.slice(instructionIndex);
  const currentTurnDistance = distanceMeters(vehicle, currentInstruction?.coordenada);
  const routeCompleted = allInstructions.length > 0 && instructionIndex >= allInstructions.length;
  const stepsDistance = routeCompleted ? 0 : allInstructions.length
    ? remainingInstructions.reduce((total, instruction) => total + Number(instruction.distancia_m || 0), 0)
    : Number(route?.distancia_m || 0);
  const stepsDuration = routeCompleted ? 0 : allInstructions.length
    ? remainingInstructions.reduce((total, instruction) => total + Number(instruction.duracion_s || 0), 0)
    : Number(route?.duracion_s || 0);
  const approachDistance = instructionIndex > 0 ? Number(currentTurnDistance || 0) : 0;
  const routeSpeed = Number(route?.distancia_m || 0) / Math.max(1, Number(route?.duracion_s || 0));
  const engineRemainingDistance = navigationPosition?.remainingRouteM;
  const remainingDistance = engineRemainingDistance != null ? engineRemainingDistance : stepsDistance + approachDistance;
  const remainingDuration = engineRemainingDistance != null && routeSpeed > 0
    ? engineRemainingDistance / routeSpeed
    : stepsDuration + (routeSpeed > 0 ? approachDistance / routeSpeed : 0);

  if (role === 'conductor' && tracking) return <VistaGpsConductor
    trip={activeTrip} deliveryId={delivery} tracking={tracking} controlsRef={gpsControlsRef}
    currentInstruction={currentInstruction} nextInstruction={nextInstruction} turnDistance={currentTurnDistance}
    remainingDistance={remainingDistance} remainingDuration={remainingDuration} routeAvailable={Boolean(route?.puntos?.length > 1)}
    voiceEnabled={voiceEnabled} voiceStatus={voiceStatus}
    onVoice={() => { if (voiceEnabled) Speech.stop(); setVoiceEnabled((current) => !current); }}
    onRepeat={() => currentInstruction && speak(currentInstruction.texto)}
    onTheme={() => setMapTheme((current) => current === 'dark' ? 'day' : 'dark')} mapTheme={mapTheme}
    offline={connectionStatus !== 'online'}
    map={<MapaGpsConductor plate={tracking.vehiculo_placa} controlsRef={gpsControlsRef} route={displayedRoute} completedRoute={completedRoute} destination={destination} vehicle={vehicle} heading={vehicleHeading} deliveryId={`${delivery}:${tracking.etapa_viaje}`} mapTheme={mapTheme} offline={connectionStatus !== 'online'}/>}
    onAction={onDriverAction} onExit={() => go('dashboard')}
    onSelectStop={(id)=>{selectDelivery(id);loadTracking(id).catch((error)=>setMessage(error.message));}}
    onFinish={tracking.etapa_viaje === 'hacia_cooperativa' ? completeTrip : confirmPickup}
    finishDisabled={tracking.etapa_viaje === 'hacia_cooperativa' ? !allLoadsPicked : !canConfirmPickup}
    finishBusy={confirmingPickup || completingTrip}
    gpsStatus={`${navigationStateLabel(navigationState)} · ${connectionStatus === 'online' ? 'En línea' : 'Sin conexión'} · ${speedKmhLabel(currentSpeedMps)} · ${navigationSensorLabel(navigationSensors)} · ${currentRoad} · ${locationFreshness}${navigationPosition?.accuracyM != null ? ` · GPS ±${Math.round(navigationPosition.accuracyM)} m` : ''} · ${trackingMode}`}
    message={message || navigationError} onRetry={navigationError ? retryNavigation : undefined}
  />;
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>{role === 'conductor' ? 'Destino, ruta y viaje' : 'Seguimiento de vehículo'}</Text>
      <Text style={styles.muted}>
        El GPS ajusta la frecuencia según movimiento y batería, descarta lecturas inválidas y conserva puntos sin Internet.
      </Text>
      {message ? <FeedbackMessage type={messageType}>{message}</FeedbackMessage> : null}

      {(role === 'coordinador' || role === 'caficultor') && activeDeliveries.length > 1 ? (
        <View style={styles.fullCard}>
          <Text style={styles.label}>{role === 'caficultor' ? 'Carga en seguimiento' : 'Vehículo en seguimiento'}</Text>
          <View style={styles.statusActions}>
            {activeDeliveries.map((item) => (
              <TouchableOpacity
                key={item.id_entrega}
                style={[styles.role, delivery === item.id_entrega && styles.roleActive]}
                onPress={() => {
                  selectDelivery(item.id_entrega);
                  loadTracking(item.id_entrega).catch((error) => setMessage(error.message));
                }}
              >
                <Text>{item.vehiculo_placa || `Entrega ${item.id_entrega.slice(0, 5)}`}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      {role === 'conductor' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Estado de rastreo</Text>
          <Text>GPS: {gpsState?.servicesEnabled === false ? 'Desactivado' : trackingMode}</Text>
          <Text>Permiso en uso: {gpsState?.foregroundPermission || 'sin consultar'}</Text>
          <Text>Permiso permanente: {gpsState?.backgroundPermission || 'sin consultar'}</Text>
          <Text>Ubicaciones pendientes: {pendingGps}</Text>
          <Text>Canal en tiempo real: {realtimeLabel(realtimeState)}</Text>
          {gpsState?.synchronization?.ultimaSincronizacion ? (
            <Text>Última sincronización: {new Date(gpsState.synchronization.ultimaSincronizacion).toLocaleString()}</Text>
          ) : null}
        </View>
      ) : null}

      {role === 'conductor' && activeTrip ? <View style={styles.fullCard}>
        <Text style={styles.cardTitle}>Cargas de este viaje</Text>
        <Text>{activeTrip.vehiculo_placa} · {activeTrip.cargas.length} carga(s)</Text>
        <View style={styles.statusActions}>{activeTrip.cargas.map((load) => <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: delivery === load.id_entrega, disabled: Boolean(load.carga_recogida_en) }} key={load.id_entrega} disabled={Boolean(load.carga_recogida_en)} style={[styles.role, delivery === load.id_entrega && styles.roleActive, load.carga_recogida_en && styles.unavailable]} onPress={() => { selectDelivery(load.id_entrega); loadTracking(load.id_entrega).catch((error) => setMessage(error.message)); }}><Text>{load.orden_recoleccion}. {load.caficultor_nombre}{load.carga_recogida_en ? ' ✓' : ''}</Text></TouchableOpacity>)}</View>
      </View> : null}

      {role === 'conductor' && delivery ? <DriverEventReporter deliveryId={delivery} token={token} styles={styles} /> : null}

      {role === 'conductor' && tracking ? <View style={styles.fullCard}>
        <Text style={styles.cardTitle}>Etapa del viaje</Text>
        <Text style={tracking.etapa_viaje === 'hacia_cooperativa' ? styles.muted : styles.success}>1. Recoger la carga en la finca</Text>
        <Text style={tracking.etapa_viaje === 'hacia_cooperativa' ? styles.success : styles.muted}>2. Llevar la carga a la cooperativa</Text>
        <Text style={styles.label}>Destino actual: {tracking.etapa_viaje === 'hacia_cooperativa' ? tracking.cooperativa_nombre : 'Finca del caficultor'}</Text>
        {tracking.etapa_viaje === 'hacia_finca' && distanceToPickup != null ? <Text>Distancia aproximada al punto de recolección: {distanceToPickup < 1000 ? `${Math.round(distanceToPickup)} m` : `${(distanceToPickup / 1000).toFixed(1)} km`}</Text> : null}
        {tracking.carga_recogida_en ? <Text style={styles.success}>Carga recogida: {new Date(tracking.carga_recogida_en).toLocaleString()}</Text> : null}
      </View> : null}

      {role === 'conductor' && tracking ? <View style={styles.navigationBanner}>
        <Text style={styles.navigationEyebrow}>{navigationStarting ? 'INICIANDO NAVEGACIÓN' : 'NAVEGACIÓN AUTOMÁTICA'}</Text>
        <Text style={styles.navigationInstruction}>{currentInstruction?.texto || 'Continúa hacia el destino indicado'}</Text>
        <Text style={styles.navigationMeta}>
          {route?.distancia_m ? `${formatDistance(route.distancia_m)} · ${formatDuration(route.duracion_s)}` : 'Calculando distancia y tiempo estimado'}
        </Text>
        <Text style={styles.navigationTraffic}>Tráfico en tiempo real no disponible en el modo gratuito.</Text>
        {navigationError ? <TouchableOpacity style={styles.navigationRetry} onPress={retryNavigation}><Text style={styles.navigationRetryText}>Reintentar navegación automática</Text></TouchableOpacity> : null}
      </View> : null}

      {tracking ? (
        <>
          <>
              <MapaViaje key={delivery} position={remotePosition}
                destinationName={tracking.destino} routeName={tracking.ruta}
                mapTheme={mapTheme}
                route={displayedRoute}
                markers={[
                  vehicle ? { id: 'vehicle', kind: 'vehicle', coordinate: vehicle, heading: vehicleHeading, stale: remotePosition.stale || remotePosition.degraded, title: tracking.vehiculo_placa, description: `Ubicación GPS ${vehicle.latitude.toFixed(6)}, ${vehicle.longitude.toFixed(6)}` } : null,
                  pickup ? { id: 'pickup', coordinate: pickup, color: tracking.carga_recogida_en ? '#757575' : '#b42318', title: 'Finca del caficultor', description: tracking.recoleccion || 'Punto de recolección' } : null,
                  cooperative ? { id: 'cooperative', coordinate: cooperative, color: '#2e7d32', title: tracking.cooperativa_nombre || 'Cooperativa', description: tracking.cooperativa_destino || 'Destino final' } : null,
                ].filter(Boolean)}
                fitKey={`${delivery}:${tracking.etapa_viaje}`}
                fallback={<RoutePreview route={displayedRoute} vehicle={vehicle} destination={destination} />}
              />
          </>
          <View style={styles.fullCard}>
            <Text style={styles.cardTitle}>{tracking.vehiculo_placa} · {tracking.estado_entrega}</Text>
            {role === 'caficultor' && tracking.conductor_nombre ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 }}>
              <FotoConductor foto={tracking.conductor_foto_perfil} nombre={tracking.conductor_nombre} />
              <Text>Conductor asignado: {tracking.conductor_nombre}</Text>
            </View> : null}
            <Text>Ruta: {tracking.ruta || 'Recolección'} · {tracking.cooperativa_nombre || tracking.destino || 'Destino pendiente'}</Text>
            <Text>Estado de ubicación: {role === 'conductor' ? locationFreshness : remotePosition.status}</Text>
            <Text>Distancia recorrida: {((tracking.distancia_recorrida_m || 0) / 1000).toFixed(2)} km</Text>
            {tracking.destino ? <Text>Destino actual: {tracking.destino}</Text> : null}
            {destination ? (
              <Text>Destino actual: {destination.latitude.toFixed(6)}, {destination.longitude.toFixed(6)}</Text>
            ) : <Text style={styles.error}>{tracking.etapa_viaje === 'hacia_cooperativa' ? 'La cooperativa no tiene ubicación.' : 'El caficultor debe guardar la ubicación de su finca.'}</Text>}
            {last ? (
              <Text>
                Última ubicación: {last.latitud.toFixed(6)}, {last.longitud.toFixed(6)} · {new Date(last.registrada_en).toLocaleString()}
                {last.precision_m != null ? ` · precisión ${Math.round(last.precision_m)} m` : ''}
                {last.velocidad_m_s != null ? ` · ${(last.velocidad_m_s * 3.6).toFixed(1)} km/h` : ''}
                {last.rumbo_grados != null ? ` · rumbo ${Math.round(last.rumbo_grados)}°` : ''}
              </Text>
            ) : <Text style={styles.muted}>Todavía no hay posición del vehículo.</Text>}
          </View>
          {role === 'conductor' && route?.instrucciones?.length ? (
            <View style={styles.fullCard}>
              <Text style={styles.cardTitle}>Indicaciones de ruta</Text>
              {route.instrucciones.map((instruction, index) => (
                <Text key={`${typeof instruction === 'string' ? instruction : instruction.texto}-${index}`} style={index === instructionIndex ? styles.success : null}>{index + 1}. {typeof instruction === 'string' ? instruction : instruction.texto}</Text>
              ))}
            </View>
          ) : null}
          {role === 'conductor' && tracking.etapa_viaje === 'hacia_finca' ? (
            <View style={styles.fullCard}>
              <Text style={styles.cardTitle}>Confirmar recogida de la carga</Text>
              <Text style={styles.muted}>El botón se habilita al estar dentro de {tracking.radio_confirmacion_m || 250} m de la finca con una ubicación GPS reciente.</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !canConfirmPickup || confirmingPickup, busy: confirmingPickup }} style={[styles.primary, (!canConfirmPickup || confirmingPickup) && styles.unavailable]} disabled={!canConfirmPickup || confirmingPickup} onPress={confirmPickup}>
                <Text style={styles.primaryText}>{confirmingPickup ? 'Confirmando carga…' : canConfirmPickup ? 'Confirmar que ya tengo la carga' : 'Acércate al punto de recolección'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </>
      ) : null}

      {role === 'conductor' ? (
        <View style={styles.statusActions}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !allLoadsPicked || completingTrip, busy: completingTrip }} disabled={!allLoadsPicked || completingTrip} style={[styles.primary, (!allLoadsPicked || completingTrip) && styles.unavailable]} onPress={completeTrip}>
            <Text style={styles.primaryText}>{completingTrip ? 'Completando viaje…' : allLoadsPicked ? 'Completar viaje' : 'Recoge todas las cargas para completar'}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={load}>
        <Text style={styles.primaryText}>Actualizar ubicación</Text>
      </TouchableOpacity>
      {tripCompleted ? <View style={[styles.fullCard, { borderColor: '#78b886', backgroundColor: '#edf8ec' }]}><Text style={styles.cardTitle}>Viaje terminado correctamente</Text><Text style={styles.muted}>El vehículo ya está disponible para una nueva asignación.</Text><TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={() => { setTripCompleted(false); go('dashboard'); }}><Text style={styles.primaryText}>Volver al menú principal</Text></TouchableOpacity></View> : null}
      {!tripCompleted ? <TouchableOpacity accessibilityRole="button" style={styles.primary} onPress={() => go('dashboard')}>
        <Text style={styles.primaryText}>Regresar al menú principal</Text>
      </TouchableOpacity>
      : null}
    </ScrollView>
  );
}
