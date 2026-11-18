const captures = new Map();
const webRequest = globalThis.chrome?.webRequest;
const runtimeId = globalThis.chrome?.runtime?.id;
const extensionOrigin = runtimeId ? `chrome-extension://${runtimeId}` : '';

if (webRequest?.onBeforeSendHeaders && runtimeId) {
  webRequest.onBeforeSendHeaders.addListener((details) => {
    const fromThisExtension = details.initiator === extensionOrigin || details.documentURL?.startsWith(`${extensionOrigin}/`);
    if (!fromThisExtension || details.type !== 'xmlhttprequest') return;
    const key = `${details.requestId}:${details.timeStamp}`;
    captures.set(key, {
      url: details.url,
      method: details.method,
      timeStamp: details.timeStamp,
      headers: (details.requestHeaders || []).map((header) => ({ name: header.name, value: header.value || '' }))
    });
    pruneCaptures();
  }, { urls: ['<all_urls>'] }, ['requestHeaders', 'extraHeaders']);
}

function pruneCaptures() {
  const oldestAllowed = Date.now() - 120_000;
  for (const [key, capture] of captures) {
    if (capture.timeStamp < oldestAllowed) captures.delete(key);
  }
}

function takeCapture(url, method, startedAt) {
  const candidates = [...captures.entries()]
    .filter(([, capture]) => capture.url === url && capture.method === method && capture.timeStamp >= startedAt - 100)
    .sort((a, b) => a[1].timeStamp - b[1].timeStamp);
  if (candidates.length === 0) return null;
  const [key, capture] = candidates[0];
  captures.delete(key);
  return capture;
}

export function resolveRequestHeaders(url, options, startedAt) {
  const configured = Object.entries(options.headers || {});
  const configuredNames = new Set(configured.map(([name]) => name.toLowerCase()));
  const capture = takeCapture(url, options.method, startedAt);
  if (!capture) {
    return {
      captured: false,
      items: configured.map(([name, value]) => ({ name, value, source: 'custom' }))
    };
  }

  const capturedNames = new Set(capture.headers.map((header) => header.name.toLowerCase()));
  const items = capture.headers.map((header) => ({
    ...header,
    source: configuredNames.has(header.name.toLowerCase()) ? 'custom' : 'browser'
  }));
  configured.forEach(([name, value]) => {
    if (!capturedNames.has(name.toLowerCase())) items.push({ name, value, source: 'custom' });
  });
  return { captured: true, items };
}
