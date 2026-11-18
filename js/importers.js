import { createRequest, createRow, normalizeRequest, uid } from './utils.js';

export function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('文件不是有效的 JSON'); }
  if (Array.isArray(data?.collections)) return importNative(data);
  if (data?.info && Array.isArray(data?.item)) return { collections: [convertPostmanCollection(data)], environments: [] };
  if (data?.name && Array.isArray(data?.values)) return { collections: [], environments: [convertPostmanEnvironment(data)] };
  throw new Error('仅支持 Local API Studio 导出文件、Postman Collection v2.x 或 Postman Environment');
}

function importNative(data) {
  const collections = data.collections.map((collection) => ({
    id: uid('collection'),
    name: String(collection.name || '导入的集合').slice(0, 80),
    requests: (collection.requests || []).map((request) => normalizeRequest({ ...request, id: uid('request') }))
  }));
  const environments = (data.environments || []).map((environment) => ({
    id: uid('environment'),
    name: String(environment.name || '导入的环境').slice(0, 80),
    variables: (environment.variables || []).map((row) => ({
      id: uid('row'), enabled: row.enabled !== false, key: String(row.key || ''), value: String(row.value || '')
    }))
  }));
  return { collections, environments };
}

function convertPostmanCollection(collection) {
  const requests = [];
  const visit = (items, group = '') => {
    items.forEach((item) => {
      if (Array.isArray(item.item)) visit(item.item, group ? `${group} / ${item.name}` : item.name);
      else if (item.request) requests.push(convertPostmanRequest(item, group));
    });
  };
  visit(collection.item);
  return { id: uid('collection'), name: collection.info.name || 'Postman 集合', requests };
}

function convertPostmanRequest(item, group) {
  const source = typeof item.request === 'string' ? { method: 'GET', url: item.request } : item.request;
  const rawUrl = typeof source.url === 'string' ? source.url : source.url?.raw || '';
  const query = Array.isArray(source.url?.query) ? source.url.query : [];
  const headers = (source.header || []).map((row) => createRow({ key: row.key, value: row.value, enabled: !row.disabled }));
  const body = convertBody(source.body);
  const request = createRequest({
    id: uid('request'),
    name: group ? `${group} / ${item.name}` : item.name || 'Postman 请求',
    method: source.method || 'GET',
    url: query.length ? rawUrl.split('?')[0] : rawUrl,
    params: query.map((row) => createRow({ key: row.key, value: row.value, enabled: !row.disabled })),
    headers,
    body,
    auth: convertAuth(source.auth)
  });
  return request;
}

function convertBody(source) {
  if (!source || source.mode === 'none') return { type: 'none', raw: '', form: [createRow({ enabled: false })] };
  if (source.mode === 'raw') {
    const type = source.options?.raw?.language === 'json' ? 'json' : 'text';
    return { type, raw: source.raw || '', form: [createRow({ enabled: false })] };
  }
  if (source.mode === 'urlencoded' || source.mode === 'formdata') {
    return {
      type: source.mode === 'urlencoded' ? 'x-www-form-urlencoded' : 'form-data',
      raw: '',
      form: (source[source.mode] || []).map((row) => createRow({
        key: row.key, value: row.value || '', enabled: !row.disabled, type: row.type === 'file' ? 'file' : 'text', fileName: typeof row.src === 'string' ? row.src.split(/[\\/]/).pop() : ''
      }))
    };
  }
  return { type: 'none', raw: '', form: [createRow({ enabled: false })] };
}

function convertAuth(source) {
  if (!source?.type) return { type: 'none' };
  const values = Object.fromEntries((source[source.type] || []).map((item) => [item.key, item.value]));
  if (source.type === 'bearer') return { type: 'bearer', token: values.token || '' };
  if (source.type === 'basic') return { type: 'basic', username: values.username || '', password: values.password || '' };
  if (source.type === 'apikey') return { type: 'apikey', key: values.key || '', value: values.value || '', in: values.in === 'query' ? 'query' : 'header' };
  return { type: 'none' };
}

function convertPostmanEnvironment(data) {
  return {
    id: uid('environment'),
    name: data.name,
    variables: data.values.map((row) => ({ id: uid('row'), enabled: row.enabled !== false, key: row.key || '', value: row.value || '' }))
  };
}
