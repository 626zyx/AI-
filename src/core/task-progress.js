import { esc, pct } from './ui.js';
import { taskUnitProgress } from '../domain/task-progress.js';

export function taskUnitCountsHTML(task) {
  const { completed, errors, total } = taskUnitProgress(task);
  const label = `完成 ${completed} / 异常 ${errors} / 总单元 ${total}`;
  return `<span class="tl-unit-counts num" title="${label}" aria-label="${label}"><span data-unit-count="completed">${completed}</span> / <span class="tl-unit-errors" data-unit-count="errors">${errors}</span> / <span data-unit-count="total">${total}</span></span>`;
}

export function taskProgressHTML(task) {
  const c = taskUnitProgress(task);
  const state = ['done', 'error', 'running', 'stopped'].includes(task.status) ? task.status : 'idle';
  const description = `总单元 ${c.total}；正常完成 ${c.completed}；异常 ${c.errors}；执行中 ${c.running}；待进行 ${c.pending}；已中断 ${c.interrupted}。已处理 = 正常完成 + 异常。`;
  const width = count => c.total ? count / c.total * 100 : 0;
  return `<div class="ew-progress-summary is-${state}"><div class="ew-progress-heading"><strong>处理进度</strong><div class="ew-unit-counts"><span>总单元 <b class="num">${c.total}</b></span><span class="is-pending">待进行 <b class="num">${c.pending}</b></span><span class="is-done">已完成 <b class="num">${c.completed}</b></span><span class="is-error">异常 <b class="num">${c.errors}</b></span></div></div><div class="ew-progress" role="progressbar" aria-label="单元处理进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(c.progress * 100)}" aria-valuetext="${esc(description)}" title="${esc(description)}"><div class="ew-progress-track" aria-hidden="true"><span class="ew-progress-completed" style="width:${width(c.completed)}%"></span><span class="ew-progress-errors" style="width:${width(c.errors)}%"></span></div><span class="num">已处理 ${c.processed} / ${c.total}<b>${pct(c.progress, 0)}</b></span></div><div class="ew-progress-legend" aria-hidden="true"><span class="is-completed">完成</span><span class="is-error">异常</span><span class="is-remaining">未结束</span></div></div>`;
}
