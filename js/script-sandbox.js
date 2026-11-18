const workers = new Map();
const channel = 'local-api-studio-script';

function scriptWorker() {
  const blockedGlobals = [
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker',
    'importScripts', 'indexedDB', 'caches', 'cookieStore', 'chrome', 'browser',
    'localStorage', 'sessionStorage', 'navigator', 'close'
  ];
  blockedGlobals.forEach((name) => {
    try { Object.defineProperty(globalThis, name, { value: undefined, writable: false, configurable: false }); } catch {}
  });

  const cryptoCalls = new Map();
  let cryptoSequence = 0;
  const nativeCrypto = globalThis.crypto;
  const subtle = {};
  [
    'decrypt', 'deriveBits', 'deriveKey', 'digest', 'encrypt', 'exportKey', 'generateKey',
    'importKey', 'sign', 'unwrapKey', 'verify', 'wrapKey'
  ].forEach((method) => {
    subtle[method] = (...args) => new Promise((resolve, reject) => {
      const id = `crypto-${Date.now()}-${++cryptoSequence}`;
      cryptoCalls.set(id, { resolve, reject });
      postMessage({ type: 'crypto', id, method, args });
    });
  });
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      subtle,
      getRandomValues: nativeCrypto.getRandomValues.bind(nativeCrypto),
      randomUUID: () => {
        const bytes = nativeCrypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0'));
        return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`;
      }
    },
    writable: false,
    configurable: false
  });

  function rowId() {
    return `row-${crypto.randomUUID()}`;
  }

  function text(value) {
    if (typeof value === 'string') return value;
    if (value === undefined) return '';
    return JSON.stringify(value);
  }

  function upsertRow(rows, key, value) {
    let row = rows.find((item) => item.key === key);
    if (!row) {
      row = { id: rowId(), enabled: true, key, value: '', type: 'text' };
      rows.push(row);
    }
    row.enabled = true;
    row.value = text(value);
  }

  function removeRow(rows, key) {
    const index = rows.findIndex((item) => item.key === key);
    if (index >= 0) rows.splice(index, 1);
  }

  function createApi(payload, logs) {
    const variables = payload.variables || {};
    const api = {
      environment: {
        get: (name) => variables[name],
        set: (name, value) => { variables[String(name)] = text(value); },
        unset: (name) => { delete variables[name]; },
        all: () => ({ ...variables })
      }
    };

    if (payload.mode === 'pre') {
      const request = payload.request;
      api.request = {
        get url() { return request.url; },
        set url(value) { request.url = text(value); },
        get method() { return request.method; },
        set method(value) { request.method = text(value).toUpperCase(); },
        get body() { return request.body?.raw || ''; },
        setHeader: (name, value) => upsertRow(request.headers, String(name), value),
        removeHeader: (name) => removeRow(request.headers, String(name)),
        setQueryParam: (name, value) => upsertRow(request.params, String(name), value),
        removeQueryParam: (name) => removeRow(request.params, String(name)),
        setBody: (body, type = 'json') => {
          request.body.type = ['json', 'text'].includes(type) ? type : 'text';
          request.body.raw = typeof body === 'string' ? body : JSON.stringify(body ?? '', null, 2);
        }
      };
    } else {
      const response = payload.response;
      api.response = {
        get body() { return response.body; },
        get prettyBody() { return response.prettyBody; },
        get status() { return response.status; },
        get statusText() { return response.statusText; },
        get headers() { return { ...response.headers }; },
        get contentType() { return response.contentType; },
        setBody: (body) => {
          response.body = text(body);
          response.prettyBody = response.body;
        }
      };
    }

    const safeConsole = {};
    ['log', 'info', 'warn', 'error'].forEach((level) => {
      safeConsole[level] = (...values) => {
        logs.push(`[${level}] ${values.map((value) => {
          if (typeof value === 'string') return value;
          try { return JSON.stringify(value); } catch { return String(value); }
        }).join(' ')}`);
      };
    });
    return { api, safeConsole };
  }

  addEventListener('message', async ({ data }) => {
    if (data?.type === 'crypto-result') {
      const call = cryptoCalls.get(data.id);
      if (!call) return;
      cryptoCalls.delete(data.id);
      if (data.error) call.reject(new Error(data.error));
      else call.resolve(data.result);
      return;
    }
    const logs = [];
    try {
      const { api, safeConsole } = createApi(data, logs);
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      const execute = new AsyncFunction('api', 'console', `"use strict";\n${data.script || ''}\n`);
      await execute(api, safeConsole);
      postMessage({
        request: data.mode === 'pre' ? data.request : undefined,
        response: data.mode === 'post' ? data.response : undefined,
        variables: data.variables,
        logs
      });
    } catch (error) {
      postMessage({ error: error?.message || String(error), logs });
    }
  });
}

const workerUrl = URL.createObjectURL(new Blob([`(${scriptWorker.toString()})()`], { type: 'text/javascript' }));

function send(message) {
  parent.postMessage({ channel, ...message }, '*');
}

addEventListener('message', (event) => {
  if (event.source !== parent || event.data?.channel !== channel) return;
  const { id, type } = event.data;
  if (type === 'ping') {
    send({ type: 'ready' });
    return;
  }
  if (type === 'crypto-result') {
    const worker = workers.get(id);
    if (!worker) return;
    try {
      worker.postMessage({ type, id: event.data.cryptoId, result: event.data.result, error: event.data.error });
    } catch (error) {
      send({ type: 'result', id, result: { error: `加密结果传递失败：${error.message}` } });
      worker.terminate();
      workers.delete(id);
    }
    return;
  }
  if (type === 'cancel') {
    workers.get(id)?.terminate();
    workers.delete(id);
    return;
  }
  if (type !== 'run') return;

  try {
    const worker = new Worker(workerUrl);
    workers.set(id, worker);
    worker.addEventListener('message', ({ data }) => {
      if (data?.type === 'crypto') {
        send({ type: 'crypto', id, cryptoId: data.id, method: data.method, args: data.args });
        return;
      }
      send({ type: 'result', id, result: data });
      worker.terminate();
      workers.delete(id);
    });
    worker.addEventListener('error', (event) => {
      send({ type: 'result', id, result: { error: event.message || '脚本执行失败' } });
      worker.terminate();
      workers.delete(id);
    });
    worker.postMessage(event.data.payload);
  } catch (error) {
    send({ type: 'result', id, result: { error: error.message || '脚本沙箱启动失败' } });
  }
});

send({ type: 'ready' });
