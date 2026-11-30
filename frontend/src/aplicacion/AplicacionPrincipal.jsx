import FeedbackMessage from '../componentes/comunes/MensajeRetroalimentacion';
import AvisoConexion from '../componentes/comunes/AvisoConexion';
import LlamadasRuta from '../componentes/llamadas/LlamadasRuta';
import { useEffect, useState } from 'react';
import { AppState, Platform, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import AssignedDeliveries from '../modulos/entregas/EntregasAsignadas';
import AssignmentHistory from '../modulos/entregas/HistorialAsignaciones';
import CooperativeManagement from '../modulos/cooperativas/GestionCooperativas';
import DeliveryHistory from '../modulos/entregas/HistorialEntregas';
import DeliveryManagement from '../modulos/entregas/RegistrarRecoleccionCafe';
import AppErrorBoundary from '../componentes/comunes/LimiteErrorAplicacion';
import Encabezado from '../componentes/comunes/Encabezado';
import NavegacionPrincipal from '../componentes/comunes/NavegacionPrincipal';
import IniciarSesion from '../modulos/autenticacion/IniciarSesion';
import MiActividad from '../modulos/caficultor/MiActividad';
import OperationalMonitoring from '../modulos/seguimiento/MonitoreoOperativo';
import Reports from '../modulos/reportes/Reportes';
import RoleDashboard from '../modulos/panel/PanelPorRol';
import RegistradorLayout from '../modulos/panel/RegistradorLayout';
import CaficultorLayout from '../modulos/caficultor/CaficultorLayout';
import ConductorLayout from '../modulos/conductor/ConductorLayout';
import SeguimientoVehiculo from '../modulos/seguimiento/SeguimientoVehiculo';
import ServicioCliente from '../modulos/soporte/ServicioCliente';
import SolicitarRecoleccion from '../modulos/caficultor/SolicitarRecoleccion';
import UbicacionFinca from '../modulos/caficultor/UbicacionFinca';
import UserManagement from '../modulos/usuarios/GestionUsuarios';
import VehicleAssignment from '../modulos/vehiculos/AsignacionVehiculos';
import CoordinadorLayout from '../modulos/coordinador/CoordinadorLayout';
import VehicleManagement from '../modulos/vehiculos/GestionVehiculos';
import VehicleStatus from '../modulos/vehiculos/EstadoVehiculos';
import { API_BASE_URL, fetchApi, subscribeSessionExpired } from '../configuracion';
import { clearApiResponseCache } from '../servicios/cacheApi';
import { detenerRastreoSegundoPlano } from '../servicios/ubicacionSegundoPlano';
import { connectionLabel, syncFeedbackDuration, synchronizationLabel } from '../servicios/presentacionConexion';
import { observarConexion, sincronizarPendientes } from '../servicios/sinConexion';
import {
  clearAuthenticatedSession,
  getAuthenticatedSession,
  saveAuthenticatedSession,
} from '../servicios/sesionSeguimiento';
import { styles } from '../estilos';
import { establecerTemaOscuro } from '../estilos/temaGlobal';
import { readDriverValue, writeDriverValue } from '../modulos/conductor/almacenConductor';

let sessionToken = '';

async function closeRemoteSession(token) {
  if (!token) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetchApi(`${API_BASE_URL}/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
  } catch {
    // La limpieza local no debe quedar bloqueada si el servidor está offline.
  } finally {
    clearTimeout(timer);
  }
}

async function validateSavedSession(saved) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetchApi(`${API_BASE_URL}/me`, {
      headers: { Authorization: `Bearer ${saved.token}` },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) return saved;
    const user = await response.json();
    return { ...saved, user };
  } catch {
    // Offline First: una falla de red no invalida una sesión local todavía vigente.
    return saved;
  } finally {
    clearTimeout(timer);
  }
}

export default function AplicacionPrincipal() {
  const { width } = useWindowDimensions();
  const [screen, setScreenState] = useState('login');
  const [user, setUser] = useState(null);
  const [syncMessage, setSyncMessageText] = useState('');
  const [syncMessageType, setSyncMessageType] = useState('info');
  const setSyncMessage = (text, type = 'info') => { setSyncMessageText(text); setSyncMessageType(type); };
  const [connectionStatus, setConnectionStatus] = useState('checking');
  const [syncStatus, setSyncStatus] = useState('idle');
  const [restoring, setRestoring] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [requestedDelivery, setRequestedDelivery] = useState(null);
  const goToScreen = (target, replace = false, deliveryId = null) => {
    setRequestedDelivery(target === 'tracking' ? deliveryId : null);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const state = { ...(window.history.state || {}), coffeeFlyScreen: target };
      if (replace) window.history.replaceState(state, '', window.location.href);
      else if (window.history.state?.coffeeFlyScreen !== target) window.history.pushState(state, '', window.location.href);
    }
    setScreenState(target);
  };
  const showSyncResult = (result) => {
    setSyncStatus(result?.estado || 'synced');
    if (result?.sincronizadas || result?.duplicados || result?.conflictos || result?.descartadas) {
      setSyncMessage([
        `${result.sincronizadas || 0} registro(s) sincronizado(s)`,
        result.duplicados ? `${result.duplicados} duplicado(s) confirmado(s)` : '',
        result.conflictos ? `${result.conflictos} conflicto(s)` : '',
        result.descartadas ? `${result.descartadas} punto(s) inválido(s) conservado(s) para diagnóstico` : '',
      ].filter(Boolean).join(' · '), result.conflictos || result.descartadas ? 'warning' : 'success');
    }
  };
  useEffect(() => {
    if (!syncMessage) return undefined;
    const duration = syncFeedbackDuration(syncMessageType);
    if (!duration) return undefined;
    const timer = setTimeout(() => setSyncMessageText(''), duration);
    return () => clearTimeout(timer);
  }, [syncMessage, syncMessageType]);
  const synchronizeSession = async (token) => {
    setSyncStatus('syncing');
    try {
      showSyncResult(await sincronizarPendientes(token));
    } catch (error) {
      setSyncStatus('pending');
      setSyncMessage(`No fue posible sincronizar todavía: ${error.message}`, 'warning');
    }
  };
  const login = async (nextUser, token) => {
    sessionToken = token;
    await saveAuthenticatedSession(nextUser, token);
    setUser(nextUser);
    goToScreen('dashboard', true);
    await synchronizeSession(token);
  };
  const logout = async () => {
    const token = sessionToken;
    await detenerRastreoSegundoPlano();
    await closeRemoteSession(token);
    await clearApiResponseCache().catch(() => {});
    await clearAuthenticatedSession();
    sessionToken = '';
    setUser(null);
    goToScreen('login', true);
    setSyncMessage('');
    setConnectionStatus('checking');
    setSyncStatus('idle');
  };
  useEffect(() => {
    let mounted = true;
    getAuthenticatedSession().then(async (stored) => {
      const saved = stored?.token && stored?.user ? await validateSavedSession(stored) : null;
      if (stored && !saved) await clearAuthenticatedSession();
      if (!mounted || !saved?.token || !saved?.user) return;
      sessionToken = saved.token;
      setUser(saved.user);
      const savedScreen = typeof window !== 'undefined' ? window.history.state?.coffeeFlyScreen : null;
      goToScreen(savedScreen && savedScreen !== 'login' ? savedScreen : 'dashboard', true);
      await synchronizeSession(saved.token);
    }).finally(() => mounted && setRestoring(false));
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const onPopState = (event) => {
      const target = event.state?.coffeeFlyScreen;
      if (!target) return;
      if (!user && target !== 'login') {
        window.history.replaceState({ coffeeFlyScreen: 'login' }, '', window.location.href);
        setScreenState('login');
        return;
      }
      setScreenState(target);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user]);
  useEffect(() => observarConexion(
    sessionToken,
    (result) => {
      showSyncResult(result);
    },
    (status) => {
      setConnectionStatus(status);
      if (status === 'online' && sessionToken) setSyncStatus('syncing');
    },
  ), [user]);
  useEffect(() => {
    if (!user || connectionStatus !== 'online') return undefined;
    const isAppActive = () => !['background', 'inactive'].includes(AppState.currentState)
      && (typeof window === 'undefined' || window.__COFFEE_FLY_APP_ACTIVE__ !== false);
    let appIsActive = isAppActive();
    const sendHeartbeat = () => {
      if (!sessionToken || !appIsActive) return;
      fetchApi(`${API_BASE_URL}/seguridad/sesion/latido`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
        timeoutMs: 8000,
      }).catch(() => {
        // Un corte de red no invalida la sesión guardada para uso offline.
      });
    };
    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 30000);
    const updateActivity = () => {
      const wasActive = appIsActive;
      appIsActive = isAppActive();
      if (!wasActive && appIsActive) sendHeartbeat();
    };
    const subscription = AppState.addEventListener('change', updateActivity);
    if (Platform.OS === 'web') window.addEventListener('coffee-fly:app-state', updateActivity);
    return () => {
      clearInterval(interval);
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('coffee-fly:app-state', updateActivity);
    };
  }, [user, connectionStatus]);
  useEffect(() => {
    if (!user || connectionStatus !== 'online') return undefined;
    let stopped = false;
    const renew = async () => {
      const currentToken = sessionToken;
      if (!currentToken) return;
      try {
        const response = await fetchApi(`${API_BASE_URL}/seguridad/sesion/renovar`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
          timeoutMs: 8000,
        });
        if (!response.ok) return;
        const { access_token: nextToken } = await response.json();
        if (!stopped && nextToken && sessionToken === currentToken) {
          await saveAuthenticatedSession(user, nextToken);
          sessionToken = nextToken;
          setUser((previous) => previous ? { ...previous } : previous);
        }
      } catch {
        // El viaje y la sesión local siguen disponibles durante un corte de red.
      }
    };
    renew();
    const interval = setInterval(renew, 5 * 60 * 1000);
    return () => { stopped = true; clearInterval(interval); };
  }, [user?.id, connectionStatus]);
  useEffect(() => subscribeSessionExpired(async () => {
    if (!sessionToken) return;
    await detenerRastreoSegundoPlano();
    await clearApiResponseCache().catch(() => {});
    await clearAuthenticatedSession();
    sessionToken = '';
    setUser(null);
    goToScreen('login', true);
    setSyncMessage('Tu sesión venció. Inicia sesión nuevamente; los datos offline permanecen guardados.', 'warning');
  }), []);
  useEffect(() => {
    if (!user) { setDarkMode(false); return; }
    const key = `coffee-fly:theme:${user.id || user.id_usuario}`;
    readDriverValue(key).then((value) => {
      if (value === 'dark' || value === 'light') {
        setDarkMode(value === 'dark');
        return;
      }
      if (Platform.OS !== 'web') return;
      const role = String(user.rol || '').toLowerCase();
      const legacyRole = { registrador: 'registrador', coordinador: 'coord', caficultor: 'caficultor' }[role];
      if (!legacyRole) return;
      try {
        const saved = JSON.parse(localStorage.getItem(`coffee-fly:${legacyRole}:prefs:${user.id || user.id_usuario}`) || '{}');
        if (typeof saved.dark === 'boolean') setDarkMode(saved.dark);
      } catch { /* Una preferencia antigua dañada no bloquea el inicio. */ }
    }).catch(() => {});
  }, [user?.id, user?.id_usuario]);
  const toggleDarkMode = () => setDarkMode((current) => {
    const next = !current;
    const key = `coffee-fly:theme:${user?.id || user?.id_usuario}`;
    writeDriverValue(key, next ? 'dark' : 'light').catch(() => {});
    return next;
  });
  establecerTemaOscuro(Platform.OS !== 'web' && darkMode);
  const common = { go: goToScreen, token: sessionToken, user, connectionStatus, darkMode, onToggleDarkMode: toggleDarkMode };
  const displayedConnection = connectionLabel(connectionStatus);
  const displayedSynchronization = synchronizationLabel(connectionStatus, syncStatus);
  const screens = {
    login: <IniciarSesion onLogin={login} />,
    dashboard: <RoleDashboard {...common} />,
    request: <SolicitarRecoleccion {...common} />,
    farmLocation: <UbicacionFinca {...common} />,
    farmerDashboard: <MiActividad {...common} />,
    tracking: <SeguimientoVehiculo requestedDelivery={requestedDelivery} {...common} />,
    users: <UserManagement {...common} />,
    cooperatives: <CooperativeManagement {...common} />,
    vehicles: <VehicleManagement {...common} />,
    vehicleStatus: <VehicleStatus {...common} />,
    deliveries: <DeliveryManagement {...common} />,
    vehicleAssignment: <VehicleAssignment {...common} />,
    assignmentHistory: <AssignmentHistory {...common} />,
    assignedDeliveries: <AssignedDeliveries {...common} />,
    deliveryHistory: <DeliveryHistory {...common} />,
    reports: <Reports {...common} />,
    monitoring: <OperationalMonitoring {...common} />,
    support: <ServicioCliente {...common} />,
  };
  if (restoring) return <SafeAreaProvider>
    {Platform.OS === 'web' ? <AvisoConexion restaurando /> :
      <SafeAreaView style={styles.safe}><Text style={styles.muted}>Restaurando sesión segura…</Text></SafeAreaView>}
  </SafeAreaProvider>;
  if (Platform.OS === 'web' && String(user?.rol || '').toLowerCase() === 'caficultor') return <SafeAreaProvider>
    <AvisoConexion status={connectionStatus}><CaficultorLayout {...common} screen={screen} onLogout={logout} connectionStatus={connectionStatus} notice={syncMessage}>
      <AppErrorBoundary key={screen} styles={styles} onReset={() => goToScreen('dashboard')}>{screens[screen] || screens.dashboard}</AppErrorBoundary>
    </CaficultorLayout></AvisoConexion>
    <StatusBar style="dark" />
  </SafeAreaProvider>;
  if (String(user?.rol || '').toLowerCase() === 'conductor') return <SafeAreaProvider>
    <SafeAreaView style={{ flex: 1, backgroundColor: darkMode ? '#102c27' : '#faf9f1' }}>
      <AvisoConexion status={connectionStatus}>
        <AppErrorBoundary styles={styles} onReset={() => goToScreen('dashboard')}>
          <ConductorLayout {...common} screen={screen} onLogout={logout} connectionStatus={connectionStatus} notice={syncMessage} trackingScreen={screens.tracking} assignedScreen={screens.assignedDeliveries} supportScreen={screens.support} />
        </AppErrorBoundary>
        {Platform.OS === 'web' && <LlamadasRuta token={sessionToken} user={user} screen={screen} />}
      </AvisoConexion>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
    </SafeAreaView>
  </SafeAreaProvider>;
  if (Platform.OS === 'web' && String(user?.rol || '').toLowerCase() === 'coordinador') return <SafeAreaProvider>
    <AvisoConexion status={connectionStatus}><AppErrorBoundary styles={styles} onReset={() => goToScreen('dashboard')}>
      <CoordinadorLayout {...common} screen={screen} onLogout={logout} connectionStatus={connectionStatus} notice={syncMessage} operationsScreens={screens} />
    </AppErrorBoundary><LlamadasRuta token={sessionToken} user={user} screen={screen} /></AvisoConexion>
    <StatusBar style="dark" />
  </SafeAreaProvider>;
  if (Platform.OS === 'web' && String(user?.rol || '').toLowerCase() === 'registrador') return <SafeAreaProvider>
    <AvisoConexion status={connectionStatus}><RegistradorLayout {...common} screen={screen} onLogout={logout} connectionStatus={connectionStatus} notice={syncMessage}>
      <AppErrorBoundary key={screen} styles={styles} onReset={() => goToScreen('dashboard')}>
        {screens[screen] || screens.dashboard}
      </AppErrorBoundary>
    </RegistradorLayout></AvisoConexion>
    <StatusBar style="dark" />
  </SafeAreaProvider>;
  return <SafeAreaProvider>
    <AvisoConexion status={connectionStatus}><SafeAreaView style={styles.safe}>
      {user ? <Encabezado user={user} onLogout={logout} screen={screen} go={goToScreen} darkMode={darkMode} onToggleDarkMode={toggleDarkMode} /> : null}
      {user ? <View style={styles.connectionBanner}>
        <Text style={styles.connectionText}>Red: {displayedConnection} · Datos: {displayedSynchronization}</Text>
      </View> : null}
      {syncMessage ? <FeedbackMessage type={syncMessageType}>{syncMessage}</FeedbackMessage> : null}
      <View style={[styles.screenStage, { flexDirection: width >= 1000 ? 'row' : 'column' }]}>
        {user ? <NavegacionPrincipal user={user} screen={screen} go={goToScreen} darkMode={darkMode} /> : null}
        <View style={styles.screenContent}>
          <AppErrorBoundary key={screen} styles={styles} onReset={() => goToScreen('dashboard')}>
            {screens[screen] || screens.dashboard}
          </AppErrorBoundary>
        </View>
      </View>
      <StatusBar style={user ? 'light' : 'dark'} />
    </SafeAreaView></AvisoConexion>
  </SafeAreaProvider>;
}
