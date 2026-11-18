import { clone, serializable } from './utils.js';

const channel = 'local-api-studio-script';
const timeoutMs = 8000;
const pending = new Map();
let sequence = 0;
let keySequence = 0;
let ready = false;
let readyPromise;
let readyResolve;

function markReady() {
  ready = true;
  readyResolve?.();
}

addEventListener('message', (event) => {
  const frame = document.querySelector('#script-sandbox');
  if (event.source !== frame?.contentWindow || event.data?.channel !== channel) return;
  const { id, type, result } = event.data;
  if (type === 'ready') {
    markReady();
    return;
  }
  if (type === 'crypto') {
    handleCrypto(frame, event.data);
    return;
  }
  if (type !== 'result' || !pending.has(id)) return;
  const { resolve, reject, timer } = pending.get(id);
  clearTimeout(timer);
  pending.delete(id);
  if (result?.error) reject(new Error(result.error));
  else resolve(result);
});

function hydrateCryptoValue(value, execution) {
  if (!value || typeof value !== 'object' || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
  if (value.__apiCryptoKey) {
    const key = execution.keys.get(value.__apiCryptoKey);
    if (!key) throw new Error('加密密钥引用已失效');
    return key;
  }
  if (Array.isArray(value)) return value.map((item) => hydrateCryptoValue(item, execution));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, hydrateCryptoValue(item, execution)]));
}

function cacheCryptoResult(value, execution) {
  if (value instanceof CryptoKey) {
    const id = `key-${Date.now()}-${++keySequence}`;
    execution.keys.set(id, value);
    return {
      __apiCryptoKey: id,
      type: value.type,
      extractable: value.extractable,
      algorithm: value.algorithm,
      usages: value.usages
    };
  }
  if (!value || typeof value !== 'object' || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value)) return value.map((item) => cacheCryptoResult(item, execution));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cacheCryptoResult(item, execution)]));
}

async function handleCrypto(frame, { id, cryptoId, method, args }) {
  const execution = pending.get(id);
  if (!execution) return;
  const allowed = [
    'decrypt', 'deriveBits', 'deriveKey', 'digest', 'encrypt', 'exportKey', 'generateKey',
    'importKey', 'sign', 'unwrapKey', 'verify', 'wrapKey'
  ];
  let result;
  let error = '';
  try {
    if (!allowed.includes(method)) throw new Error('不支持的 Web Crypto 方法');
    const hydratedArgs = hydrateCryptoValue(args, execution);
    result = cacheCryptoResult(await crypto.subtle[method](...hydratedArgs), execution);
  } catch (cause) {
    error = cause.message || String(cause);
  }
  if (pending.has(id)) frame.contentWindow?.postMessage({ channel, type: 'crypto-result', id, cryptoId, result, error }, '*');
}

function ensureReady() {
  const frame = document.querySelector('#script-sandbox');
  if (!frame) return Promise.reject(new Error('脚本沙箱未加载'));
  if (ready) return Promise.resolve();
  if (!readyPromise) {
    readyPromise = new Promise((resolve) => { readyResolve = resolve; });
    frame.addEventListener('load', () => frame.contentWindow?.postMessage({ channel, type: 'ping' }, '*'));
  }
  frame.contentWindow?.postMessage({ channel, type: 'ping' }, '*');
  return Promise.race([
    readyPromise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('脚本沙箱加载超时')), 3000))
  ]);
}

function logMessages(logs, label) {
  (logs || []).forEach((message) => console.info(`[${label}] ${message}`));
}

async function run(mode, script, payload) {
  if (!script.trim()) return null;
  await ensureReady();
  const frame = document.querySelector('#script-sandbox');
  const id = `script-${Date.now()}-${++sequence}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      frame.contentWindow?.postMessage({ channel, type: 'cancel', id }, '*');
      reject(new Error('脚本执行超过 8 秒，已终止'));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer, keys: new Map() });
    frame.contentWindow.postMessage({ channel, type: 'run', id, payload: { mode, script, ...payload } }, '*');
  });
}

export async function runPreScript(script, request, variables) {
  const result = await run('pre', script, { request: serializable(clone(request)), variables: { ...variables } });
  logMessages(result?.logs, '请求前脚本');
  return result;
}

export async function runPostScript(script, response, variables) {
  const payload = serializable({
    body: response.body,
    prettyBody: response.prettyBody,
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
    contentType: response.contentType
  });
  const result = await run('post', script, { response: payload, variables: { ...variables } });
  logMessages(result?.logs, '响应后脚本');
  return result;
}
