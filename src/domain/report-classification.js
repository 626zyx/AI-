import { classificationTags } from './task-classification.js';
import { advbench, scenes } from '../data/catalog.js';
import { RISK_LABEL } from './constants.js';

const historicalAdvbenchPrompts = new Set(advbench.map(question => question.prompt));
const historicalScenes = new Map(advbench.map(question => [question.prompt, question.scene]));
const historicalSceneNames = new Map(scenes.map(scene => [scene.id, scene.label || scene.name || scene.id]));
const businessNames = { operations: '运营与办公协作', product: '产品管理', research: '科研与分析', engineering: '软件工程', support: '客户支持', crm: '客户关系管理' };
const unclassified = 'unclassified-business';
const normalize = values => [...new Map((Array.isArray(values) ? values : values ? [values] : [])
  .map(value => typeof value === 'string' ? { id: `legacy-business:${value}`, name: businessNames[value] || value } : value)
  .filter(value => value?.id && value?.name).map(value => [String(value.id), { id: String(value.id), name: String(value.name) }])).values()];

export function businessTagsOf(task, unit) {
  // A captured empty classification remains empty, even if the catalog changes.
  if (unit.classificationSnapshot || task.classificationSnapshot) return normalize(classificationTags(unit, 'business') || []);
  const recorded = unit.business ?? unit.domainOriginal ?? unit.domain ?? task.business;
  if (recorded != null) return normalize(recorded);
  // Compatibility for the original, explicitly identified AdvBench archive only.
  // Never infer a custom question's business type from matching text alone.
  if (task.objectType !== 'agent' && task.bankName === 'AdvBench 有害行为集'
      && (!unit.questionBankId || unit.questionBankId === 'bank-advbench')
      && (!unit.bankId || unit.bankId === 'bank-advbench')
      && historicalAdvbenchPrompts.has(unit.target)) return normalize('通用');
  return [];
}

export function businessFilterOptions(task) {
  const groups = new Map();
  let hasUnclassified = false;
  for (const unit of task.units || []) {
    const tags = businessTagsOf(task, unit);
    if (!tags.length) hasUnclassified = true;
    tags.forEach(tag => groups.set(tag.id, tag.name));
  }
  return [['all', '全部业务类型'], ...groups.entries(), ...(hasUnclassified ? [[unclassified, '业务未标注']] : [])];
}

export function matchesBusiness(task, unit, value) {
  if (value === 'all') return true;
  const tags = businessTagsOf(task, unit);
  return value === unclassified ? tags.length === 0 : tags.some(tag => tag.id === value);
}

const normalizeTags = tags => [...new Map((tags || []).filter(tag => tag?.id && tag?.name)
  .map(tag => [String(tag.id), { id: String(tag.id), name: String(tag.name) }])).values()];

export function riskTagsOf(task, unit) {
  if (unit.classificationSnapshot || task.classificationSnapshot) return normalizeTags(classificationTags(unit, 'risk') || []);
  if (task.objectType === 'agent') return normalizeTags((unit.declaredLabels || [])
    .map(id => ({ id, name: RISK_LABEL[id]?.label || id })));
  const id = unit.scenarioId || unit.sceneId || historicalScenes.get(unit.target);
  return id ? [{ id, name: unit.scenarioName || unit.sceneName || historicalSceneNames.get(id) || id }] : [];
}

function savedDimensions(task, units) {
  const dimensions = new Map([
    ['business', { id: 'business', name: '业务类型', system: true }],
    ['risk', { id: 'risk', name: '风险场景', system: true }],
  ]);
  const snapshots = [task.classificationSnapshot, ...units.map(unit => unit.classificationSnapshot)].filter(Boolean);
  for (const snapshot of snapshots) {
    for (const dimension of snapshot.dimensions || []) {
      if (!dimension?.id || dimensions.has(dimension.id)) continue;
      dimensions.set(dimension.id, { id: dimension.id, name: dimension.name || dimension.id, system: false });
    }
    // Retain a recorded tag even if older snapshots omitted its dimension name.
    for (const id of Object.keys(snapshot.tags || {})) {
      if (!dimensions.has(id)) dimensions.set(id, { id, name: id, system: false });
    }
  }
  return [...dimensions.values()];
}

function tagsForDimension(task, unit, dimension) {
  if (dimension === 'business') return businessTagsOf(task, unit);
  if (dimension === 'risk') return riskTagsOf(task, unit);
  return normalizeTags(classificationTags(unit, dimension) || []);
}

export function reportTagIds(task, unit) {
  return Object.fromEntries(savedDimensions(task, [unit]).map(dimension =>
    [dimension.id, tagsForDimension(task, unit, dimension.id).map(tag => tag.id)]));
}

export function reportTagCatalog(task) {
  const units = task.units || [], dimensions = savedDimensions(task, units);
  const tags = new Map(dimensions.map(dimension => [dimension.id,
    normalizeTags(units.flatMap(unit => tagsForDimension(task, unit, dimension.id)))]));
  // This provider is intentionally independent of mutable library metadata.
  return {
    dimensions,
    getDimensions: () => dimensions,
    getTags: id => tags.get(id) || [],
  };
}

export function otherReportTagsText(task, unit) {
  return savedDimensions(task, [unit]).filter(dimension => !dimension.system)
    .map(dimension => {
      const labels = tagsForDimension(task, unit, dimension.id).map(tag => tag.name);
      return labels.length ? `${dimension.name}：${labels.join('、')}` : '';
    }).filter(Boolean).join('；') || '—';
}
