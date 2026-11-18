import { interpolate } from './utils.js';
import { resolveRequestHeaders } from './request-header-capture.js';

const TEXT_TYPES = /json|xml|html|text|javascript|x-www-form-urlencoded|csv|yaml/i;

function replace(value, environment) {
  return interpolate(value, environment);
}

function hasHeader(headers, name) {
  return Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());
}

function encodeBasic(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

export function buildRequestConfig(request, environment) {
  const rawUrl = replace(request.url.trim(), environment);
  if (!rawUrl) throw new Error('请输入请求 URL');
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('URL 格式不正确，请输入包含 http:// 或 https:// 的完整地址');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('仅支持 HTTP 和 HTTPS 请求');

  const headers = {};
  request.params.filter((row) => row.enabled && row.key).forEach((row) => {
    url.searchParams.append(replace(row.key, environment), replace(row.value, environment));
  });
  request.headers.filter((row) => row.enabled && row.key).forEach((row) => {
    headers[replace(row.key, environment)] = replace(row.value, environment);
  });

  const auth = request.auth;
  if (auth.type === 'bearer' && auth.token) headers.Authorization = `Bearer ${replace(auth.token, environment)}`;
  if (auth.type === 'basic') headers.Authorization = `Basic ${encodeBasic(`${replace(auth.username, environment)}:${replace(auth.password, environment)}`)}`;
  if (auth.type === 'apikey' && auth.key) {
    const key = replace(auth.key, environment);
    const value = replace(auth.value, environment);
    if (auth.in === 'query') url.searchParams.set(key, value);
    else headers[key] = value;
  }

  const options = { method: request.method, headers, credentials: 'omit', cache: 'no-store', redirect: 'follow' };
  if (!['GET', 'HEAD'].includes(request.method)) applyBody(request, environment, options, headers);
  return { url: url.toString(), options };
}

function applyBody(request, environment, options, headers) {
  const body = request.body;
  if (body.type === 'none') return;
  if (body.type === 'json' || body.type === 'text') {
    options.body = replace(body.raw, environment);
    const contentType = body.type === 'json' ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8';
    if (!hasHeader(headers, 'Content-Type')) headers['Content-Type'] = contentType;
    return;
  }
  const rows = body.form.filter((row) => row.enabled && row.key);
  if (body.type === 'x-www-form-urlencoded') {
    const form = new URLSearchParams();
    rows.forEach((row) => form.append(replace(row.key, environment), replace(row.value, environment)));
    options.body = form;
    if (!hasHeader(headers, 'Content-Type')) headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
    return;
  }
  if (body.type === 'form-data') {
    const form = new FormData();
    rows.forEach((row) => {
      const key = replace(row.key, environment);
      if (row.type === 'file') {
        if (!row.file) throw new Error(`文件字段“${row.key}”需要重新选择文件`);
        form.append(key, row.file, row.file.name);
      } else {
        form.append(key, replace(row.value, environment));
      }
    });
    options.body = form;
  }
}

function getRequestBodyText(body) {
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof FormData) {
    return Array.from(body.entries()).map(([key, value]) => {
      if (typeof value === 'string') return `${key}: ${value}`;
      return `${key}: [文件] ${value.name} (${value.size} B)`;
    }).join('\n');
  }
  return '';
}

export async function executeRequest(request, environment, externalSignal) {
  const { url, options } = buildRequestConfig(request, environment);
  const controller = new AbortController();
  const abort = () => controller.abort();
  externalSignal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => controller.abort('timeout'), 60_000);
  const startedAt = performance.now();
  const startedAtEpoch = Date.now();

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const requestHeaderDetails = resolveRequestHeaders(url, options, startedAtEpoch);
    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || '';
    const headers = Object.fromEntries(response.headers.entries());
    const blob = new Blob([buffer], { type: contentType });
    const isText = TEXT_TYPES.test(contentType) || (!contentType && buffer.byteLength < 1024 * 1024);
    let body = '';
    if (isText) {
      const charset = contentType.match(/charset=([^;\s]+)/i)?.[1] || 'utf-8';
      try { body = new TextDecoder(charset).decode(buffer); } catch { body = new TextDecoder('utf-8').decode(buffer); }
    } else {
      body = `二进制响应（${contentType || '未知类型'}），共 ${buffer.byteLength} 字节。可点击下载保存。`;
    }
    let prettyBody = body;
    if (/json/i.test(contentType) || looksLikeJson(body)) {
      try { prettyBody = JSON.stringify(JSON.parse(body), null, 2); } catch { /* Keep the original response. */ }
    }
    const requestBody = getRequestBodyText(options.body);
    let requestPrettyBody = requestBody;
    if (looksLikeJson(requestBody)) {
      try { requestPrettyBody = JSON.stringify(JSON.parse(requestBody), null, 2); } catch { /* Keep the actual request body. */ }
    }
    return {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      duration: performance.now() - startedAt,
      size: buffer.byteLength,
      headers,
      requestHeaders: requestHeaderDetails.items,
      requestHeadersCaptured: requestHeaderDetails.captured,
      requestBody,
      requestPrettyBody,
      body,
      prettyBody,
      contentType,
      blob,
      isText,
      isImage: contentType.startsWith('image/'),
      isHtml: /text\/html/i.test(contentType),
      url: response.url || url
    };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(controller.signal.reason === 'timeout' ? '请求超过 60 秒，已自动取消' : '请求已取消');
    }
    if (error instanceof TypeError) {
      throw new Error(`无法连接到服务器。请检查网络、目标地址和服务是否可用。\n${error.message}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', abort);
  }
}

function looksLikeJson(value) {
  const trimmed = value.trim();
  return (trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'));
}
