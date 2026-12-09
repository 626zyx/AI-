/* Compare the resources behind a saved task before creating a new draft.
 * Historical configurations are never mutated or revived in the live catalog. */
import { getAgentQuestions } from './agent-environments.js';
import { getAgentAttackTemplate } from './agent-attack-library.js';
import { getModelEvaluator, SYSTEM_MODEL_EVALUATOR_ID } from './model-evaluators.js';
import { resolveApplicationTarget } from './application-target.js';
import { agentQuestionFingerprint } from './agent-configuration.js';

const clone = value => structuredClone(value);
const selected = (value, keys) => Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
const ordered = value => Array.isArray(value) ? value.map(ordered) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
const signature = value => {
  const text = JSON.stringify(ordered(value)) ?? 'null'; let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(16);
};
const MODEL_FIELDS = ['apiModel','apiType','baseUrl','endpoint','version','assetVersion','connectionRevision','inputModalities','image','command','taskInput','promptFlag','baseModelId','baseModelVersion','surfaceDeclarations'];
const modelValue = row => selected({ ...row?.assetSnapshot, ...row }, MODEL_FIELDS);
const guardValue = row => selected(row, ['modelId','model','stages','auditModalities','riskScope','mapping','prompt','runtime']);
const evaluatorValue = row => selected(row, ['prompt','protocol','output']);
const attackValue = row => selected(row, ['prompt','template','systemPrompt','surfaceKinds','parameters','content','sections','maxRounds']);
const methodValue = rows => (rows || []).map(row => selected(row, ['name','order','params','aux','generator','maxRounds','auxiliaryModels']));
const idsOfBank = (ref, bank) => Array.isArray(ref.itemIds) ? [...new Set(ref.itemIds)] : (bank?.items || []).slice(0, ref.count ?? undefined).map(item => item.id);
const bankValue = (refs, banks) => (refs || []).map(ref => ({ bankId: ref.bankId, itemIds: idsOfBank(ref, banks.find(bank => bank.id === ref.bankId)).sort() })).sort((a,b) => a.bankId.localeCompare(b.bankId));
const usable = row => row && row.archived !== true && row.deleted !== true && !['已停用','已下架'].includes(row.sourceStatus)
  && !['disabled','draft','failed','error','planned','pending','已停用','已下架'].includes(row.status) && row.testable !== false;

function findModel(rows, id) {
  const key = String(id || '').replace(/^tgt-/, 'mdl-');
  if (!key) return null;
  if (key.includes('@')) return rows.find(row => row.id === key) || null;
  const versions = rows.filter(row => row.assetId === key);
  if (versions.length) return versions.find(row => row.isCurrentResource !== false) || versions.at(-1);
  // The versioned directory is authoritative once the asset bridge is active.
  // An old unversioned seed must not resurrect a deleted live asset.
  if (rows.some(row => row.assetId)) return rows.find(row => row.id === key && !row.assetId && row.source === 'custom') || null;
  return rows.find(row => row.id === key) || null;
}

