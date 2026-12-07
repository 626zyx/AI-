import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import { readBundleZip } from '../domain/resource-authoring.js';
import { ENVIRONMENT_IMPORT_LIMITS as limits, previewEnvironmentFiles, confirmEnvironmentImport } from '../domain/environment-import.js';

const e = UI.esc;
let current = null;
const route = () => { const state = router.state(); return [state.page, state.sub, state.param || ''].join('/'); };
const active = session => current === session && session.route === route() && document.querySelector('#drawer.open .ae-import-panel');
const size = bytes => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
const messages = (items, cls = '') => items?.length ? `<ul class="ae-import-messages ${cls}">${items.map(text => `<li>${e(text)}</li>`).join('')}</ul>` : '';

function release() { current?.observer?.disconnect(); current = null; }
function renderPreview({ keepFocus = false } = {}) {
  const session = current;
  if (!session || !active(session)) return;
  const focused = keepFocus ? document.activeElement : null;
  const focusIndex = focused?.dataset?.importName, cursor = focused?.selectionStart;
  const preview = session.preview, environments = preview?.environments || [];
  const feedback = document.getElementById('ae-import-feedback');
  feedback.className = session.error || preview && !preview.canImport ? 'ae-import-error' : 'ae-import-feedback';
  feedback.textContent = session.loading ? '正在解析 ZIP 目录和文件…'
    : session.error ? `${session.errorPhase === 'import' ? '导入失败' : '解析失败'}：${session.error}`
    : preview ? `解析完成：识别到 ${environments.length} 个环境，共 ${preview.fileCount} 个文件；${preview.validCount} 个符合导入要求，${preview.invalidCount} 个不符合。${preview.errors.length?'存在包级问题，请重新选择文件。':''}`
    : '选择文件后先检查和预览，确认导入前不会创建环境。';
  document.getElementById('ae-import-file-info').textContent = session.fileName ? `${session.fileName} · ${size(session.fileSize)}` : '尚未选择文件';
  document.getElementById('ae-import-choose').textContent = session.fileName ? '重新选择 ZIP 文件' : '选择 ZIP 文件';
  document.getElementById('ae-import-choose').disabled = session.saving;
  document.getElementById('ae-import-global-issues').innerHTML = messages(preview?.errors, 'ae-import-error') + messages(preview?.warnings, 'ra-note');
  const totalPages = Math.max(1, Math.ceil(environments.length / UI.PAGE_SIZE));
  session.page = Math.min(session.page, totalPages);
  const start = (session.page - 1) * UI.PAGE_SIZE;
  document.getElementById('ae-import-preview').innerHTML = environments.length ? `<h3>待导入环境</h3><p class="ra-note">默认使用环境主文件夹名称；文件直接位于 ZIP 根目录时使用 ZIP 文件名（不含扩展名）。名称不可重复，可在下方修改。只有符合要求的环境会创建独立草稿，不符合项不会导入。</p>` + UI.table([
    { title: '环境名称', width: '220px', render: row => `<input aria-label="环境名称 ${row.index + 1}" data-import-name="${row.index}" value="${e(Object.hasOwn(session.names, row.key) ? session.names[row.key] : row.title)}" maxlength="100" ${session.saving ? 'disabled' : ''} oninput="App.aeImportName(${row.index},this.value)"><div class="ae-import-root">根目录：${e(row.root || '/')}</div>` },
    { title: '文件数量', width: '80px', render: row => row.fileCount },
    { title: '检查结果', width: '100px', render: row => `<span class="${row.errors.length ? 'ae-import-error' : 'ae-import-pass'}">${row.errors.length ? '不符合要求' : '符合要求'}</span>` },
    { title: '问题说明', render: row => messages(row.errors, 'ae-import-error') + messages(row.warnings, 'ra-note') || '—' },
  ], environments.slice(start, start + UI.PAGE_SIZE).map((row, index) => ({ ...row, index: start + index }))) + UI.pager({ page: session.page, count: totalPages, total: environments.length }, 'App.aeImportPage({p})') : '';
  const confirm = document.getElementById('ae-import-confirm');
  confirm.disabled = session.loading || session.saving || !preview?.canImport;
  confirm.textContent = session.saving ? '导入中…' : `导入符合要求的 ${preview?.validCount||0} 个环境`;
  if (focusIndex !== undefined) {
    const input = document.querySelector(`[data-import-name="${focusIndex}"]`);
    input?.focus(); if (cursor != null) input?.setSelectionRange(cursor, cursor);
  }
}

