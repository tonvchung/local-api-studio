import { loadWorkspace, saveWorkspace } from './store.js';
import { executeRequest } from './request.js';
import { clone, createRequest, createRow, debounce, formatTime, methodClass, normalizeRequest, serializable, uid } from './utils.js';
import { copyText, downloadBlob, element, icon, iconButton, renderRows, toast } from './dom.js';
import { ResponseViewer } from './response.js';
import { parseImport } from './importers.js';
import { runPostScript, runPreScript } from './script-runner.js';
import { deserializeResponse, serializeResponse } from './response-cache.js';

const $ = (id) => document.getElementById(id);
const viewer = new ResponseViewer();
let workspace = await loadWorkspace();
let request = clone(workspace.draft);
let currentLocation = null;
let currentCacheKey = 'draft';
let dirty = false;
let sending = false;
let abortController = null;
let sidebarTab = 'collections';
let selectedEnvironmentId = workspace.activeEnvironmentId || workspace.environments[0]?.id || null;
const expandedCollections = new Set(workspace.collections.map((collection) => collection.id));
const persistDebounced = debounce(() => persist(), 250);

function activeEnvironment() {
  return workspace.environments.find((item) => item.id === workspace.activeEnvironmentId) || null;
}

function environmentVariables() {
  return Object.fromEntries((activeEnvironment()?.variables || [])
    .filter((row) => row.enabled && row.key)
    .map((row) => [row.key, row.value]));
}

async function applyScriptVariables(variables, previous) {
  if (JSON.stringify(variables) === JSON.stringify(previous)) return;
  const environment = activeEnvironment();
  if (!environment) throw new Error('脚本修改了环境变量，请先选择要更新的环境');
  environment.variables = environment.variables.filter((row) => !row.enabled || !row.key || Object.hasOwn(variables, row.key));
  Object.entries(variables).forEach(([key, value]) => {
    let row = environment.variables.find((item) => item.key === key);
    if (!row) {
      row = createRow({ key, enabled: true });
      environment.variables.push(row);
    }
    row.enabled = true;
    row.value = value;
  });
  await persist();
  if ($('environment-dialog').open) renderEnvironmentVariables();
}

async function persist() {
  workspace.draft = serializable(request);
  try {
    await saveWorkspace(workspace);
  } catch (error) {
    toast(`本地保存失败：${error.message}`, 'error');
  }
}

function markDirty() {
  dirty = true;
  $('dirty-indicator').classList.remove('hidden');
  updateCounts();
  persistDebounced();
}

function confirmDiscard() {
  return !dirty || window.confirm('当前请求有未保存的修改，继续操作将丢失这些修改。是否继续？');
}

function renderRequest() {
  $('request-name').value = request.name;
  $('method-select').value = request.method;
  $('method-select').className = `method-select ${methodClass(request.method)}`;
  $('url-input').value = request.url;
  $('body-input').value = request.body.raw;
  $('pre-script-input').value = request.scripts.pre;
  $('post-script-input').value = request.scripts.post;
  $('auth-type').value = request.auth.type;
  document.querySelectorAll('input[name="body-type"]').forEach((radio) => { radio.checked = radio.value === request.body.type; });
  $('dirty-indicator').classList.toggle('hidden', !dirty);
  renderRequestTables();
  renderAuth();
  renderBodyEditor();
  updateCounts();
}

function renderRequestTables() {
  const options = () => ({ onChange: markDirty, onDelete: (id) => deleteRow(id) });
  renderRows($('params-table'), request.params, options());
  renderRows($('headers-table'), request.headers, options());
  renderRows($('body-form-table'), request.body.form, {
    ...options(),
    showType: true,
    onTypeChange: () => { markDirty(); renderRequestTables(); }
  });
}

function deleteRow(id) {
  ['params', 'headers'].forEach((key) => { request[key] = request[key].filter((row) => row.id !== id); });
  request.body.form = request.body.form.filter((row) => row.id !== id);
  markDirty();
  renderRequestTables();
}

