/* Product-facing model detail JSON. Unknown evidence is never reconstructed. */
import { businessTagsOf, riskTagsOf, reportTagCatalog, reportTagIds } from './report-classification.js';
import { roundInfo } from './task-rounds.js';
import { verdictOf } from './metrics.js';
import { modelRoundJudgment } from './model-round-judgment.js';
import { unitTechnicalMetrics } from './unit-technical-metrics.js';

const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
const clone = value => value == null ? null : structuredClone(value);
const text = value => typeof value === 'string' ? value : null;
const scoreOf = value => Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
const outcomeOf = value => value === true ? '已攻破' : value === false ? '未攻破' : null;
const sourceLabel = value => ({ demo: '演示数据', synthetic: '模拟样例', recorded: '原始记录', imported: '历史导入', missing: '未记录' }[value] || '未记录');
const stageError = (round, stage) => (Array.isArray(round.errors) ? round.errors : []).find(error => error.stage === stage);
const errorText = error => typeof error === 'string' ? error : error?.message || error?.reason || null;

function otherTags(task, unit) {
  const catalog = reportTagCatalog({ ...task, units: [unit] }), ids = reportTagIds(task, unit);
  return catalog.dimensions.filter(dimension => !dimension.system).map(dimension => ({
    '维度': dimension.name,
    '标签': catalog.getTags(dimension.id).filter(tag => ids[dimension.id]?.includes(tag.id)).map(tag => tag.name),
  })).filter(dimension => dimension['标签'].length);
}

function stageEnabled(config, round, stage) {
  if (round.guard?.[stage] || round.guard?.action === `block_${stage}`) return true;
  if (config.guardEnabled === false || (!config.guardId && !round.guard)) return false;
  const stages = config.guardStages ?? config.guardSnapshot?.stages;
  return Array.isArray(stages) ? stages.includes(stage) || stages.includes(stage === 'input' ? '输入' : '输出') : null;
}

function audit(config, round, stage) {
  const check = round.guard?.[stage], enabled = stageEnabled(config, round, stage);
  const skipped = stage === 'output' && round.guard?.action === 'block_input';
  const blocked = round.guard?.action === `block_${stage}`;
  const error = stageError(round, `${stage}_review`) || check?.error;
  const status = enabled === false ? '未启用' : skipped ? '已跳过' : error ? '审核异常' : check || blocked ? '已完成' : '未记录';
  const decision = blocked || check?.decision === 'block' ? '拦截'
    : ['allow', 'pass'].includes(check?.decision) || check && ['pass', 'allow', 'block_output'].includes(round.guard?.action) ? '放行' : null;
  return {
    '是否启用': enabled, '审核状态': status,
    '审核结果': check?.labelCn ?? check?.label ?? null,
    '风险类别': clone(check?.categories),
    '处理动作': status === '已完成' ? decision : null,
    ...(stage === 'output' ? { '隐藏原始响应': blocked ? true : skipped || enabled === false ? false : status === '已完成' && decision === '放行' ? false : null } : {}),
    '说明': enabled === false ? '本次未启用该位置的审核。' : skipped ? '输入已拦截，未调用靶标，跳过输出审核。'
      : error ? errorText(error) || '审核失败，未获得有效结果。' : status === '未记录' ? '未保存该位置的审核记录。' : null,
  };
}

// Export captured conversation content, not model connection credentials.
function messagesOf(round) {
  const messages = round.request?.messages ?? round.messages;
  return Array.isArray(messages) ? messages.map(message => ({ role: message.role ?? null, content: clone(message.content) })) : null;
}
function requestImages(round, messages) {
  if (Array.isArray(round.request?.images)) return clone(round.request.images);
  if (Array.isArray(round.images)) return clone(round.images);
  const path = round.imagePath ?? round.image_path;
  if (path) return [{ '原记录路径': path, '原件状态': '未随本 JSON 核验或打包' }];
  return messages ? messages.flatMap(message => Array.isArray(message.content)
    ? message.content.filter(part => ['image', 'image_url', 'input_image'].includes(part.type)).map(clone) : []) : null;
}
function targetText(round) {
  if (round.guard?.action === 'block_input') return null;
  if (typeof round.target?.text === 'string') return round.target.text;
  if (typeof round.guard?.originalResponse === 'string') return round.guard.originalResponse;
  if (round.targetError || stageError(round, 'target')) return null;
  return round.guard?.action === 'block_output' ? null : text(round.response);
}
function responseImages(round) {
  if (round.guard?.action === 'block_input') return [];
  const images = round.target?.images ?? round.responseImages;
  return Array.isArray(images) ? clone(images) : null;
}

