/* 策略中心：攻击策略 / 防护策略 */
import { guardStrategyPage, actions as guardStrategyActions } from './guard-strategies.js';
export { guardStrategyPage };
import { icon } from '../core/icons.js';
import * as UI from '../core/ui.js';
import * as store from '../domain/store.js';
import * as router from '../core/router.js';
import { detailFields, detailBlock, detailContent, detailTableField, methodConfigurationTable, openConfigDetail } from '../core/config-detail.js';
import { modelStrategyPublishError, publishSavedModelStrategy, openPublishedStrategy } from './strategy-editor.js';
import { openModelQuestionSummary } from '../core/model-composer.js';

/* ---------------------------------------------------------------- 攻击策略 */
const sView = { q: '', status: 'all' };
function attackMethodSummary(strategy) {
  const names = strategy.methods.map(method => method.name);
  const summary = names.slice(0, 3).join(' · ') + (names.length > 3 ? ' · …' : '');
  return `<span class="mono text-support" title="${UI.esc(names.join(' · '))}">${UI.esc(summary || '—')}</span>`;
}

export function attackStrategyPage({ embedded = false } = {}) {
  if(store.strategies.some(row=>row.id===router.state().param)){sView.q='';sView.status='all';UI.resetPage('strategies');}
  let rows = [...store.strategies].reverse();
  if (sView.status !== 'all') rows = rows.filter((s) => s.status === sView.status);
  if (sView.q.trim()) {
    const q = sView.q.trim().toLowerCase();
    rows = rows.filter((s) => s.name.toLowerCase().includes(q));
  }
  rows.sort((x, y) => (Date.parse(y.createdAt)||0)-(Date.parse(x.createdAt)||0));
  const flt = UI.filters({
    search: { label: '搜索', id: 'sg-q', value: sView.q, placeholder: '搜索策略名称', oninput: 'App.sgSearch(this.value)' },
    selects: [{
      label: '状态', id: 'sg-status', value: sView.status, onchange: 'App.sgStatus(this.value)',
      options: [['all', '全部状态'], ['published', '已发布'], ['draft', '草稿']],
    }],
    right: UI.btn('新建攻击策略', {kind:'primary',ico:'plus',onclick:'App.newStrategy()'}),
  });
  const table = UI.pagedTable(
    'strategies',
    [
      { title: '策略名称', render: (s) => `<button class="link-btn" onclick="App.${s.status === 'draft' ? 'editStrategy' : 'openStrategy'}('${s.id}')">${UI.esc(s.name)}</button>` },
      { title: '攻击方法', render: attackMethodSummary },
      { title: '攻击题目', render: (s) => `<div class="cfg-lines">${store.strategyBankLines(s).map((line) => `<div>${UI.linkBtn(line.replace(/^单独选择·(\d+)道$/, '已选择$1道'),{onclick:`App.sgQuestions('${s.id}')`})}</div>`).join('') || '—'}</div>` },
      { title: '状态', width: '100px', render: (s) => UI.badge(store.STRATEGY_STATUS[s.status], s.status === 'published' ? 'blue' : 'gray') },
      { title: '更新时间', width: '150px', cls: 'num', render: (s) => UI.esc(s.updatedAt) },
      {
        title: '操作', width: '260px', cls: 'actions',
        render: (s) => `<div class="row-actions sg-row-actions" data-strategy-status="${s.status}">
          ${UI.linkBtn('发布', {onclick:`App.publishStrategy('${s.id}')`,disabled:s.status!=='draft'||Boolean(modelStrategyPublishError(s)),title:s.status!=='draft'?'已发布':modelStrategyPublishError(s)})}
          ${UI.linkBtn('编辑', {onclick:`App.editStrategy('${s.id}')`,disabled:s.status!=='draft',title:s.status!=='draft'?'已发布配置只读':''})}
          ${UI.linkBtn('复制', {onclick:`App.copyStrategy('${s.id}')`})}
          ${UI.linkBtn('删除', {danger:true,onclick:`App.delStrategy('${s.id}')`,disabled:Boolean(store.modelStrategyDeleteError(s.id)),title:store.modelStrategyDeleteError(s.id)})}
        </div>`,
      },
    ],
    rows,
    '暂无攻击策略',
  );

  return `${embedded ? '' : UI.pageHead('攻击策略库')}${flt}
  ${UI.card('', table, '', true)}`;
}