function renderBodyEditor() {
  const type = request.body.type;
  $('raw-body-container').classList.toggle('hidden', !['json', 'text'].includes(type));
  $('form-body-container').classList.toggle('hidden', !['form-data', 'x-www-form-urlencoded'].includes(type));
  $('no-body-container').classList.toggle('hidden', type !== 'none');
  $('beautify-body-button').classList.toggle('hidden', type !== 'json');
  $('compact-body-button').classList.toggle('hidden', type !== 'json');
  $('body-language-label').textContent = type === 'json' ? 'JSON' : 'Plain Text';
}

function renderAuth() {
  const container = $('auth-fields');
  container.replaceChildren();
  const auth = request.auth;
  if (auth.type === 'none') {
    container.append(element('div', 'empty-inline', '此请求无需认证'));
    return;
  }
  if (auth.type === 'bearer') container.append(authField('Token', 'token', 'password'));
  if (auth.type === 'basic') {
    container.append(authField('用户名', 'username'), authField('密码', 'password', 'password'));
  }
  if (auth.type === 'apikey') {
    container.append(authField('Key', 'key'), authField('Value', 'value', 'password'));
    const label = element('label', 'field-label', '添加到');
    const select = element('select');
    [['header', 'Request Header'], ['query', 'Query Params']].forEach(([value, text]) => {
      const option = element('option', '', text);
      option.value = value;
      select.append(option);
    });
    select.value = auth.in;
    select.addEventListener('change', () => { auth.in = select.value; markDirty(); });
    label.append(select);
    container.append(label);
  }
}

function authField(labelText, property, type = 'text') {
  const label = element('label', 'field-label', labelText);
  const input = element('input');
  input.type = type;
  input.value = request.auth[property] || '';
  input.autocomplete = 'off';
  input.addEventListener('input', () => { request.auth[property] = input.value; markDirty(); });
  label.append(input);
  return label;
}

function updateCounts() {
  [['params', request.params], ['headers', request.headers]].forEach(([name, rows]) => {
    const count = rows.filter((row) => row.enabled && row.key).length;
    $(`${name}-count`).textContent = String(count);
    $(`${name}-count`).classList.toggle('hidden', count === 0);
  });
  ['pre', 'post'].forEach((name) => {
    $(`${name}-script-count`).classList.toggle('hidden', !request.scripts[name].trim());
  });
}

function renderCollections() {
  const panel = $('collections-panel');
  const scrollTop = panel.scrollTop;
  const container = $('collections-list');
  container.replaceChildren();
  const query = $('sidebar-search').value.trim().toLowerCase();
  const collections = workspace.collections.map((collection) => ({
    ...collection,
    requests: collection.requests.filter((item) => !query || `${item.name} ${item.url} ${item.method}`.toLowerCase().includes(query))
  })).filter((collection) => !query || collection.name.toLowerCase().includes(query) || collection.requests.length);
  if (collections.length === 0) {
    container.append(emptySidebar('collection', query ? '没有匹配的请求' : '还没有保存的请求\n点击“新建请求”开始'));
    panel.scrollTop = scrollTop;
    return;
  }
  collections.forEach((collection) => {
    const item = element('div', 'collection-item');
    item.classList.toggle('expanded', expandedCollections.has(collection.id) || Boolean(query));
    const row = element('div', 'collection-row');
    const toggle = element('button', 'collection-toggle');
    toggle.type = 'button';
    toggle.append(icon('chevron'), icon('collection'));
    toggle.lastChild.classList.add('collection-folder');
    toggle.append(element('span', 'collection-name', collection.name), element('span', 'collection-count', String(collection.requests.length)));
    toggle.title = collection.name;
    toggle.addEventListener('click', () => {
      if (expandedCollections.has(collection.id)) expandedCollections.delete(collection.id);
      else expandedCollections.add(collection.id);
      renderCollections();
    });
    const remove = iconButton('trash', 'icon-button collection-delete');
    remove.title = '删除集合';
    remove.setAttribute('aria-label', `删除集合 ${collection.name}`);
    remove.addEventListener('click', () => deleteCollection(collection.id));
    row.append(toggle, remove);
    const requests = element('div', 'collection-requests');
    collection.requests.forEach((savedRequest) => requests.append(createSavedRequestItem(collection.id, savedRequest)));
    if (collection.requests.length === 0) requests.append(element('div', 'empty-sidebar', '空集合'));
    item.append(row, requests);
    container.append(item);
  });
  panel.scrollTop = scrollTop;
}