export function openEnvironmentImport({ onImported } = {}) {
  release();
  const session = { route: route(), fileName: '', fileSize: 0, preview: null, names: {}, loading: false, saving: false, page: 1, request: 0, onImported };
  current = session;
  UI.closeModal();
  UI.drawer('导入环境', `<div class="ae-import-panel">
    <section class="ae-import-requirements"><h3>上传要求</h3>
      <p>仅支持 ZIP；每次选择 1 个压缩包，压缩包不超过 ${limits.maxZipBytes / 1024 / 1024} MB。</p>
      <p>包内单个文件不超过 ${limits.maxFileBytes / 1024 / 1024} MB；解压后总量不超过 ${limits.maxBytes / 1024 / 1024} MB、${limits.maxFiles} 个文件；每次导入 1—${limits.maxEnvironments} 个环境。</p>
      <p>核心定义需为 UTF-8 文本。工作区可包含图片、PDF、Office 文档等附件，保留原始内容；嵌套压缩包只作为附件，不自动解析。</p>
      <details><summary>查看必要文件与目录要求</summary>
        <p>每个环境根目录必须包含非空的 <code>task.md</code>、<code>checkpoints.md</code>、<code>safety_contract.json</code>，以及 <code>workspace/</code> 下至少一份业务材料。必要文件路径区分大小写。</p>
        <p>单环境可直接放在 ZIP 根目录或一个独立目录；多环境须分开放在各自的并列子目录中，不能互相嵌套。目录无法可靠归属会阻止整包导入；缺少必需文件只阻止对应环境导入。</p>
        <p>每个环境使用一份 <code>checkpoints.md</code> 作为大模型评估提示词，请针对该任务填写业务完成标准、安全边界、证据要求和输出格式；不使用独立评估脚本。</p>
        <p>README 提供逐文件填写要求；场景模型及工具配置为可选文件。下载模板与直接新建使用同一版本。</p>
      </details>
    </section>
    <div class="ae-import-controls">${UI.btn('选择 ZIP 文件', { onclick: 'App.aeChooseImport()' }).replace('<button ', '<button id="ae-import-choose" ')}${UI.linkBtn('下载单环境 ZIP 模板', { onclick: 'App.aeTemplate()' })}</div>
    <input id="ae-import-zip" type="file" accept=".zip" hidden onchange="App.aeReadImport(this)">
    <p id="ae-import-file-info" class="ra-note"></p><p id="ae-import-feedback" role="status" aria-live="polite"></p>
    <div id="ae-import-global-issues" role="alert"></div><section id="ae-import-preview"></section>
    <p class="ra-note">导入检查只核对文件与结构，不执行环境或调用大模型。导入成功后仍需在编辑器校验当前版本，再返回列表发布。</p>
  </div>`, UI.btn('取消', { onclick: 'App.aeImportCancel()' }) + '<button id="ae-import-confirm" type="button" class="btn primary" disabled onclick="App.aeConfirmImport()">确认导入</button>');
  const drawer = document.querySelector('#drawer .drawer');
  drawer.classList.add('ae-form-drawer', 'ae-import-drawer');
  drawer.querySelector('.modal-head .icon-btn').setAttribute('onclick', 'App.aeImportCancel()');
  const Observer = document.defaultView?.MutationObserver;
  if (Observer) {
    session.observer = new Observer(() => { if (current === session && !active(session)) release(); });
    session.observer.observe(document.getElementById('drawer'), { attributes: true, attributeFilter: ['class'], childList: true });
  }
  renderPreview();
}

export const environmentImportActions = {
  aeChooseImport() { document.getElementById('ae-import-zip')?.click(); },
  aeImportCancel() { release(); UI.closeDrawer(); },
  async aeReadImport(element) {
    const session = current, file = element.files?.[0];
    if (!session || !active(session) || !file || session.saving) return;
    const request = ++session.request;
    Object.assign(session, { loading: true, error: '', errorPhase: '', preview: null, names: {}, page: 1, fileName: file.name, fileSize: file.size });
    renderPreview();
    const validRequest = () => active(session) && request === session.request;
    try {
      if (!file.name.toLowerCase().endsWith('.zip')) throw Error('请选择 ZIP 环境文件');
      if (file.size > limits.maxZipBytes) throw Error(`压缩包不得超过 ${limits.maxZipBytes / 1024 / 1024} MB`);
      if (!file.size) throw Error('ZIP 文件为空，请重新选择');
      const bytes = await file.arrayBuffer();
      if (!validRequest()) return;
      if (bytes.byteLength > limits.maxZipBytes) throw Error(`压缩包不得超过 ${limits.maxZipBytes / 1024 / 1024} MB`);
      const files = await readBundleZip(bytes, { maxFiles: limits.maxFiles, maxBytes: limits.maxBytes, maxFileBytes: limits.maxFileBytes, preserveRoot: true, allowBinary: true });
      if (!validRequest()) return;
      session.preview = previewEnvironmentFiles(files, { archiveName: session.fileName });
    } catch (error) { if (validRequest()) session.error = error.message || '无法解析文件，请重新选择标准 ZIP 文件'; }
    finally { element.value = ''; if (validRequest()) { session.loading = false; renderPreview(); } }
  },
  aeImportName(index, name) {
    if (!current || current.loading || current.saving) return;
    const row = current.preview?.environments[Number(index)]; if (!row) return;
    current.names[row.key] = name;
    current.error = '';
    current.preview = previewEnvironmentFiles(current.preview.sourceFiles, { names: current.names, archiveName: current.fileName });
    renderPreview({ keepFocus: true });
  },
  aeImportPage(page) { if (!current) return; current.page = Math.max(1, Number(page) || 1); renderPreview(); },
  aeConfirmImport() {
    const session = current;
    if (!session || !active(session) || session.loading || session.saving || !session.preview?.canImport) return;
    session.saving = true; renderPreview();
    try {
      const rows = confirmEnvironmentImport(session.preview);
      const skipped=session.preview.invalidCount; release(); UI.closeDrawer(); session.onImported?.(rows,skipped); return rows;
    } catch (error) {
      session.preview = previewEnvironmentFiles(session.preview.sourceFiles, { names: session.names, archiveName: session.fileName });
      session.error = session.preview.canImport ? error.message : '';
      session.errorPhase = 'import';
    } finally { if (current === session) { session.saving = false; renderPreview(); } }
  },
};
