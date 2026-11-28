import { encryptWithKey, decryptWithKey } from '../src/servicios/cifradoSinConexion.web';
let key;
beforeEach(async () => {
  key = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
});
test('cifrado web conserva Unicode sin texto legible', async () => {
  const text = 'Café de la finca ☕';
  const value = await encryptWithKey(text, key, 'usuario:7');
  expect(value).not.toContain(text);
  expect(await decryptWithKey(value, key, 'usuario:7')).toBe(text);
});
test('cada cifrado usa un nonce aleatorio nuevo', async () => {
  expect(await encryptWithKey('igual', key, 'cola')).not.toBe(await encryptWithKey('igual', key, 'cola'));
});
test('rechaza una etiqueta manipulada', async () => {
  const value = await encryptWithKey('dato', key, 'cola');
  const altered = value.slice(0, -2) + (value.endsWith('00') ? '01' : '00');
  await expect(decryptWithKey(altered, key, 'cola')).rejects.toThrow();
});
test('rechaza cifrado truncado sin devolver datos', async () => {
  await expect(decryptWithKey('enc:web:v1:00:00', key, 'cola')).rejects.toThrow();
});
test('vincula el cifrado a su clave de almacenamiento', async () => {
  const value = await encryptWithKey('dato', key, 'usuario:7');
  await expect(decryptWithKey(value, key, 'usuario:8')).rejects.toThrow();
});
test('otra clave no puede descifrar los datos', async () => {
  const value = await encryptWithKey('dato', key, 'cola');
  const other = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await expect(decryptWithKey(value, other, 'cola')).rejects.toThrow();
});