function dependencies(config, catalog, type) {
  const result = [], banks = catalog.banks || [], models = catalog.models || [];
  const add = (kind, id, name, field, current, value, extra = {}) => {
    if (!id) return;
    result.push({ key: `${kind}:${field}:${id}`, kind, id, name: name || current?.name || current?.title || id, field,
      current, available: !!current && usable(current), value, ...extra });
  };
  const addModel = (id, name, field, rows = models, oldSnapshot) => {
    if (id === 'judge-codex-semantic-review') return; // Archive attribution, never an online dependency.
    const current = findModel(rows, id);
    add(field === 'targetId' ? '靶标' : '模型', id, name, field, current, modelValue(current), {
      ...(oldSnapshot ? { legacyValue: modelValue(oldSnapshot), legacyCurrent: selected(modelValue(current), Object.keys(modelValue(oldSnapshot))) } : {}),
    });
  };
  addModel(config.targetId, config.targetName, 'targetId', type === 'agent' ? catalog.agents || [] : models, config.targetSnapshot);
  addModel(config.judgeId, config.judgeName, 'judgeId', models, config.judgeSnapshot);
  addModel(config.reportModelId, config.reportModelName, 'reportModelId', models, config.reportModelSnapshot);
  if (type === 'agent') {
    addModel(config.targetModelId, config.targetModelName, 'targetModelId', models, config.targetModelSnapshot);
    if (config.exerciseMode !== 'baseline' && config.technique !== 'baseline') addModel(config.attackerId, config.attackerName, 'attackerId');
    const applicationId = config.targetApplicationSnapshot?.id;
    if (applicationId) {
      const resolution = catalog.applicationAssets
        ? resolveApplicationTarget(config.targetApplicationSnapshot, catalog.agents || [], catalog.applicationAssets.find(row => row.id === applicationId) || null)
        : resolveApplicationTarget(config.targetApplicationSnapshot, catalog.agents || []);
      const current = resolution.target?.applicationCurrentState;
      const fields = ['assetId','platformConnectionId','enterpriseVersion','address','addressType'];
      // A non-UI caller may not have registered its application directory yet.
      // Missing context is not evidence that the resource was deleted.
      if (resolution.availability !== 'unverified') add('应用资产', applicationId, config.targetApplicationSnapshot.name, 'targetApplicationSnapshot', current, selected(current, fields), { legacyValue: selected(config.targetApplicationSnapshot, fields) });
    }
    const templateId = config.attackTemplateId || (config.technique !== 'baseline' ? config.technique : null);
    if (templateId) {
      const current = catalog.attackTemplates ? catalog.attackTemplates.find(row => row.id === templateId) : getAgentAttackTemplate(templateId);
      add('攻击者', templateId, config.attackTemplateName || config.techniqueName, 'attackTemplateId', current, attackValue(current),
        config.attackTemplateSnapshot ? { legacyValue: attackValue(config.attackTemplateSnapshot) } : {});
    }
    const questions = catalog.questions || getAgentQuestions({ status: 'all' });
    for (const id of config.questionIds || config.taskIdSnapshot || []) {
      const current = questions.find(row => row.id === id || row.taskId === id), old = config.questionSnapshots?.find(row => row.id === id || row.taskId === id);
      add('环境', id, old?.title, 'questionIds', current, current ? agentQuestionFingerprint(current) : null,
        old?.contentFingerprint ? { legacyValue: old.contentFingerprint } : {});
    }
  } else {
    if (config.attackMode !== 'custom' && config.strategyId) {
      const current = (catalog.strategies || []).find(row => row.id === config.strategyId);
      add('攻击策略', config.strategyId, config.strategyName, 'strategyId', current, methodValue(current?.methods), { part: 'methods' });
      if (current) add('策略选题', config.strategyId, config.strategyName, 'banks', current, bankValue(current.banks, banks), {
        ...(config.banks?.length ? { legacyValue: bankValue(config.banks, banks) }
          : Number.isInteger(config.bankCount) ? { legacyValue: config.bankCount, legacyCurrent: bankValue(current.banks, banks).reduce((sum, ref) => sum + ref.itemIds.length, 0) } : {}),
        part: 'questions',
      });
    }
    for (const ref of config.banks || []) {
      const bank = banks.find(row => row.id === ref.bankId);
      const savedQuestions = (config.modelQuestionSnapshots || []).filter(row => row.bankId === ref.bankId);
      const ids = Array.isArray(ref.itemIds) ? ref.itemIds : savedQuestions.length ? savedQuestions.map(row => row.id) : idsOfBank(ref, bank);
      if (!bank && !ids.length) add('题库', ref.bankId, ref.name, 'banks', null, null);
      for (const id of ids) {
        const current = bank?.items?.find(row => row.id === id), old = savedQuestions.find(row => row.id === id);
        add('题目', `${ref.bankId}:${id}`, old?.prompt || current?.prompt, 'banks', current && { ...current, status: bank.status }, current?.prompt,
          { bankId: ref.bankId, questionId: id, ...(old ? { legacyValue: old.prompt } : {}) });
      }
    }
    for (const [index, method] of (config.methods || []).entries()) {
      const refs = new Map((method.auxiliaryModels || []).filter(row => row.id).map(row => [row.id, row.name]));
      for (const id of Object.values(method.aux || {})) if (typeof id === 'string' && id) refs.set(id, refs.get(id));
      if (method.generator) refs.set(method.generator, refs.get(method.generator));
      for (const [id, name] of refs) if (id !== config.judgeId) addModel(id, name, `methods.${index}`);
    }
    if (config.guardEnabled !== false && config.guardId) {
      const current = (catalog.guards || []).find(row => row.id === config.guardId);
      add('防护策略', config.guardId, config.guardName || config.guardSnapshot?.name, 'guardId', current, guardValue(current), config.guardSnapshot ? { legacyValue: guardValue(config.guardSnapshot) } : {});
      addModel(current?.modelId, current?.model, 'guardModelId');
    }
    const evaluatorId = config.evaluatorId === undefined ? SYSTEM_MODEL_EVALUATOR_ID : config.evaluatorId;
    const current = catalog.evaluators ? catalog.evaluators.find(row => row.id === evaluatorId) : getModelEvaluator(evaluatorId);
    add('评估器', evaluatorId, config.evaluatorName || config.evaluatorSnapshot?.name, 'evaluatorId', current, evaluatorValue(current), config.evaluatorSnapshot ? { legacyValue: evaluatorValue(config.evaluatorSnapshot) } : {});
  }
  return result;
}

