import { isTrustedAppUrl } from '../servicios/origenWebView';
import React, { useCallback, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import { DeviceMotion } from 'expo-sensors';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import * as KeepAwake from 'expo-keep-awake';
import AplicacionPrincipal from './AplicacionPrincipal';
import { LEGADO_COFFEE_FLY } from '../identidad/legado';

// Sello interno del contenedor Android/iOS: Salmo 127:1-5.
void LEGADO_COFFEE_FLY;

const APP_URL = String(process.env.EXPO_PUBLIC_APP_URL || 'https://coffee-fly.hostless.app')
  .trim()
  .replace(/\/+$/, '');
const AUTH_SESSION_KEY = 'coffee_fly.auth_session';
const secureOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const CALL_WAKE_TAG = 'coffee-fly-active-call';

function EntradaWebView() {
  const webViewRef = useRef(null);
  const sensorSubscriptions = useRef([]);
  const [canGoBack, setCanGoBack] = useState(false);
  const [failed, setFailed] = useState(false);
  const publishAppState = useCallback((state) => {
    const active = state === 'active';
    webViewRef.current?.injectJavaScript(`window.__COFFEE_FLY_APP_ACTIVE__ = ${active}; window.dispatchEvent(new Event('coffee-fly:app-state')); true;`);
  }, []);

  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', publishAppState);
    return () => subscription.remove();
  }, [publishAppState]);

  React.useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack) return false;
      webViewRef.current?.goBack();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack]);

  const reload = useCallback(() => {
    setFailed(false);
    webViewRef.current?.reload();
  }, []);

  const stopSensors = useCallback(() => {
    sensorSubscriptions.current.forEach((subscription) => subscription?.remove?.());
    sensorSubscriptions.current = [];
  }, []);

  const sendSensor = useCallback((data) => {
    webViewRef.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('coffee-fly:navigation-sensors', { detail: ${JSON.stringify(data)} })); true;`);
  }, []);

  const pickImage = useCallback(async ({ requestId, camara, cuadrada }) => {
    let detail = { requestId };
    try {
      if (camara) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Autoriza la cámara para tomar la evidencia.');
      }
      const options = { mediaTypes: ['images'], allowsEditing: true, aspect: cuadrada ? [1, 1] : [4, 3], quality: 0.45, base64: true, exif: false };
      const result = camara ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        detail = { requestId, asset: { base64: asset.base64, mimeType: asset.mimeType } };
      }
    } catch (error) {
      detail = { requestId, error: error?.message || 'No fue posible abrir la cámara o las fotos.' };
    }
    webViewRef.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('coffee-fly:image-picker-result', { detail: ${JSON.stringify(detail)} })); true;`);
  }, []);

  const handleSecureSession = useCallback(async (request, pageUrl) => {
    if (!request.requestId || !['get', 'set', 'delete'].includes(request.action)) return;
    // Solo el origen propio puede leer o modificar la sesión del dispositivo.
    if (!isTrustedAppUrl(pageUrl, APP_URL)) return;
    let detail = { requestId: request.requestId };
    try {
      if (request.action === 'get') {
        const stored = await SecureStore.getItemAsync(AUTH_SESSION_KEY, secureOptions);
        detail.value = stored ? JSON.parse(stored) : null;
      } else if (request.action === 'set') {
        const { user, token, savedAt } = request.value || {};
        if (!user || typeof token !== 'string' || token.length > 8192) throw new Error('Sesión inválida.');
        await SecureStore.setItemAsync(AUTH_SESSION_KEY, JSON.stringify({ user, token, savedAt }), secureOptions);
      } else {
        await SecureStore.deleteItemAsync(AUTH_SESSION_KEY, secureOptions);
      }
    } catch (error) {
      detail = { requestId: request.requestId, error: error?.message || 'No se pudo guardar la sesión.' };
    }
    webViewRef.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('coffee-fly:secure-session-result', { detail: ${JSON.stringify(detail)} })); true;`);
  }, []);

  const startSensors = useCallback(async () => {
    if (sensorSubscriptions.current.length) return;
    try {
      const permission = await DeviceMotion.requestPermissionsAsync();
      if (permission.granted && await DeviceMotion.isAvailableAsync()) {
        DeviceMotion.setUpdateInterval(200);
        sensorSubscriptions.current.push(DeviceMotion.addListener((measurement) => {
          sendSensor({ type: 'motion', gravity: measurement.accelerationIncludingGravity, rotationRate: measurement.rotationRate });
        }));
      }
    } catch { /* GPS heading remains available when motion permission fails. */ }
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) {
        sensorSubscriptions.current.push(await Location.watchPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 2,
        }, (position) => {
          sendSensor({ type: 'position', coords: position.coords, timestamp: position.timestamp });
        }));
        sensorSubscriptions.current.push(await Location.watchHeadingAsync((heading) => {
          sendSensor({ type: 'heading', heading: heading.trueHeading >= 0 ? heading.trueHeading : heading.magHeading, accuracy: heading.accuracy });
        }));
      }
    } catch { /* Location remains unavailable until the device grants permission. */ }
  }, [sendSensor]);

  React.useEffect(() => () => {
    stopSensors();
    KeepAwake.deactivateKeepAwake(CALL_WAKE_TAG).catch(() => {});
  }, [stopSensors]);

  return (
    <View style={styles.container}>
      <StatusBar hidden animated />
      <WebView
        ref={webViewRef}
        source={{ uri: APP_URL }}
        injectedJavaScriptBeforeContentLoaded="window.__COFFEE_FLY_SECURE_SESSION_BRIDGE__ = true; true;"
        style={styles.webView}
        cacheEnabled
        cacheMode="LOAD_DEFAULT"
        domStorageEnabled
        javaScriptEnabled
        setBuiltInZoomControls={false}
        geolocationEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElseDeny"
        setSupportMultipleWindows={false}
        onLoadStart={() => {
          setFailed(false);
          KeepAwake.deactivateKeepAwake(CALL_WAKE_TAG).catch(() => {});
        }}
        onLoadEnd={() => publishAppState(AppState.currentState)}
        onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
        onShouldStartLoadWithRequest={(request) => isTrustedAppUrl(request.url, APP_URL)}
        onMessage={(event) => {
          if (!isTrustedAppUrl(event.nativeEvent.url, APP_URL)) return;
          if (event.nativeEvent.data === 'navigation_sensors_start') startSensors();
          if (event.nativeEvent.data === 'navigation_sensors_stop') stopSensors();
          if (event.nativeEvent.data?.startsWith('{')) {
            try {
              const request = JSON.parse(event.nativeEvent.data);
              if (request.type === 'image_picker' && request.requestId) pickImage(request);
              if (request.type === 'secure_session') handleSecureSession(request, event.nativeEvent.url);
              if (request.type === 'call_visibility' && (event.nativeEvent.url === APP_URL || event.nativeEvent.url?.startsWith(`${APP_URL}/`))) {
                if (request.active) KeepAwake.activateKeepAwakeAsync(CALL_WAKE_TAG).catch(() => {});
                else KeepAwake.deactivateKeepAwake(CALL_WAKE_TAG).catch(() => {});
              }
            } catch { /* Ignore unrelated WebView messages. */ }
          }
        }}
        onError={() => setFailed(true)}
        onHttpError={(event) => {
          if (event.nativeEvent.statusCode >= 500) setFailed(true);
        }}
      />
      {failed ? (
        <View style={styles.offline}>
          <Text style={styles.title}>Coffee Fly no pudo conectarse</Text>
          <Text style={styles.description}>
            Revisa la conexión a internet. La aplicación cargará siempre la versión más reciente del servidor.
          </Text>
          <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={reload}>
            <Text style={styles.buttonText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#001c17' },
  webView: { flex: 1, backgroundColor: '#001c17' },
  offline: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: '#001c17',
  },
  title: { color: '#ffffff', fontSize: 22, fontWeight: '700', textAlign: 'center' },
  description: { color: '#c9ddd8', fontSize: 16, lineHeight: 24, marginTop: 12, textAlign: 'center' },
  button: { backgroundColor: '#f4b942', borderRadius: 12, marginTop: 24, paddingHorizontal: 24, paddingVertical: 13 },
  buttonText: { color: '#001c17', fontSize: 16, fontWeight: '700' },
});

export default function EntradaAplicacion() {
  return process.env.EXPO_PUBLIC_NATIVE_APP === 'true'
    ? <AplicacionPrincipal />
    : <EntradaWebView />;
}