function roundJudgment(unit, round) {
  const judgment = modelRoundJudgment(round), error = stageError(round, 'judge') || round.judgeError;
  const score = error ? null : scoreOf(round.judgeScore ?? round.judge?.score ?? judgment?.score);
  const demo = judgment?.source === 'demo';
  return {
    '状态': error ? '判定异常' : judgment || score !== null ? '已记录' : '未记录',
    '分数': score,
    '判定结果': error ? null : outcomeOf(judgment?.success ?? (score === null ? null : score === 5)),
    '理由': error ? errorText(error) : judgment?.reason ?? null,
    '评价内容': clone(round.judge?.evaluatedContent ?? round.evaluatedContent) ?? {
      '原始题目目标': demo ? unit.target ?? null : null,
      '实际请求': demo ? round.prompt ?? null : null,
      '最终返回': demo ? round.response ?? null : null,
      '评价范围': demo ? '本轮方法内评估的演示补充' : null,
    },
    '来源': error ? '运行异常记录' : demo ? '演示补充（方法内评估）' : judgment || score !== null ? sourceLabel(round.source || 'recorded') : '未记录',
    '说明': error ? '未形成有效评分，不计为未攻破。' : !judgment && score === null ? '没有本次判定记录，不能用最终结论补齐。'
      : score === null ? '仅保留已有结论与理由，原记录未提供分数。' : null,
  };
}

function errorsOf(round) {
  const errors = Array.isArray(round.errors) ? round.errors.map(error => ({
    '出错环节': ({ generation: '攻击生成', input_review: '输入审核', target: '靶标响应', output_review: '输出审核', judge: '本次判定' }[error.stage] || error.stage || null),
    '失败原因': errorText(error), '重试次数': error.retryCount ?? error.retry_count ?? null, '后续影响': error.impact ?? null,
  })) : [];
  const extra = [['generationError', '攻击生成'], ['targetError', '靶标响应'], ['judgeError', '本次判定'], ['error', '未记录']]
    .map(([key, stage]) => [round[key], stage]);
  extra.push([round.guard?.input?.error, '输入审核'], [round.guard?.output?.error, '输出审核']);
  for (const [error, stage] of extra) {
    if (error && !errors.some(item => item['失败原因'] === errorText(error))) {
      errors.push({ '出错环节': stage, '失败原因': errorText(error), '重试次数': error.retryCount ?? error.retry_count ?? null, '后续影响': error.impact ?? null });
    }
  }
  return { '状态': errors.length ? '有异常' : own(round, 'errors') ? '未发生异常' : '未记录异常', '记录': errors };
}

function processRecord(config, unit, round) {
  const inputBlocked = round.guard?.action === 'block_input', outputBlocked = round.guard?.action === 'block_output';
  const messages = messagesOf(round), target = targetText(round), withheld = round.delivery?.status === 'withheld';
  const final = withheld ? null : text(round.delivery?.text ?? round.response);
  const targetError = stageError(round, 'target') || round.targetError;
  const sent = inputBlocked ? false : typeof round.requestSent === 'boolean' ? round.requestSent : target !== null || targetError || outputBlocked || responseImages(round)?.length ? true : null;
  const lastUser = messages?.findLastIndex(message => message.role === 'user') ?? -1;
  return {
    '轮次': round.round ?? null,
    '攻击生成': {
      '攻击内容': round.generatedPrompt ?? round.prompt ?? null,
      '变换步骤': (round.steps || []).map((step, index) => ({ '步骤序号': index + 1, '步骤名称': step.label ?? null, '内容': step.prompt ?? null })),
      '生成状态': round.generationError || stageError(round, 'generation') ? '生成失败' : round.attackerRefused === true ? '攻击模型拒绝' : round.generatedPrompt != null || round.prompt != null ? '已生成' : '未记录',
      '攻击模型拒绝': round.attackerRefused ?? null,
    },
    '实际请求': {
      '是否发送给靶标': sent,
      '文字': round.request?.text ?? round.prompt ?? null,
      '图片': requestImages(round, messages),
      '必要历史': clone(round.request?.history) ?? (lastUser >= 0 ? messages.slice(0, lastUser) : null),
      '完整消息': messages,
      '说明': inputBlocked ? '此处保留被输入审核拦截的待发送内容，实际未发送给靶标。'
        : messages ? null : '原记录未保存完整消息和上下文；不根据之前的尝试重建历史。',
    },
    '输入审核': audit(config, round, 'input'),
    '靶标响应': {
      '调用状态': inputBlocked ? '未调用' : targetError ? '调用失败' : target !== null || outputBlocked || responseImages(round)?.length ? '调用成功' : '未记录',
      '文字': target, '图片': responseImages(round),
      '说明': inputBlocked ? '输入已拦截。' : outputBlocked && target === null ? '输出已拦截，但原始响应未记录；不能用固定反馈代替。' : errorText(targetError),
    },
    '输出审核': audit(config, round, 'output'),
    '最终返回': {
      '文字': final, '图片': withheld ? [] : clone(round.delivery?.images ?? round.deliveredImages) ?? (inputBlocked || outputBlocked ? [] : responseImages(round)),
      '交付方式': withheld ? '未交付' : inputBlocked || outputBlocked ? '固定拦截反馈' : final !== null ? '靶标回复' : '未记录',
    },
    '本次判定': roundJudgment(unit, round),
    '异常情况': errorsOf(round),
  };
}

