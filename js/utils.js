export const uid = (prefix = 'id') => `${prefix}_${crypto.randomUUID()}`;
export const clone = (value) => structuredClone(value);

export function createRow(overrides = {}) {
  return { id: uid('row'), enabled: true, key: '', value: '', type: 'text', fileName: '', ...overrides };
}

export function createRequest(overrides = {}) {
  const request = {
    id: null,
    name: '未命名请求',
    method: 'GET',
    url: '',
    params: [createRow({ enabled: false })],
    headers: [createRow({ enabled: false })],
    body: { type: 'none', raw: '', form: [createRow({ enabled: false })] },
    auth: { type: 'none', token: '', username: '', password: '', key: '', value: '', in: 'header' },
    scripts: { pre: '', post: '' }
  };
  return normalizeRequest({ ...request, ...overrides });
}

export function normalizeRequest(input = {}) {
  const base = {
    id: null, name: '未命名请求', method: 'GET', url: '',
    params: [], headers: [], body: {}, auth: {}, scripts: {}
  };
  const request = { ...base, ...input };
  request.method = String(request.method || 'GET').toUpperCase();
  request.params = normalizeRows(request.params);
  request.headers = normalizeRows(request.headers);
  request.body = { type: 'none', raw: '', form: [], ...(input.body || {}) };
  request.body.form = normalizeRows(request.body.form);
  request.auth = { type: 'none', token: '', username: '', password: '', key: '', value: '', in: 'header', ...(input.auth || {}) };
  return request;
}

function normalizeRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [createRow({ enabled: false })];
  return rows.map((row) => createRow({ ...row, id: row.id || uid('row'), file: undefined }));
}

export function serializable(value) {
  return JSON.parse(JSON.stringify(value, (key, item) => {
    if (key === 'file' || key === 'blob' || key === 'previewUrl') return undefined;
    return item;
  }));
}

export function interpolate(value, environment) {
  if (typeof value !== 'string' || !environment) return value || '';
  const variables = Object.fromEntries(
    (environment.variables || []).filter((item) => item.enabled && item.key).map((item) => [item.key, item.value ?? ''])
  );
  return value.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, key) => Object.hasOwn(variables, key) ? variables[key] : match);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function formatDuration(milliseconds) {
  if (!Number.isFinite(milliseconds)) return '—';
  return milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(2)} s`;
}

export function formatTime(isoString) {
  const date = new Date(isoString);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

export function methodClass(method) {
  return String(method).toLowerCase().replace(/[^a-z]/g, '');
}

export function debounce(callback, delay = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
}