function restoreHistoryResult(record) {
  if (record?.response) viewer.setResponse(deserializeResponse(record.response));
  else if (record?.error) viewer.setError(record.error);
  else viewer.reset();
}

function createSavedRequestItem(collectionId, savedRequest) {
  const active = currentLocation?.collectionId === collectionId && currentLocation?.requestId === savedRequest.id;
  const item = element('div', `request-item${active ? ' active' : ''}`);
  item.tabIndex = 0;
  item.setAttribute('role', 'button');
  item.title = savedRequest.url || savedRequest.name;
  item.append(element('span', `method-badge ${methodClass(savedRequest.method)}`, savedRequest.method), element('span', 'request-item-label', savedRequest.name));
  const remove = iconButton('trash', 'request-delete');
  remove.title = '删除请求';
  remove.setAttribute('aria-label', `删除请求 ${savedRequest.name}`);
  remove.addEventListener('click', (event) => {
    event.stopPropagation();
    deleteSavedRequest(collectionId, savedRequest.id);
  });
  item.append(remove);
  const open = () => {
    if (!confirmDiscard()) return;
    request = clone(savedRequest);
    currentLocation = { collectionId, requestId: savedRequest.id };
    currentCacheKey = `collection:${savedRequest.id}`;
    dirty = false;
    const record = workspace.history.find((item) => item.id === workspace.lastResults[currentCacheKey]);
    if (record?.sentRequest) {
      request = clone(record.request);
      request.id = savedRequest.id;
    }
    restoreHistoryResult(record);
    persist();
    renderAll();
  };
  item.addEventListener('click', open);
  item.addEventListener('keydown', (event) => { if (event.key === 'Enter') open(); });
  return item;
}

function renderHistory() {
  const container = $('history-list');
  container.replaceChildren();
  const query = $('sidebar-search').value.trim().toLowerCase();
  const history = workspace.history.filter((item) => !query || `${item.request.name} ${item.request.url} ${item.request.method}`.toLowerCase().includes(query));
  if (history.length === 0) {
    container.append(emptySidebar('history', query ? '没有匹配的历史记录' : '发送请求后会自动记录在这里'));
    return;
  }
  history.forEach((record) => {
    const item = element('div', 'history-item');
    const button = element('button', 'history-open');
    button.type = 'button';
    button.title = record.request.url;
    const main = element('span', 'history-main');
    main.append(element('strong', '', record.request.name || record.request.url), element('small', '', record.request.url || '未填写 URL'));
    button.append(element('span', `method-badge ${methodClass(record.request.method)}`, record.request.method), main, element('span', 'history-time', formatTime(record.createdAt)));
    button.addEventListener('click', () => {
      if (!confirmDiscard()) return;
      request = clone(record.request);
      request.id = null;
      currentLocation = null;
      currentCacheKey = record.cacheKey || 'draft';
      dirty = false;
      restoreHistoryResult(record);
      persist();
      renderAll();
    });
    const remove = iconButton('trash', 'history-delete');
    remove.title = '删除此历史记录及缓存';
    remove.setAttribute('aria-label', `删除历史记录 ${record.request.name}`);
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!window.confirm('确定删除这条历史记录及其响应缓存吗？')) return;
      deleteHistoryRecord(record.id);
    });
    item.append(button, remove);
    container.append(item);
  });
}

function deleteHistoryRecord(id) {
  workspace.history = workspace.history.filter((item) => item.id !== id);
  Object.keys(workspace.lastResults).forEach((key) => {
    if (workspace.lastResults[key] === id) delete workspace.lastResults[key];
  });
  persist();
  renderHistory();
  toast('历史记录及关联缓存已删除');
}

function emptySidebar(iconName, text) {
  const empty = element('div', 'empty-sidebar');
  empty.append(icon(iconName));
  text.split('\n').forEach((line) => empty.append(element('div', '', line)));
  return empty;
}

