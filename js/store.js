import { createRequest, normalizeRequest, serializable, uid } from './utils.js';

const STORAGE_KEY = 'localApiStudio.workspace';
const hasExtensionStorage = typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

function defaultWorkspace() {
  return {
    version: 3,
    collections: [{ id: uid('collection'), name: '我的集合', requests: [] }],
    history: [],
    lastResults: {},
    environments: [],
    activeEnvironmentId: '',
    draft: createRequest()
  };
}

function normalizeWorkspace(input) {
  const fallback = defaultWorkspace();
  const workspace = { ...fallback, ...(input || {}) };
  workspace.collections = Array.isArray(input?.collections) ? input.collections.map((collection) => ({
    id: collection.id || uid('collection'),
    name: collection.name || '未命名集合',
    requests: Array.isArray(collection.requests) ? collection.requests.map(normalizeRequest) : []
  })) : fallback.collections;
  if (workspace.collections.length === 0) workspace.collections = fallback.collections;
  workspace.history = Array.isArray(input?.history) ? input.history.slice(0, 100).map((item) => ({
    id: item.id || uid('history'),
    status: item.status || 0,
    duration: item.duration || 0,
    createdAt: item.createdAt || new Date().toISOString(),
    cacheKey: typeof item.cacheKey === 'string' ? item.cacheKey : '',
    response: item.response && typeof item.response === 'object' ? item.response : null,
    error: typeof item.error === 'string' ? item.error : '',
    request: normalizeRequest({ ...item.request, id: null }),
    sentRequest: item.sentRequest && typeof item.sentRequest === 'object'
      ? normalizeRequest({ ...item.sentRequest, id: null })
      : null
  })) : [];
  workspace.environments = Array.isArray(input?.environments) ? input.environments.map((environment) => ({
    id: environment.id || uid('environment'),
    name: environment.name || '未命名环境',
    variables: Array.isArray(environment.variables) ? environment.variables.map((row) => ({
      id: row.id || uid('row'), enabled: row.enabled !== false, key: row.key || '', value: row.value || ''
    })) : []
  })) : [];
  workspace.activeEnvironmentId = workspace.environments.some((item) => item.id === input?.activeEnvironmentId) ? input.activeEnvironmentId : '';
  workspace.draft = normalizeRequest(input?.draft || createRequest());
  const historyIds = new Set(workspace.history.map((item) => item.id));
  workspace.lastResults = input?.lastResults && typeof input.lastResults === 'object'
    ? Object.fromEntries(Object.entries(input.lastResults).filter(([, id]) => historyIds.has(id)))
    : {};
  return workspace;
}

export async function loadWorkspace() {
  if (hasExtensionStorage) {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    return normalizeWorkspace(stored[STORAGE_KEY]);
  }
  try {
    return normalizeWorkspace(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return normalizeWorkspace(null);
  }
}

export async function saveWorkspace(workspace) {
  const data = serializable({ ...workspace, version: 3 });
  if (hasExtensionStorage) {
    await chrome.storage.local.set({ [STORAGE_KEY]: data });
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export async function clearStoredWindowId() {
  if (hasExtensionStorage) await chrome.storage.local.remove('apiStudioWindowId');
}