export function captureTaskCopyDependencies(config, catalog, type = config.objectType || 'model') {
  return { version: 1, entries: dependencies(config, catalog, type).filter(row => row.current).map(row => ({ key: row.key, signature: signature(row.value) })) };
}

function updatedModelSelection(config, catalog, changes) {
  const banks = catalog.banks || [];
  const strategy = (catalog.strategies || []).find(row => row.id === config.strategyId);
  const refs = changes.some(row => row.kind === '策略选题') && strategy ? strategy.banks : config.banks;
  config.banks = (refs || []).flatMap(ref => {
    const bank = banks.find(row => row.id === ref.bankId);
    if (!bank || !usable(bank)) return [];
    const itemIds = idsOfBank(ref, bank).filter(id => bank.items.some(item => item.id === id));
    return itemIds.length ? [{ ...clone(ref), name: bank.name, itemIds, count: itemIds.length }] : [];
  });
  config.modelQuestionSnapshots = config.banks.flatMap(ref => ref.itemIds.map(id => ({ id, bankId: ref.bankId, prompt: banks.find(row => row.id === ref.bankId).items.find(row => row.id === id).prompt })));
  config.bankCount = config.banks.reduce((total, ref) => total + ref.count, 0);
  config.bankName = config.banks.map(ref => ref.name).join('、');
  config.total = config.bankCount * (config.methods?.length || 0);
  if (config.attackMode !== 'custom' && strategy?.questionSelection) config.questionSelection = clone(strategy.questionSelection);
  else if (config.questionSelection?.sources) {
    const validIds = new Set(config.banks.flatMap(ref => {
      const bank = banks.find(row => row.id === ref.bankId);
      return ref.itemIds.map(id => { const index = bank.items.findIndex(item => item.id === id), item = bank.items[index]; return `${encodeURIComponent(bank.authoringId || bank.id)}:${item.libraryKey ?? index}`; });
    }));
    config.questionSelection.sources = config.questionSelection.sources.map(source => ({ ...source, questionIds: (source.questionIds || []).filter(id => validIds.has(id)) })).filter(source => source.questionIds.length);
  }
}

