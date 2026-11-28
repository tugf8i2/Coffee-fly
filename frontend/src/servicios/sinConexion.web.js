import { readOfflineStorage, writeOfflineStorage, withOfflineLock } from './cifradoSinConexion.web';
import { createClientUuid } from './idCliente';

import { API_BASE_URL, fetchApi } from '../configuracion';
import {
  assignLegacyOwner,
  belongsToOwner,
  offlineOwnerId,
  ownedStorageKey,
} from './propietarioSinConexion';
import { classifySyncFailure, retryDelaySeconds } from './politicaSincronizacion';
import { getAuthenticatedSession } from './sesionSeguimiento';

const QUEUE_KEY = 'coffee-fly-sync-queue';
const REJECTED_KEY = 'coffee-fly-sync-rejected';
const LAST_SYNC_KEY = 'coffee-fly-last-sync';
const SYNC_STATE_KEY = 'coffee-fly-sync-state';
const MAX_QUEUE_BYTES = 2 * 1024 * 1024;

const synchronizationPromises = new Map();

async function currentOwnerId(token = null) {
  const session = await getAuthenticatedSession();
  if (token && session?.token !== token) return null;
  return offlineOwnerId(session);
}

async function scopedKey(key, ownerOverride = null) {
  const ownerId = ownerOverride || await currentOwnerId();
  return ownedStorageKey(key, ownerId);
}

async function readArray(key) {
  const raw = await readOfflineStorage(key);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('La cola offline tiene un formato invÃ¡lido. Se conservÃ³ para recuperaciÃ³n.');
  return parsed;
}
const getQueue = () => readArray(QUEUE_KEY);
const putQueue = (items) => writeOfflineStorage(QUEUE_KEY, JSON.stringify(items));

function idempotencyKey(tipo, payload) {
  const key = payload.client_point_id || payload.client_request_id || payload.client_event_id || payload.client_inspection_id;
  return key ? `${tipo}:${key}` : null;
}

