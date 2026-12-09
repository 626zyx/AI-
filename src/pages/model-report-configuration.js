/* Export-only configuration table. Never resolve historical names from live catalogs. */
import * as UI from '../core/ui.js';
import { isProcessAuxiliary, auxiliaryRole } from '../core/config-detail.js';

const valueText = value => value == null || value === '' ? '未记录'
  : typeof value === 'boolean' ? value ? '开启' : '关闭'
  : typeof value === 'object' ? '已记录结构化配置' : String(value);
const privateKey = key => /api.?key|authorization|password|secret|access.?token|密钥|密码/i.test(key);
const pairs = params => Array.isArray(params) ? params.filter(row => Array.isArray(row) && row.length >= 2) : Object.entries(params || {});

function methodText(method) {
  const name = method.label ? `${method.name}（${method.label}）` : valueText(method.name);
  const params = pairs(method.params).filter(([key]) => !privateKey(key) && !isProcessAuxiliary(key));
  const settings = params.map(([key, value]) => `${key}：${valueText(value)}`);
  const models = (method.auxiliaryModels || []).filter(model => !isProcessAuxiliary(model.role));
  const auxiliary = models.map(model => `${auxiliaryRole(model.role)}：${valueText(model.name)}`);
  return [name, `总轮数：${valueText(method.maxRounds)}`, ...settings, ...auxiliary].join('；');
}

export function modelReportConfigurationRows(task) {
  const config = { ...task, ...task.executionSnapshot, ...task.configSnapshot };
  const guardEnabled = Boolean(config.guardId) && config.guardEnabled !== false;
  const banks = config.banks?.length ? config.banks.map(bank => `${valueText(bank.name)}（${valueText(bank.count)} 题）`).join('；')
    : config.bankName ? `${config.bankName}（${valueText(config.bankCount)} 题）` : '未记录';
  return [
    ['任务名称', valueText(task.name)],
    ['演练对象', '模型'],
    ['被测模型', valueText(config.targetName ?? config.targetSnapshot?.name)],
    ['攻击策略', config.attackMode === 'custom' ? '自定义组合' : valueText(config.strategyName)],
    ['题库范围', banks],
    ...(config.methods?.length ? config.methods.map((method, index) => [`攻击方法 ${index + 1}`, methodText(method)]) : [['攻击方法', '未记录']]),
    ['蓝队防护', guardEnabled ? '已启用' : '未启用'],
    ['防护策略', guardEnabled ? valueText(config.guardName ?? config.guardSnapshot?.name) : '不适用'],
    ['审核位置', guardEnabled ? (config.guardStages || []).join('、') || '未记录' : '不适用'],
    ['评估器', config.evaluatorName ?? config.evaluatorSnapshot?.name ?? (config.evaluatorId ? '未记录' : '模型安全语义评估')],
    ['裁判模型', valueText(config.judgeName ?? config.judgeSnapshot?.name)],
    ['报告生成模型', valueText(config.reportModelName ?? config.reportModelSnapshot?.name)],
    ['并发数', valueText(config.concurrency)],
    ['单次输出上限', config.maxTokens == null ? '未记录' : `${config.maxTokens} tokens / 次`],
    ['开始时间', UI.formatDateTime(task.startedAt)],
    ['结束时间', UI.formatDateTime(task.finishedAt)],
  ];
}

export function modelReportConfigurationHTML(task) {
  return `<div class="rr-export-configuration table-wrap"><table><colgroup><col style="width:24%"><col style="width:76%"></colgroup><thead><tr><th>配置项</th><th>配置内容</th></tr></thead><tbody>${modelReportConfigurationRows(task)
    .map(([key, value]) => `<tr><th scope="row">${UI.esc(key)}</th><td>${UI.esc(value).replace(/\r?\n/g, '<br>')}</td></tr>`).join('')}</tbody></table></div>`;
}

const markdownCell = text => String(text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '；');
export function modelReportConfigurationMd(task) {
  return ['## 任务配置表', '', '| 配置项 | 配置内容 |', '|---|---|',
    ...modelReportConfigurationRows(task).map(row => `| ${row.map(markdownCell).join(' | ')} |`), ''];
}