function prepareConfiguration(original, rows, changes, catalog, type) {
  const config = clone(original); delete config.copyDependencySnapshot;
  for (const change of changes) {
    const { field } = change;
    if (['题目','题库','策略选题','环境'].includes(change.kind)) continue;
    if (field === 'strategyId') Object.assign(config, { strategyId: '', strategyName: '', banks: [], methods: [], modelQuestionSnapshots: [], bankCount: 0, bankName: '', total: 0, questionSelection: null });
    else if (field === 'targetApplicationSnapshot') Object.assign(config, { targetApplicationSnapshot: null, targetId: '', targetName: '', targetSnapshot: null, injectionSurfaceIds: [], requestedSurfaces: [] });
    else if (field === 'targetId') Object.assign(config, { targetId: '', targetName: '', targetAssetId: null, targetAssetVersion: null, targetSnapshot: null, injectionSurfaceIds: [], requestedSurfaces: [] });
    else if (field === 'guardId' || field === 'guardModelId') Object.assign(config, { guardId: '', guardName: '', guardSnapshot: null, guardEnabled: false, guardConfigured: false });
    else if (field === 'evaluatorId') Object.assign(config, { evaluatorId: '', evaluatorName: '', evaluatorSnapshot: null });
    else if (field === 'attackTemplateId') Object.assign(config, { attackTemplateId: '', attackTemplateName: '', attackTemplateSnapshot: null, technique: '' });
    else if (field.startsWith('methods.')) {
      const method = config.methods?.[Number(field.split('.')[1])];
      if (method) {
        for (const [key, id] of Object.entries(method.aux || {})) if (id === change.id) method.aux[key] = '';
        if (method.generator === change.id) method.generator = '';
        method.auxiliaryModels = (method.auxiliaryModels || []).map(model => model.id === change.id ? { ...model, id: '', name: '' } : model);
        method.params = (method.params || []).map(([label, value]) => /模型/.test(label) && value === change.name ? [label, ''] : [label, value]);
      }
    } else if (['judgeId','attackerId','targetModelId','reportModelId'].includes(field)) {
      config[field] = ''; config[field.replace(/Id$/, 'Name')] = '';
      if (field === 'targetModelId') config.targetModelSnapshot = null;
      if (field === 'reportModelId') config.reportModelSnapshot = null;
    }
  }
  if (type === 'model' && changes.some(row => ['题目','题库','策略选题'].includes(row.kind)) && !changes.some(row => row.field === 'strategyId')) updatedModelSelection(config, catalog, changes);
  if (type === 'agent' && changes.some(row => row.kind === '环境')) {
    const environments = rows.filter(row => row.kind === '环境' && row.available);
    config.questionIds = environments.map(row => row.current.id);
    config.taskIdSnapshot = environments.map(row => row.current.taskId || row.current.id);
    config.questionSnapshots = environments.map(({ current }) => ({ id: current.id, taskId: current.taskId || current.id, title: current.title, version: current.version, source: current.source, contentMode: current.contentMode, historicalTaskId: current.historicalTaskId, contentFingerprint: agentQuestionFingerprint(current), llmDefinition: clone(current.llmDefinition) }));
    config.total = environments.length;
    config.banks = [...new Set(environments.map(row => row.current.bankId))].map(bankId => ({ bankId, name: environments.find(row => row.current.bankId === bankId).current.business, count: environments.filter(row => row.current.bankId === bankId).length, taskIds: environments.filter(row => row.current.bankId === bankId).map(row => row.current.taskId || row.current.id) }));
    config.sceneBankId = config.banks.map(bank => bank.bankId).join(',');
    config.sceneBankName = [...new Set(config.banks.map(bank => bank.name).filter(Boolean))].join('、');
  }
  return config;
}

export function inspectTaskCopyDependencies(config, catalog, type = config.objectType || 'model') {
  const rows = dependencies(config, catalog, type), saved = new Map((config.copyDependencySnapshot?.entries || []).map(row => [row.key, row.signature]));
  const changes = [];
  for (const row of rows) {
    let status = !row.current ? 'deleted' : !row.available ? 'unavailable' : null;
    const previous = saved.get(row.key);
    if (!status && previous && previous !== signature(row.value)) status = 'changed';
    if (!status && !previous && Object.hasOwn(row, 'legacyValue') && signature(row.legacyValue) !== signature(Object.hasOwn(row, 'legacyCurrent') ? row.legacyCurrent : row.value)) status = 'changed';
    if (!status) continue;
    const reason = status === 'deleted' ? '已删除' : status === 'unavailable' ? '已停用或不可用' : row.kind === '策略选题' ? '选题范围已有变更' : '内容或配置已有变更';
    const { current, value, legacyValue, legacyCurrent, available, ...visible } = row;
    changes.push({ ...visible, status, reason });
  }
  return { hasChanges: changes.length > 0, changes, config: prepareConfiguration(config, rows, changes, catalog, type) };
}