function removeQueueItem(id) {
  return withOfflineLock(async () => putQueue((await getQueue()).filter(item => item.id !== id)));
}
function updateQueueItem(id, changes) {
  return withOfflineLock(async () => putQueue((await getQueue()).map(item => item.id === id ? { ...item, ...changes } : item)));
}
function preserveRejection(item, reason) {
  return withOfflineLock(async () => {
    const rejected = await readArray(REJECTED_KEY);
    rejected.push({ ...item, motivo: reason, rechazado_en: new Date().toISOString() });
    await writeOfflineStorage(REJECTED_KEY, JSON.stringify(rejected.slice(-200)));
    await putQueue((await getQueue()).filter(entry => entry.id !== item.id));
  });
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function responseError(response, data, fallback) {
  const error = new Error(data.detail || fallback);
  error.status = response.status;
  return error;
}

export async function estaEnLinea() {
  if (!navigator.onLine) return false;
  try {
    const response = await fetchApi(`${API_BASE_URL}/`, { timeoutMs: 3000 });
    return response.ok;
  } catch {
    return false;
  }
}

export async function encolar(tipo, payload) {
  const ownerId = await currentOwnerId();
  if (!ownerId) throw new Error('Inicia sesiÃ³n antes de guardar operaciones offline.');
  return withOfflineLock(async () => {
    const list = await getQueue();
    const key = idempotencyKey(tipo, payload);
    if (key && list.some((item) => belongsToOwner(item, ownerId) && item.clave_idempotencia === key)) {
      return { inserted: false };
    }
    const item = {
      id: `${ownerId}:${key || createClientUuid()}`,
      tipo,
      payload,
      creado_en: new Date().toISOString(),
      intentos: 0,
      proximo_intento: null,
      ultimo_error: null,
      clave_idempotencia: key,
      owner_id: ownerId,
    };
    const serialized = JSON.stringify([...list, item]);
    if (new Blob([serialized]).size > MAX_QUEUE_BYTES) {
      throw new Error('El almacenamiento offline del navegador estÃ¡ lleno. ConÃ©ctate para sincronizar.');
    }
    await putQueue([...list, item]);
    return { inserted: true };
  });
}

export async function guardarUltimaSincronizacion(ownerOverride = null) {
  const value = new Date().toISOString();
  const key = await scopedKey(LAST_SYNC_KEY, ownerOverride);
  if (!key) throw new Error('Inicia sesiÃ³n para guardar el estado de sincronizaciÃ³n.');
  await writeOfflineStorage(key, value);
  return value;
}

export async function obtenerUltimaSincronizacion() {
  const key = await scopedKey(LAST_SYNC_KEY);
  return key ? await readOfflineStorage(key) : null;
}

export async function guardarCacheDashboard(data) {
  const key = await scopedKey('coffee-fly-dashboard');
  if (!key) throw new Error('Inicia sesiÃ³n para guardar datos offline.');
  await writeOfflineStorage(key, JSON.stringify(data));
}

export async function obtenerCacheDashboard() {
  const key = await scopedKey('coffee-fly-dashboard');
  const value = key ? await readOfflineStorage(key) : null;
  return value ? JSON.parse(value) : null;
}

export async function guardarRutaEntrega(entregaId, ruta) {
  const key = await scopedKey(`coffee-fly-ruta:${entregaId}`);
  if (!key) throw new Error('Inicia sesiÃ³n para guardar la ruta offline.');
  await writeOfflineStorage(key, JSON.stringify(ruta));
}

export async function obtenerRutaEntrega(entregaId) {
  const key = await scopedKey(`coffee-fly-ruta:${entregaId}`);
  const value = key ? await readOfflineStorage(key) : null;
  return value ? JSON.parse(value) : null;
}

export async function guardarUbicacionFincaLocal(ubicacion) {
  const key = await scopedKey('coffee-fly-ubicacion-finca');
  if (!key) throw new Error('Inicia sesiÃ³n para guardar la ubicaciÃ³n offline.');
  await writeOfflineStorage(key, JSON.stringify(ubicacion));
}

export async function obtenerUbicacionFincaLocal() {
  const key = await scopedKey('coffee-fly-ubicacion-finca');
  const value = key ? await readOfflineStorage(key) : null;
  return value ? JSON.parse(value) : null;
}

async function enviar(tipo, payload, token) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  let response;
  let fallback;
  if (tipo === 'ubicacion_finca') {
    response = await fetchApi(`${API_BASE_URL}/usuarios/mi-ubicacion`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ latitud: payload.latitud, longitud: payload.longitud, direccion: payload.direccion }),
    });
    fallback = 'No fue posible sincronizar la ubicaciÃ³n de la finca';
  } else if (tipo === 'solicitud') {
    response = await fetchApi(`${API_BASE_URL}/solicitudes/sincronizar`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        client_request_id: payload.client_request_id,
          ...(payload.grupos_bultos ? { grupos_bultos: payload.grupos_bultos } : payload.peso_bulto_kg ? { peso_bulto_kg: payload.peso_bulto_kg, cantidad_bultos: payload.cantidad_bultos, peso_extra_kg: payload.peso_extra_kg || 0 } : { peso_kg: payload.kg }),
        observacion: payload.observacion || '',
        capturada_en: payload.fecha,
      }),
    });
    fallback = 'No fue posible sincronizar la solicitud';
  } else if (tipo === 'evento_conductor') {
    response = await fetchApi(`${API_BASE_URL}/entregas/${payload.entrega_id}/eventos-conductor`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        tipo_evento: payload.tipo_evento,
        detalle: payload.detalle,
        client_event_id: payload.client_event_id,
        capturada_en: payload.capturada_en,
        fotos_evidencia: payload.fotos_evidencia || [],
      }),
    });
    fallback = 'No fue posible sincronizar la novedad';
  } else if (tipo === 'inspeccion_vehiculo') {
    response = await fetchApi(`${API_BASE_URL}/inspecciones-vehiculo/`, {
      method: 'POST', headers, body: JSON.stringify(payload),
    });
    fallback = 'No fue posible sincronizar la inspecciÃ³n del vehÃ­culo';
  } else {
    response = await fetchApi(`${API_BASE_URL}/entregas/${payload.entrega_id}/estado`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ estado_entrega: payload.estado_entrega, modificado_en: payload.fecha }),
    });
    fallback = 'No fue posible sincronizar el estado';
  }
  const data = await readJson(response);
  if (!response.ok) throw responseError(response, data, fallback);
  return data;
}

async function migrateQueue(ownerId) {
  return withOfflineLock(async () => {
    const migrated = assignLegacyOwner(await getQueue(), ownerId).map((item) => {
      let payload = item.payload;
      if (item.tipo === 'solicitud' && !payload.client_request_id) {
        payload = { ...payload, client_request_id: createClientUuid() };
      }
      const key = idempotencyKey(item.tipo, payload);
      return {
        ...item,
        id: item.id || key || createClientUuid(),
        payload,
        intentos: Number(item.intentos || 0),
        proximo_intento: item.proximo_intento || null,
        ultimo_error: item.ultimo_error || null,
        clave_idempotencia: item.clave_idempotencia || key,
        owner_id: item.owner_id,
      };
    });
    await putQueue(migrated);
    return migrated;
  });
}

