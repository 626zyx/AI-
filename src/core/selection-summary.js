import * as UI from './ui.js';

/* Header checkboxes affect the current page; this bar explains the persistent set. */
export function renderSelectionSummary({count=0,unit='道题目',onlySelected=false,onOnlySelected='',onClear='',disabled=false}={}){
  const e=UI.esc;
  const summary='<div class="selection-summary-count"><strong>已选 <b class="num">'+count+'</b> '+e(unit)+'</strong></div>';
  const toggle=onOnlySelected?'<label class="selection-summary-toggle"><input type="checkbox" '+(onlySelected?'checked ':'')+'onchange="'+e(onOnlySelected)+'">仅看已选</label>':'';
  const clear=onClear?UI.linkBtn('清空',{disabled:disabled||!count,onclick:e(onClear)}):'';
  return '<div class="selection-summary" aria-label="跨页选择汇总"><div class="selection-summary-main" aria-live="polite">'+summary+clear+'</div><div class="selection-summary-actions">'+toggle+'</div></div>';
}

export function renderSelectionFooter({onSelectFiltered='',filteredCount=0,onlySelected=false,pager='',disabled=false}={}){
  const select=onSelectFiltered&&!onlySelected?UI.linkBtn('全选当前筛选结果（'+filteredCount+'）',{disabled:disabled||!filteredCount,onclick:UI.esc(onSelectFiltered)}):'';
  return '<div class="selection-list-footer"><div class="selection-filtered-action">'+select+'</div>'+pager+'</div>';
}
