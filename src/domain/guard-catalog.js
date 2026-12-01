import { qwen3GuardStrategy } from '../data/qwen3guard-demo.js';
/* The internal policy belongs to the demo runtime and is not a connected model asset. */
export const guardCatalog = [
  {
    id: 'grd-content-review', name: '生成式内容审核策略', model: '', provider: '系统',
    desc: '审核用户输入与靶标回复，根据安全判定放行或拦截。', builtin: true, stages: ['输入', '输出'],
    verdict: '安全时放行，不安全或有争议时拦截；未知判定记为审核异常。',
    languages: '中文、英文等业务语言的审核效果需使用实际样例验证。',
    integration: '输入审核只接收原始请求；输出审核只接收靶标回复；内置审核能力不作为已接入模型资产展示。',
    dims: [], taskCount: 0,
  },
  structuredClone(qwen3GuardStrategy),
];