async function synchronize(token, ownerId) {
  const queued = (await migrateQueue(ownerId)).filter((item) => belongsToOwner(item, ownerId));
  if (!navigator.onLine) return { sincronizadas: 0, conflictos: 0, descartadas: 0, pendientes: queued.length, estado: 'offline' };

  const now = Date.now();
  const due = queued
    .filter((item) => !item.proximo_intento || Date.parse(item.proximo_intento) <= now)
    .sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en));
  let sincronizadas = 0;
  let conflictos = 0;
  let descartadas = 0;
  let estado = 'synced';
  let ultimoError = null;

  for (const item of due) {
    try {
      await enviar(item.tipo, item.payload, token);
      await removeQueueItem(item.id);
      sincronizadas += 1;
    } catch (error) {
      ultimoError = error.message;
      const action = classifySyncFailure(item.tipo, error.status, error instanceof SyntaxError);
      if (action === 'reject') {
        await preserveRejection(item, error instanceof SyntaxError ? 'Payload local corrupto' : error.message);
        descartadas += 1;
        continue;
      }
      if (action === 'conflict') {
        await removeQueueItem(item.id);
        conflictos += 1;
        continue;
      }
      if (action === 'auth_required') {
        await updateQueueItem(item.id, { ultimo_error: error.message });
        estado = 'auth_required';
        break;
      }
      const attempts = Number(item.intentos || 0) + 1;
      await updateQueueItem(item.id, {
        intentos: attempts,
        proximo_intento: new Date(Date.now() + retryDelaySeconds(attempts) * 1000).toISOString(),
        ultimo_error: error.message,
      });
      estado = 'pending';
      break;
    }
  }

  if (sincronizadas) await guardarUltimaSincronizacion(ownerId);
  const pendientes = (await getQueue()).filter((item) => belongsToOwner(item, ownerId)).length;
  if (estado === 'synced' && pendientes) estado = 'pending';
  const result = { sincronizadas, conflictos, descartadas, pendientes, pendiente: pendientes > 0, estado, ultimoError };
  await writeOfflineStorage(
    ownedStorageKey(SYNC_STATE_KEY, ownerId),
    JSON.stringify({ ...result, actualizadoEn: new Date().toISOString() }),
  );
  return result;
}

export async function sincronizarPendientes(token) {
  const ownerId = await currentOwnerId(token);
  if (!ownerId) {
    return { sincronizadas: 0, conflictos: 0, descartadas: 0, pendientes: 0, estado: 'auth_required' };
  }
  if (!synchronizationPromises.has(ownerId)) {
    const promise = synchronize(token, ownerId)
      .finally(() => synchronizationPromises.delete(ownerId));
    synchronizationPromises.set(ownerId, promise);
  }
  return synchronizationPromises.get(ownerId);
}

export async function enviarOSolicitarEnCola(tipo, payload, token) {
  if (!navigator.onLine) {
    await encolar(tipo, payload);
    return { offline: true };
  }
  try {
    const data = await enviar(tipo, payload, token);
    await guardarUltimaSincronizacion();
    return { offline: false, data };
  } catch (error) {
    const action = classifySyncFailure(tipo, error.status, error instanceof SyntaxError);
    if (action !== 'retry') throw error;
    await encolar(tipo, payload);
    return { offline: true, error };
  }
}

export function observarConexion(token, onSync, onConnectionChange) {
  let stopped = false;
  let checkPromise = null;
  const check = () => {
    if (document.visibilityState === 'hidden' || window.__COFFEE_FLY_APP_ACTIVE__ === false) return;
    if (checkPromise) return checkPromise;
    checkPromise = (async () => {
      if (!navigator.onLine) {
        onConnectionChange?.('offline');
        onSync?.({ estado: 'offline' });
        return;
      }
      const apiReachable = await estaEnLinea();
      if (stopped) return;
      onConnectionChange?.(apiReachable ? 'online' : 'server_unreachable');
      if (!apiReachable) {
        onSync?.({ estado: 'offline' });
      } else if (token) {
        sincronizarPendientes(token)
          .then((result) => !stopped && onSync?.(result))
          .catch((error) => !stopped && onSync?.({ estado: 'pending', ultimoError: error.message }));
      }
    })().finally(() => { checkPromise = null; });
    return checkPromise;
  };
  window.addEventListener('online', check);
  window.addEventListener('offline', check);
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('coffee-fly:app-state', check);
  const timer = setInterval(check, 60000);
  check();
  return () => {
    stopped = true;
    clearInterval(timer);
    window.removeEventListener('online', check);
    window.removeEventListener('offline', check);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('coffee-fly:app-state', check);
  };
}
