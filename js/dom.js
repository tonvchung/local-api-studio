export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function iconButton(name, className = 'icon-button') {
  const button = element('button', className);
  button.type = 'button';
  button.append(icon(name));
  return button;
}

export function renderRows(container, rows, options = {}) {
  container.replaceChildren();
  if (rows.length === 0) {
    container.append(element('div', 'empty-table', '暂无字段，点击右上方添加'));
    return;
  }
  const header = element('div', 'kv-header');
  ['', '键', '值', ''].forEach((label) => header.append(element('span', '', label)));
  container.append(header);

  rows.forEach((row) => {
    const wrapper = element('div', 'kv-row');
    const enabled = element('input', 'row-check');
    enabled.type = 'checkbox';
    enabled.checked = row.enabled !== false;
    enabled.title = '启用此字段';
    enabled.addEventListener('change', () => {
      row.enabled = enabled.checked;
      options.onChange?.();
    });

    const key = element('input');
    key.type = 'text';
    key.value = row.key || '';
    key.placeholder = options.keyPlaceholder || 'Key';
    key.disabled = !enabled.checked;
    key.setAttribute('aria-label', '字段键');
    enabled.addEventListener('change', () => {
      key.disabled = !enabled.checked;
      const inputs = valueInput instanceof HTMLInputElement ? [valueInput] : valueInput.querySelectorAll('input');
      inputs.forEach((input) => { input.disabled = !enabled.checked; });
    });
    key.addEventListener('input', () => {
      row.key = key.value;
      options.onChange?.();
    });

    const valueInput = options.showType ? createTypedValue(row, enabled, options) : createTextValue(row, enabled, options);
    const remove = iconButton('trash', 'icon-button row-delete');
    remove.title = '删除此字段';
    remove.setAttribute('aria-label', '删除此字段');
    remove.addEventListener('click', () => options.onDelete?.(row.id));
    wrapper.append(enabled, key, valueInput, remove);
    container.append(wrapper);
  });
}

function createTextValue(row, enabled, options) {
  const input = element('input');
  input.type = 'text';
  input.value = row.value || '';
  input.placeholder = options.valuePlaceholder || 'Value';
  input.disabled = !enabled.checked;
  input.setAttribute('aria-label', '字段值');
  input.addEventListener('input', () => {
    row.value = input.value;
    options.onChange?.();
  });
  return input;
}

function createTypedValue(row, enabled, options) {
  const wrapper = element('div', 'value-with-type');
  const type = element('select');
  type.setAttribute('aria-label', '字段类型');
  [['text', '文本'], ['file', '文件']].forEach(([value, label]) => {
    const option = element('option', '', label);
    option.value = value;
    type.append(option);
  });
  type.value = row.type || 'text';
  type.addEventListener('change', () => {
    row.type = type.value;
    options.onTypeChange?.();
  });
  let input;
  if (row.type === 'file') {
    input = element('input', 'file-input');
    input.type = 'file';
    input.disabled = !enabled.checked;
    input.title = row.fileName ? `上次选择：${row.fileName}，发送前需重新选择` : '选择文件';
    input.addEventListener('change', () => {
      row.file = input.files?.[0];
      row.fileName = row.file?.name || '';
      options.onChange?.();
    });
  } else {
    input = createTextValue(row, enabled, options);
  }
  wrapper.append(type, input);
  return wrapper;
}

export function toast(message, type = 'success') {
  const container = document.querySelector('#toast-container');
  const item = element('div', `toast ${type}`);
  item.append(icon(type === 'success' ? 'check' : 'close'), element('span', '', message));
  container.append(item);
  setTimeout(() => item.remove(), 3200);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = element('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = element('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