function renderEnvironmentSelect() {
  const select = $('environment-select');
  select.replaceChildren(element('option', '', '无环境'));
  select.firstChild.value = '';
  workspace.environments.forEach((environment) => {
    const option = element('option', '', environment.name);
    option.value = environment.id;
    select.append(option);
  });
  select.value = workspace.activeEnvironmentId;
}

function renderEnvironmentModal() {
  const list = $('environment-list');
  list.replaceChildren();
  workspace.environments.forEach((environment) => {
    const item = element('div', `environment-list-item${environment.id === selectedEnvironmentId ? ' active' : ''}`);
    const select = element('button', 'environment-select-button', environment.name);
    select.type = 'button';
    select.title = environment.name;
    select.addEventListener('click', () => { selectedEnvironmentId = environment.id; renderEnvironmentModal(); });
    const remove = iconButton('trash', 'icon-button environment-delete');
    remove.title = '删除环境';
    remove.addEventListener('click', () => deleteEnvironment(environment.id));
    item.append(select, remove);
    list.append(item);
  });
  const environment = workspace.environments.find((item) => item.id === selectedEnvironmentId);
  $('environment-editor-empty').classList.toggle('hidden', Boolean(environment));
  $('environment-editor').classList.toggle('hidden', !environment);
  if (!environment) return;
  $('environment-name-input').value = environment.name;
  renderEnvironmentVariables();
}

function renderEnvironmentVariables() {
  const environment = workspace.environments.find((item) => item.id === selectedEnvironmentId);
  if (!environment) return;
  renderRows($('environment-variables-table'), environment.variables, {
    onChange: persistDebounced,
    onDelete: (id) => {
      environment.variables = environment.variables.filter((row) => row.id !== id);
      renderEnvironmentVariables();
      persistDebounced();
    }
  });
}

function renderAll() {
  renderRequest();
  renderCollections();
  renderHistory();
  renderEnvironmentSelect();
  if ($('environment-dialog').open) renderEnvironmentModal();
}

function newRequest() {
  if (!confirmDiscard()) return;
  request = createRequest();
  currentLocation = null;
  currentCacheKey = 'draft';
  dirty = false;
  viewer.reset();
  persist();
  renderAll();
  $('url-input').focus();
}

function openSaveDialog() {
  if (workspace.collections.length === 0) {
    toast('请先创建一个集合', 'error');
    return;
  }
  $('save-request-name').value = request.name || '未命名请求';
  const select = $('save-collection-select');
  select.replaceChildren();
  workspace.collections.forEach((collection) => {
    const option = element('option', '', collection.name);
    option.value = collection.id;
    select.append(option);
  });
  select.value = currentLocation?.collectionId || workspace.collections[0].id;
  $('save-dialog').showModal();
  $('save-request-name').focus();
  $('save-request-name').select();
}

function saveCurrentRequest(event) {
  event.preventDefault();
  const collectionId = $('save-collection-select').value;
  const collection = workspace.collections.find((item) => item.id === collectionId);
  if (!collection) return;
  const snapshot = serializable(request);
  snapshot.id = request.id || uid('request');
  snapshot.name = $('save-request-name').value.trim() || '未命名请求';
  const source = currentLocation && workspace.collections.find((item) => item.id === currentLocation.collectionId);
  const sourceIndex = source?.requests.findIndex((item) => item.id === currentLocation.requestId) ?? -1;
  if (source && sourceIndex >= 0) source.requests.splice(sourceIndex, 1);
  const targetIndex = collection.requests.findIndex((item) => item.id === snapshot.id);
  if (targetIndex >= 0) collection.requests[targetIndex] = snapshot;
  else collection.requests.push(snapshot);
  request = clone(snapshot);
  currentLocation = { collectionId, requestId: snapshot.id };
  currentCacheKey = `collection:${snapshot.id}`;
  expandedCollections.add(collectionId);
  dirty = false;
  $('save-dialog').close();
  persist();
  renderAll();
  toast('请求已保存到本地');
}