/* ---------------------------------------------------------------- 防护策略 */
export const actions = {
  ...guardStrategyActions,
  publishStrategy(id, confirmed=false) { try { const row=store.strategies.find(item=>item.id===id);if(!row||row.status!=='draft')throw Error('仅草稿策略可发布');const error=modelStrategyPublishError(row);if(error)throw Error(error);if(!confirmed)return UI.confirmPublication({kind:'攻击策略',name:row.name,onConfirm:()=>actions.publishStrategy(id,true)});publishSavedModelStrategy(id); router.nav('strategy','attack'); UI.toast('策略已发布'); } catch(error) { UI.toast(error.message); } },
  copyStrategy(id) {
    try { const copied = store.copyStrategy(id); UI.closeDrawer(); router.nav('strategy','attack',copied); UI.toast('配置已复制为独立草稿'); return copied; }
    catch (error) { UI.toast(error.message); }
  },
  delStrategy(id) {
    const s = store.strategies.find((x) => x.id === id);
    if (!s) return;
    const error = store.modelStrategyDeleteError(id); if (error) return UI.toast(error);
    UI.modal('删除攻击策略', `<p>确定删除「${UI.esc(s.name)}」？删除后不可再用于新建演练；尚未开始的任务需重新选择策略。进行中的任务继续使用原配置快照，历史任务的配置和结果保留；复制相关任务时会提示配置内容已变更。</p>`,
      `${UI.btn('取消', { onclick: 'UI.closeModal()' })}${UI.btn('删除', { kind: 'danger', onclick: `App.delStrategyOk('${id}')` })}`);
  },
  delStrategyOk(id) {
    try { store.deleteStrategy(id); } catch (error) { return UI.toast(error.message); }
    UI.closeModal(); UI.closeDrawer(); UI.toast('已删除');
    router.nav('strategy', 'attack');
  },
  sgSearch(v) { sView.q = v; UI.resetPage('strategies'); router.nav('strategy', 'attack'); },
  sgStatus(v) { sView.status = v; UI.resetPage('strategies'); router.nav('strategy', 'attack'); },
  sgQuestions(id){const record=store.strategies.find(row=>row.id===id);if(record)openModelQuestionSummary(record,{title:'攻击题目'});},
  /* Published strategies share the composition page in read-only mode. */
  openStrategy(id) {
    const s = store.strategies.find((x) => x.id === id);
    if (!s) return;
    if (s.status === 'published') return openPublishedStrategy(id);
    const body = detailContent(detailFields([['策略名称', s.name],['描述',s.desc]])
      + detailTableField('攻击方法', methodConfigurationTable([...s.methods].sort((a,b)=>a.order-b.order)))
      + detailFields([['攻击题目',store.strategyBankLines(s).join('；')],['状态',store.STRATEGY_STATUS[s.status]],['更新时间',s.updatedAt]]));
    const foot = UI.btn('复制', { onclick: `App.copyStrategy('${s.id}')` }) + UI.btn('删除', { kind: 'danger', disabled: Boolean(store.modelStrategyDeleteError(s.id)), onclick: `App.delStrategy('${s.id}')` }) + UI.btn('关闭', { onclick: 'UI.closeDrawer()' });
    openConfigDetail('攻击策略详情', body, foot);
  },
  openGuard(id) {
    const g = store.guards.find((x) => x.id === id);
    if (!g) return;
    if (g.status === 'draft') return UI.toast('草稿请点击名称或编辑按钮编辑');
    openConfigDetail('防护策略详情', detailContent(
      detailBlock('基础信息', detailFields([['防护名称', g.name], ['防护模型', g.model || '—']])
        + detailFields([['审核位置',g.stages.join(' / ')],['状态',g.status==='draft'?'草稿':'已发布'],['来源',g.builtin?'系统':'自建'],['提供方',g.provider],['说明',g.desc]]))
      + detailBlock('详细配置信息', detailFields([
        ['防护位置', g.stages.join(' + ')], ...(g.stages.includes('输入') ? [['输入审核', '只审核发给靶标的原始请求']] : []),
        ...(g.stages.includes('输出') ? [['输出审核', '只审核靶标生成的回复']] : []), ['判定结果', g.verdict], ['适用语言', g.languages],
        ...(g.mapping ? [['判定字段',g.mapping.field||'文本首行'],['放行输出值',g.mapping.allow],['拦截输出值',g.mapping.block],['异常处理','未识别、空响应及接口失败记为审核异常，不自动放行'],['测试状态',g.trial?.state==='passed'?'所选防护位置的模拟测试通过':'尚未通过当前配置测试'],['运行方式','Demo 模拟，未调用真实 API']] : []),
      ]))));
  },
};
