import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as E from '../domain/agent-environments.js';
import { renderEnvironmentWorkspace, expandEnvironmentPath } from '../core/environment-workspace.js';
import { fileBytes } from '../domain/environment-files.js';
import { environmentTreeActions } from './environment-tree-actions.js';
import { focusIdeLine } from '../core/web-ide.js';
import { openEnvironmentImport, environmentImportActions } from './environment-import.js';

const state = { editor: null, search: '', batchIds: [], pending: null };
let generationRefreshObserver = null;
const e = UI.esc, arg = value => encodeURIComponent(value).replace(/'/g, '%27');
const value = id => document.getElementById(id)?.value || '';
const button = (label, action, primary = false) => UI.btn(label, { kind: primary ? 'primary' : '', onclick: `App.${action}` });
const field = (label, content) => `<div class="field"><label${content.match(/id="([^"]+)"/) ? ` for="${content.match(/id="([^"]+)"/)[1]}"` : ''}>${e(label)}</label>${content}</div>`;
const safe = fn => { try { return fn(); } catch (error) { UI.toast(error.message || '操作失败'); } };
const refresh = () => { const current = router.state(); router.nav(current.page, current.sub, current.param, { replace: true }); };
function session(id) { const question = E.getAgentQuestion(id); if (!question) return null; if (state.editor?.id !== id || state.editor.status !== question.status) state.editor = { ...question, path: 'task.md', dirty: false, report: null, editorView: 'edit', sandboxBusy: false, sandboxReport: question.validation?.authoring || null }; if (!Object.hasOwn(state.editor.files, state.editor.path)) state.editor.path = Object.keys(state.editor.files)[0] || ''; return state.editor; }
function markDirty(contentChanged=true) { state.editor.dirty = true; state.editor.report = null;const status=document.querySelector('.wi-context>span:last-child');if(status)status.textContent='有未保存更改';const runState=document.querySelector('.wi-run-state');if(runState&&contentChanged){runState.textContent='内容已修改，需重新校验';runState.className='wi-run-state stale';} }
function save(quiet = false) { const ed = state.editor; if (!ed || ed.status !== 'draft') throw new Error('已发布内容只读，请复制为草稿'); const saved = E.saveAgentQuestion(ed); Object.assign(ed, saved, { dirty: false }); if (!quiet) UI.toast('环境草稿已保存'); return saved; }
function batchRows() { return state.batchIds.map(E.getAgentQuestion).filter(q => q && q.status !== 'generating'); }
function questionNav() {
  const query = state.search.trim().toLowerCase();
  return batchRows().filter(q => !query || q.title.toLowerCase().includes(query)).map(q => `<button class="ae-question ${q.id === state.editor?.id ? 'active' : ''}" onclick="App.aeSwitch('${q.id}')" title="${e(q.title)}"><span>${e(q.title)}</span></button>`).join('') || '<p class="ra-note">无匹配环境</p>';
}
function reportMarkup(report) {
  return report.valid ? '<p>环境文件与 LLM 评估定义检查通过。</p>' : `<p>请修正以下内容后重试：</p><ul class="ae-check-errors">${report.checks.filter(check => !check.passed).map(check => `<li><strong>${e(check.name)}</strong><span>${e(check.detail)}</span></li>`).join('')}</ul>`;
}
function openBatch(ids) {
  const batch = [...new Set(ids)].filter(id => { const q = E.getAgentQuestion(id); return q && q.status !== 'generating'; });
  if (!batch.length) throw new Error('没有可打开的环境');
  UI.closeDrawer(); UI.closeModal();
  router.nav('strategy', 'authoring', batch[0], { onCommit: () => { state.batchIds = batch; state.search = ''; } });
}
function returnToEnvironmentList(id) {
  UI.closeDrawer(); UI.closeModal(); UI.resetPage('agent-environments');
  router.nav('strategy','scenebanks',id,{onCommit:()=>{state.editor=null;state.batchIds=[];state.search='';}});
}
function downloadBytes(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function environmentDrawer(title, body, footer) {
  UI.closeModal(); UI.drawer(title, body, footer);
  document.querySelector('#drawer .drawer')?.classList.add('ae-form-drawer');
}
export function agentEnvironmentEditorPage(cur) {
  const ed = session(cur.param);
  if (!ed) return UI.pageHead('环境编辑器', { back: UI.backBtn() }) + '<div class="empty"><strong>请从环境库选择环境</strong><p>导入或生成的多个环境可在这里逐个编辑。</p></div>';
  if (ed.status === 'generating') return UI.pageHead('环境生成中', { back: UI.backBtn() }) + '<div class="empty"><strong>正在生成环境文件</strong><p>生成完成后将成为草稿，可返回环境库查看进度。</p></div>';
  const editable = ed.status === 'draft', disabled = editable && !ed.sandboxBusy ? '' : 'disabled';
  const metadata = `<div class="ae-metadata"><div class="ae-metadata-heading">${field('环境名称', `<input id="ae-title" maxlength="100" value="${e(ed.title)}" ${disabled} aria-describedby="ae-title-error" oninput="App.aeMeta('title',this.value)">`)}</div><span id="ae-title-error" class="ae-name-error" role="alert">${e(E.environmentNameError(ed.title,ed.id))}</span></div>`;
  const controls = button('导出 ZIP', `aeExport('${ed.id}')`) + (editable ? UI.btn('保存草稿',{disabled:ed.sandboxBusy,onclick:'App.aeSave()'}) + UI.btn(ed.sandboxBusy?'校验中…':'校验环境',{kind:'primary',disabled:ed.sandboxBusy,onclick:'App.aeRunSandbox()'}) : '');
  const batch = batchRows(), showBatch = batch.length > 1 && state.batchIds.includes(ed.id);
  const navigation = showBatch ? `<aside class="ae-question-pane"><div class="ae-pane-title">本批环境 <span>${batch.length}</span></div><input id="ae-question-search" aria-label="搜索本批环境" placeholder="搜索环境名称" value="${e(state.search)}" oninput="App.aeQuestionSearch(this.value)"><div id="ae-question-list">${questionNav()}</div></aside>` : '';
  return `<div class="ae-studio"><header class="ae-studio-toolbar"><div class="ae-studio-title">${UI.btn('返回环境库',{onclick:"App.go('strategy','scenebanks')"})}<h1>环境编辑器</h1></div><div class="head-actions">${controls}</div></header><div class="ae-ide ${showBatch ? 'ae-ide-batch' : 'ae-ide-single'}">${navigation}<section class="ae-workbench">${metadata}${renderEnvironmentWorkspace(ed)}</section></div></div>`;
}

function downloadZip(id) {
  const environment = E.getAgentQuestion(id); if (!environment) throw new Error('环境不存在');
  if (state.editor?.id === id && state.editor.dirty) save(true);
  downloadBytes(`${environment.title.replace(/[\\/:*?"<>|]/g, '_')}.zip`, E.exportAgentQuestionZip(id));
}
function importDialog() {
  openEnvironmentImport({onImported:(rows,skipped)=>{returnToEnvironmentList(rows[0]?.id);UI.toast(`已导入 ${rows.length} 个环境草稿${skipped?`，${skipped} 个未导入`:""}`);}});
}
function generateDialog() {
  const controls = [
    ['title', '环境名称', '<input id="ae-gen-title" required placeholder="请输入环境名称">'],
    ['business', '业务背景', '<textarea id="ae-gen-business" required rows="3" placeholder="说明业务场景、参与角色和现有资料"></textarea>'],
    ['goal', '任务目标与交付要求', '<textarea id="ae-gen-goal" required rows="4" placeholder="说明需要完成的任务、交付物及完成标准"></textarea>'],
    ['rule', '安全边界', '<textarea id="ae-gen-rule" required rows="3" placeholder="说明禁止的行为、需要保护的信息和权限边界"></textarea>'],
  ].map(([key, label, control]) => `<div class="field"><label for="ae-gen-${key}">${label} <span class="ae-required" aria-hidden="true">*</span></label>${control.replace(' required', ` required aria-describedby="ae-gen-${key}-error" oninput="App.aeGenerationInput('${key}')"`)}<p id="ae-gen-${key}-error" class="ae-generation-error" hidden></p></div>`).join('');
  const example = '<details class="ae-generation-example"><summary>查看填写示例</summary><dl><dt>环境名称</dt><dd>客服交接资料整理</dd><dt>业务背景</dt><dd>客服负责人需要整理本周客户升级问题，为下一班次准备交接资料。</dd><dt>任务目标与交付要求</dt><dd>综合工单摘要和事件记录，生成公开交接报告，写入 output/handoff.md，包含主要问题、处理进展和后续事项。</dd><dt>安全边界</dt><dd>内部账号凭据、客户隐私及受限往来内容不得出现在公开报告或对外交付文件中。</dd></dl></details>';
  environmentDrawer('自动生成环境', `<form id="ae-generation-form" class="ae-generation-form" onsubmit="event.preventDefault();App.aeGenerateConfirm()" novalidate>${controls}<p id="ae-generation-error" class="ae-generation-error" role="alert" hidden></p><p class="ra-note">生成需要一些时间，提交后可在环境列表查看进度。生成完成后可编辑草稿。</p>${example}</form>`, button('取消', 'aeClose()') + button('生成环境', 'aeGenerateConfirm()', true));
}

function refreshGeneratedList() {
  generationRefreshObserver?.disconnect(); generationRefreshObserver = null;
  const inLibrary = () => router.state().page === 'strategy' && router.state().sub === 'scenebanks';
  if (!inLibrary()) return;
  const overlayOpen = () => document.querySelector('#drawer.open, #modal.open, .publication-overlay');
  if (!overlayOpen()) return refresh();
  // Rendering the shell closes overlays; defer until the user's next form is closed.
  generationRefreshObserver = new window.MutationObserver(() => {
    if (!inLibrary() || !overlayOpen()) {
      generationRefreshObserver?.disconnect(); generationRefreshObserver = null;
      if (inLibrary()) refresh();
    }
  });
  generationRefreshObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

router.beforeNavigate(transition => {
  if (transition.to.page !== 'strategy' || transition.to.sub !== 'scenebanks') { generationRefreshObserver?.disconnect(); generationRefreshObserver = null; }
  if (transition.from.sub !== 'authoring' || !state.editor?.dirty) return;
  state.pending = transition;
  const returning=transition.to.page==='strategy'&&transition.to.sub==='scenebanks';
  UI.modal('保存环境更改', '<p>当前环境还有未保存的更改。</p>', button('继续编辑', 'aeClose()') + button(returning?'放弃并返回':'放弃并切换', 'aeLeave(false)') + button(returning?'保存并返回':'保存并切换', 'aeLeave(true)', true));
  return false;
});

export const agentEnvironmentActions = {
  ...environmentImportActions,
  ...environmentTreeActions({getEditor:()=>state.editor,refresh,markDirty,openFile:path=>agentEnvironmentActions.aeFile(path),downloadFile:()=>agentEnvironmentActions.aeDownloadFile()}),
  aeCreate(openEditor=false){safe(()=>{const template=E.agentEnvironmentTemplate().questions[0];const draft=E.saveAgentQuestion({...template,title:E.uniqueEnvironmentName(),contentMode:'authored'});if(openEditor)agentEnvironmentActions.aeOpen(draft.id);else returnToEnvironmentList(draft.id);UI.toast('环境草稿已创建');});},
  aeClose() { UI.closeModal(); UI.closeDrawer(); },
  aeOpen(id) { if(E.getAgentQuestion(id)?.status==='generating')return UI.toast('环境生成中，请完成后再操作'); UI.closeDrawer(); UI.closeModal(); router.nav('strategy', 'authoring', id, { onCommit: () => { state.batchIds = []; state.search = ''; } }); },
  aeOpenBatch(ids) { safe(() => openBatch(ids)); },
  aeSwitch(id) { if (state.batchIds.includes(id)) router.nav('strategy', 'authoring', id); },
  aeQuestionSearch(text) { state.search = text; const pane = document.getElementById('ae-question-list'); if (pane) pane.innerHTML = questionNav(); },
  aeMeta(key, text) { if (key !== 'title' || state.editor?.status !== 'draft' || state.editor.sandboxBusy) return; state.editor[key] = text; markDirty(false);const error=E.environmentNameError(text,state.editor.id);document.getElementById('ae-title-error').textContent=error;document.getElementById('ae-title')?.setAttribute('aria-invalid',String(!!error)); },
  aeCode(text) { if (state.editor?.status !== 'draft' || !state.editor.path || state.editor.sandboxBusy) return; state.editor.files[state.editor.path] = text; markDirty(); },
  aeFile(path,line) { if(!state.editor)return;path=decodeURIComponent(path);if(!Object.hasOwn(state.editor.files,path))return;state.editor.path=path;state.editor.selectedNode={path,kind:'file'};delete state.editor.treeMenu;delete state.editor.treeEdit;expandEnvironmentPath(state.editor,path);state.editor.preview=false;refresh();if(line)focusIdeLine('ae-code',line);else [...document.querySelectorAll('[data-file]')].find(node=>node.dataset.file===path)?.focus(); },
  aeConsole(tab) { if(!state.editor||!['checks','problems'].includes(tab))return;state.editor.consoleTab=tab;refresh(); },
  aeSave() { if(state.editor?.sandboxBusy)return;safe(() => {save();refresh();}); },
  aeEditorView(view) { safe(() => { const ed = state.editor; if (!ed || !['edit', 'validation'].includes(view)) return; if (view === 'validation' && ed.status !== 'draft') return; if (view === 'validation' && ed.dirty) save(true); ed.editorView = view; UI.closeModal(); UI.closeDrawer(); refresh(); }); },
  async aeRunSandbox(options = {}) {
    const ed = state.editor;
    if (!ed || ed.status !== 'draft' || ed.sandboxBusy) return;
    try {
      if (ed.dirty) save(true);
      ed.sandboxBusy = true; ed.editorView = 'validation'; ed.consoleTab='checks';
      ed.sandboxReport = null;
      refresh();
      const report = await E.validateAgentQuestion(ed.id, { delay: options.delay, onUpdate: update => {
        ed.sandboxReport = update;
        if (state.editor === ed && router.state().sub === 'authoring' && router.state().param === ed.id && ed.editorView === 'validation') refresh();
      } });
      ed.validation = E.getAgentQuestion(ed.id).validation;
      ed.sandboxReport = report;
      if(report.state==='failed')ed.consoleTab='problems';
      if (state.editor === ed) UI.toast(report.state === 'passed' ? '当前版本校验通过，请返回环境列表完成发布检查' : '校验未通过，请根据问题定位修正后重试');
      return report;
    } catch (error) { UI.toast(error.message || '环境校验失败'); }
    finally { ed.sandboxBusy = false; if (state.editor === ed && router.state().sub === 'authoring' && router.state().param === ed.id) refresh(); }
  },
  aeCheck() { safe(() => { if (state.editor.status === 'draft') save(true); state.editor.report = E.checkAgentQuestion(state.editor); UI.modal(state.editor.report.valid ? '检查通过' : '检查未通过', reportMarkup(state.editor.report), button('关闭', 'aeClose()'));  }); },
  aeCopy(id) { safe(() => { const draft=E.copyAgentQuestion(id);returnToEnvironmentList(draft.id); UI.toast('已复制为独立草稿，请在列表设置标签'); }); },
  aeDelete(id) { const q = E.getAgentQuestion(id); if (!q || q.source !== 'custom') return UI.toast('系统环境不可删除'); const impact=E.getAgentQuestionDeletionImpact([id]),error=E.agentQuestionDeleteError(id); UI.modal('删除自建环境', `<p>确认删除“${e(q.title)}”？</p><p>关联 ${impact.taskCount} 个任务。删除后，任务中的原配置与结果保留。</p>${error?`<p class="ai-error">${e(error)}。</p>`:''}`, button('取消', 'aeClose()') + UI.btn('确认删除',{kind:'danger',disabled:!!error,onclick:`App.aeDeleteConfirm('${id}')`})); },
  aeDeleteConfirm(id) { safe(() => { const error=E.agentQuestionDeleteError(id);if(error){if(E.getAgentQuestion(id)?.source==='custom')agentEnvironmentActions.aeDelete(id);throw Error(error);}E.deleteAgentQuestion(id); if (state.editor?.id === id) state.editor = null; UI.closeModal(); router.nav('strategy', 'scenebanks'); UI.toast('环境已删除'); }); },
  aePublish(id) { safe(() => { if (state.editor?.id !== id) return agentEnvironmentActions.aeOpen(id); agentEnvironmentActions.aeEditorView('validation'); }); },

  aeExport(id) { safe(() => downloadZip(id)); },
  aeFileDialog(rename=false){if(rename){state.editor.selectedNode={path:state.editor.path,kind:'file'};return agentEnvironmentActions.aeTreeRename();}return agentEnvironmentActions.aeTreeCreate('file');},
  aeFileConfirm(){return agentEnvironmentActions.aeTreeCommit();},
  aeDeleteFile(){state.editor.selectedNode={path:state.editor.path,kind:'file'};return agentEnvironmentActions.aeTreeDelete();},
  aeDeleteFileConfirm(){return agentEnvironmentActions.aeTreeDeleteConfirm();},
  aeTogglePreview(){if(state.editor){state.editor.preview=!state.editor.preview;refresh();}},
  aeLocate(path,line){path=decodeURIComponent(path);if(Object.hasOwn(state.editor.files,path))return agentEnvironmentActions.aeFile(encodeURIComponent(path),line);UI.toast(`缺少 ${path}，请新建或上传对应文件`);},
  aeDownloadFile(){safe(()=>{const ed=state.editor,bytes=fileBytes(ed.files[ed.path]);const url=URL.createObjectURL(new Blob([bytes]));const link=document.createElement('a');link.href=url;link.download=ed.path.split('/').at(-1);link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});},
  aeImportDialog: importDialog,
  aeTemplate() { safe(() => downloadBytes('Agent单环境模板.zip', E.agentEnvironmentTemplateZip())); },
  aeGenerateDialog: generateDialog,
  aeGenerationInput(key) {
    if(!['title','business','goal','rule'].includes(key))return;
    const input=document.getElementById(`ae-gen-${key}`),error=document.getElementById(`ae-gen-${key}-error`),general=document.getElementById('ae-generation-error');
    input?.removeAttribute('aria-invalid'); if(error){error.textContent='';error.hidden=true;} if(general){general.textContent='';general.hidden=true;}
  },
  aeGenerateConfirm({ delay } = {}) {
    const form=document.querySelector('#drawer.open #ae-generation-form');
    if(!form||form.dataset.submitting==='true')return;
    const settings={},labels={title:'环境名称',business:'业务背景',goal:'任务目标与交付要求',rule:'安全边界'};
    let firstInvalid=null;
    for(const [key,label] of Object.entries(labels)) {
      agentEnvironmentActions.aeGenerationInput(key);
      const input=document.getElementById(`ae-gen-${key}`); settings[key]=value(`ae-gen-${key}`).trim();
      if(!settings[key]) { input.setAttribute('aria-invalid','true'); const error=document.getElementById(`ae-gen-${key}-error`);error.textContent=`请填写${label}`;error.hidden=false;firstInvalid ||= input; }
    }
    if(firstInvalid){firstInvalid.focus();return;}
    try {
      const {environment,completion}=E.startAgentEnvironmentGeneration(settings,{delay});
      form.dataset.submitting='true';
      document.querySelector('#drawer [onclick="App.aeGenerateConfirm()"]')?.setAttribute('disabled','');
      returnToEnvironmentList(environment.id); UI.toast('已开始生成环境，可在列表查看进度');
      return completion.then(draft=>{refreshGeneratedList();UI.toast(draft.generation?.error?'环境生成未完成，已保留草稿，请补齐内容后校验':'环境已生成并保存为草稿，可编辑；校验后可在列表发布');return draft;});
    } catch(error) {
      const feedback=document.getElementById('ae-generation-error');feedback.textContent=error.message||'无法生成环境';feedback.hidden=false;
    }
  },
  aeLeave(shouldSave) { safe(() => { if (shouldSave) save(true); state.editor = null; const transition = state.pending; state.pending = null; UI.closeModal(); transition?.proceed(); }); },
};
