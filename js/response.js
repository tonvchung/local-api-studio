import { element } from './dom.js';
import { formatBytes, formatDuration } from './utils.js';

export class ResponseViewer {
  constructor() {
    this.response = null;
    this.error = '';
    this.loading = false;
    this.tab = 'body';
    this.view = 'pretty';
    this.previewUrl = '';
    this.nodes = Object.fromEntries([
      'response-empty', 'response-loading', 'response-body', 'response-preview', 'response-headers',
      'response-request-headers', 'response-error', 'response-error-message', 'response-status', 'response-time', 'response-size',
      'response-headers-count', 'request-headers-count', 'copy-response-button', 'copy-response-label', 'download-response-button', 'preview-response-button',
      'response-view-options'
    ].map((id) => [id, document.getElementById(id)]));
    document.querySelectorAll('[data-response-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        this.tab = button.dataset.responseTab;
        this.render();
      });
    });
    document.querySelectorAll('[data-view]').forEach((button) => {
      button.addEventListener('click', () => {
        this.view = button.dataset.view;
        this.render();
      });
    });
  }

  reset() {
    this.response = null;
    this.error = '';
    this.loading = false;
    this.tab = 'body';
    this.view = 'pretty';
    this.revokePreview();
    this.render();
  }

  setLoading(loading) {
    this.loading = loading;
    this.error = '';
    if (loading) {
      this.response = null;
      this.revokePreview();
    }
    this.render();
  }

  setError(message) {
    this.loading = false;
    this.error = message;
    this.response = null;
    this.revokePreview();
    this.render();
  }

  setResponse(response) {
    this.loading = false;
    this.error = '';
    this.response = response;
    this.tab = 'body';
    this.view = 'pretty';
    this.revokePreview();
    this.render();
  }

  getCopyText() {
    if (!this.response) return '';
    if (this.tab === 'headers') return Object.entries(this.response.headers).map(([key, value]) => `${key}: ${value}`).join('\n');
    if (this.tab === 'request-headers') return (this.response.requestHeaders || []).map((header) => `${header.name}: ${header.value}`).join('\n');
    if (this.tab === 'original-body') {
      const body = this.response.originalBody ?? this.response.body;
      const prettyBody = this.response.originalPrettyBody ?? this.response.prettyBody;
      return this.view === 'pretty' ? prettyBody : body;
    }
    if (this.tab === 'request-body') {
      return this.view === 'pretty' ? this.response.requestPrettyBody || '' : this.response.requestBody || '';
    }
    return this.view === 'pretty' ? this.response.prettyBody : this.response.body;
  }

  getCopyLabel() {
    return {
      body: '复制响应体',
      'original-body': '复制原始响应',
      headers: '复制响应头',
      'request-headers': '复制请求头',
      'request-body': '复制实际请求体'
    }[this.tab] || '复制';
  }

  revokePreview() {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = '';
  }

  render() {
    const n = this.nodes;
    ['response-empty', 'response-loading', 'response-body', 'response-preview', 'response-headers', 'response-request-headers', 'response-error'].forEach((id) => n[id].classList.add('hidden'));
    document.querySelectorAll('[data-response-tab]').forEach((button) => {
      const active = button.dataset.responseTab === this.tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === this.view));
    n['response-view-options'].classList.toggle('hidden', !['body', 'original-body', 'request-body'].includes(this.tab) || !this.response);
    n['copy-response-button'].disabled = !this.response;
    n['download-response-button'].disabled = !this.response || this.tab !== 'body';
    const copyLabel = this.getCopyLabel();
    n['copy-response-label'].textContent = copyLabel;
    n['copy-response-button'].title = copyLabel;
    n['copy-response-button'].setAttribute('aria-label', copyLabel);

    if (this.loading) {
      n['response-loading'].classList.remove('hidden');
      this.setStatus('请求中…', 'neutral');
      n['response-time'].textContent = '—';
      n['response-size'].textContent = '—';
      n['response-headers-count'].classList.add('hidden');
      n['request-headers-count'].classList.add('hidden');
      n['preview-response-button'].classList.add('hidden');
      return;
    }
    if (this.error) {
      n['response-error'].classList.remove('hidden');
      n['response-error-message'].textContent = this.error;
      this.setStatus('请求失败', 'error');
      n['response-time'].textContent = '—';
      n['response-size'].textContent = '—';
      n['response-headers-count'].classList.add('hidden');
      n['request-headers-count'].classList.add('hidden');
      n['preview-response-button'].classList.add('hidden');
      return;
    }
    if (!this.response) {
      n['response-empty'].classList.remove('hidden');
      this.setStatus('尚未发送', 'neutral');
      n['response-time'].textContent = '—';
      n['response-size'].textContent = '—';
      n['response-headers-count'].classList.add('hidden');
      n['request-headers-count'].classList.add('hidden');
      n['preview-response-button'].classList.add('hidden');
      return;
    }

    const response = this.response;
    const statusClass = response.status < 300 ? 'success' : response.status < 400 ? 'redirect' : 'error';
    this.setStatus(`${response.status} ${response.statusText}`.trim(), statusClass);
    n['response-time'].textContent = formatDuration(response.duration);
    n['response-size'].textContent = formatBytes(response.size);
    const headerCount = Object.keys(response.headers).length;
    n['response-headers-count'].textContent = String(headerCount);
    n['response-headers-count'].classList.toggle('hidden', headerCount === 0);
    const requestHeaderCount = (response.requestHeaders || []).length;
    n['request-headers-count'].textContent = String(requestHeaderCount);
    n['request-headers-count'].classList.toggle('hidden', requestHeaderCount === 0);
    n['preview-response-button'].classList.toggle('hidden', this.tab !== 'body' || !(response.isImage || response.isHtml));

    if (this.tab === 'headers') {
      this.renderHeaders();
      return;
    }
    if (this.tab === 'request-headers') {
      this.renderRequestHeaders();
      return;
    }
    if (this.tab === 'body' && this.view === 'preview' && (response.isImage || response.isHtml)) {
      this.renderPreview();
      return;
    }
    const copyText = this.getCopyText();
    n['response-body'].textContent = this.tab === 'request-body' && !copyText ? '本次请求没有请求体' : copyText;
    n['response-body'].classList.remove('hidden');
  }

  setStatus(text, className) {
    this.nodes['response-status'].textContent = text;
    this.nodes['response-status'].className = `status-badge ${className}`;
  }

  renderHeaders() {
    this.renderHeaderTable(this.nodes['response-headers'], this.response.headers, '没有可显示的响应头');
  }

  renderRequestHeaders() {
    const container = this.nodes['response-request-headers'];
    container.replaceChildren();
    const note = element('div', 'response-header-note');
    note.append(
      element('span', 'header-legend custom', '扩展设置'),
      element('span', 'header-legend browser', '浏览器自动'),
      document.createTextNode(this.response.requestHeadersCaptured
        ? '通过 Edge webRequest 捕获；Host 等传输层伪头可能仍由浏览器保留。'
        : '当前环境未提供自动头捕获，仅显示扩展明确设置的请求头。')
    );
    container.append(note);
    const headers = this.response.requestHeaders || [];
    headers.forEach((header) => {
      const row = element('div', `response-header-row request-header-row ${header.source}`);
      row.append(element('strong', '', header.name), element('span', '', header.value));
      container.append(row);
    });
    if (headers.length === 0) container.append(element('div', 'empty-inline', '本次请求没有可显示的请求头'));
    container.classList.remove('hidden');
  }

  renderHeaderTable(container, headers, emptyMessage) {
    container.replaceChildren();
    Object.entries(headers).forEach(([key, value]) => {
      const row = element('div', 'response-header-row');
      row.append(element('strong', '', key), element('span', '', value));
      container.append(row);
    });
    if (Object.keys(headers).length === 0) container.append(element('div', 'empty-inline', emptyMessage));
    container.classList.remove('hidden');
  }

  renderPreview() {
    const container = this.nodes['response-preview'];
    container.replaceChildren();
    this.revokePreview();
    if (this.response.isImage) {
      const image = element('img');
      image.alt = 'API 图片响应预览';
      this.previewUrl = URL.createObjectURL(this.response.blob);
      image.src = this.previewUrl;
      container.append(image);
    } else {
      const frame = element('iframe');
      frame.title = 'HTML 响应沙箱预览';
      frame.setAttribute('sandbox', '');
      frame.srcdoc = this.response.body;
      container.append(frame);
    }
    container.classList.remove('hidden');
  }
}
