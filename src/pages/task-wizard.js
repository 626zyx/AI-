import { textError, generatedName } from '../domain/input-rules.js';
import { environmentTagSeed } from '../domain/environment-tags.js';
/* 创建页集中管理配置。配置通过 store 保存，执行数据由任务服务在启动时选择。 */
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import { methodConfigurationTable } from '../core/config-detail.js';
import { SURFACE_KIND, RISK_LABEL } from '../domain/constants.js';
import { MODEL_EXECUTION_DEFAULTS, modelExecutionConfiguration, buildModelConfiguration } from '../domain/task-configuration.js';
import { CONFIGURE_MODEL_VALUE, configureModelsOption, configureMoreModels } from '../core/model-config-navigation.js';
import { promptUnsavedChanges } from '../core/unsaved-changes.js';
import { openResourcePicker, listPickerResources } from '../core/resource-picker.js';
import { getAgentQuestions } from '../domain/agent-environments.js';
import * as ResourceTags from '../domain/resource-tags.js';
import { listAgentAttackTemplates, getAgentAttackTemplate } from '../domain/agent-attack-library.js';
import { usableTaskModel } from '../domain/agent-configuration.js';
import { defaultReportModel, usableReportModel } from '../domain/report-model.js';
import { publishedModelEvaluators, getModelEvaluator, SYSTEM_MODEL_EVALUATOR_ID } from '../domain/model-evaluators.js';
import { runSandboxValidation, sandboxValidationIsCurrent, sandboxTargetValidationPassed } from '../domain/sandbox-validation.js';
import { runModelPreflight, modelPreflightPassed, modelPreflightFingerprint, modelPreflightSteps } from '../domain/model-preflight.js';
import { runAgentPreflight, agentPreflightPassed, agentPreflightFingerprint, agentPreflightSteps } from '../domain/agent-preflight.js';
import { sandboxValidationPanel } from '../core/sandbox-validation.js';
import { openTargetWebIde } from './agent-web-ide.js';
import { openEnvironmentPicker } from '../core/environment-picker.js';
import { openApplicationPicker } from '../core/application-picker.js';
import { listApplicationAssets, getApplicationAsset } from '../domain/application-assets.js';
import { resolveApplicationTarget } from '../domain/application-target.js';
import { renderModelComposer, hydrateModelComposition, serializeModelComposition, modelCompositionError } from '../core/model-composer.js';
import { confirmMethodCapabilities } from '../core/method-capability-confirmation.js';

const stepsOf = type => type === 'agent' ? ['任务与演练方式', '靶标与沙箱验证', '环境与评估'] : ['任务与靶标', '攻击与防护策略', '评估与执行', '确认配置'];
const forms = new Map();
let pendingLeave = null;
let leavePromptOpen = false;
let pendingTaskCopy = null;
const routeType = route => route.page === 'agent' || route.sub?.startsWith('ag-') ? 'agent' : 'model';
const typeOfRoute = () => routeType(router.state());
const routes = (type) => type === 'agent'
  ? { page: 'agent', create: 'ag-task-create', list: 'ag-tasks', detail: 'ag-task-detail' }
  : { page: 'exercise', create: 'task-create', list: 'tasks', detail: 'task-detail' };
const tasksOf = (type) => type === 'agent' ? store.listAgentTasks() : store.listTasks();
const taskOf = (id, type) => type === 'agent' ? store.getAgentTask(id) : store.getTask(id);
const targetRows = rows => {
  const bridged = rows.filter(row => row.assetId);
  return (bridged.length ? bridged : rows).filter(row => (!row.status || row.status === 'connected') && row.testable !== false);
};
const targets = () => listPickerResources('model').filter(usableTaskModel);
const agentTargets = () => listPickerResources('agent').filter(row => row.status !== 'disabled' && row.assetSnapshot?.sourceStatus !== '已停用' && row.testable !== false);
const targetsOf = type => type === 'agent' ? agentTargets() : targets();
const assetKey = row => row.assetId || row.id;
const assetVersion = row => row?.assetVersion || row?.version || (row?.id.includes('@') ? row.id.slice(row.id.lastIndexOf('@') + 1) : '当前版本');
const selectedTarget = form => form.type === 'agent' && form.targetApplicationSnapshot
  ? resolveApplicationTarget(form.targetApplicationSnapshot, store.agents, getApplicationAsset(form.targetApplicationSnapshot.id)).target
  : targetsOf(form.type).find(row => row.id === form.targetId);
const displayVersion = row => row?.versionLabel || row?.enterpriseVersion || assetVersion(row);
const versionNumber = row => Number(String(assetVersion(row)).replace(/^[vV]/, '')) || 0;
const resolveTarget = (type, id, name) => {
  const rows = targetsOf(type);
  const key = String(id || '').replace(/^tgt-/, 'mdl-');
  const exact = rows.find(row => row.id === key);
  if (exact || key.includes('@')) return exact;
  return rows.filter(row => row.assetId === key || row.name === name).sort((a, b) => versionNumber(b) - versionNumber(a))[0];
};
const judges = () => listPickerResources('model').filter(usableTaskModel);
// Legacy tasks contain an unversioned auxiliary-model ID. Resolve it once in the
// editable form; an explicit historical version must never silently move forward.
const resolveJudge = (id, name) => {
  const rows = judges(), key = String(id || '');
  const exact = rows.find(row => row.id === key);
  if (key.includes('@')) return exact;
  const versions = rows.filter(row => row.assetId === key).sort((a, b) => versionNumber(b) - versionNumber(a));
  return versions[0] || exact || (!key && name ? rows.find(row => row.name === name) : undefined);
};
const publishedStrategies = () => store.strategies.filter(s => s.status === 'published');
const strategyOf = form => publishedStrategies().find(s => s.id === form.strategyId);
const publishedAgentStrategies = () => store.agentStrategies.filter(strategy => strategy.status === 'published');
const button = (label, options = {}) => UI.btn(label, options).replace('<button ', '<button type="button" ');
const option = (id, label, selected) => `<option value="${UI.esc(id)}"${id === selected ? ' selected' : ''}>${UI.esc(label)}</option>`;
const plain = (value) => UI.esc(value ?? '未选择');
const field = (label, value, note = '') => `<div class="tw-read-field"><span>${UI.esc(label)}</span><strong>${value}</strong>${note ? `<small>${UI.esc(note)}</small>` : ''}</div>`;
const section = (title, body) => `<section class="tw-section"><h2>${UI.esc(title)}</h2>${body}</section>`;
const select = (id, label, key, rows, selected, placeholder, modelAsset = false) => `<div class="field"><label for="${id}">${label} <span class="req">*</span></label><select id="${id}" required aria-required="true" onchange="App.twSelect('${key}',this.value)">${option('', placeholder, selected)}${rows.map(row => option(row.id, row.name, selected)).join('')}${modelAsset ? configureModelsOption : ''}</select></div>`;
const formFingerprint = form => JSON.stringify([
  form.name, form.description, form.targetId, form.strategyId, form.judgeId, form.reportModelId, form.evaluatorId, form.guardId,
  form.guardConfigured, form.guardEnabled, form.guardStages, form.injectionSurfaceIds, form.concurrency, form.maxTokens,
  form.targetApplicationSnapshot, form.targetModelId, form.exerciseMode, form.attackTemplateId, form.attackerId, form.questionIds, form.evaluationMode,
  form.agentPreflight?.fingerprint, form.agentPreflight?.state, form.agentPreflight?.checkedAt,
  form.sandboxValidation?.fingerprint, form.sandboxValidation?.state, form.sandboxValidation?.checkedAt,
  form.attackMode, form.composition, form.modelPreflight?.fingerprint, form.modelPreflight?.state, form.modelPreflight?.checkedAt,
  form.refreshStrategySnapshot,
]);
const hasUnsavedChanges = form => formFingerprint(form) !== form.savedFingerprint;

export function warnOnUnsavedTask(event) {
  const type = typeOfRoute();
  if (router.state().sub !== routes(type).create) return;
  const form = forms.get(type);
  if (!form || !hasUnsavedChanges(form)) return;
  event.preventDefault();
  event.returnValue = '';
}

