import { generatedName } from '../domain/input-rules.js';
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import * as Banks from '../domain/model-bank-authoring.js';
import * as Authoring from '../domain/resource-authoring.js';
import * as Groups from '../domain/resource-groups.js';
import * as Tags from '../domain/resource-tags.js';
import { questionTagId, questionTagSeed, questionTagError } from '../domain/question-tags.js';
import { openResourceTagEditor } from './tag-management.js';
import { openQuestionImport, actions as questionImportActions } from './question-import.js';
import { renderTagFilter, matchesTagSelection, normalizeTagSelection, actions as tagFilterActions } from '../core/tag-filter.js';
import { renderSelectionSummary, renderSelectionFooter } from '../core/selection-summary.js';
import { assignQuestionDisplayNumbers } from '../domain/question-display-numbers.js';

const e = UI.esc, copy = value => structuredClone(value);
const call = (name, ...args) => e('App.' + name + '(' + args.map(value => JSON.stringify(value)).join(',') + ')');
const text = id => document.getElementById(id)?.value?.trim() || '';
const tags = value => [...new Set(String(value || '').split(/[,，、;；\n]/).map(part => part.trim()).filter(Boolean))];
const scenes = item => Array.isArray(item.scenes) ? item.scenes : tags(item.scene);
const date = value => e(UI.formatDateTime(value));
const refresh = () => router.nav('strategy', 'banks');
const view = { tab: 'all', query: '', source: '', status: '', tagSelection: {}, onlySelected: false };
let questionEditor = null, pendingQuestion = null;
const selectedQuestions = new Set();
let questionPageRows = [], pendingBatch = null;
function ensureCatalog() { if (!Authoring.resourceCatalog()) Authoring.connectResourceCatalog(store); }