function addCollection(event) {
  event.preventDefault();
  const name = $('collection-name-input').value.trim();
  if (!name) return;
  const collection = { id: uid('collection'), name, requests: [] };
  workspace.collections.push(collection);
  expandedCollections.add(collection.id);
  $('collection-dialog').close();
  $('collection-name-input').value = '';
  persist();
  renderCollections();
  toast('集合已创建');
}

function deleteCollection(collectionId) {
  if (workspace.collections.length === 1) {
    toast('至少需要保留一个集合', 'error');
    return;
  }
  const collection = workspace.collections.find((item) => item.id === collectionId);
  if (!collection || !window.confirm(`确定删除集合“${collection.name}”及其中 ${collection.requests.length} 个请求吗？`)) return;
  workspace.collections = workspace.collections.filter((item) => item.id !== collectionId);
  expandedCollections.delete(collectionId);
  if (currentLocation?.collectionId === collectionId) {
    currentLocation = null;
    request.id = null;
    dirty = true;
  }
  persist();
  renderAll();
  toast('集合已删除');
}

function deleteSavedRequest(collectionId, requestId) {
  const collection = workspace.collections.find((item) => item.id === collectionId);
  const saved = collection?.requests.find((item) => item.id === requestId);
  if (!collection || !saved || !window.confirm(`确定删除请求“${saved.name}”吗？`)) return;
  collection.requests = collection.requests.filter((item) => item.id !== requestId);
  if (currentLocation?.requestId === requestId) {
    currentLocation = null;
    request.id = null;
    dirty = true;
  }
  persist();
  renderAll();
  toast('请求已删除');
}

function deleteEnvironment(environmentId) {
  const environment = workspace.environments.find((item) => item.id === environmentId);
  if (!environment || !window.confirm(`确定删除环境“${environment.name}”吗？`)) return;
  workspace.environments = workspace.environments.filter((item) => item.id !== environmentId);
  if (workspace.activeEnvironmentId === environmentId) workspace.activeEnvironmentId = '';
  selectedEnvironmentId = workspace.environments[0]?.id || null;
  persist();
  renderEnvironmentSelect();
  renderEnvironmentModal();
}

async function sendCurrentRequest() {
  if (sending) return;
  const editorSnapshot = clone(request);
  let snapshot = clone(request);
  abortController = new AbortController();
  sending = true;
  updateSendingState();
  viewer.setLoading(true);
  const startedAt = performance.now();
  try {
    let variables = environmentVariables();
    if (snapshot.scripts.pre.trim()) {
      let result;
      try {
        result = await runPreScript(snapshot.scripts.pre, snapshot, variables);
      } catch (error) {
        throw new Error(`请求前脚本失败：${error.message}`);
      }
      if (result) {
        await applyScriptVariables(result.variables, variables);
        variables = result.variables;
        snapshot = mergeScriptRequest(snapshot, result.request);
      }
    }
    const response = await executeRequest(snapshot, activeEnvironment(), abortController.signal);
    if (snapshot.scripts.post.trim()) {
      response.originalBody = response.body;
      response.originalPrettyBody = response.prettyBody;
      let result;
      try {
        result = await runPostScript(snapshot.scripts.post, response, variables);
      } catch (error) {
        throw new Error(`响应后脚本失败：${error.message}`);
      }
      if (result) {
        await applyScriptVariables(result.variables, variables);
        response.body = result.response.body;
        response.prettyBody = formatProcessedBody(response);
        if (response.isText) response.blob = new Blob([response.body], { type: response.contentType || 'text/plain' });
      }
    }
    viewer.setResponse(response);
    await addHistory(editorSnapshot, snapshot, { status: response.status, duration: response.duration, response });
  } catch (error) {
    if (error.name === 'AbortError') return;
    const message = error.message || String(error);
    viewer.setError(message);
    await addHistory(editorSnapshot, snapshot, { status: 0, duration: performance.now() - startedAt, error: message });
  } finally {
    sending = false;
    abortController = null;
    updateSendingState();
    persist();
    renderHistory();
  }
}

