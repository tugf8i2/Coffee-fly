export function isTrustedAppUrl(candidate, appUrl) {
  try {
    const url = new URL(candidate);
    const trusted = new URL(appUrl);
    return ['https:', 'http:'].includes(url.protocol) && url.origin === trusted.origin && !url.username && !url.password;
  } catch { return false; }
}