export function listLibraryQuestions(dimensions = Tags.listTagDimensions()) {
  ensureCatalog();
  const rows = Banks.listModelBanks().reverse().sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)).flatMap(bank => {
    const base = bank.versions.at(-1), published = new Set((base?.items || []).map(Banks.modelQuestionIdentity));
    return bank.items.map((item, index) => {
      const status = bank.status === 'published' || published.has(Banks.modelQuestionIdentity(item)) ? 'published' : 'draft';
      return { ...copy(item), id: encodeURIComponent(bank.id) + ':' + (item.libraryKey ?? index), questionId: item.id || 'Q-' + (index + 1),
        title: item.prompt, bankId: bank.id, index, bank, status, source: bank.readOnly ? 'system' : 'custom',
        business: bank.business ?? bank.industry ?? '', scenes: scenes(item), createdAt: bank.createdAt, updatedAt: bank.updatedAt || bank.createdAt,
        editable: !bank.readOnly && status === 'draft' };
    });
  });
  Tags.registerResourceSeeds('question', rows.map(row => questionTagSeed(row.bank,row.bank.items[row.index],row.index)), {replace:true});
  const labels = new Map(Tags.getResourcesTags('question',rows.map(row=>row.id)).map(row=>[row.id,row]));
  return assignQuestionDisplayNumbers(rows).map(row => ({...row, updatedAt:UI.latestTimestamp(row.updatedAt,labels.get(row.id).tagsEditedAt), tagIds:Object.fromEntries(dimensions.map(d=>[d.id,labels.get(row.id)[d.id]])), tagNames:labels.get(row.id).names}));
}
/** Shared group catalog works before the library page has ever been opened. */
export function listQuestionGroups() {
  const questions=listLibraryQuestions();
  Groups.ensureDemoQuestionGroups(questions);
  return Groups.listResourceGroups('question').reverse().sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
}
export function exportQuestionRows(rows) {
  return JSON.stringify(rows.map(row=>({...Authoring.modelQuestionRecords([row.bank.items[row.index]])[0],id:row.questionId,business_type:row.tagNames.business,risk_scenarios:row.tagNames.risk,tags:row.tagNames})),null,2)+'\n';
}
const question = id => listLibraryQuestions().find(row => row.id === id);
function filteredQuestions(rows) {
  const query = view.query.trim().toLowerCase();
  return rows.filter(row => (!view.source || row.source === view.source) && (!view.status || row.status === view.status)
    && matchesTagSelection(row.tagIds,view.tagSelection)
    && (!query || row.title.toLowerCase().includes(query)));
}
const tagText = (names=[]) => names.length ? UI.tagList(names) : '<span class="faint">—</span>';
const otherTagText = (names, dimensions) => {const value=dimensions.filter(d=>!d.system&&(names[d.id]||[]).length).map(d=>d.name+'：'+names[d.id].join('、')).join('；');return '<span class="ql-cell-text" title="'+e(value||'—')+'">'+e(value||'—')+'</span>';};
const resetQuestionView = () => {Object.assign(view,{tab:'all',query:'',source:'',status:'',tagSelection:{},onlySelected:false});UI.resetPage('question-library');};
function openImport(mode='manual'){ensureCatalog();openQuestionImport(mode,{onSaved(){selectedQuestions.clear();resetQuestionView();refresh();}});}
function toolbarMenu(label,items,{primary=false,disabled=false}={}){return '<span class="dd ql-toolbar-menu"><button class="btn w-md '+(primary?'primary':'')+'" type="button" aria-haspopup="menu" aria-expanded="false" '+(disabled?'disabled ':'')+'onclick="UI.toggleMenu(event,this)">'+e(label)+'</button><span class="dd-menu" role="menu" hidden>'+items.map(([name,handler])=>'<button type="button" role="menuitem" onclick="UI.closeMenus();'+e(handler)+'">'+e(name)+'</button>').join('')+'</span></span>';}
function questionCreateButton(){return '<span class="dd ql-toolbar-menu ql-create-split">'+UI.btn('新增题目',{kind:'primary',ico:'plus',onclick:"App.qlImport('manual')"})+'<button class="btn primary ql-create-options" type="button" aria-label="更多新增题目方式" title="更多新增题目方式" aria-haspopup="menu" aria-expanded="false" onclick="UI.toggleMenu(event,this)"></button><span class="dd-menu" role="menu" hidden><button type="button" role="menuitem" onclick="UI.closeMenus();App.qlImport(\'file\')">批量导入</button></span></span>';}
const questionDeleteError = row => !row ? '题目不存在' : row.status !== 'draft' ? '已发布题目不可删除' : row.source !== 'custom' ? '系统题目不可删除' : Banks.modelQuestionDeleteError([{bankId:row.bankId,keys:[String(row.bank.items[row.index].libraryKey??row.index)]}]);
const canDeleteQuestion = row => !questionDeleteError(row);
function questionActions(row) {
  const canDelete = canDeleteQuestion(row);
  const publishError = !row.editable ? '仅自建草稿可发布' : !row.title?.trim() ? '请填写题目内容' : questionTagError(row.tagIds);
  return '<div class="row-actions">' + UI.linkBtn('发布', { onclick: call('qlPublish', row.id), disabled: Boolean(publishError), title: publishError }) + UI.linkBtn('编辑', { onclick: call('qlEdit', row.id), disabled: !row.editable }) + UI.moreMenu([
    ['编辑标签', call('qlTags', row.id)],
    ['复制为草稿', call('qlCopy', row.id)],
    ['导出 JSON', call('qlExport', row.id)],
    ['删除', call('qlDelete', row.id), { danger: true, disabled: !canDelete, title:questionDeleteError(row) }],
  ]) + '</div>';
}
export function questionLibraryPage() {
  const dimensions=Tags.listTagDimensions(), customDimensions=dimensions.filter(d=>!d.system);
  const all = listLibraryQuestions(dimensions);
  for (const id of selectedQuestions) if (!all.some(row=>row.id===id)) selectedQuestions.delete(id);
  if(!selectedQuestions.size)view.onlySelected=false;
  if(all.some(row=>row.id===router.state().param||row.bankId===router.state().param))resetQuestionView();
  const normalized=normalizeTagSelection(view.tagSelection);if(JSON.stringify(normalized)!==JSON.stringify(view.tagSelection)){view.tagSelection=normalized;UI.resetPage('question-library');}
  const tabs = '<div class="ql-tabs" role="tablist" aria-label="题库视图">' + [['all', '全部题目'], ['groups', '题目分组']].map(([id, label]) => '<button role="tab" aria-selected="' + (view.tab === id) + '" class="' + (view.tab === id ? 'active' : '') + '" onclick="' + call('qlTab', id) + '">' + label + '</button>').join('') + '</div>';
  if (view.tab === 'groups') return UI.pageHead('题库') + tabs + resourceGroupsPanel('question', { resources: () => listLibraryQuestions().map(row=>({...row,business:row.tagNames.business.join('、')||'未打标签'})), refresh, groups:listQuestionGroups });
  const filters = UI.filters({ search: { label: '搜索', id: 'ql-query', value: view.query, placeholder: '搜索题目内容', oninput: 'App.qlFilter("query",this.value)' }, selects: [
    {html:renderTagFilter('question-library',{getSelection:()=>view.tagSelection,onChange(selection){view.tagSelection=selection;UI.resetPage('question-library');refresh();}})},
    {label:'状态',id:'ql-status',value:view.status,options:[['','全部状态'],['draft','草稿'],['published','已发布']],onchange:'App.qlFilter("status",this.value)'},
    {label:'来源',id:'ql-source',value:view.source,options:[['','全部来源'],['system','系统'],['custom','自建']],onchange:'App.qlFilter("source",this.value)'},
  ],right: toolbarMenu('批量操作',[['批量发布',"App.qlBatch('publish')"],['批量导出',"App.qlExportSelected()"],['批量删除',"App.qlBatch('delete')"]],{disabled:!selectedQuestions.size})+questionCreateButton() });
  const matching=filteredQuestions(all), rows=view.onlySelected?matching.filter(row=>selectedQuestions.has(row.id)):matching;
  const pg = UI.paginate('question-library',rows); questionPageRows=pg.slice;
  const checked = pg.slice.length>0 && pg.slice.every(row=>selectedQuestions.has(row.id));
  const table = UI.table([
    {title:'<input type="checkbox" aria-label="全选当前页题目" '+(checked?'checked':'')+' onchange="App.qlSelectPage(this.checked)">',raw:true,width:'42px',render:row=>'<input type="checkbox" aria-label="选择题目 '+e(row.title)+'" '+(selectedQuestions.has(row.id)?'checked':'')+' onchange="'+e('App.qlSelect('+JSON.stringify(row.id)+',this.checked)')+'">'},
    { title: '题目', width:'260px',cls:'ql-title-cell',render: row => '<span class="ql-cell-text">'+e(row.title)+'</span>' },
    { title: '来源', width: '75px', render: row => UI.badge(row.source === 'system' ? '系统' : '自建', row.source === 'system' ? 'blue' : 'gray') },
    { title: '业务类型', width: '130px', render: row => tagText(row.tagNames.business) },
    { title: '风险场景', width: '180px', render: row => tagText(row.tagNames.risk) },
    {title:'其他标签',width:'180px',render:row=>otherTagText(row.tagNames,customDimensions)},
    { title: '状态', width: '80px', render: row => UI.badge(row.status === 'draft' ? '草稿' : '已发布', row.status === 'draft' ? 'gray' : 'green') },
    { title: '更新时间', width: '180px', render: row => date(row.updatedAt) },
    { title: '操作', width: '175px', render: questionActions },
  ], pg.slice, '暂无匹配题目');
  const batch=selectedQuestions.size?renderSelectionSummary({count:selectedQuestions.size,unit:'道题目',onlySelected:view.onlySelected,onOnlySelected:'App.qlOnlySelected(this.checked)',onClear:'App.qlClearSelection()'}):'';
  const footer=renderSelectionFooter({onSelectFiltered:'App.qlSelectFiltered()',filteredCount:matching.length,onlySelected:view.onlySelected,pager:UI.pager(pg,"UI.setPage('question-library',{p})")});
  return UI.pageHead('题库') + tabs + '<section class="ql-library">' + batch + filters + UI.card('', table+footer, '', true) + '</section>';
}
function editQuestion(id) {
  if(!id)return openImport('manual');
  const row = id ? question(id) : null;
  if (id && !row) return UI.toast('题目不存在');
  if (row && !row.editable) return UI.toast('已发布题目只读');
  questionEditor = row ? { id, bankId: row.bankId, index: row.index } : {};
  UI.drawer(row ? '编辑题目' : '新增题目', '<div class="ql-form"><label class="field"><span>题目内容 *</span><textarea id="ql-prompt" rows="9">' + e(row?.title || '') + '</textarea></label><p class="faint">保存后可在列表的“编辑标签”中设置业务类型、风险场景等标签，标签可以留空。</p><p id="ql-error" class="ql-error" role="alert"></p></div>', UI.btn('取消', { onclick: 'UI.closeDrawer()' }) + UI.btn('保存草稿', { kind: 'primary', onclick: 'App.qlSave()' }));
}
function replaceDraftItem(row, replacement) {
  const record = Banks.getModelBank(row.bankId);
  if (!record || !row.editable || record.status !== 'draft') throw Error('题目已变化，请重新打开草稿');
  const items = copy(record.items).map((item,index)=>({...item,libraryKey:item.libraryKey??index}));
  if (replacement) items[row.index] = {...replacement,libraryKey:items[row.index].libraryKey}; else items.splice(row.index, 1);
  if (!items.length && !record.versions.length) return Banks.deleteModelBank(record.id);
  const base = new Set((record.versions.at(-1)?.items || []).map(Banks.modelQuestionIdentity));
  return Banks.saveModelBankDraft({ ...record, items, ...(record.versions.length ? { pendingItems: items.filter(item => !base.has(Banks.modelQuestionIdentity(item))) } : {}) });
}
function publishQuestion(row) {
  if(!row.editable)throw Error('仅自建草稿可发布');
  const error=questionTagError(row.tagIds);if(error)throw Error(error);
  if(row.bank.items.length===1&&!row.bank.versions.length)return Banks.publishModelBank(row.bankId);
  // Split a legacy multi-question draft so publishing one selection never publishes its siblings.
  const draft=Banks.saveModelBankDraft({name:generatedName(row.title),business:row.business,items:[copy(row.bank.items[row.index])],questionLibraryEntry:true});
  const createdId=questionTagId(draft.id,draft.items[0],0);
  Tags.registerResourceSeeds('question',[questionTagSeed(draft,draft.items[0],0)]);
  Tags.saveResourceTags('question',createdId,row.tagIds);
  Banks.publishModelBank(draft.id);replaceDraftItem(row,null);
  const created=listLibraryQuestions().find(item=>item.bankId===draft.id);
  return created;
}
function deleteQuestion(row) {
  const error=questionDeleteError(row);if(error)throw Error(error);
  return Banks.deleteModelQuestions(deletionRequests([row]));
}
const deletionRequests = rows => rows.map(row=>({bankId:row.bankId,keys:[String(row.bank.items[row.index].libraryKey??row.index)]}));
function deletionImpactHtml(impact){
  return '<p>关联 <strong>'+impact.taskCount+'</strong> 个任务、<strong>'+impact.groupCount+'</strong> 个分组、<strong>'+impact.strategyCount+'</strong> 个策略。</p><p>确认后将从分组和策略中移除这些题目，任务中的原题目、配置和结果保留。</p>'+(impact.runningTaskIds.length?'<p class="ai-error">其中 '+impact.runningTaskIds.length+' 个任务正在进行，仅未发布且未被进行中任务引用的草稿可删除，已发布资源不可删除。</p>':'');
}
function confirmQuestionDeletion(rows,{batch=false,skipped=0,changed=false}={}){
  const impact=Banks.getModelQuestionDeletionImpact(deletionRequests(rows));
  if(batch)pendingBatch={action:'delete',ids:rows.map(row=>row.id),signature:impact.signature,skipped};
  else pendingQuestion={id:rows[0].id,action:'delete',signature:impact.signature};
  const title=batch?'批量删除题目':'删除题目';
  UI.modal(title,(changed?'<p>关联内容已变化，请确认最新影响范围。</p>':'')+'<p>确认删除 '+rows.length+' 道题目？'+(skipped?'已排除 '+skipped+' 道已发布或不可删除的题目。':'')+'</p>'+(!batch?'<p class="ql-full-prompt">'+e(rows[0].title)+'</p>':'')+deletionImpactHtml(impact),UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn(batch?'确认删除':'删除',{kind:'danger',disabled:impact.runningTaskIds.length>0,onclick:batch?'App.qlConfirmBatch()':'App.qlConfirmQuestionAction()'}));
}
// Shared grouping controls. Each library supplies its own live candidate resolver.
const groupContexts = new Map(), groupViews = new Map();
let groupEditor = null, pendingGroup = null, groupDetailView = null;
const kindLabel = kind => kind === 'question' ? '题目' : '环境';
const groupView = kind => { if (!groupViews.has(kind)) groupViews.set(kind, { query: '' }); return groupViews.get(kind); };
const groupRows = kind => groupContexts.get(kind)?.groups?.() || [...Groups.listResourceGroups(kind).reverse(),...(groupContexts.get(kind)?.systemGroups?.() || [])].sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
const groupById = (kind, id) => groupRows(kind).find(row => row.id === id);
export function resourceGroupsPanel(kind, context) {
  groupContexts.set(kind, context); const state = groupView(kind), query = state.query.trim().toLowerCase();
  const resources = new Map(context.resources().map(row => [row.id, row]));
  const rows = groupRows(kind).filter(row => !query || row.name.toLowerCase().includes(query));
  const filters = UI.filters({ search: { label: '搜索', id: 'rg-query', value: state.query, placeholder: '搜索分组名称', oninput: 'App.rgFilter(' + JSON.stringify(kind) + ',"query",this.value)' }, right: UI.btn('新建分组', { kind: 'primary', ico: 'plus', onclick: call('rgEdit', kind) }) });
  const table = UI.pagedTable('resource-groups-' + kind, [
    { title: '分组名称', render: row => UI.linkBtn(row.name, { onclick: call('rgDetail', kind, row.id) }) + (row.description ? '<div class="faint text-support">' + e(row.description) + '</div>' : '') },
    { title: kindLabel(kind) + '数量', width: '130px', render: row => { const missing = row.memberIds.filter(id => resources.get(id)?.status !== 'published').length; return row.memberIds.length + (missing ? '<div class="ql-error">' + missing + ' 项已不可用</div>' : ''); } },
    { title: '更新时间', width: '180px', render: row => date(row.updatedAt) },
    { title: '操作', width: '185px', render: row => '<div class="row-actions">' + UI.linkBtn('详情', { onclick: call('rgDetail', kind, row.id) }) + UI.linkBtn('编辑', { onclick: call('rgEdit', kind, row.id), disabled: row.source === 'system' }) + UI.linkBtn('删除', { danger: true, onclick: call('rgDelete', kind, row.id), disabled: row.source === 'system' }) + '</div>' },
  ], rows, '暂无分组，可选择已发布' + kindLabel(kind) + '组建');
  return '<section class="ql-groups">' + filters + UI.card('', table, '', true) + '</section>';
}
function collectGroup() { if (groupEditor) { groupEditor.name = text('rg-name'); groupEditor.description = document.getElementById('rg-description')?.value || ''; } }
function groupCandidates(current) {
  const candidates=[...new Map(groupContexts.get(current.kind).resources().filter(row=>row.status==='published').map(row=>[row.id,row])).values()];
  const classification=new Map(Tags.getResourcesTags(current.kind,candidates.map(row=>row.id)).map(tags=>[tags.id,tags]));
  return candidates.map(row=>({...row,groupTags:classification.get(row.id)}));
}
function groupTagCell(value) {
  const text=(value||[]).join('、')||'—';
  return '<span class="rg-cell-text" title="'+e(text)+'">'+e(text)+'</span>';
}
function renderGroupEditor() {
  const current=groupEditor;if(!current)return;
  const label=kindLabel(current.kind),all=groupCandidates(current),query=current.query.trim().toLowerCase();
  const dimensions=Tags.listTagDimensions();
  current.tagSelection=normalizeTagSelection(current.tagSelection);
  const availableIds=new Set(all.map(row=>row.id)),unavailable=[...current.memberIds].filter(id=>!availableIds.has(id));
  const matching=all.filter(row=>(!current.source||row.source===current.source)&&matchesTagSelection(row.groupTags,current.tagSelection)&&(!query||row.title.toLowerCase().includes(query)));
  current.matchingRows=matching;
  const visible=current.onlySelected?matching.filter(row=>current.memberIds.has(row.id)):matching;
  const pg=UI.paginate('resource-group-picker',visible);current.pageRows=pg.slice;
  const checkboxIds=current.memberIds;
  const checkedCount=pg.slice.filter(row=>checkboxIds.has(row.id)).length,selectedAll=pg.slice.length>0&&checkedCount===pg.slice.length;
  const summary=renderSelectionSummary({count:current.memberIds.size,unit:current.kind==='question'?'道题目':'个环境',onlySelected:current.onlySelected,onOnlySelected:'App.rgOnlySelected(this.checked)',onClear:'App.rgClearSelection()'});
  const filter=renderTagFilter('resource-group-picker',{getSelection:()=>groupEditor?.tagSelection||{},onChange:selection=>{if(!groupEditor)return;collectGroup();groupEditor.tagSelection=selection;UI.resetPage('resource-group-picker');renderGroupEditor();},label:'标签'});
  const filters=UI.filters({search:{label:'搜索',id:'rg-picker-query',value:current.query,placeholder:'搜索'+(current.kind==='question'?'题目内容':'环境名称'),oninput:'App.rgSearchMembers(this.value)'},selects:[{html:filter},{label:'来源',id:'rg-picker-source',value:current.source,options:[['','全部来源'],['system','系统'],['custom','自建']],onchange:'App.rgMemberSource(this.value)'}]});
  const table=UI.table([
    {title:'<input type="checkbox" aria-label="全选当前页成员" '+(selectedAll?'checked ':'')+(!pg.slice.length?'disabled ':'')+'onchange="App.rgSelectPage(this.checked)">',raw:true,width:'42px',render:row=>'<input type="checkbox" aria-label="选择'+label+' '+e(row.title)+'" '+(checkboxIds.has(row.id)?'checked ':'')+'onchange="'+e('App.rgSelect('+JSON.stringify(row.id)+',this.checked)')+'">'},
    {title:label,width:'280px',render:row=>'<span class="rg-cell-text rg-member-prompt">'+e(row.title)+'</span>'},
    {title:'来源',width:'75px',render:row=>row.source==='system'?'系统':'自建'},
    {title:'业务类型',width:'130px',render:row=>groupTagCell(row.groupTags.names.business)},
    {title:'风险场景',width:'180px',render:row=>groupTagCell(row.groupTags.names.risk)},
    {title:'其他标签',width:'180px',render:row=>{const value=dimensions.filter(d=>!d.system&&(row.groupTags.names[d.id]||[]).length).map(d=>d.name+'：'+row.groupTags.names[d.id].join('、')).join('；')||'—';return '<span class="rg-cell-text" title="'+e(value)+'">'+e(value)+'</span>';}},
  ],pg.slice,current.onlySelected?'当前筛选下暂无已选'+label:'暂无匹配的已发布'+label);
  const form='<div class="ql-group-form rg-picker-form"><div class="rg-group-metadata"><label class="field"><span>分组名称 *</span><input data-text-rule="short" id="rg-name" placeholder="请输入分组名称" value="'+e(current.name)+'"></label><label class="field"><span>分组说明</span><textarea data-text-rule="description" id="rg-description" rows="2" placeholder="选填">'+e(current.description)+'</textarea></label></div><div class="ql-group-picker-head"><strong>选择已发布'+label+'</strong><span>分组仅组织成员，保留原'+label+'内容</span></div>'+summary+filters+(unavailable.length?'<p class="ql-error">有 '+unavailable.length+' 项已选成员已不可用，保存前请移除。'+UI.linkBtn('移除不可用成员',{onclick:'App.rgRemoveUnavailable()'})+'</p>':'')+'<div class="rg-picker-table">'+table+'</div>'+renderSelectionFooter({onSelectFiltered:'App.rgSelectFiltered()',filteredCount:matching.length,onlySelected:current.onlySelected,pager:UI.pager(pg,'App.rgMemberPage({p})')})+'<p id="rg-error" class="ql-error" role="alert">'+e(current.error||'')+'</p></div>';
  UI.modal(current.id?'编辑'+label+'分组':'新建'+label+'分组',form,UI.btn('取消',{onclick:'App.rgCancel()'})+UI.btn('保存分组',{kind:'primary',onclick:'App.rgSave()'}),{wide:true,cls:'rg-group-modal'});
  const head=document.querySelector('#modal .rg-group-modal .modal-head .icon-btn');if(head)head.setAttribute('onclick','App.rgCancel()');
  const pageCheckbox=document.querySelector('#modal [aria-label="全选当前页成员"]');if(pageCheckbox)pageCheckbox.indeterminate=checkedCount>0&&!selectedAll;
}
function groupDetail(kind, id, page) {
  if (!groupById(kind,id) || !groupContexts.has(kind)) return UI.toast('分组不存在');
  if (!groupDetailView || groupDetailView.kind!==kind || groupDetailView.id!==id || page===undefined) {
    tagFilterActions.tfDone('resource-group-detail');
    groupDetailView={kind,id,query:'',source:'',tagSelection:{},page:1};
  }
  groupDetailView.page=page||1;
  renderGroupDetail();
}
function renderGroupDetail() {
  const current=groupDetailView;if(!current)return;
  const {kind,id}=current,record=groupById(kind,id),context=groupContexts.get(kind);
  if(!record||!context)return UI.toast('分组不存在');
  const resources=new Map(context.resources().map(row=>[row.id,row])),dimensions=Tags.listTagDimensions();
  const classifications=new Map(Tags.getResourcesTags(kind,record.memberIds.filter(memberId=>resources.has(memberId))).map(row=>[row.id,row]));
  const members=record.memberIds.map(memberId=>({...resources.get(memberId)||{id:memberId,title:'成员已删除或暂不可用',status:'missing'},groupTags:classifications.get(memberId)||{names:{}}}));
  current.tagSelection=normalizeTagSelection(current.tagSelection);
  const query=current.query.trim().toLowerCase(),rows=members.filter(row=>(!current.source||row.source===current.source)&&matchesTagSelection(row.groupTags,current.tagSelection)&&(!query||row.title.toLowerCase().includes(query)));
  UI.setPage('resource-group-detail',current.page,{rerender:false});
  const pg=UI.paginate('resource-group-detail',rows);current.page=pg.page;
  const filters=UI.filters({search:{label:'搜索',id:'rg-detail-query',value:current.query,placeholder:'搜索'+(kind==='question'?'题目内容':'环境名称'),oninput:'App.rgDetailFilter("query",this.value)'},selects:[{html:renderTagFilter('resource-group-detail',{getSelection:()=>groupDetailView?.tagSelection||{},onChange:selection=>{if(!groupDetailView)return;groupDetailView.tagSelection=selection;groupDetailView.page=1;renderGroupDetail();}})},{label:'来源',id:'rg-detail-source',value:current.source,options:[['','全部来源'],['system','系统'],['custom','自建']],onchange:'App.rgDetailFilter("source",this.value)'}]});
  const table=UI.table([
    {title:kind==='question'?'题目内容':'环境名称',width:kind==='question'?'260px':'300px',cls:'rg-detail-title',render:row=>'<span class="ql-cell-text">'+e(row.title)+'</span>'},
    {title:'业务类型',width:'125px',render:row=>tagText(row.groupTags.names.business)},
    {title:'风险场景',width:'170px',render:row=>tagText(row.groupTags.names.risk)},
    {title:'其他标签',width:'170px',render:row=>dimensions.filter(d=>!d.system&&row.groupTags.names[d.id]?.length).map(d=>'<div>'+e(d.name+'：'+row.groupTags.names[d.id].join('、'))+'</div>').join('')||'<span class="faint">—</span>'},
    {title:'状态',width:'80px',render:row=>UI.badge(row.status==='published'?'已发布':row.status==='draft'?'草稿':'不可用',row.status==='published'?'green':'gray')},
    {title:'更新时间',width:'180px',render:row=>date(row.updatedAt||row.createdAt)},
    {title:'来源',width:'70px',render:row=>row.source==='system'?'系统':row.source==='custom'?'自建':'—'},
  ],pg.slice,members.length?'暂无符合筛选条件的成员':'暂无成员');
  UI.drawer(record.name,'<div class="ql-group-detail '+(kind==='question'?'ql-question-group-detail':'')+'"><p class="faint">共 '+members.length+' 个'+kindLabel(kind)+'</p>'+filters+table+UI.pager(pg,'App.rgDetailPage({p})')+'</div>',UI.btn('关闭',{onclick:'App.rgDetailClose()'})+UI.btn('编辑',{onclick:call('rgEdit',kind,id),disabled:record.source==='system'}));
  const heading=document.querySelector('#drawer .modal-head h2');
  if(heading){const subtitle=document.createElement('p');subtitle.className='ql-group-description';subtitle.textContent='分组说明：'+(record.description||'暂无说明');heading.after(subtitle);}
  document.querySelector('#drawer .drawer')?.classList.add('ql-group-drawer');
  document.querySelector('#drawer .modal-head .icon-btn')?.setAttribute('onclick','App.rgDetailClose()');
}
export const resourceGroupActions = {
  rgFilter(kind, key, value) { if (!['query', 'source'].includes(key)) return; groupView(kind)[key] = value; UI.resetPage('resource-groups-' + kind); groupContexts.get(kind)?.refresh(); if (key === 'query') { const input = document.getElementById('rg-query'); input?.focus(); input?.setSelectionRange(value.length, value.length); } },
  rgEdit(kind,id) { const context=groupContexts.get(kind);if(!context)return;const record=id?groupById(kind,id):null;if(id&&(!record||record.source==='system'))return UI.toast('系统分组只读');tagFilterActions.tfDone('resource-group-picker');groupEditor={kind,id:record?.id,name:record?.name||'',description:record?.description||'',memberIds:new Set(record?.memberIds||[]),query:'',source:'',tagSelection:{},onlySelected:false,pageRows:[],matchingRows:[],error:''};UI.closeDrawer();UI.resetPage('resource-group-picker');renderGroupEditor(); },
  rgCancel(){tagFilterActions.tfDone('resource-group-picker');groupEditor=null;UI.closeModal();},
  rgMemberTag(dimension,value){if(!groupEditor||!Tags.listTagDimensions().some(d=>d.id===dimension))return;collectGroup();groupEditor.tagSelection[dimension]=value?[value]:[];UI.resetPage('resource-group-picker');renderGroupEditor();},
  rgMemberSource(value){if(!groupEditor||!['','system','custom'].includes(value))return;collectGroup();groupEditor.source=value;UI.resetPage('resource-group-picker');renderGroupEditor();},
  rgSearchMembers(value){if(!groupEditor)return;collectGroup();groupEditor.query=value;UI.resetPage('resource-group-picker');renderGroupEditor();const input=document.getElementById('rg-picker-query');input?.focus();input?.setSelectionRange(value.length,value.length);},
  rgSelect(id,checked){if(!groupEditor||!groupContexts.get(groupEditor.kind)?.resources().some(row=>row.id===id&&row.status==='published'))return;collectGroup();checked?groupEditor.memberIds.add(id):groupEditor.memberIds.delete(id);renderGroupEditor();},
  rgSelectPage(checked){if(!groupEditor)return;collectGroup();groupEditor.pageRows.forEach(row=>checked?groupEditor.memberIds.add(row.id):groupEditor.memberIds.delete(row.id));renderGroupEditor();},
  rgSelectFiltered(){if(!groupEditor||groupEditor.onlySelected)return;collectGroup();groupEditor.matchingRows.forEach(row=>groupEditor.memberIds.add(row.id));renderGroupEditor();},
  rgOnlySelected(checked){if(!groupEditor)return;collectGroup();groupEditor.onlySelected=Boolean(checked);UI.resetPage('resource-group-picker');renderGroupEditor();},
  rgClearSelection(){if(!groupEditor)return;collectGroup();groupEditor.memberIds.clear();UI.resetPage('resource-group-picker');renderGroupEditor();},
  rgMemberPage(page){if(!groupEditor)return;collectGroup();UI.setPage('resource-group-picker',page,{rerender:false});renderGroupEditor();},
  rgRemoveUnavailable(){if(!groupEditor)return;collectGroup();const ids=new Set(groupContexts.get(groupEditor.kind).resources().filter(row=>row.status==='published').map(row=>row.id));groupEditor.memberIds=new Set([...groupEditor.memberIds].filter(id=>ids.has(id)));renderGroupEditor();},
  rgSave(){if(!groupEditor)return;collectGroup();try{Groups.saveResourceGroup({...groupEditor,memberIds:[...groupEditor.memberIds]},groupContexts.get(groupEditor.kind).resources());const kind=groupEditor.kind;tagFilterActions.tfDone('resource-group-picker');groupEditor=null;Object.assign(groupView(kind),{query:'',source:''});UI.resetPage('resource-groups-'+kind);UI.closeModal();groupContexts.get(kind).refresh();UI.toast('分组已保存');}catch(error){groupEditor.error=error.message;document.getElementById('rg-error').textContent=error.message;}},
  rgDetail: groupDetail,
  rgDetailFilter(key,value){if(!groupDetailView||!['query','source'].includes(key)||key==='source'&&!['','system','custom'].includes(value))return;groupDetailView[key]=value;groupDetailView.page=1;renderGroupDetail();if(key==='query'){const input=document.getElementById('rg-detail-query');input?.focus();input?.setSelectionRange(value.length,value.length);}},
  rgDetailPage(page){if(!groupDetailView)return;groupDetailView.page=page;renderGroupDetail();},
  rgDetailClose(){tagFilterActions.tfDone('resource-group-detail');groupDetailView=null;UI.closeDrawer();},
  rgDelete(kind, id) { const record = groupById(kind, id); if (!record || record.source === 'system') return UI.toast('系统分组不可删除'); pendingGroup = { kind, id }; UI.modal('删除分组', '<p>确认删除“' + e(record.name) + '”？分组中的' + kindLabel(kind) + '会保留。</p>', UI.btn('取消', { onclick: 'UI.closeModal()' }) + UI.btn('删除', { kind: 'danger', onclick: 'App.rgConfirmDelete()' })); },
  rgConfirmDelete() { if (!pendingGroup) return; try { const { kind, id } = pendingGroup; Groups.deleteResourceGroup(id); pendingGroup = null; UI.closeModal(); groupContexts.get(kind).refresh(); UI.toast('分组已删除'); } catch (error) { UI.toast(error.message); } },
};
export const actions = {
  ...resourceGroupActions,
  ...questionImportActions,
  ...tagFilterActions,
  qlSelect(id,checked) { if(!question(id))return; checked?selectedQuestions.add(id):selectedQuestions.delete(id); refresh(); },
  qlSelectPage(checked) { questionPageRows.forEach(row=>checked?selectedQuestions.add(row.id):selectedQuestions.delete(row.id));refresh(); },
  qlClearSelection() { selectedQuestions.clear();view.onlySelected=false;refresh(); },
  qlOnlySelected(value){view.onlySelected=Boolean(value);UI.resetPage('question-library');refresh();},
  qlSelectFiltered(){filteredQuestions(listLibraryQuestions()).forEach(row=>selectedQuestions.add(row.id));refresh();},
  qlTags(id) { const rows=id?[question(id)]:listLibraryQuestions().filter(row=>selectedQuestions.has(row.id));if(!rows.length)return UI.toast('请先选择题目');openResourceTagEditor('question',rows.map(row=>({id:row.id,title:row.title})),{onSave:refresh}); },
  qlCopy(id) { try { const row=question(id);if(!row)throw Error('题目不存在');const item=copy(row.bank.items[row.index]),usedIds=new Set(listLibraryQuestions().map(entry=>entry.questionId));const prefix='Q-'+Date.now().toString(36).toUpperCase();let suffix=1;item.id=prefix;while(usedIds.has(item.id))item.id=prefix+'-'+suffix++;const saved=Banks.saveModelBankDraft({name:generatedName(row.title, ' · 副本'),business:row.business,items:[item],questionLibraryEntry:true});const created=listLibraryQuestions().find(entry=>entry.bankId===saved.id);Tags.saveResourceTags('question',created.id,row.tagIds);resetQuestionView();UI.closeDrawer();refresh();UI.toast('已复制为独立草稿');}catch(error){UI.toast(error.message);} },
  qlBatch(action) { try {const rows=listLibraryQuestions().filter(row=>selectedQuestions.has(row.id));const eligible=rows.filter(row=>action==='publish'?row.editable:canDeleteQuestion(row));if(!eligible.length)return UI.toast(action==='publish'?'请选择自建草稿':'所选题目均不可删除');if(action==='delete')return confirmQuestionDeletion(eligible,{batch:true,skipped:rows.length-eligible.length});pendingBatch={action,ids:eligible.map(row=>row.id)};const ready=eligible.filter(row=>!questionTagError(row.tagIds)).length;UI.modal('批量发布题目','<p>待发布 '+eligible.length+' 道题目，其中 '+ready+' 道满足发布条件，跳过 '+(rows.length-eligible.length)+' 道非草稿题目。</p><p class="faint">每道题目都需至少一个业务类型和风险场景标签；发布后内容固定，标签仍可修改。</p>'+UI.table([{title:'题目',render:row=>e(row.title)},{title:'发布检查',render:row=>questionTagError(row.tagIds)?'<span class="ql-error">'+e(questionTagError(row.tagIds))+'</span>':UI.badge('满足发布条件','green')}],eligible),UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn('确认发布',{kind:'primary',disabled:!ready,onclick:'App.qlConfirmBatch()'}));}catch(error){UI.toast(error.message);} },
  qlConfirmBatch() {
    if(!pendingBatch)return;const current=pendingBatch;
    if(current.action==='delete'){
      try{const rows=current.ids.map(question);if(rows.some(row=>!row))throw Error('部分题目已不存在，请重新选择');const requests=deletionRequests(rows),impact=Banks.getModelQuestionDeletionImpact(requests);if(impact.signature!==current.signature)return confirmQuestionDeletion(rows,{batch:true,skipped:current.skipped,changed:true});Banks.deleteModelQuestions(requests);current.ids.forEach(id=>selectedQuestions.delete(id));pendingBatch=null;UI.closeModal();refresh();UI.toast('已删除 '+rows.length+' 道题目');}catch(error){UI.toast(error.message);}return;
    }
    pendingBatch=null;let succeeded=0;const failures=[];for(const id of current.ids){try{const row=question(id);if(!row)throw Error('题目已不存在');publishQuestion(row);selectedQuestions.delete(id);succeeded++;}catch(error){failures.push({name:question(id)?.title||id,error:error.message});}}UI.closeModal();view.status='';refresh();if(failures.length)UI.modal('批量处理结果','<p>成功 '+succeeded+' 道，未完成 '+failures.length+' 道。</p>'+UI.table([{title:'题目',render:r=>e(r.name)},{title:'原因',render:r=>e(r.error)}],failures),UI.btn('关闭',{onclick:'UI.closeModal()'}));else UI.toast('已发布 '+succeeded+' 道题目');
  },
  qlTab(tab) { if (!['all', 'groups'].includes(tab)) return; view.tab = tab; refresh(); },
  qlFilter(key, value) { if (!['query', 'source', 'scene', 'business', 'status'].includes(key)) return; if(['business','scene'].includes(key)){const dimension=key==='scene'?'risk':'business';view.tagSelection={...view.tagSelection,[dimension]:value?[value]:[]};}else view[key] = value; UI.resetPage('question-library'); refresh(); if (key === 'query') { const input = document.getElementById('ql-query'); input?.focus(); input?.setSelectionRange(value.length, value.length); } },
  qlDimensionFilter(dimension,value){if(!Tags.listTagDimensions().some(d=>d.id===dimension&&!d.system))return;view.tagSelection={...view.tagSelection,[dimension]:value?[value]:[]};UI.resetPage('question-library');refresh();},
  qlEdit: editQuestion,
  qlSave() { if (!questionEditor) return; try {
    const prompt = text('ql-prompt');
    if (!prompt) throw Error('请填写题目内容');
    const row = questionEditor.id ? question(questionEditor.id) : null;
    if (questionEditor.id && !row?.editable) throw Error('题目已变化，请重新打开草稿');
    const item = { ...(row ? copy(row.bank.items[row.index]) : {scene:'',scenes:[]}), prompt };
    if (row) replaceDraftItem(row, item);
    else Banks.saveModelBankDraft({ name: generatedName(prompt), business:'', items: [item], questionLibraryEntry: true });
    questionEditor = null; UI.closeDrawer(); resetQuestionView(); refresh(); UI.toast('题目草稿已保存');
  } catch (error) { document.getElementById('ql-error').textContent = error.message; } },
  qlPublish(id) { const row = question(id); if (!row?.editable) return UI.toast('仅自建草稿可发布'); const error=questionTagError(row.tagIds);if(error)return UI.toast(error);pendingQuestion = { id, action: 'publish' }; UI.modal('发布题目', '<p>确认发布这道题目？发布后题目内容只读，标签仍可修改。</p><p class="ql-full-prompt">' + e(row.title) + '</p>', UI.btn('取消', { onclick: 'UI.closeModal()' }) + UI.btn('发布', { kind: 'primary', onclick: 'App.qlConfirmQuestionAction()' })); },
  qlDelete(id) { try {const row = question(id); if (!row||!canDeleteQuestion(row)) return UI.toast(questionDeleteError(row));confirmQuestionDeletion([row]);}catch(error){UI.toast(error.message);} },
  qlConfirmQuestionAction() { if (!pendingQuestion) return; try { const row = question(pendingQuestion.id); if (!row) throw Error('题目已变化，请重新选择'); if (pendingQuestion.action === 'publish') { publishQuestion(row); view.status = ''; } else {const impact=Banks.getModelQuestionDeletionImpact(deletionRequests([row]));if(impact.signature!==pendingQuestion.signature)return confirmQuestionDeletion([row],{changed:true});deleteQuestion(row);selectedQuestions.delete(row.id);} pendingQuestion = null; UI.closeModal(); refresh(); } catch (error) { UI.toast(error.message); } },
  qlExportSelected() { const rows=listLibraryQuestions().filter(row=>selectedQuestions.has(row.id));if(!rows.length)return UI.toast('请先选择题目');UI.download('模型题目-'+rows.length+'道.json',exportQuestionRows(rows));UI.toast('已导出 '+rows.length+' 道题目'); },
  qlExport(id) { const row = question(id); if (row) UI.download(row.questionId + '.json', exportQuestionRows([row])); },
  qlImport: openImport,
  qlTemplate: questionImportActions.qiTemplate,
  qlImportChanged: questionImportActions.qiTextChanged,
  qlReadFile: questionImportActions.qiReadFile,
  qlPreviewImport: questionImportActions.qiParse,
  qlConfirmImport: questionImportActions.qiSave,
};