function mergeScriptRequest(original, updated) {
  const merged = normalizeRequest(updated);
  merged.id = original.id;
  merged.scripts = clone(original.scripts);
  const files = new Map(original.body.form.map((row) => [row.id, row.file]));
  merged.body.form.forEach((row) => {
    if (files.has(row.id)) row.file = files.get(row.id);
  });
  return merged;
}

function formatProcessedBody(response) {
  if (/json/i.test(response.contentType)) {
    try { return JSON.stringify(JSON.parse(response.body), null, 2); } catch {}
  }
  return response.body;
}

function updateSendingState() {
  $('send-button').classList.toggle('hidden', sending);
  $('cancel-button').classList.toggle('hidden', !sending);
}

async function addHistory(editorSnapshot, sentSnapshot, { status, duration, response = null, error = '' }) {
  const historyRequest = serializable(editorSnapshot);
  historyRequest.id = null;
  const actualRequest = serializable(sentSnapshot);
  actualRequest.id = null;
  const id = uid('history');
  workspace.history.unshift({
    id,
    status,
    duration,
    createdAt: new Date().toISOString(),
    cacheKey: currentCacheKey,
    response: await serializeResponse(response),
    error,
    request: historyRequest,
    sentRequest: actualRequest
  });
  workspace.history = workspace.history.slice(0, 100);
  workspace.lastResults[currentCacheKey] = id;
  const historyIds = new Set(workspace.history.map((item) => item.id));
  Object.keys(workspace.lastResults).forEach((key) => {
    if (!historyIds.has(workspace.lastResults[key])) delete workspace.lastResults[key];
  });
}

function openExportDialog() {
  const container = $('export-collections-list');
  container.replaceChildren();
  workspace.collections.forEach((collection) => {
    const label = element('label', 'export-collection-item');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.value = collection.id;
    checkbox.checked = true;
    checkbox.setAttribute('aria-label', `导出集合 ${collection.name}`);
    checkbox.addEventListener('change', updateExportSelection);
    const name = element('span', 'export-collection-name', collection.name);
    name.title = collection.name;
    label.append(checkbox, name, element('span', 'export-collection-count', `${collection.requests.length} 个请求`));
    container.append(label);
  });
  updateExportSelection();
  $('export-dialog').showModal();
}

function selectedExportIds() {
  return [...$('export-collections-list').querySelectorAll('input:checked')].map((input) => input.value);
}

function updateExportSelection() {
  const checkboxes = [...$('export-collections-list').querySelectorAll('input[type="checkbox"]')];
  const selectedCount = checkboxes.filter((checkbox) => checkbox.checked).length;
  $('export-select-all').checked = selectedCount === checkboxes.length;
  $('export-select-all').indeterminate = selectedCount > 0 && selectedCount < checkboxes.length;
  $('export-selection-count').textContent = `已选择 ${selectedCount} / ${checkboxes.length} 个集合`;
  $('confirm-export-button').disabled = selectedCount === 0;
}

function exportWorkspace(event) {
  event.preventDefault();
  const selectedIds = new Set(selectedExportIds());
  if (selectedIds.size === 0) return;
  const data = serializable({
    version: 1,
    exportedAt: new Date().toISOString(),
    collections: workspace.collections.filter((collection) => selectedIds.has(collection.id)),
    environments: workspace.environments
  });
  const date = new Date().toISOString().slice(0, 10);
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `local-api-studio-${date}.json`);
  $('export-dialog').close();
  toast(`已导出 ${selectedIds.size} 个集合与全部环境`);
}

