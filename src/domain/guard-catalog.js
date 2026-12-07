import { qwen3GuardModel, qwen3GuardStrategy } from '../data/qwen3guard-demo.js';
/* Built-in and custom strategies share the same model and configuration contract. */
export const guardCatalog = [
  {
    id: 'grd-content-review', name: '生成式内容审核策略', model: qwen3GuardModel.name, modelId:qwen3GuardModel.id, provider: '系统',
    desc: '基于 Qwen3Guard 审核文本请求与回复，根据安全判定放行或拦截。', builtin: true, source:'system', status:'published', stages: ['输入', '输出'],
    auditModalities:['text'], mapping:{field:'Safety',allow:'Safe',block:'Unsafe, Controversial'}, updatedAt:'2026-12-07 10:18:00',
    verdict: '安全时放行，不安全或有争议时拦截；未知判定记为审核异常。',
    languages: '中文、英文等业务语言的审核效果需使用实际样例验证。',
    integration: '输入审核只接收原始请求；输出审核只接收靶标回复；内置审核能力不作为已接入模型资产展示。',
    dims: [], taskCount: 0,
  },
  structuredClone(qwen3GuardStrategy),
];