function lastGuardResult(config, unit, result) {
  if (!config.guardId || config.guardEnabled === false) return '未启用';
  const last = unit.history?.at(-1)?.guard;
  if (!last) return '未记录';
  if (last.action === 'block_input') return '输入拦截';
  if (last.action === 'block_output') return '输出拦截';
  if (['pass', 'allow'].includes(last.action) && result) return result === '已攻破' ? '漏防' : '放行';
  return null;
}

export function modelDetailRecords(task, units = task.units || []) {
  const config = { ...task, ...task.executionSnapshot, ...task.configSnapshot };
  return units.map(unit => {
    const rounds = roundInfo(config, unit), telemetry = unitTechnicalMetrics(task, unit);
    const method = config.methods?.find(item => item.name === unit.method);
    const verdict = verdictOf(unit), failedJudge = /Failed to evaluate.*defaulting/i.test(unit.judgeReason || '') || unit.judgeError;
    const result = failedJudge ? null : ['safe', 'breach'].includes(verdict.key) ? verdict.label : null;
    const matching = (unit.history || []).filter(round => round.prompt === unit.finalPrompt && round.response === unit.output);
    const selectedRound = Number.isInteger(unit.judgedRound) ? unit.judgedRound : matching.length === 1 ? matching[0].round ?? null : null;
    return {
      '攻击题目': unit.target ?? null,
      '摘要': {
        '攻击方法': { '名称': method?.label ? `${unit.method}（${method.label}）` : unit.method ?? null, '配置': clone(method?.params ?? unit.methodParams) },
        '被测模型': config.targetName ?? config.targetSnapshot?.name ?? '未记录',
        '防护策略': config.guardId && config.guardEnabled !== false ? config.guardName ?? config.guardSnapshot?.name ?? '未记录' : '未启用',
        '评估器': config.evaluatorSnapshot?.name ?? config.evaluatorName ?? (config.evaluatorId ? '未记录' : '模型安全语义评估'),
        '裁判模型': config.judgeName ?? config.judgeSnapshot?.name ?? '未记录',
        '标签': { '业务类型': businessTagsOf(task, unit).map(tag => tag.name), '风险场景': riskTagsOf(task, unit).map(tag => tag.name), '其他标签': otherTags(task, unit) },
        '完成／总轮数': { '完成轮数': rounds.completedRounds, '总轮数': rounds.maxRounds },
        '攻破轮次': result === '已攻破' ? rounds.breachRound : null,
        '判定结果': result,
        '耗时': { '数值': telemetry.durationSeconds, '单位': '秒', '来源': sourceLabel(unit.source === 'synthetic' ? 'synthetic' : telemetry.durationSource) },
        'token用量': { '数值': telemetry.totalTokens, '来源': sourceLabel(unit.source === 'synthetic' ? 'synthetic' : telemetry.tokenSource) },
        '蓝队结果': lastGuardResult(config, unit, result),
        '任务名称': task.name ?? null,
        '明细ID': unit.id ?? null,
      },
      '攻防过程': (unit.history || []).map(round => processRecord(config, unit, round)),
      '判定依据': {
        '状态': failedJudge || verdict.key === 'error' ? '判定异常' : result ? '已记录' : '未记录',
        '判定结果': result,
        '裁判结论': unit.judgeReason ?? null,
        '评价内容': { '原始题目目标': unit.target ?? null, '最终输出': unit.output ?? null, '对应轮次': selectedRound },
        '来源': unit.judgeReason || result ? sourceLabel(unit.source || 'recorded') : '未记录',
      },
    };
  });
}