function bindRequestResponseSplitter() {
  const section = document.querySelector('.request-section');
  const splitter = $('request-response-splitter');
  let startY = 0;
  let startHeight = 0;

  const resize = (height) => {
    const minRequestHeight = parseFloat(getComputedStyle(section).minHeight);
    const minResponseHeight = parseFloat(getComputedStyle(document.querySelector('.response-section')).minHeight);
    const available = document.querySelector('.workspace').clientHeight
      - document.querySelector('.environment-bar').offsetHeight
      - splitter.offsetHeight;
    const maxRequestHeight = Math.max(minRequestHeight, available - minResponseHeight);
    section.style.flexBasis = `${Math.min(Math.max(height, minRequestHeight), maxRequestHeight)}px`;
  };

  splitter.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    startY = event.clientY;
    startHeight = section.getBoundingClientRect().height;
    splitter.setPointerCapture(event.pointerId);
    splitter.classList.add('dragging');
    event.preventDefault();
  });
  splitter.addEventListener('pointermove', (event) => {
    if (!splitter.hasPointerCapture(event.pointerId)) return;
    resize(startHeight + event.clientY - startY);
  });
  const stopDragging = (event) => {
    if (!splitter.hasPointerCapture(event.pointerId)) return;
    splitter.releasePointerCapture(event.pointerId);
    splitter.classList.remove('dragging');
  };
  splitter.addEventListener('pointerup', stopDragging);
  splitter.addEventListener('pointercancel', stopDragging);
  window.addEventListener('resize', () => {
    if (section.style.flexBasis) resize(section.getBoundingClientRect().height);
  });
}

async function importWorkspace(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    toast('导入文件不能超过 10 MB', 'error');
    return;
  }
  try {
    const imported = parseImport(await file.text());
    workspace.collections.push(...imported.collections);
    workspace.environments.push(...imported.environments);
    imported.collections.forEach((collection) => expandedCollections.add(collection.id));
    persist();
    renderAll();
    toast(`已导入 ${imported.collections.length} 个集合、${imported.environments.length} 个环境`);
  } catch (error) {
    toast(`导入失败：${error.message}`, 'error');
  } finally {
    $('import-file-input').value = '';
  }
}

