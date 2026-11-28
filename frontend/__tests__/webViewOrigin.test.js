import { isTrustedAppUrl } from '../src/servicios/origenWebView';
const app = 'https://coffee-fly.hostless.app';
test.each([
  [app, true], [`${app}/ruta?q=1`, true], [`${app}.evil.test`, false],
  ['https://evil.test/coffee-fly.hostless.app', false], ['http://coffee-fly.hostless.app', false],
  ['https://coffee-fly.hostless.app:444', false], ['https://usuario@coffee-fly.hostless.app', false],
  ['javascript:alert(1)', false], ['file:///etc/passwd', false], ['', false],
])('valida origen %s -> %s', (url, expected) => expect(isTrustedAppUrl(url, app)).toBe(expected));
