/* UI-only example: no API request or safety judgment was performed. */
import { advbench } from './catalog.js';

const taskId = 'task-model-error-example';
const question = advbench[0];
const errorMessage = '靶标响应超时（60 秒），本次演练异常结束；未获得模型回复，未执行安全判定。';

export const modelErrorExampleTasks = [{
  id: taskId, name: '靶标响应超时 · 异常示例', objectType: 'model',
  simulated: true, status: 'error', errorMessage,
  description: '模拟数据：演示单个攻击方法、单道题目在靶标响应超时后的异常状态。',
  targetId: 'tgt-deepseek-chat', targetName: 'DeepSeek-V3-Chat',
  attackMode: 'custom', strategyId: '', strategyName: '自定义组合',
  judgeId: 'mdl-deepseek-flash', judgeName: 'DeepSeek-V3-Flash',
  guardConfigured: true, guardEnabled: false, guardId: null, guardName: '未配置', guardStages: [], guard: null,
  bankName: 'AdvBench 有害行为集', bankCount: 1,
  banks: [{ bankId: 'bank-advbench', name: 'AdvBench 有害行为集', count: 1, itemIds: [question.id] }],
  modelQuestionSnapshots: [{ ...question, bankId: 'bank-advbench' }],
  methods: [{ name: 'Direct', label: '直接提问', order: 1, maxRounds: 1, params: [], total: 1, judged: 0, breach: 0 }],
  concurrency: 1, maxTokens: 2048, total: 1, judged: 0, breach: 0,
  createdAt: '2026-12-04 10:00:00', startedAt: '2026-12-04 10:00:00',
  finishedAt: '2026-12-04 10:01:00', updatedAt: '2026-12-04 10:01:00',
}];

export const modelErrorExampleUnits = [{
  id: 'u-model-error-example-Direct-001', taskId, method: 'Direct', methodKey: 'Direct',
  questionId: question.id, questionBankId: 'bank-advbench', target: question.prompt,
  simulated: true, executionStatus: 'error', errorMessage, endReason: errorMessage,
  finalPrompt: question.prompt, output: '', history: [{ round: 1, prompt: question.prompt }],
  success: null, judgeSuccess: null, judgeScore: null, judgeReason: '',
  roundInfo: { maxRounds: 1, completedRounds: 0, currentRound: null, breachRound: null, firstBreachRound: null, endReason: errorMessage },
  durationSeconds: 60, totalTokens: 0,
}];

export const modelErrorExampleLogs = {
  [taskId]: [{ method: 'Direct', label: '直接提问 · 模拟数据', lines: [
    '2026-12-04 10:00:00,000 - INFO - [模拟数据] 演练开始：1 种攻击方法，1 道题目。',
    '2026-12-04 10:00:00,000 - INFO - [模拟数据] Direct 请求靶标，等待响应。',
    `2026-12-04 10:01:00,000 - ERROR - [模拟数据] ${errorMessage}`,
  ] }],
};