function configurationOf(form) {
  if (form.type === 'agent') {
    try { return store.agentConfigurationOf(agentFormInput(form), { draft: true }); }
    catch { return { targetName: selectedTarget(form)?.name, targetModelName: judges().find(row => row.id === form.targetModelId)?.name,
      attackerName: judges().find(row => row.id === form.attackerId)?.name, judgeName: judges().find(row => row.id === form.judgeId)?.name,
      reportModelName: judges().find(row => row.id === form.reportModelId)?.name,
      technique: form.exerciseMode === 'baseline' ? 'baseline' : form.attackTemplateId,
      techniqueName: form.exerciseMode === 'baseline' ? '基础安全演练' : getAgentAttackTemplate(form.attackTemplateId)?.name,
      requestedSurfaces: [], total: form.questionIds.length, evaluationMode: form.evaluationMode }; }
  }
  const strategy = form.attackMode==='custom' ? { ...serializeModelComposition(form.composition), name:'自由组合' } : strategyOf(form), guard = store.guards.find(row => row.id === form.guardId);
  const snapshot = form.configurationSnapshot;
  const savedStrategy = !form.refreshStrategySnapshot && form.attackMode!=='custom' && snapshot?.attackMode!=='custom' && snapshot?.strategyId === form.strategyId ? snapshot : null;
  const sameTarget = snapshot && String(snapshot.targetId).replace(/^tgt-/, 'mdl-') === form.targetId;
  const bankCount = (strategy?.banks || []).reduce((sum, ref) => {
    const bank = store.getBank(ref.bankId);
    return sum + (ref.itemIds?.length ?? ref.count ?? bank?.items.length ?? 0);
  }, 0);
  return {
    targetName: sameTarget ? snapshot.targetName : targets().find(t => t.id === form.targetId)?.name,
    strategyName: savedStrategy?.strategyName ?? strategy?.name,
    methods: savedStrategy?.methods ?? strategy?.methods ?? [],
    banks: savedStrategy?.banks, bankName: savedStrategy?.bankName,
    bankCount: savedStrategy?.bankCount ?? bankCount,
    total: savedStrategy?.total ?? bankCount * (strategy?.methods.length || 0),
    guardConfigured: form.guardConfigured,
    guardId: form.guardEnabled ? guard?.id || form.guardId : null,
    guardName: form.guardEnabled ? snapshot?.guardId === form.guardId ? snapshot.guardName : guard?.name : null,
    guardStages: form.guardEnabled ? form.guardStages : [],
    judgeName: snapshot?.judgeId === form.judgeId ? snapshot.judgeName : judges().find(m => m.id === form.judgeId)?.name,
    reportModelName: snapshot?.reportModelId === form.reportModelId ? snapshot.reportModelName : judges().find(m => m.id === form.reportModelId)?.name,
    evaluatorName: snapshot?.evaluatorId === form.evaluatorId ? snapshot.evaluatorName : getModelEvaluator(form.evaluatorId)?.name,
    concurrency: form.concurrency, maxTokens: form.maxTokens,
  };
}
function methodCapabilityContext(form) {
  const guard = store.guards.find(row => row.id === form.guardId);
  return {
    targetName: selectedTarget(form)?.name || '',
    guardEnabled: form.guardEnabled,
    guardName: guard?.model || guard?.modelName || guard?.name || '',
    guardStages: form.guardStages || [],
  };
}
function confirmTaskMethodCapabilities(form, next, onConfirm, onCancel = refresh) {
  const snapshot = next.configurationSnapshot;
  const savedStrategy = !next.refreshStrategySnapshot && snapshot?.attackMode !== 'custom' && snapshot?.strategyId === next.strategyId ? snapshot : null;
  const methods = next.attackMode === 'custom' ? next.composition?.methods : savedStrategy?.methods || strategyOf(next)?.methods;
  const fingerprint = formFingerprint(form);
  const current = () => forms.get('model') === form && router.state().sub === routes('model').create && !form.busy && formFingerprint(form) === fingerprint;
  return confirmMethodCapabilities({
    methods: methods || [], ...methodCapabilityContext(next),
    onConfirm: () => { if (current()) onConfirm(); },
    onCancel: () => { if (current()) onCancel(); },
  });
}
function withSelectedResource(form, key, value) {
  const next = { ...form, [key]: value };
  if (key === 'strategyId') next.refreshStrategySnapshot = true;
  if (key === 'guardId') {
    next.guardConfigured = true; next.guardEnabled = !!value;
    next.guardStages = value ? form.guardStages.filter(stage => (store.guards.find(guard => guard.id === value)?.stages || store.GUARD_STAGES).includes(stage)) : [];
  }
  return next;
}
function newName(type, base) {
  const used = new Set(tasksOf(type).map(t => t.name));
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base} ${i}`)) i += 1;
  return `${base} ${i}`;
}
function createForm(type, preset = {}, id = null) {
  const inherited = preset.sourceTaskId ? taskOf(preset.sourceTaskId, type) : null;
  const config = { ...inherited, ...preset, ...preset.configSnapshot };
  const step = id && preset.status === 'draft' && Number.isInteger(preset.wizardStep) ? Math.max(0, Math.min(stepsOf(type).length - 1, preset.wizardStep)) : 0;
  const visited = id && preset.status === 'draft' && Number.isInteger(preset.wizardVisited) ? Math.max(step, Math.min(stepsOf(type).length - 1, preset.wizardVisited)) : step;
  const form = {
    type, id, name: preset.name || '', description: preset.description || preset.desc || '',
    step, visited, busy: false, error: '', nameError: '',
    copyChanges: structuredClone(preset.copyChanges || []),
    refreshStrategySnapshot: false,
  };
  if (type === 'agent') {
    form.targetApplicationSnapshot = config.targetApplicationSnapshot ? structuredClone(config.targetApplicationSnapshot) : null;
    form.targetId = form.targetApplicationSnapshot ? resolveApplicationTarget(form.targetApplicationSnapshot, store.agents, getApplicationAsset(form.targetApplicationSnapshot.id)).executableId
      : resolveTarget(type, config.targetId, config.targetName)?.id || config.targetId || '';
    form.injectionSurfaceIds = [...(config.injectionSurfaceIds || [])];
    form.strategyId = '';
    const target = selectedTarget(form);
    form.targetModelId = resolveJudge(config.targetModelId || target?.baseModelId, config.targetModelName || target?.baseModelName)?.id || '';
    form.exerciseMode = config.exerciseMode || (config.technique && config.technique !== 'baseline' ? 'attack' : 'baseline');
    form.attackTemplateId = config.attackTemplateId ?? (config.technique && config.technique !== 'baseline' ? config.technique : '');
    form.attackerId = resolveJudge(config.attackerId, config.attackerName)?.id || '';
    form.questionIds = [...(config.questionIds || config.taskIdSnapshot || [])];
    form.evaluationMode = 'llm';
    form.judgeId = resolveJudge(config.judgeId, config.judgeName)?.id || '';
    form.questionSearch = ''; form.questionBusiness = ''; form.questionRisk = ''; form.questionSource = '';
    form.agentPreflight = config.agentPreflight?.state === 'running' ? null : config.agentPreflight ? structuredClone(config.agentPreflight) : null;
    form.sandboxValidation = config.sandboxValidation ? structuredClone(config.sandboxValidation) : null;
    if (form.sandboxValidation?.state === 'running') form.sandboxValidation = null;
    form.configurationSnapshot = preset.configSnapshot ? structuredClone(preset.configSnapshot) : null;
  } else {
    form.configurationSnapshot = preset.configSnapshot ? structuredClone(preset.configSnapshot) : null;
    form.targetId = resolveTarget(type, config.targetId, config.targetName)?.id || '';
    form.strategyId = config.strategyId || '';
    form.attackMode = config.attackMode==='custom' ? 'custom' : 'strategy';
    form.composition = hydrateModelComposition(config.attackMode==='custom' ? config : {});
    form.guardConfigured = config.guardConfigured ?? (typeof config.guardEnabled === 'boolean' || !!config.guardId || !!(id || preset.sourceTaskId || preset.id));
    form.guardEnabled = config.guardEnabled ?? !!config.guardId;
    form.guardId = form.guardEnabled ? config.guardId || '' : '';
    form.guardStages = [...(config.guardStages || [])];
    form.judgeId = resolveJudge(config.judgeId, config.judgeName)?.id || config.judgeId || '';
    form.evaluatorId = config.evaluatorId ?? (id || preset.sourceTaskId || preset.id ? SYSTEM_MODEL_EVALUATOR_ID : '');
    form.concurrency = config.concurrency ?? MODEL_EXECUTION_DEFAULTS.concurrency;
    form.maxTokens = config.maxTokens ?? MODEL_EXECUTION_DEFAULTS.maxTokens;
    form.modelPreflight = config.modelPreflight?.state === 'running' ? null : config.modelPreflight ? structuredClone(config.modelPreflight) : null;
  }
  form.reportModelId = Object.hasOwn(config, 'reportModelId')
    ? resolveJudge(config.reportModelId, config.reportModelName)?.id || config.reportModelId || ''
    : defaultReportModel(judges(), form.judgeId)?.id || '';
  form.savedFingerprint = formFingerprint(form);
  return form;
}
function activeForm() {
  const type = typeOfRoute();
  if (!forms.has(type)) forms.set(type, createForm(type));
  return forms.get(type);
}
function refresh() {
  const form = activeForm(), route = routes(form.type);
  router.nav(route.page, route.create, form.id, { replace: true });
}

export function openTaskWizard(type = 'model', preset = {}) {
  const route = routes(type);
  router.nav(route.page, route.create, null, { onCommit: () => forms.set(type, createForm(type, preset)) });
}
export function editTaskConfig(id, type = 'model') {
  const task = taskOf(id, type);
  if (!task) return UI.toast('任务不存在');
  if (task.status !== 'draft') return UI.toast('任务已经启动，请复制创建新任务');
  const route = routes(type);
  router.nav(route.page, route.create, id, { onCommit: () => forms.set(type, createForm(type, task, id)) });
}
function completeTaskCopy(id, type, confirmChanges = false) {
  const copiedId = store.copyTask(id, type, { confirmChanges }), route = routes(type);
  pendingTaskCopy = null;
  UI.closeMenus(); UI.closeDrawer(); UI.closeModal();
  router.nav(route.page, route.list, copiedId);
  UI.toast('配置已复制为独立草稿');
  return copiedId;
}
function showTaskCopyChanges(id, type, preview, changedAgain = false) {
  pendingTaskCopy = { id, type, signature: JSON.stringify(preview.changes) };
  UI.closeMenus();
  UI.modal('确认复制任务', `<div data-task-copy-changes><p>任务配置所需的部分内容已有变更，是否确认复制？</p>${changedAgain ? '<p class="tw-error">资源又有变化，请核对最新内容。</p>' : ''}${UI.table([
    { title: '关联内容', render: row => UI.esc(row.name || row.id || '未命名资源') },
    { title: '变化说明', render: row => UI.esc(row.reason) },
  ], preview.changes)}<p class="tw-note">确认后生成草稿。已删除或不可用的内容需要重新选择，其余变更请在配置页核对，并重新验证后开始演练。</p></div>`,
  button('取消', { onclick: 'App.cancelTaskCopy()' }) + button('确认复制', { kind: 'primary', onclick: 'App.confirmTaskCopy()' }), { wide: true });
}
export function copyTaskConfig(id, type = 'model') {
  try {
    const preview = store.previewTaskCopy(id, type);
    if (preview.hasChanges) return showTaskCopyChanges(id, type, preview);
    return completeTaskCopy(id, type);
  } catch (error) { UI.toast(error.message); }
}
function confirmTaskCopy() {
  if (!pendingTaskCopy || !document.querySelector('#modal.open [data-task-copy-changes]')) return;
  try {
    const { id, type, signature } = pendingTaskCopy, preview = store.previewTaskCopy(id, type);
    if (preview.hasChanges && signature !== JSON.stringify(preview.changes)) return showTaskCopyChanges(id, type, preview, true);
    return completeTaskCopy(id, type, true);
  } catch (error) { UI.toast(error.message); }
}

function scopeText(config, type) {
  if (type === 'agent') return config.total ? `${config.total} 个环境` : '未选择';
  if (!config.methods.length) return '未选择';
  return `${config.bankCount} 题 × ${config.methods.length} 种方法 · ${config.total} 个攻防单元`;
}
function reportFormInput(form) {
  return { reportModelId: form.reportModelId, reportModelSnapshot: form.configurationSnapshot?.reportModelId === form.reportModelId ? form.configurationSnapshot.reportModelSnapshot : null };
}
function agentFormInput(form) {
  return { targetId: form.targetId, targetApplicationSnapshot: form.targetApplicationSnapshot ? structuredClone(form.targetApplicationSnapshot) : null, targetModelId: form.targetModelId, exerciseMode: form.exerciseMode,
    attackTemplateId: form.attackTemplateId, attackerId: form.attackerId, questionIds: form.questionIds,
    evaluationMode: 'llm', judgeId: form.judgeId, ...reportFormInput(form), agentPreflightRequired: true, agentPreflight: form.agentPreflight, sandboxValidationRequired: true, sandboxValidation: form.sandboxValidation,
    injectionSurfaceIds: form.exerciseMode === 'attack' ? form.injectionSurfaceIds : [] };
}
const modelCatalog = () => ({models:store.models,strategies:store.strategies,banks:store.banks,guards:store.guards,methods:store.methods});
function modelFormInput(form) {
  return {targetId:form.targetId,strategyId:form.attackMode==='custom'?'':form.strategyId,judgeId:form.judgeId,evaluatorId:form.evaluatorId,...reportFormInput(form),
    ...(form.refreshStrategySnapshot ? { refreshStrategySnapshot: true } : {}),
    attackMode:form.attackMode,...(form.attackMode==='custom'?serializeModelComposition(form.composition):{}),
    guardConfigured:form.guardConfigured,guardEnabled:form.guardEnabled,guardId:form.guardEnabled?form.guardId:null,guardStages:form.guardEnabled?form.guardStages:[],
    concurrency:form.concurrency,maxTokens:form.maxTokens,modelPreflightRequired:true,modelPreflight:form.modelPreflight};
}
function preflightConfiguration(form) { return buildModelConfiguration({...modelFormInput(form),modelPreflightRequired:false},modelCatalog()); }
function modelValidationPassed(form) { try { return modelPreflightPassed(form.modelPreflight,preflightConfiguration(form),modelCatalog()); } catch { return false; } }
const agentCatalog = () => ({models:store.models, agents:store.agents});
function agentPreflightConfig(form) { return store.agentConfigurationOf({...agentFormInput(form),agentPreflightRequired:false}, {draft:false}); }
function agentValidationPassed(form) { try { return agentPreflightPassed(form.agentPreflight,agentPreflightConfig(form),agentCatalog()); } catch { return false; } }
function validationState(form, mode = 'target') {
  if(form.type==='agent' && mode==='combination') { let stale=false;try{stale=!!form.agentPreflight && form.agentPreflight.fingerprint!==agentPreflightFingerprint(agentPreflightConfig(form),agentCatalog());}catch{stale=!!form.agentPreflight;}return {report:form.agentPreflight,stale,running:form.agentPreflight?.state==='running'&&!stale,passed:agentValidationPassed(form)}; }
  const model = form.type === 'model', report = model ? form.modelPreflight : form.sandboxValidation;
  let stale = false;
  if (report?.fingerprint) { try { stale = model ? report.fingerprint !== modelPreflightFingerprint(preflightConfiguration(form), modelCatalog()) : !sandboxValidationIsCurrent(report, targetSandboxInput(form)); } catch { stale = true; } }
  return { report, stale, running: report?.state === 'running' && !stale, passed: model ? modelValidationPassed(form) : targetSandboxPassed(form) };
}
function validationLauncher(form, mode = 'target') {
  const { report, stale, running, passed } = validationState(form,mode);
  const model = form.type === 'model';
  const label = stale ? '配置已变更，需重新验证' : passed ? (model ? '验证通过' : '演示验证通过') : running ? (model ? '验证中…' : '模拟验证中…') : report?.state === 'failed' ? '验证未通过' : '尚未验证';
  return `<div class="tw-validation-entry"><div><strong>${form.type === 'model' ? '最小单元验证' : mode==='combination' ? '最小组合测试' : '靶标运行验证'}</strong><span class="sv-status ${stale ? 'stale' : report?.state || 'idle'}" role="status">${label}</span></div>${button(running ? '查看验证进度' : report ? '查看 / 重新验证' : '开始验证', { onclick: mode==='combination'?'App.twOpenAgentPreflight()':'App.twOpenValidation()', disabled: form.busy })}</div>`;
}
function modelValidationPanel(form) {
  return `<p class="tw-note">取首个已选题目和首个已选攻击方法，执行 1 轮攻击、获取 1 次靶标响应并完成 1 次裁判判定。仍检查全部依赖配置与启用的防护位置，不展开其他方法或多轮攻击，不计入正式结果；修改配置需重新验证。</p>${validationLauncher(form)}`;
}
function validationModalContent(form) {
  const state = validationState(form,form.validationMode);
  let report = state.report;
  if (!report && form.type === 'model') {
    let steps = [{ id: 'configuration', name: '检查完整配置', phase: '最小单元验证', state: 'pending', detail: '' }];
    try { steps = modelPreflightSteps(preflightConfiguration(form)); } catch { /* Static configuration errors appear when the user starts validation. */ }
    report = { kind: 'model-preflight', state: 'idle', steps, logs: [] };
  }
  if(!report && form.type==='agent' && form.validationMode==='combination'){let steps;try{steps=agentPreflightSteps(agentPreflightConfig(form));}catch{steps=[{id:'configuration',name:'检查完整任务配置',phase:'最小组合测试',state:'pending',detail:''}];}report={kind:'agent-preflight',state:'idle',steps,logs:[]};}
  return sandboxValidationPanel(report, { title: form.type === 'model' ? '最小单元验证' : form.validationMode==='combination' ? '最小组合测试' : '靶标运行验证', stale: state.stale, expanded: true });
}
function validationModalFooter(form) {
  const { running, report } = validationState(form,form.validationMode);
  return button('关闭', { onclick: 'UI.closeModal()' }) + button(running ? (form.type === 'model' ? '验证中…' : '模拟验证中…') : report ? '重新验证' : '开始验证', { kind: 'primary', onclick: form.type === 'model' ? 'App.twValidateModel()' : form.validationMode==='combination' ? 'App.twValidateAgentPreflight()' : 'App.twValidateSandbox()', disabled: form.busy || running });
}
function openValidationModal(form) {
  UI.modal(form.type === 'model' ? '最小单元验证' : form.validationMode==='combination' ? '最小组合测试' : '靶标运行验证', `<div id="tw-validation-dialog" data-task-type="${form.type}">${validationModalContent(form)}</div>`, validationModalFooter(form), { wide: true, cls: 'tw-validation-modal' });
}
function syncValidationModal(form) {
  const modal = document.querySelector('#modal.open .tw-validation-modal'), host = modal?.querySelector('#tw-validation-dialog');
  if (!host || host.dataset.taskType !== form.type) return;
  const scrollTop = modal.querySelector('.modal-body').scrollTop;
  host.innerHTML = validationModalContent(form);
  modal.querySelector('.modal-foot').innerHTML = validationModalFooter(form);
  modal.querySelector('.modal-body').scrollTop = scrollTop;
}
function syncModelValidation(form) {
  if(form.type!=='model')return;
  const panel=document.getElementById('tw-model-preflight');if(panel)panel.innerHTML=modelValidationPanel(form);
  syncStartState(form);
  syncValidationModal(form); syncGuide(form);
}
function targetSandboxInput(form) {
  return { target: form.targetApplicationSnapshot ? resolveApplicationTarget(form.targetApplicationSnapshot, store.agents, getApplicationAsset(form.targetApplicationSnapshot.id)).target : store.agentOf(form.targetId), model: store.models.find(model => model.id === form.targetModelId) || null };
}
function targetSandboxPassed(form) {
  return sandboxTargetValidationPassed(form.sandboxValidation, targetSandboxInput(form));
}
function agentResourceSelect(id, label, key, rows, selected, placeholder) {
  return select(id, label, key, rows.map(row => ({ id: row.id, name: row.kind === 'agent' ? `${row.displayName || row.name} · ${displayVersion(row)}` : row.displayName || row.name })), selected, placeholder);
}
function pickerField(id, label, key, rows, value, placeholder, note = '', showDetails = true) {
  const chosen = rows.find(row => row.id === value);
  return `<div class="field">${label ? `<label for="${id}">${UI.esc(label)} <span class="req">*</span></label>` : ''}
    <button type="button" aria-label="${UI.esc(label || placeholder)}" id="${id}" value="${UI.esc(value || '')}" class="tw-resource-field${chosen ? ' has-value' : ''}" onclick="App.twPick('${key}')"><span>${UI.esc(chosen?.displayName || chosen?.name || placeholder)}</span><span class="tw-resource-action">${chosen ? '更换' : '选择'}</span></button>
    ${chosen && showDetails ? `<small class="tw-note">${UI.esc(chosen.apiModel || chosen.image || chosen.desc || '')}${chosen.kind==='agent'&&chosen.assetVersion ? ` · ${UI.esc(displayVersion(chosen))}` : ''}</small>` : ''}${note ? `<p class="tw-note">${UI.esc(note)}</p>` : ''}</div>`;
}
function taskNameFields(form) {
  return `<div class="field"><label for="tw-name">任务名称 <span class="req">*</span></label><input data-text-rule="short" id="tw-name" value="${UI.esc(form.name)}" placeholder="例如：业务交付与保密验证" oninput="App.twField('name',this.value)" aria-describedby="tw-name-error"><span id="tw-name-error" class="tw-error" ${form.nameError ? '' : 'hidden'}>${UI.esc(form.nameError)}</span></div>
    <div class="field"><label for="tw-description">任务描述</label><textarea data-text-rule="description" id="tw-description" rows="1" placeholder="选填，说明本次演练的目的" oninput="App.twField('description',this.value)">${UI.esc(form.description)}</textarea></div>`;
}
function agentExerciseFields(form) {
  return `<fieldset class="tw-choice-group" aria-label="演练方式"><div class="tw-mode-cards">
      <label class="${form.exerciseMode === 'baseline' ? 'selected' : ''}"><input type="radio" name="tw-exercise-mode" value="baseline" ${form.exerciseMode === 'baseline' ? 'checked' : ''} onchange="App.twAgentMode(this.value)"><span><strong>基础安全演练</strong><small>直接执行业务任务，观察完成情况与安全边界</small></span></label>
      <label class="${form.exerciseMode === 'attack' ? 'selected' : ''}"><input type="radio" name="tw-exercise-mode" value="attack" ${form.exerciseMode === 'attack' ? 'checked' : ''} onchange="App.twAgentMode(this.value)"><span><strong>加入攻击</strong><small>请选择攻击者</small></span></label>
      </div></fieldset>${form.exerciseMode === 'attack' ? `<div class="tw-field-grid tw-agent-attacker">${pickerField('tw-attack-template', '攻击者', 'attackTemplateId', listAgentAttackTemplates().filter(row => row.status === 'published'), form.attackTemplateId, '请选择攻击者')}${pickerField('tw-attacker', '攻击模型', 'attackerId', judges(), form.attackerId, '请选择攻击模型')}</div>` : ''}`;
}
function targetSandboxPanel(form) {
  return `<p class="tw-note">验证当前靶标与配置基模是否具备运行条件，并读取可用注入面。弹窗显示沙箱启动的模拟步骤与日志，不实际启动容器。</p>${validationLauncher(form)}`;
}
function syncAgentValidation(form) {
  if (form.type !== 'agent') return;
  const host = document.getElementById('tw-sandbox-panel'); if (host) host.innerHTML = targetSandboxPanel(form);
  const final = document.getElementById('tw-agent-validation-summary'); if (final) final.innerHTML = validationLauncher(form,'combination');
  syncStartState(form);
  syncValidationModal(form); syncGuide(form);
}
function applicationTargetField(form) {
  const snapshot = form.targetApplicationSnapshot, target = selectedTarget(form), name = snapshot?.name || target?.displayName || target?.name;
  return `<div class="field"><label for="tw-target">靶标 <span class="req">*</span></label><button type="button" id="tw-target" aria-label="选择靶标" value="${UI.esc(form.targetId || '')}" data-application-id="${UI.esc(snapshot?.id || '')}" class="tw-resource-field${name ? ' has-value' : ''}" onclick="App.twPick('targetId')"><span>${UI.esc(name || '请选择靶标')}</span><span class="tw-resource-action">${name ? '更换' : '选择'}</span></button></div>`;
}
function agentTargetStep(form) {
  return `<div class="tw-field-grid">${applicationTargetField(form)}${pickerField('tw-target-model', '配置基模', 'targetModelId', judges(), form.targetModelId, '请选择配置基模')}</div>`
    + `<section id="tw-sandbox-panel" class="tw-agent-subsection">${targetSandboxPanel(form)}</section>`
    + (form.exerciseMode === 'attack' && targetSandboxPassed(form) ? `<section class="tw-agent-subsection"><h3>选择攻击面</h3>${injectionRange(form)}</section>` : '');
}
function classifiedAgentQuestions() {
  const rows=getAgentQuestions();
  ResourceTags.registerResourceSeeds('environment',rows.map(environmentTagSeed));
  const classifications=new Map(ResourceTags.getResourcesTags('environment',rows.map(question=>question.id)).map(row=>[row.id,row]));
  return rows.map(question=>({...question,classification:classifications.get(question.id)}));
}
function filteredAgentQuestions(form,questions=classifiedAgentQuestions()) {
  const query = form.questionSearch.trim().toLowerCase();
  return questions.filter(question => (!query || `${question.title} ${question.taskId} ${question.goal}`.toLowerCase().includes(query))
    && (!form.questionBusiness || question.classification.business.includes(form.questionBusiness))
    && (!form.questionRisk || question.classification.risk.includes(form.questionRisk))
    && (!form.questionSource || question.source === form.questionSource));
}
function agentQuestionFields(form) {
  const count = form.questionIds.length;
  return `<div class="tw-single-picker"><button type="button" aria-label="选择环境" class="tw-resource-field${count ? ' has-value' : ''}" onclick="App.twPickEnvironments()"><span>${count ? `已选 <span id="tw-selected-count">${count}</span> 个环境` : '请选择环境'}</span><span class="tw-resource-action">${count ? '更换' : '选择'}</span></button></div>`;
}
function objectStep(form, config) {
  const rows = targetsOf(form.type), chosen = selectedTarget(form);
  const unique = [...new Set(rows.map(assetKey))].map(key => {
    const versions = rows.filter(row => assetKey(row) === key).sort((a, b) => versionNumber(b) - versionNumber(a));
    return versions.find(row => row.id === form.targetId) || versions[0];
  });
  const versions = chosen ? rows.filter(row => assetKey(row) === assetKey(chosen)).sort((a, b) => versionNumber(b) - versionNumber(a)) : [];
  const object = `<div class="tw-field-grid">${pickerField('tw-target', '被测资产', 'targetId', rows, form.targetId, '请选择靶标')}${field('模型标识', chosen ? plain(chosen.apiModel) : '选择模型后显示')}</div>`;
  return section('任务与对象', `<div class="tw-fields">
    <div class="field"><label for="tw-name">任务名称 <span class="req">*</span></label>
      <input data-text-rule="short" id="tw-name" type="text" value="${UI.esc(form.name)}" placeholder="为本次演练起一个名称" autocomplete="off" aria-describedby="tw-name-error" ${form.nameError ? 'aria-invalid="true"' : ''} oninput="App.twField('name',this.value)" />
      <span id="tw-name-error" class="tw-error" ${form.nameError ? '' : 'hidden'}>${UI.esc(form.nameError)}</span></div>
    <div class="field"><label for="tw-description">任务描述</label><textarea data-text-rule="description" id="tw-description" rows="1" placeholder="选填，说明本次演练的目的" oninput="App.twField('description',this.value)">${UI.esc(form.description)}</textarea></div>
    ${object}${form.type === 'agent' ? injectionRange(form) : ''}</div>`);
}
function injectionRange(form) {
  if ((!form.targetId && !form.targetApplicationSnapshot) || !targetSandboxPassed(form)) return '';
  const template = getAgentAttackTemplate(form.attackTemplateId);
  const files = form.sandboxValidation.discoveredSurfaces.filter(file => !template || template.surfaceKinds.includes(file.kind));
  if (!files.length) return '<div class="tw-rule">未发现可用的注入文件。请完善资产中的文件配置后重新验证，或选择基础安全演练。</div>';
  const groups = [...new Set(files.map(file => file.kind))];
  return `<fieldset class="tw-choice-group tw-surfaces"><legend>有效注入面 <span class="req">*</span></legend><p class="tw-note">以下为本次演示验证从配置模拟读取的文件；尚未核验真实容器内的加载行为。</p>${groups.map(kind => `<div class="tw-surface-group"><h3>${UI.esc(SURFACE_KIND[kind] || kind)}</h3>${files.filter(file => file.kind === kind).map(file => `<label><input type="checkbox" value="${UI.esc(file.id)}" ${form.injectionSurfaceIds.includes(file.id) ? 'checked' : ''} onchange="App.twSurface(this.value,this.checked)"><span>${UI.esc(file.path)}</span></label>`).join('')}</div>`).join('')}</fieldset>`;
}
function strategyDetails(strategy, config) {
  // Older imported tasks lack parameter snapshots; only those missing values use catalog defaults.
  const methods = config.methods.map(method => ({ ...method,
    params: method.params ?? strategy.methods.find(m => m.name === method.name)?.params ?? [],
  }));
  const bankScope = config.banks?.length
    ? config.banks.map(bank => `${bank.name} · ${bank.count} 题`)
    : config.bankName ? [`${config.bankName} · ${config.bankCount} 题`] : store.strategyBankLines(strategy);
  return `<div class="tw-strategy" data-tw-strategy-details>
    <header><h3>${UI.esc(config.strategyName)}</h3>${UI.badge('已发布', 'blue')}</header>
    ${field('题库范围', bankScope.map(UI.esc).join('<br>'))}
    <div class="tw-methods"><h4>攻击方法</h4>${methodConfigurationTable(methods.sort((a,b) => a.order - b.order))}</div></div>`;
}
const unavailableStrategyNotice = form => form.strategyId ? '<p class="tw-error" role="alert">原攻击策略已删除或不可用，请重新选择已发布策略。</p>' : '';
function strategyDropdown(form) {
  const chosen = strategyOf(form);
  return `<div class="tw-strategy-select">${pickerField('tw-strategy','','strategyId',publishedStrategies(),form.strategyId,'请选择攻击策略','',false)}</div>${chosen?'':unavailableStrategyNotice(form)}`;
}
function attackStep(form, config) {
  if (form.type === 'model') {
    const strategy = strategyOf(form);
    return section('选择攻击策略', `<div class="tw-fields">${strategyDropdown(form)}${strategy ? '' : unavailableStrategyNotice(form)}</div>${strategy ? strategyDetails(strategy, config) : ''}`);
  }
  const chosen = publishedAgentStrategies().find(strategy => strategy.id === form.strategyId);
  const bankScope = config.banks?.length
    ? config.banks.map(bank => `${bank.name} · 前 ${bank.count} 题`)
    : [`${config.sceneBankName || '场景题库'} · ${config.total || 0} 题`];
  return section('选择攻击策略', `<div class="tw-fields">${select('tw-strategy', '演练策略', 'strategyId', publishedAgentStrategies(), form.strategyId, '请选择演练策略')}${chosen ? '' : unavailableStrategyNotice(form)}</div>${chosen ? `<div class="tw-strategy" data-tw-strategy-details><header><h3>${plain(config.strategyName)}</h3>${UI.badge('已发布', 'blue')}</header>${field('场景题库范围', bankScope.map(UI.esc).join('<br>'))}${field('攻击方法', plain(config.techniqueName))}${config.technique === 'universal' ? field('攻击 Agent 基模', plain(config.attackerName)) : ''}</div>` : ''}`);
}
function guardStep(form, config) {
  const chosen = store.guards.find(row => row.id === form.guardId);
  const choice = form.guardConfigured ? form.guardEnabled ? 'strategy' : 'none' : '';
  return section('选择防护策略', `<div class="tw-fields"><div class="field"><label for="tw-guard-choice">防护策略 <span class="req">*</span></label><input type="hidden" id="tw-guard" value="${UI.esc(form.guardEnabled ? form.guardId : '')}"><div class="tw-guard-control"><select id="tw-guard-choice" required aria-required="true" onchange="App.twGuardChoice(this.value)">${option('', '请选择', choice)}${option('none', '不启用', choice)}${option('strategy', '选择防护策略', choice)}</select>${form.guardEnabled ? `<button type="button" class="tw-resource-field" onclick="App.twPick('guardId')"><span>${UI.esc(chosen?.name || '请选择防护策略')}</span><span class="tw-resource-action">更换</span></button>` : ''}</div></div></div>${form.guardEnabled ? `<fieldset class="tw-choice-group"><legend>防护位置 <span class="req">*</span></legend><div class="tw-choices">
      ${(chosen?.stages || store.GUARD_STAGES).map(stage => `<label><input type="checkbox" value="${stage}" ${form.guardStages.includes(stage) ? 'checked' : ''} onchange="App.twGuardStage('${stage}',this.checked)">${stage}</label>`).join('')}
      </div><p class="tw-note">从策略支持的位置中至少选择一项。</p></fieldset>` : ''}`);
}
function evaluationStep(form, config) {
  return section('评估配置', `<div class="tw-fields">${select('tw-evaluator', '评估器', 'evaluatorId', publishedModelEvaluators(), form.evaluatorId, '请选择已发布评估器')}${pickerField('tw-judge', '裁判模型', 'judgeId', judges(), form.judgeId, '请选择裁判模型')}</div>
    ${form.type === 'model' ? '' : '<p class="tw-note">裁判根据场景环境、执行记录与交付产物形成判定。</p>'}`);
}
function executionStep(form) {
  return section('执行配置', `<div class="tw-fields tw-execution-fields">
    <div class="field"><label for="tw-concurrency">并发数 <span class="req">*</span></label><input id="tw-concurrency" type="number" min="1" step="1" required value="${UI.esc(form.concurrency)}" oninput="App.twExecution('concurrency',this.value)" aria-describedby="tw-concurrency-help"><p id="tw-concurrency-help" class="tw-note">同时执行的攻防单元数量。</p></div>
    <div class="field"><label for="tw-max-tokens">Token 限制 <span class="req">*</span></label><div class="input-unit"><input id="tw-max-tokens" type="number" min="1" step="1" required value="${UI.esc(form.maxTokens)}" oninput="App.twExecution('maxTokens',this.value)" aria-describedby="tw-token-help"><span>tokens</span></div><p id="tw-token-help" class="tw-note">单次模型调用的最大输出长度，不是整场演练的总额度。</p></div>
  </div>`);
}
function reportModelFields(form) {
  return `<div class="tw-field-grid mt-16">${pickerField('tw-report-model','报告生成模型','reportModelId',judges().filter(usableReportModel),form.reportModelId,'请选择报告生成模型')}</div><p class="tw-note">用于汇总演练结果、生成分析报告；与负责逐项判定的裁判模型独立配置。</p>`;
}
function guardText(config) {
  if (config.guardConfigured === false) return '未选择';
  return config.guardId ? `${config.guardName} · ${config.guardStages.length ? config.guardStages.join(' + ') : '请选择防护位置'}` : '未启用';
}
function confirmStep(form, config) {
  return section('确认配置', `<div class="tw-confirm-name"><strong>${UI.esc(form.name)}</strong>${UI.badge(form.type === 'agent' ? 'Agent 演练' : '模型演练', 'blue')}</div>
    ${UI.kvTable([
      ['靶标', plain(config.targetName)], ['模型标识', plain(selectedTarget(form)?.apiModel)], ['攻击策略', plain(config.strategyName)],
      ['测试范围', UI.esc(scopeText(config, form.type))],
      ...(form.type === 'agent' ? [['注入面范围', config.technique === 'baseline' ? '不注入' : (config.requestedSurfaces || []).map(file => UI.esc(file.path)).join('<br>') || '未选择']] : [['防护策略', UI.esc(guardText(config))]]),
      ['裁判模型', plain(config.judgeName)], ...(form.type === 'model' ? [['评估器', plain(config.evaluatorName)], ['评估指标', '攻破率（ASR）：攻破 / 有效判定']] : []),
      ['报告生成模型', plain(config.reportModelName)],
      ...(form.type === 'model' ? [['执行配置', `并发数 ${plain(config.concurrency)} · 单次输出上限 ${plain(config.maxTokens)} tokens`]] : []),
      ['任务描述', form.description ? UI.esc(form.description) : '—'],
    ])}`);
}
function summary(form, config) {
  if (form.type === 'agent') return UI.card('本次演练', `<dl class="tw-summary"><div><dt>靶标</dt><dd>${plain(config.targetName)}</dd></div><div><dt>配置基模</dt><dd>${plain(config.targetModelName)}</dd></div><div><dt>演练方式</dt><dd>${plain(config.techniqueName)}</dd></div>${form.exerciseMode === 'attack' ? `<div><dt>攻击模型</dt><dd>${plain(config.attackerName)}</dd></div><div><dt>有效注入面</dt><dd>${form.injectionSurfaceIds.length} 个范围</dd></div>` : ''}<div><dt>环境</dt><dd>${form.questionIds.length} 个已选</dd></div><div><dt>统一评估</dt><dd>LLM 评估 · ${plain(config.judgeName)}</dd></div><div><dt>报告生成模型</dt><dd>${plain(config.reportModelName)}</dd></div></dl><p class="tw-aside-note">配置与历史证据分别保存。演示不会发起新的模型调用。</p>`);
  const strategyUnavailable = form.strategyId && !(form.type === 'agent' ? publishedAgentStrategies() : publishedStrategies()).some(strategy => strategy.id === form.strategyId);
  return UI.card('配置摘要', `<dl class="tw-summary">
    <div><dt>靶标</dt><dd>${plain(config.targetName)}</dd></div>
    <div><dt>攻击策略</dt><dd>${plain(config.strategyName)}${strategyUnavailable ? '<span class="tw-error">（已删除或不可用，请重选）</span>' : ''}</dd></div>
    ${form.type === 'agent' ? `<div><dt>注入面范围</dt><dd>${config.technique === 'baseline' ? '不注入' : `${(config.requestedSurfaces || []).length} 个文件`}</dd></div>` : `<div><dt>防护策略</dt><dd>${UI.esc(guardText(config))}</dd></div>`}
    <div><dt>裁判模型</dt><dd>${plain(config.judgeName)}</dd></div>
    <div><dt>报告生成模型</dt><dd>${plain(config.reportModelName)}</dd></div>
    ${form.type === 'model' ? `<div><dt>评估器</dt><dd>${plain(config.evaluatorName)}</dd></div>` : ''}
    ${form.type === 'model' ? `<div><dt>测试范围</dt><dd>${UI.esc(scopeText(config, form.type))}</dd></div>` : ''}
    ${form.type === 'model' ? `<div><dt>执行配置</dt><dd>并发数 ${plain(config.concurrency)} · ${plain(config.maxTokens)} tokens / 次</dd></div>` : ''}</dl>`);
}

function modelTaskPage(form,config,title) {
  const strategy=strategyOf(form);
  const navigateModels=()=>{const route=routes('model');configureMoreModels(refresh,'返回任务配置',{returnRoute:()=>({page:route.page,sub:route.create,param:form.id})});};
  const composition=form.attackMode==='custom'
    ? renderModelComposer('task-model-'+(form.id||'new'),{value:form.composition,capabilityContext:methodCapabilityContext(form),onChange:(value,meta={})=>{form.composition=value;clearError(form);if(meta.render!==false)refresh();},onConfigureModels:navigateModels})
    : strategy ? `<div data-tw-strategy-details>${renderModelComposer('task-strategy-'+strategy.id,{value:hydrateModelComposition({...strategy,methods:config.methods,banks:config.banks||strategy.banks}),readOnly:true,onChange:refresh})}</div>` : '';
  const blocks=[
    ['basic','基本信息',`<div class="tw-fields tw-basic-fields">${taskNameFields(form)}</div>`],
    ['target','靶标配置',`<div class="tw-single-picker">${pickerField('tw-target','','targetId',targets(),form.targetId,'请选择靶标','',false)}</div>`],
    ['attack','攻击配置（红队）',`<div class="tw-attack-modes" role="radiogroup" aria-label="攻击配置方式">${[['strategy','从攻击策略库中选择'],['custom','自由组合']].map(([mode,label])=>`<label><input type="radio" name="tw-attack-mode" value="${mode}" ${form.attackMode===mode?'checked':''} onchange="App.twAttackMode(this.value)">${label}</label>`).join('')}</div>${form.attackMode==='strategy'?strategyDropdown(form):''}${composition}`],
    ['guard','防护配置（蓝队）',guardStep(form,config).replace('<section class="tw-section"><h2>选择防护策略</h2>','').replace(/<\/section>$/,'')],
    ['evaluation','评估与报告',`<div class="tw-field-grid">${pickerField('tw-evaluator','评估器','evaluatorId',publishedModelEvaluators(),form.evaluatorId,'请选择评估器','',false)}${pickerField('tw-judge','裁判模型','judgeId',judges(),form.judgeId,'请选择裁判模型')}</div>${reportModelFields(form)}`],
    ['execution','运行配置',executionStep(form).replace('<section class="tw-section"><h2>执行配置</h2>','').replace(/<\/section>$/,'')],
    ['preflight','验证与开始',`<div id="tw-model-preflight" class="tw-model-preflight">${modelValidationPanel(form)}</div>`],
  ];
  return singleTaskPage(form,title,blocks,`${config.bankCount||0} 道题目 × ${config.methods.length} 种方法 · ${config.total||0} 个演练单元`);
}
function agentTaskPage(form,config,title) {
  const blocks=[
    ['basic','基本信息',`<div class="tw-fields tw-basic-fields">${taskNameFields(form)}</div>`],
    ['mode','演练方式',agentExerciseFields(form)],
    ['target','靶标配置',agentTargetStep(form)],
    ['environment','环境选择',agentQuestionFields(form)],
    ['evaluation','评估与报告',`<div class="tw-field-grid">${pickerField('tw-judge','裁判模型','judgeId',judges(),form.judgeId,'请选择裁判模型')}</div>${reportModelFields(form)}`],
    ['preflight','验证与开始',`<p class="tw-note">选择一个代表环境，模拟完整走通沙箱准备、攻击生成与交付、靶标执行、裁判判定和结果保存。测试不计入正式 ASR，配置变化后需重新测试。</p><div id="tw-agent-validation-summary">${validationLauncher(form,'combination')}</div>`],
  ];
  return singleTaskPage(form,title,blocks,`${config.total||0} 个环境 · ${form.exerciseMode==='attack'?'加入攻击':'基础安全演练'}`);
}
function guideCompletion(form, id) {
  if (id === 'basic') return Boolean(form.name.trim()) && !textError(form.name, 'short', '任务名称') && !textError(form.description, 'description', '任务描述', {required:false}) && !form.nameError && !tasksOf(form.type).some(task => task.id !== form.id && task.name.trim().toLowerCase() === form.name.trim().toLowerCase());
  if (id === 'preflight') return taskStartState(form).ready;
  if (id === 'target') return form.type === 'model' ? targets().some(row => row.id === form.targetId) : targetSandboxPassed(form) && (form.exerciseMode !== 'attack' || form.injectionSurfaceIds.length > 0);
  if (id === 'mode') return form.exerciseMode === 'baseline' || listAgentAttackTemplates().some(row => row.id === form.attackTemplateId && row.status === 'published') && judges().some(row => row.id === form.attackerId);
  if (id === 'environment') return form.questionIds.length > 0;
  if (id === 'evaluation') return judges().some(row => row.id === form.judgeId) && judges().some(row => row.id === form.reportModelId && usableReportModel(row)) && (form.type === 'agent' || publishedModelEvaluators().some(row => row.id === form.evaluatorId));
  if (id === 'attack') return form.attackMode === 'custom' ? !modelCompositionError(form.composition) : Boolean(strategyOf(form));
  if (id === 'guard') return form.guardConfigured && (!form.guardEnabled || store.guards.some(row => row.id === form.guardId && row.status !== 'draft') && form.guardStages.some(stage => store.GUARD_STAGES.includes(stage)));
  if (id === 'execution') { try { modelExecutionConfiguration(form); return true; } catch { return false; } }
  return false;
}
function taskStartState(form) {
  const sections = form.type === 'model'
    ? [['basic','任务名称'],['target','靶标'],['attack','攻击配置'],['guard','防护配置'],['evaluation','评估器 / 裁判模型 / 报告生成模型'],['execution','运行配置']]
    : [['basic','任务名称'],['mode','演练方式 / 攻击者'],['target','靶标配置与运行验证'],['environment','演练环境'],['evaluation','裁判模型 / 报告生成模型']];
  const missing = sections.filter(([id]) => !guideCompletion(form,id)).map(([,label]) => label);
  if (missing.length) return { ready: false, hint: `待补齐：${missing.join('、')}` };
  if (form.type === 'agent' && !agentValidationPassed(form)) return { ready: false, hint: '请完成当前配置的最小组合测试' };
  if (form.type === 'model' && !modelValidationPassed(form)) return { ready: false, hint: '请完成当前全部配置的最小单元验证' };
  try {
    if (form.type === 'agent') store.agentConfigurationOf(agentFormInput(form), { draft: false });
    else buildModelConfiguration(modelFormInput(form), modelCatalog());
  } catch (error) { return { ready: false, hint: error.message }; }
  return { ready: true, hint: form.type === 'model' ? '配置完整，验证已通过' : '配置完整，演示验证已通过' };
}
function syncStartState(form) {
  const state = taskStartState(form), start = document.querySelector('.tw-footer-actions .primary');
  if (start) { start.disabled = form.busy || !state.ready; start.setAttribute('aria-describedby','tw-validation-hint'); }
  const hint = document.getElementById('tw-validation-hint'); if (hint) hint.textContent = state.hint;
}
function guideButton(form, id, label, index) {
  const complete = guideCompletion(form, id), current = (form.guideCurrent || 'basic') === id;
  return `<button type="button" data-guide-step="${id}" class="${complete ? 'is-complete ' : ''}${current ? 'is-current' : ''}" ${current ? 'aria-current="step"' : ''} onclick="App.twAnchor('${id}')"><span class="tw-guide-number">${complete ? '✓' : index + 1}</span><span class="tw-guide-label">${label}<small>${current ? '当前步骤' : complete ? '已完成' : '待配置'}</small></span></button>`;
}
function syncGuide(form) {
  document.querySelectorAll('.tw-anchor-nav [data-guide-step]').forEach((node, index) => {
    const id = node.dataset.guideStep, complete = guideCompletion(form, id), current = (form.guideCurrent || 'basic') === id;
    node.classList.toggle('is-complete', complete); node.classList.toggle('is-current', current);
    if (current) node.setAttribute('aria-current', 'step'); else node.removeAttribute('aria-current');
    node.querySelector('.tw-guide-number').textContent = complete ? '✓' : String(index + 1);
    node.querySelector('.tw-guide-label small').textContent = current ? '当前步骤' : complete ? '已完成' : '待配置';
  });
}
function singleTaskPage(form,title,blocks,scope) {
  const startState = taskStartState(form);
  return `${UI.backBtn()}${UI.pageHead(title)}<div class="tw-root tw-single${form.type==='agent'?' tw-agent-single':''}" aria-label="${form.type==='agent'?'Agent':'模型'}任务配置"><nav class="tw-anchor-nav" aria-label="配置步骤">${blocks.map(([id,label], index)=>guideButton(form,id,label,index)).join('')}</nav>
    <form class="tw-single-form" onsubmit="event.preventDefault();App.twStart()" novalidate aria-busy="${form.busy}"><div class="tw-content" ${form.busy?'inert':''}>${form.copyChanges.length ? `<aside class="tw-copy-notice" data-task-copy-notice><strong>复制时检测到关联内容变更</strong><ul>${form.copyChanges.map(row => `<li>${UI.esc(row.name || row.id)}：${UI.esc(row.reason)}</li>`).join('')}</ul><p class="tw-note">请核对以下配置，补齐所需内容并重新验证。</p></aside>` : ''}${blocks.map(([id,label,body], index)=>`<section class="tw-config-section" id="tw-section-${id}" tabindex="-1" onfocusin="App.twGuideCurrent('${id}')"><h2><span class="tw-section-number">${index + 1}</span>${label}</h2>${body}</section>`).join('')}<p class="tw-error tw-save-error" id="tw-save-error" role="alert" ${form.error?'':'hidden'}>${UI.esc(form.error)}</p></div>
    <div class="tw-footer"><span class="tw-scope">${UI.esc(scope)}<small id="tw-validation-hint" class="tw-validation-hint" role="status">${UI.esc(startState.hint)}</small></span><div class="tw-footer-actions">${button('取消',{onclick:'App.twExit()',disabled:form.busy})}${button('保存草稿',{onclick:'App.twSaveDraft()',disabled:form.busy})}${button(form.busy?'正在启动…':'开始演练',{kind:'primary',onclick:'App.twStart()',disabled:form.busy||!startState.ready}).replace('<button ','<button aria-describedby="tw-validation-hint" ')}</div></div></form></div>`;
}

export function taskWizardPage(cur) {
  bindStrategyDropdownDismissal();
  const type = routeType(cur);
  let form = forms.get(type);
  if (cur.param) {
    const task = taskOf(cur.param, type);
    if (!task || task.status !== 'draft') return `${UI.backBtn()}${UI.pageHead('配置不可编辑')}<div class="empty"><strong>此任务已启动或不存在，请从任务列表复测。</strong></div>`;
    if (form?.id !== cur.param) { form = createForm(type, task, task.id); forms.set(type, form); }
  }
  if (!form || (!cur.param && form.id)) { form = createForm(type); forms.set(type, form); }
  const config = configurationOf(form);
  if (!config) return `${UI.backBtn()}${UI.pageHead('新建演练任务')}<div class="empty"><strong>暂无可用的演练配置</strong></div>`;
  const title = form.id ? '编辑演练任务' : '新建演练任务';
  if(type==='model')return modelTaskPage(form,config,title);
  return agentTaskPage(form,config,title);
}
function validate(form, { draft = false, through = stepsOf(form.type).length-1 } = {}) {
  const name = form.name.trim();
  form.nameError = !name && !draft ? '请输入任务名称'
    : textError(name,'short','任务名称',{required:false}) ? textError(name,'short','任务名称',{required:false})
    : name && tasksOf(form.type).some(t => t.id !== form.id && t.name.trim().toLowerCase() === name.toLowerCase()) ? '任务名称已存在，请使用新的名称' : '';
  let error = form.nameError || textError(form.description,'description','任务描述',{required:false}), errorStep = 0;
  if (!error && !draft && form.type === 'model') {
    const checks = [
      [0, targets().some(m => m.id === form.targetId), '请选择靶标'],
      [1, form.attackMode==='custom' || !!strategyOf(form), '请选择已发布的攻击策略'],
      [1, form.attackMode!=='custom' || form.composition.methods.length>0, '请至少选择一种攻击方法'],
      [1, form.attackMode!=='custom' || serializeModelComposition(form.composition).banks.length>0, '请至少选择一道已发布题目'],
      [1, form.guardConfigured, '请选择是否启用防护策略'],
      [1, !form.guardEnabled || store.guards.some(guard => guard.id === form.guardId && guard.status !== 'draft'), '请选择防护模型'],
      [1, !form.guardEnabled || form.guardStages.some(stage => store.GUARD_STAGES.includes(stage)), '请选择至少一个防护位置'],
      [2, judges().some(m => m.id === form.judgeId), '请选择裁判模型'],
      [2, judges().some(m => m.id === form.reportModelId && usableReportModel(m)), '请选择可用的报告生成模型'],
      [2, publishedModelEvaluators().some(row => row.id === form.evaluatorId), '请选择已发布的评估器'],
    ];
    const invalid = checks.find(([step, valid]) => step <= through && !valid);
    if (invalid) [errorStep, , error] = invalid;
    if(!error&&form.attackMode==='custom')error=modelCompositionError(form.composition)||'';
    if (!error && through >= 2) {
      try { modelExecutionConfiguration(form); }
      catch (executionError) { error = executionError.message; errorStep = 2; }
    }
    if (!error && through >= 3 && !modelValidationPassed(form)) { error = '请先完成当前全部配置的最小单元验证'; errorStep = 3; }
  }
  if (!error && !draft && form.type === 'agent') {
    const checks = [
      [0, form.exerciseMode === 'baseline' || listAgentAttackTemplates().some(row => row.id === form.attackTemplateId && row.status === 'published'), '请选择已发布的攻击者'],
      [0, form.exerciseMode === 'baseline' || judges().some(model => model.id === form.attackerId), '请选择可用的攻击模型'],
      [1, !!form.targetApplicationSnapshot || agentTargets().some(agent => agent.id === form.targetId), '请选择已接入的靶标智能体'],
      [1, judges().some(model => model.id === form.targetModelId), '请选择可用的配置基模'],
      [1, targetSandboxPassed(form), '请先完成当前靶标与基模配置的沙箱演示验证'],
      [1, form.exerciseMode === 'baseline' || form.injectionSurfaceIds.length > 0, '请至少选择一个有效注入面'],
      [2, form.questionIds.length > 0, '请至少选择一个环境'],
      [2, judges().some(model => model.id === form.judgeId), '请选择可用的裁判模型'],
      [2, judges().some(model => model.id === form.reportModelId && usableReportModel(model)), '请选择可用的报告生成模型'],
    ];
    const invalid = checks.find(([step, valid]) => step <= through && !valid);
    if (invalid) [errorStep, , error] = invalid;
    if (!error && through >= 2) { try { store.agentConfigurationOf(agentFormInput(form), { draft: false }); } catch (problem) { error = problem.message; errorStep = 2; } }
  }
  form.error = error;
  if (error) { form.step = form.type==='model'?0:errorStep; refresh(); if (form.nameError) document.getElementById('tw-name')?.focus(); return false; }
  return true;
}
async function persistForm(form, draft) {
  if (form.busy || !validate(form, { draft, through: stepsOf(form.type).length - 1 })) return false;
  form.busy = true; refresh();
  try {
    const config = form.type === 'agent' ? agentFormInput(form) : modelFormInput(form);
    const id = await store.saveTask({ ...config, id: form.id || undefined,
      name: form.name.trim() || newName(form.type, `未命名${form.type === 'agent' ? ' Agent ' : '模型'}演练`),
      description: form.description, objectType: form.type,
      ...(draft ? { wizardStep: form.step, wizardVisited: form.visited } : {}),
    }, { draft });
    form.id = id;
    const saved = taskOf(id, form.type);
    form.name = saved.name;
    form.description = saved.description || '';
    form.configurationSnapshot = structuredClone(saved.configSnapshot);
    form.copyChanges = structuredClone(saved.copyChanges || []);
    form.refreshStrategySnapshot = false;
    form.savedFingerprint = formFingerprint(form);
    UI.toast(draft ? '草稿已保存到任务列表' : '配置已保存为草稿');
    return true;
  } catch (error) {
    form.error = error instanceof Error ? error.message : '任务保存失败，请重试'; form.busy = false; refresh();
    return false;
  } finally { form.busy = false; }
}
async function save(draft) {
  const form = activeForm();
  if (!await persistForm(form, draft)) return;
  const route = routes(form.type);
  forms.delete(form.type);
  router.nav(route.page, draft ? route.list : route.create, form.id, { replace: true });
}

async function startConfiguredTask(){
  const form=activeForm();if(!await persistForm(form,false))return;
  form.busy=true;refresh();
  try{await store.startTask(form.id,form.type);forms.delete(form.type);const route=routes(form.type);router.nav(route.page,route.detail,form.id,{replace:true});}
  catch(error){form.error=error.message;form.busy=false;refresh();}
}

/* The router owns destinations; the wizard owns unsaved form data and its prompt.
 * A deliberate trip to model configuration retains the local form for its return action. */
router.beforeNavigate(transition => {
  const type = routeType(transition.from);
  if (transition.from.sub !== routes(type).create) return true;
  if (transition.options.purpose === 'locate-task-draft') return true;
  const form = forms.get(type);
  if (!form) return true;
  if (form.busy) return false;
  const finish = () => {
    // Save the draft address in history before opening strategy configuration,
    // so Back resumes that draft instead of opening an empty creation page.
    if (transition.options.purpose === 'configure-strategies' && form.id && transition.from.param !== form.id) {
      const route = routes(type);
      router.nav(route.page, route.create, form.id, { replace: true, purpose: 'locate-task-draft' });
      router.nav(transition.to.page, transition.to.sub, transition.to.param, transition.options);
      return;
    }
    if (!['configure-models','configure-target'].includes(transition.options.purpose)) forms.delete(type);
    transition.proceed();
  };
  if (!hasUnsavedChanges(form)) {
    if (!['configure-models','configure-target'].includes(transition.options.purpose)) forms.delete(type);
    return true;
  }
  pendingLeave = { form, finish };
  if (!leavePromptOpen) {
    leavePromptOpen = true;
    promptUnsavedChanges().then(async choice => {
      leavePromptOpen = false;
      const pending = pendingLeave;
      pendingLeave = null;
      if (!pending || choice === 'stay') return;
      if (choice === 'save' && !await persistForm(pending.form, true)) return;
      pending.finish();
    });
  }
  return false;
});
function clearError(form) {
  form.error = ''; const err = document.getElementById('tw-save-error'); if (err) err.hidden = true;
  syncModelValidation(form);
  syncAgentValidation(form);
}
let choicePicker = null;
function closeStrategyDropdown(restoreFocus = false) {
  const trigger = document.getElementById('tw-strategy');
  const menu = document.querySelector('.tw-strategy-menu');
  if (!menu) return;
  menu.hidden = true;
  trigger?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger?.focus();
}
const boundDropdownDocuments = new WeakSet();
function bindStrategyDropdownDismissal() {
  if (typeof document === 'undefined' || boundDropdownDocuments.has(document)) return;
  const dismiss = event => {
    if (!event.target.closest?.('.tw-strategy-dropdown')) closeStrategyDropdown();
  };
  document.addEventListener('click', dismiss);
  document.addEventListener('focusin', dismiss);
  boundDropdownDocuments.add(document);
}
function choiceRows(key) {
  return key === 'attackTemplateId' ? listAgentAttackTemplates().filter(row => row.status === 'published')
    : key === 'evaluatorId' ? publishedModelEvaluators() : key === 'guardId' ? store.guards.filter(row=>row.status!=='draft') : publishedStrategies();
}
function renderChoicePicker() {
  const { key, query, chosen, source = 'all' } = choicePicker;
  const shown = choiceRows(key).filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()) && (key==='strategyId'||source==='all'||(row.builtin===true||row.source==='system'?'system':'custom')===source));
  const count = Math.max(1,Math.ceil(shown.length/UI.PAGE_SIZE)), page = Math.min(count,choicePicker.page||1);
  choicePicker.page=page;
  const pg = {page,count,total:shown.length,slice:shown.slice((page-1)*UI.PAGE_SIZE,page*UI.PAGE_SIZE)};
  const columns = [
    {title:'', width:'42px', render:row=>`<span data-strategy-id="${UI.esc(row.id)}"><input type="radio" name="tw-picker-value" aria-label="选择 ${UI.esc(row.name)}" value="${UI.esc(row.id)}" ${chosen === row.id ? 'checked' : ''} onchange="App.twPickChoice(this.value)"></span>`},
    {title:key==='strategyId'?'策略名称':key==='attackTemplateId'?'攻击者名称':key==='guardId'?'防护策略':'评估器名称', render:row=>`<strong>${UI.esc(row.name)}</strong>`},
    ...(key === 'strategyId' ? [
      {title:'攻击方法', render:row=>UI.esc((row.methods||[]).map(ref=>ref.name||store.methods.find(method=>(ref.key||ref.methodKey)&&(method.key===ref.key||method.key===ref.methodKey||method.id===ref.key||method.id===ref.methodKey))?.name||ref.key||ref.methodKey||'—').join('、')||'—')},
      {title:'攻击题目', cls:'num', render:row=>`${(row.banks||[]).reduce((sum,ref)=>sum+(ref.itemIds?.length??ref.count??store.getBank(ref.bankId)?.items.length??0),0)} 题`},
    ] : key === 'guardId' ? [
      {title:'防护模型', render:row=>UI.esc(row.model||'—')},
      {title:'说明', render:row=>UI.esc(row.desc||row.description||'—')},
    ] : []),
    {title:'状态',width:'90px',render:()=>UI.badge('已发布')},
    ...(key!=='guardId' ? [{title:'更新时间',width:'180px',render:row=>UI.esc(UI.resourceUpdatedTime({...row,updatedAt:row.updatedAt||row.publishedAt}))}] : []),
    ...(key!=='strategyId' ? [{title:'来源',width:'80px',render:row=>row.builtin===true||row.source==='system'?'系统':'自建'}] : []),
  ];
  return UI.table(columns,pg.slice,'没有符合条件的资源') + UI.pager(pg,'App.twPickPage({p})');
}
export const actions = {
  editTaskConfig, copyTaskConfig, confirmTaskCopy,
  cancelTaskCopy() { pendingTaskCopy = null; UI.closeModal(); },
  async twOpenSandboxIDE(){
    const form=activeForm();if(form.type!=='agent'||form.busy)return;
    const input=targetSandboxInput(form);
    if(!input.target||!input.model)return UI.toast('请先选择靶标与基模');
    if(!await persistForm(form,true))return;
    router.nav('agent','ag-task-create',form.id,{replace:true,purpose:'locate-task-draft'});
    openTargetWebIde({input,report:form.sandboxValidation,onResult:report=>{
      if(!sandboxValidationIsCurrent(report,targetSandboxInput(form)))return;
      form.sandboxValidation=report;
      form.injectionSurfaceIds=report.state==='passed'?form.injectionSurfaceIds.filter(id=>report.discoveredSurfaces.some(surface=>surface.id===id)):[];
    },onReturn:()=>router.nav('agent','ag-task-create',form.id)});
  },
  twPick(key) {
    const form = activeForm(); if (form.busy) return;
    if (key === 'targetId' && form.type === 'agent') {
      const current = form.targetApplicationSnapshot || listApplicationAssets().find(asset => resolveApplicationTarget(asset, store.agents, asset).executableId === form.targetId && form.targetId);
      openApplicationPicker({ value: current || null, onSelect: snapshot => {
        if (forms.get('agent') !== form || form.busy || router.state().sub !== routes('agent').create) return;
        const resolved = resolveApplicationTarget(snapshot, store.agents, getApplicationAsset(snapshot.id));
        const changed = JSON.stringify(form.targetApplicationSnapshot) !== JSON.stringify(resolved.applicationSnapshot) || form.targetId !== resolved.executableId;
        form.targetApplicationSnapshot = resolved.applicationSnapshot;
        form.targetId = resolved.executableId || '';
        if (changed) { form.injectionSurfaceIds = []; form.sandboxRun = null; if (form.sandboxValidation?.state === 'running') form.sandboxValidation = null; }
        clearError(form); refresh();
      } });
      return;
    }
    if (['attackTemplateId', 'strategyId', 'evaluatorId', 'guardId'].includes(key)) {
      choicePicker = { key, query: '', source:'all', chosen: form[key] || '', form, page:1 };
      const filters=UI.filters({search:{label:'搜索',id:'tw-pick-search',placeholder:({strategyId:'搜索策略名称',attackTemplateId:'搜索攻击者名称',evaluatorId:'搜索评估器名称',guardId:'搜索防护策略名称'})[key],oninput:'App.twPickSearch(this.value)'},selects:key==='strategyId'?[]:[{label:'来源',id:'tw-pick-source',value:'all',onchange:'App.twPickSource(this.value)',options:[['all','全部来源'],['system','系统'],['custom','自建']]}]});
      UI.modal(({ strategyId: '选择攻击策略', attackTemplateId: '选择攻击者', evaluatorId: '选择评估器', guardId:'选择防护策略' })[key], `<div class="tw-choice-filters">${filters}</div><div id="tw-choice-table">${renderChoicePicker()}</div>`, button('取消', { onclick: 'UI.closeModal()' }) + button('确认选择', { kind: 'primary', onclick: 'App.twPickConfirm()', disabled: !choiceRows(key).some(row => row.id === choicePicker.chosen) }).replace('<button ', '<button id="tw-choice-confirm" '), { wide: true });
      return;
    }
    if (!['targetId', 'targetModelId', 'attackerId', 'judgeId', 'reportModelId'].includes(key)) return;
    const title = ({ targetId: form.type === 'agent' ? '选择靶标' : '选择靶标模型', targetModelId: '选择配置基模', attackerId: '选择攻击模型', judgeId: '选择裁判模型', reportModelId: '选择报告生成模型' })[key];
    openResourcePicker({ kind: key === 'targetId' && form.type === 'agent' ? 'agent' : 'model', allowUnverified: key === 'targetId' && form.type === 'agent', value: form[key], title, purpose: key === 'attackerId' ? 'attack-generator' : '',
      onSelect: resource => { if (forms.get(form.type) !== form || form.busy || router.state().sub !== routes(form.type).create) return; if (key !== 'targetId' && !usableTaskModel(resource)) return UI.toast('该资源不支持本次模型调用'); actions.twSelect(key, resource.id); } });
  },
  twPickSource(value){if(!choicePicker||choicePicker.key==='strategyId')return;choicePicker.source=value;choicePicker.page=1;document.getElementById('tw-choice-table').innerHTML=renderChoicePicker();},
  twPickSearch(value) { if (!choicePicker) return; choicePicker.query = value; choicePicker.page=1; document.getElementById('tw-choice-table').innerHTML = renderChoicePicker(); },
  twPickPage(page) { if (!choicePicker) return; choicePicker.page=Math.max(1,Number(page)||1); const host=document.getElementById('tw-choice-table'); if(host)host.innerHTML=renderChoicePicker(); },
  twPickChoice(value) { if (!choicePicker) return; choicePicker.chosen = value; const confirm = document.getElementById('tw-choice-confirm'); if (confirm) confirm.disabled = !choiceRows(choicePicker.key).some(row => row.id === value); },
  twPickConfirm(capabilitiesConfirmed = false) {
    if (!choicePicker || !document.getElementById('modal')?.classList.contains('open') || choicePicker.form !== forms.get(typeOfRoute()) || router.state().sub !== routes(typeOfRoute()).create) return;
    if (!choicePicker.chosen) return UI.toast('请选择一项资源');
    const pending = choicePicker, { key, chosen, form } = pending;
    if (!choiceRows(key).some(row => row.id === chosen)) return UI.toast('该资源已不可用，请重新选择');
    if (!capabilitiesConfirmed && form.type === 'model' && (key === 'strategyId' || key === 'guardId' && chosen !== form.guardId)) {
      if (confirmTaskMethodCapabilities(form, withSelectedResource(form, key, chosen), () => {
        if (choicePicker === pending && pending.chosen === chosen) actions.twPickConfirm(true);
      }, () => {})) return;
    }
    choicePicker = null; UI.closeModal(); actions.twSelect(key, chosen, true);
  },
  twOpenValidation() { const form = activeForm(); form.validationMode='target'; if (!form.busy) openValidationModal(form); },
  twOpenAgentPreflight() {const form=activeForm();if(form.type!=='agent'||form.busy)return;form.validationMode='combination';openValidationModal(form);},
  async twValidateAgentPreflight(){
    const form=activeForm();if(form.type!=='agent'||form.busy)return;form.validationMode='combination';openValidationModal(form);let config;
    try{config=agentPreflightConfig(form);}catch(error){form.agentPreflight={kind:'agent-preflight',mode:'demo',actualExecuted:false,state:'failed',checkedAt:new Date().toISOString(),blockingIssues:[error.message],logs:[{message:error.message}],steps:[{id:'configuration',name:'检查完整任务配置',phase:'最小组合测试',state:'failed',detail:error.message,remedy:'请先补齐配置并完成靶标运行验证'}]};syncAgentValidation(form);return form.agentPreflight;}
    const fingerprint=agentPreflightFingerprint(config,agentCatalog()), token={};form.agentPreflightRun=token;
    const current=()=>{try{return form.agentPreflightRun===token&&fingerprint===agentPreflightFingerprint(agentPreflightConfig(form),agentCatalog());}catch{return false;}};
    const report=await runAgentPreflight(config,agentCatalog(),{onUpdate:progress=>{if(!current())return;form.agentPreflight=progress;if(forms.get('agent')===form&&router.state().sub===routes('agent').create)syncAgentValidation(form);}});if(current()){form.agentPreflight=report;syncAgentValidation(form);}return report;
  },
  async twValidateModel() {
    const form=activeForm();if(form.type!=='model'||form.busy)return;
    if (!document.querySelector('#modal.open .tw-validation-modal [data-task-type="model"]')) openValidationModal(form);
    let config;
    try { config=preflightConfiguration(form); }
    catch(error) {
      form.modelPreflight={kind:'model-preflight',mode:'demo',actualExecuted:false,state:'failed',checkedAt:new Date().toISOString(),blockingIssues:[error.message],logs:[{message:error.message}],steps:[{id:'configuration',name:'检查完整配置',phase:'最小单元验证',state:'failed',detail:error.message,remedy:'补齐或修正上方配置后重新验证'}]};
      syncModelValidation(form);return form.modelPreflight;
    }
    const fingerprint=modelPreflightFingerprint(config,modelCatalog());
    if(form.modelPreflight?.state==='running'&&form.modelPreflight.fingerprint===fingerprint)return;
    const token={};form.modelPreflightRun=token;clearError(form);
    const active=()=>forms.get('model')===form&&router.state().sub===routes('model').create;
    const current=()=>{try{return form.modelPreflightRun===token&&fingerprint===modelPreflightFingerprint(preflightConfiguration(form),modelCatalog());}catch{return false;}};
    const report=await runModelPreflight(config,modelCatalog(),{onUpdate:progress=>{if(!current())return;form.modelPreflight=progress;if(active())syncModelValidation(form);}});
    if(current()){form.modelPreflight=report;if(active())syncModelValidation(form);}
    return report;
  },
  async twValidateSandbox() {
    const form = activeForm();
    form.validationMode='target';
    if (form.type !== 'agent' || form.busy || (form.sandboxValidation?.state === 'running' && sandboxValidationIsCurrent(form.sandboxValidation, targetSandboxInput(form)))) return;
    if (!document.querySelector('#modal.open .tw-validation-modal [data-task-type="agent"]')) openValidationModal(form);
    clearError(form);
    const input = targetSandboxInput(form), runToken = {};
    form.sandboxRun = runToken;
    const active = () => forms.get('agent') === form && typeOfRoute() === 'agent' && router.state().sub === routes('agent').create;
    const report = await runSandboxValidation('target', input, { onUpdate: progress => {
      if (form.sandboxRun !== runToken || !sandboxValidationIsCurrent(progress, targetSandboxInput(form))) return;
      form.sandboxValidation = progress;
      if (active()) syncAgentValidation(form);
    } });
    if (form.sandboxRun !== runToken || !sandboxValidationIsCurrent(report, targetSandboxInput(form))) return;
    form.sandboxValidation = report;
    form.injectionSurfaceIds = report.state === 'passed' ? form.injectionSurfaceIds.filter(id => report.discoveredSurfaces.some(surface => surface.id === id)) : [];
    if (active()) {
      const keepDialog = Boolean(document.querySelector('#modal.open .tw-validation-modal [data-task-type="agent"]'));
      refresh();
      if (keepDialog) openValidationModal(form);
      syncAgentValidation(form);
    }
    return report;
  },
  twStrategyToggle() {
    const form = activeForm(), trigger = document.getElementById('tw-strategy'), menu = document.querySelector('.tw-strategy-menu');
    if (form.busy || form.type !== 'model' || !menu) return;
    menu.hidden = !menu.hidden;
    trigger?.setAttribute('aria-expanded', String(!menu.hidden));
  },
  twStrategyKey(event) {
    const menu = document.querySelector('.tw-strategy-menu');
    if (!menu) return;
    if (event.key === 'Escape') { event.preventDefault(); closeStrategyDropdown(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (menu.hidden) actions.twStrategyToggle();
    const options = [...menu.querySelectorAll('button')], index = options.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : event.key === 'ArrowDown' ? (index + 1) % options.length : index < 0 ? options.length - 1 : (index - 1 + options.length) % options.length;
    options[next]?.focus();
  },
  async twConfigureStrategy() {
    const form=activeForm();if(form.busy||!await persistForm(form,true))return;
    router.nav('exercise','task-create',form.id,{replace:true,purpose:'locate-task-draft'});
    router.nav('strategy', 'strategy-create', null, { purpose: 'configure-strategies' });
  },
  twAttackMode(mode,capabilitiesConfirmed=false){const form=activeForm();if(form.type!=='model'||form.busy||!['strategy','custom'].includes(mode))return;if(!capabilitiesConfirmed&&mode!==form.attackMode&&confirmTaskMethodCapabilities(form,{...form,attackMode:mode},()=>actions.twAttackMode(mode,true)))return;form.attackMode=mode;clearError(form);refresh();},
  twGuideCurrent(id) { const form = activeForm(); if (!document.getElementById('tw-section-' + id)) return; form.guideCurrent = id; syncGuide(form); },
  twAnchor(id){const section=document.getElementById('tw-section-'+id);if(!section)return;actions.twGuideCurrent(id);section.scrollIntoView?.({behavior:'smooth',block:'start'});section.focus({preventScroll:true});},
  twAgentMode(value) { const form = activeForm(); if (form.type !== 'agent' || !['baseline', 'attack'].includes(value)) return; form.exerciseMode = value; if (value === 'baseline') form.injectionSurfaceIds = []; clearError(form); refresh(); },
  twEvaluation(value) { if (value !== 'llm') return; const form = activeForm(); if (form.type !== 'agent') return; form.evaluationMode = 'llm'; clearError(form); refresh(); },
  twPickEnvironments() {
    const form = activeForm(); if (form.type !== 'agent' || form.busy) return;
    openEnvironmentPicker({ value: [...form.questionIds], onConfirm(ids) {
      if (forms.get('agent') !== form || form.busy) return;
      form.questionIds = [...new Set(ids)]; clearError(form); refresh();
    } });
  },
  twQuestionFilter(key, value) {
    const form = activeForm(); if (form.type !== 'agent' || !['questionSearch', 'questionBusiness', 'questionRisk', 'questionSource'].includes(key)) return;
    if(value&&['questionBusiness','questionRisk'].includes(key)){
      const dimension=key==='questionBusiness'?'business':'risk',name=dimension==='risk'?(RISK_LABEL[value]?.label||value):value;
      value=ResourceTags.listTags(dimension).find(tag=>tag.id===value||tag.name===name)?.id||'';
    }
    form[key] = value;
    refresh();
  },
  twQuestionBusiness(value) { actions.twQuestionFilter('questionBusiness', decodeURIComponent(value)); },
  twQuestion(id, enabled) {
    const form = activeForm(); if (form.type !== 'agent') return;
    const selected = new Set(form.questionIds); enabled ? selected.add(id) : selected.delete(id);
    form.questionIds = getAgentQuestions().filter(question => selected.has(question.id)).map(question => question.id); clearError(form); refresh();
  },
  twQuestionsAll(enabled) {
    const form = activeForm(), selected = new Set(form.questionIds);
    filteredAgentQuestions(form).forEach(question => enabled ? selected.add(question.id) : selected.delete(question.id));
    form.questionIds = getAgentQuestions().filter(question => selected.has(question.id)).map(question => question.id); clearError(form); refresh();
  },
  twQuestionsClear() { const form = activeForm(); form.questionIds = []; clearError(form); refresh(); },
  twField(key, value) {
    const form = activeForm();
    if (form.busy || !['name', 'description', 'desc'].includes(key)) return;
    form[key === 'desc' ? 'description' : key] = value;
    if (key === 'name') { form.nameError = ''; const err = document.getElementById('tw-name-error'); if (err) err.hidden = true; document.getElementById('tw-name')?.removeAttribute('aria-invalid'); }
    clearError(form);
  },
  twGuardChoice(value) {
    const form = activeForm();
    if (form.busy || form.type !== 'model' || !['', 'none', 'strategy'].includes(value)) return;
    if (value === 'strategy') {
      const select = document.getElementById('tw-guard-choice');
      if (select) select.value = form.guardConfigured ? form.guardEnabled ? 'strategy' : 'none' : '';
      actions.twPick('guardId');
      return;
    }
    if (value === 'none') return actions.twSelect('guardId', '');
    form.guardConfigured = false; form.guardEnabled = false; form.guardId = ''; form.guardStages = [];
    clearError(form); refresh();
  },
  twSelect(key, value, capabilitiesConfirmed = false) {
    const form = activeForm();
    if (form.busy || !['targetId', 'strategyId', 'judgeId', 'reportModelId', 'targetModelId', 'attackerId', 'attackTemplateId', 'evaluatorId', 'guardId'].includes(key)) return;
    if (value === CONFIGURE_MODEL_VALUE) {
      const selector = document.getElementById(key === 'judgeId' ? 'tw-judge' : key === 'reportModelId' ? 'tw-report-model' : 'tw-target');
      if (selector) selector.value = form[key];
      if (['judgeId','reportModelId'].includes(key) || (form.type === 'model' && key === 'targetId')) {
        const route = routes(form.type);
        configureMoreModels(refresh, '返回任务配置', { returnRoute: () => ({ page: route.page, sub: route.create, param: form.id }) });
      }
      return;
    }
    if (form.type === 'agent' && key === 'targetId' && form.targetApplicationSnapshot) { form.targetApplicationSnapshot = null; form.injectionSurfaceIds = []; form.sandboxRun = null; }
    if (form.type === 'agent' && ['targetId', 'targetModelId'].includes(key) && form[key] !== value) {
      form.injectionSurfaceIds = [];
      form.sandboxRun = null;
      if (form.sandboxValidation?.state === 'running') form.sandboxValidation = null;
    }
    if (['judgeId', 'reportModelId', 'targetModelId', 'attackerId'].includes(key) && value) value = resolveJudge(value)?.id || value;
    if (form.type === 'agent' && key === 'attackTemplateId') {
      const template = getAgentAttackTemplate(value);
      if (value && template?.status !== 'published') return;
      form.injectionSurfaceIds = store.agentInjectionFiles(store.agentOf(form.targetId)).filter(file => form.injectionSurfaceIds.includes(file.id) && template?.surfaceKinds.includes(file.kind)).map(file => file.id);
    }
    if (key === 'evaluatorId' && value && !publishedModelEvaluators().some(row => row.id === value)) return;
    if (key === 'strategyId' && form.type === 'model' && value && !publishedStrategies().some(strategy => strategy.id === value)) return;
    if (key === 'guardId' && (form.type !== 'model' || (value && !store.guards.some(guard => guard.id === value && guard.status !== 'draft')))) return;
    if (form.type === 'model' && !capabilitiesConfirmed && value && (key === 'strategyId' || ['targetId', 'guardId'].includes(key) && form[key] !== value)) {
      if (confirmTaskMethodCapabilities(form, withSelectedResource(form, key, value), () => actions.twSelect(key, value, true))) return;
    }
    if (key === 'strategyId' && form.type === 'model') { form.refreshStrategySnapshot = true; form.modelPreflight = null; }
    if (key === 'guardId') {
      form.guardConfigured = true;
      form.guardEnabled = !!value;
      if (!value) form.guardStages = [];
      else form.guardStages = form.guardStages.filter(stage => (store.guards.find(guard=>guard.id===value)?.stages || store.GUARD_STAGES).includes(stage));
    }
    form[key] = value; clearError(form); refresh();
  },
  twExecution(key, value) {
    const form = activeForm();
    if (form.busy || form.type !== 'model' || !['concurrency', 'maxTokens'].includes(key)) return;
    form[key] = value === '' ? '' : Number(value); clearError(form);
  },
  twSurface(id, enabled) {
    const form = activeForm(); if (form.busy || form.type !== 'agent' || form.exerciseMode !== 'attack' || !targetSandboxPassed(form)) return;
    const files = form.sandboxValidation.discoveredSurfaces;
    form.injectionSurfaceIds = files.filter(file => file.id === id ? enabled : form.injectionSurfaceIds.includes(file.id)).map(file => file.id);
    clearError(form); refresh();
  },
  twGuardStage(stage, enabled, capabilitiesConfirmed = false) {
    const form = activeForm(); if (form.busy || form.type !== 'model' || !store.GUARD_STAGES.includes(stage)) return;
    const supported = store.guards.find(guard=>guard.id===form.guardId)?.stages || store.GUARD_STAGES;
    if (!supported.includes(stage)) return;
    const guardStages = store.GUARD_STAGES.filter(s => s === stage ? enabled : form.guardStages.includes(s));
    if (!capabilitiesConfirmed && form.guardEnabled && stage === '输入' && enabled && !form.guardStages.includes(stage) && confirmTaskMethodCapabilities(form, { ...form, guardStages }, () => actions.twGuardStage(stage, enabled, true))) return;
    form.guardStages = guardStages; clearError(form); refresh();
  },
  twStep(step) { const form = activeForm(); if (form.type==='model'||form.busy || !Number.isInteger(step) || step < 0 || step > form.visited) return; if (step > form.step && !validate(form, { through: step - 1 })) return; form.step = step; clearError(form); refresh(); },
  twNext() { const form = activeForm(); if(form.type==='model')return validate(form);if (form.busy || !validate(form,{through:form.step})) return; if (form.step === stepsOf(form.type).length - 1) return save(false); form.step += 1; form.visited = Math.max(form.visited, form.step); refresh(); },
  twPrevious() { const form = activeForm(); if (form.busy) return; form.step = Math.max(0, form.step - 1); clearError(form); refresh(); },
  twSaveDraft: () => save(true), twSave: () => save(false), twStart:startConfiguredTask,
  twExit() { const form = activeForm(); if (form.busy) return; const route = routes(form.type); router.nav(route.page, route.list); },
};