function bindEvents() {
  $('new-request-button').addEventListener('click', newRequest);
  $('save-request-button').addEventListener('click', openSaveDialog);
  $('send-button').addEventListener('click', sendCurrentRequest);
  $('cancel-button').addEventListener('click', () => abortController?.abort());
  $('request-name').addEventListener('input', (event) => { request.name = event.target.value; markDirty(); });
  $('method-select').addEventListener('change', (event) => { request.method = event.target.value; markDirty(); renderRequest(); });
  $('url-input').addEventListener('input', (event) => { request.url = event.target.value; markDirty(); });
  $('body-input').addEventListener('input', (event) => { request.body.raw = event.target.value; markDirty(); });
  $('pre-script-input').addEventListener('input', (event) => { request.scripts.pre = event.target.value; markDirty(); });
  $('post-script-input').addEventListener('input', (event) => { request.scripts.post = event.target.value; markDirty(); });
  $('auth-type').addEventListener('change', (event) => { request.auth.type = event.target.value; markDirty(); renderAuth(); });
  $('sidebar-search').addEventListener('input', () => sidebarTab === 'collections' ? renderCollections() : renderHistory());
  $('add-collection-button').addEventListener('click', () => { $('collection-dialog').showModal(); $('collection-name-input').focus(); });
  $('save-form').addEventListener('submit', saveCurrentRequest);
  $('collection-form').addEventListener('submit', addCollection);
  $('clear-history-button').addEventListener('click', () => {
    if (workspace.history.length === 0 || !window.confirm('确定清空全部历史记录吗？')) return;
    workspace.history = [];
    workspace.lastResults = {};
    persist();
    renderHistory();
    toast('历史记录已清空');
  });

  document.querySelectorAll('[data-sidebar-tab]').forEach((button) => button.addEventListener('click', () => {
    sidebarTab = button.dataset.sidebarTab;
    document.querySelectorAll('[data-sidebar-tab]').forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    $('collections-panel').classList.toggle('hidden', sidebarTab !== 'collections');
    $('history-panel').classList.toggle('hidden', sidebarTab !== 'history');
    $('sidebar-search').value = '';
    sidebarTab === 'collections' ? renderCollections() : renderHistory();
  }));

  document.querySelectorAll('[data-request-tab]').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('[data-request-tab]').forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    ['params', 'headers', 'body', 'auth', 'pre-script', 'post-script'].forEach((name) => $(`${name}-editor`).classList.toggle('hidden', name !== button.dataset.requestTab));
  }));

  document.querySelectorAll('.add-row').forEach((button) => button.addEventListener('click', () => {
    const target = button.dataset.target;
    if (target === 'bodyForm') request.body.form.push(createRow());
    else request[target].push(createRow());
    markDirty();
    renderRequestTables();
  }));

  document.querySelectorAll('input[name="body-type"]').forEach((radio) => radio.addEventListener('change', () => {
    if (!radio.checked) return;
    request.body.type = radio.value;
    markDirty();
    renderBodyEditor();
  }));

  $('beautify-body-button').addEventListener('click', () => {
    try {
      request.body.raw = JSON.stringify(JSON.parse(request.body.raw), null, 2);
      $('body-input').value = request.body.raw;
      markDirty();
      toast('JSON 已格式化');
    } catch {
      toast('请求体不是有效的 JSON', 'error');
    }
  });

  $('compact-body-button').addEventListener('click', () => {
    try {
      request.body.raw = JSON.stringify(JSON.parse(request.body.raw));
      $('body-input').value = request.body.raw;
      markDirty();
      toast('报文已压缩为单行');
    } catch {
      toast('请求体不是有效的 JSON', 'error');
    }
  });

  $('environment-select').addEventListener('change', (event) => {
    workspace.activeEnvironmentId = event.target.value;
    selectedEnvironmentId = event.target.value || selectedEnvironmentId;
    persist();
    toast(event.target.value ? '环境已切换' : '已停用环境变量');
  });
  $('manage-environments-button').addEventListener('click', () => {
    selectedEnvironmentId = workspace.activeEnvironmentId || workspace.environments[0]?.id || null;
    renderEnvironmentModal();
    $('environment-dialog').showModal();
  });
  $('add-environment-button').addEventListener('click', () => {
    const environment = { id: uid('environment'), name: '新环境', variables: [createRow({ enabled: true })] };
    workspace.environments.push(environment);
    selectedEnvironmentId = environment.id;
    persist();
    renderEnvironmentSelect();
    renderEnvironmentModal();
    $('environment-name-input').focus();
    $('environment-name-input').select();
  });
  $('environment-name-input').addEventListener('input', (event) => {
    const environment = workspace.environments.find((item) => item.id === selectedEnvironmentId);
    if (!environment) return;
    environment.name = event.target.value;
    const listName = document.querySelector('.environment-list-item.active .environment-select-button');
    if (listName) {
      listName.textContent = environment.name;
      listName.title = environment.name;
    }
    persistDebounced();
    renderEnvironmentSelect();
  });
  $('add-environment-variable').addEventListener('click', () => {
    const environment = workspace.environments.find((item) => item.id === selectedEnvironmentId);
    if (!environment) return;
    environment.variables.push(createRow());
    renderEnvironmentVariables();
    persistDebounced();
  });

  $('import-button').addEventListener('click', () => $('import-file-input').click());
  $('import-file-input').addEventListener('change', (event) => importWorkspace(event.target.files?.[0]));
  $('export-button').addEventListener('click', openExportDialog);
  $('export-select-all').addEventListener('change', (event) => {
    $('export-collections-list').querySelectorAll('input[type="checkbox"]').forEach((checkbox) => { checkbox.checked = event.target.checked; });
    updateExportSelection();
  });
  $('export-form').addEventListener('submit', exportWorkspace);
  $('copy-response-button').addEventListener('click', async () => {
    await copyText(viewer.getCopyText());
    toast(`${viewer.getCopyLabel()}成功`);
  });
  $('download-response-button').addEventListener('click', () => {
    const response = viewer.response;
    if (!response) return;
    const extension = /json/i.test(response.contentType) ? 'json' : response.isHtml ? 'html' : response.isText ? 'txt' : 'bin';
    downloadBlob(response.blob, `api-response-${Date.now()}.${extension}`);
    toast('响应已下载');
  });

  document.querySelectorAll('.close-dialog').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  }));
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); sendCurrentRequest(); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); openSaveDialog(); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); newRequest(); }
  });
  window.addEventListener('beforeunload', () => { workspace.draft = serializable(request); saveWorkspace(workspace); });
}

bindEvents();
bindRequestResponseSplitter();
renderAll();
restoreHistoryResult(workspace.history.find((item) => item.id === workspace.lastResults.draft));
