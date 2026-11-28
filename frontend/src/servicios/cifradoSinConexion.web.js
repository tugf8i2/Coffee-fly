const PREFIX = 'enc:web:v1:';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let keyPromise;
let localLock = Promise.resolve();
const hex = (bytes) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const unhex = (value) => {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) throw new Error('Datos cifrados inválidos.');
  return Uint8Array.from(value.match(/../g), b => parseInt(b, 16));
};
function cryptoApi() {
  if (!globalThis.crypto?.subtle) throw new Error('El almacenamiento offline requiere HTTPS o localhost.');
  return globalThis.crypto;
}
async function loadKey() {
  const api = cryptoApi();
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('coffee-fly-crypto-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const read = () => new Promise((resolve, reject) => {
    const request = db.transaction('keys').objectStore('keys').get('offline');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const existing = await read();
    if (existing) return existing;
    const generated = await api.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    // add, rather than put, preserves the key if another tab wins the race.
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('keys', 'readwrite');
      transaction.objectStore('keys').add(generated, 'offline');
      transaction.oncomplete = resolve;
      transaction.onabort = () => transaction.error?.name === 'ConstraintError' ? resolve() : reject(transaction.error);
      transaction.onerror = () => {};
    });
    const persisted = await read();
    if (!persisted) throw new Error('No fue posible guardar la clave offline.');
    return persisted;
  } finally { db.close(); }
}
function getKey() {
  if (!keyPromise) keyPromise = loadKey().catch(error => { keyPromise = null; throw error; });
  return keyPromise;
}
export async function encryptWithKey(value, key, context) {
  const api = cryptoApi();
  const iv = api.getRandomValues(new Uint8Array(12));
  const encrypted = await api.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context), tagLength: 128 }, key, encoder.encode(value));
  return `${PREFIX}${hex(iv)}:${hex(new Uint8Array(encrypted))}`;
}
export async function decryptWithKey(value, key, context) {
  if (!value.startsWith(PREFIX)) throw new Error('Formato de cifrado desconocido.');
  const parts = value.slice(PREFIX.length).split(':');
  if (parts.length !== 2 || parts[0].length !== 24 || parts[1].length < 32) throw new Error('Datos cifrados inválidos.');
  const decrypted = await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: unhex(parts[0]), additionalData: encoder.encode(context), tagLength: 128 }, key, unhex(parts[1]));
  return decoder.decode(decrypted);
}
export async function writeOfflineStorage(storageKey, value) {
  const ciphertext = await encryptWithKey(value, await getKey(), storageKey);
  window.localStorage.setItem(storageKey, ciphertext);
}
export async function readOfflineStorage(storageKey) {
  const value = window.localStorage.getItem(storageKey);
  if (value === null) return null;
  if (value.startsWith('enc:')) return decryptWithKey(value, await getKey(), storageKey);
  // Migrate only after a durable key is available. Never delete unreadable data.
  await writeOfflineStorage(storageKey, value);
  return value;
}
export function withOfflineLock(action) {
  if (globalThis.navigator?.locks) return navigator.locks.request('coffee-fly-offline-storage', action);
  const result = localLock.then(action);
  localLock = result.catch(() => {});
  return result;
}
