import { calendarDate, dayStart, DAY_MS, periodBounds, validateDateRange } from '../domain/dashboard-period.js';

const monthNumber = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1;
const monthDate = value => `${Math.floor(value / 12)}-${String(value % 12 + 1).padStart(2, '0')}-01`;
let dismissPicker = null;

/** Date-only range, inclusive in the platform timezone. Nothing is applied until confirmed. */
export function openDateRangePicker({ start = '', end = '', onApply, now = new Date(), createdAt } = {}) {
  if (dismissPicker) { dismissPicker(); return; }
  const bounds = periodBounds(now, createdAt), today = bounds.max;
  const previousFocus = document.activeElement;
  let selectedStart = start ? [bounds.min, start].sort().at(-1) : '', selectedEnd = end;
  const firstMonth = monthNumber(bounds.min), lastMonth = monthNumber(bounds.max);
  let month = Math.max(firstMonth, Math.min(monthNumber(start || end || today), lastMonth));
  const maxMonth = lastMonth;
  let pickingEnd = false;
  const trigger = document.querySelector('.wb-custom-range') || previousFocus;
  const modal = document.createElement('section');
  modal.className = 'date-range-popover'; modal.id = 'dashboard-date-popover';
  modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','false'); modal.setAttribute('aria-label','自定义时间范围');
  modal.innerHTML = '<div id="dashboard-date-picker"></div>';
  document.body.append(modal);
  const host = modal.firstElementChild;
  trigger?.setAttribute('aria-expanded','true');
  trigger?.setAttribute('aria-controls',modal.id);
  let observer;
  const close = (focus = true) => {
    observer?.disconnect(); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', position);
    document.removeEventListener('scroll', reposition, true); window.removeEventListener('hashchange', routeChange);
    modal.remove(); trigger?.setAttribute('aria-expanded','false'); dismissPicker = null;
    if (focus && trigger?.isConnected) trigger.focus();
  };
  const outside = event => { if (!modal.contains(event.target) && !trigger?.contains(event.target)) close(false); };
  const routeChange = () => close(false);
  const position = () => {
    if (!trigger?.isConnected) { close(false); return; }
    const rect = trigger.getBoundingClientRect(), width = Math.min(330, window.innerWidth - 24);
    modal.style.width = `${width}px`; modal.style.maxHeight = `${window.innerHeight - 24}px`;
    modal.style.left = `${Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))}px`;
    const height = modal.getBoundingClientRect().height;
    const top = rect.bottom + 8 + height <= window.innerHeight - 12 ? rect.bottom + 8 : Math.max(12, rect.top - height - 8);
    modal.style.top = `${top}px`;
  };
  const reposition = event => { if (!modal.contains(event.target)) position(); };
  document.addEventListener('pointerdown', outside, true); window.addEventListener('resize', position);
  document.addEventListener('scroll', reposition, true); window.addEventListener('hashchange', routeChange);
  dismissPicker = () => close(false);
  if (window.MutationObserver) {
    observer = new window.MutationObserver(() => { if (!trigger?.isConnected) close(false); });
    observer.observe(document.getElementById('app-main') || document.body,{childList:true,subtree:true});
  }
  function calendar(value) {
    const date = monthDate(value), firstDay = new Date(dayStart(date) + 8 * 3600000);
    const offset = (firstDay.getUTCDay() + 6) % 7;
    const monthEnd = new Date(Date.UTC(Math.floor(value / 12), value % 12 + 1, 0)).getUTCDate();
    const cells = Array.from({ length: 42 }, (_, index) => {
      const day = index - offset + 1;
      if (day < 1 || day > monthEnd) return '<span class="dr-blank" aria-hidden="true"></span>';
      const key = date.slice(0, 8) + String(day).padStart(2, '0'), disabled = key < bounds.min || key > bounds.max;
      const edge = key === selectedStart || key === selectedEnd, inside = selectedStart && selectedEnd && key > selectedStart && key < selectedEnd;
      return `<button type="button" data-date="${key}" class="dr-day${edge ? ' is-selected' : ''}${inside ? ' in-range' : ''}${key === today ? ' is-today' : ''}" ${disabled ? 'disabled' : ''} aria-label="${key}${key === today ? '，今天' : ''}${key === selectedStart ? '，开始日期' : ''}${key === selectedEnd ? '，结束日期' : ''}" aria-pressed="${Boolean(edge || inside)}" ${key === today ? 'aria-current="date"' : ''}>${day}</button>`;
    }).join('');
    return `<section class="dr-month" aria-label="${Math.floor(value / 12)}年${value % 12 + 1}月"><h3>${Math.floor(value / 12)}年 ${value % 12 + 1}月</h3><div class="dr-weekdays" aria-hidden="true">${['一','二','三','四','五','六','日'].map(day => `<span>${day}</span>`).join('')}</div><div class="dr-days">${cells}</div></section>`;
  }
  function render(focusDate = '') {
    const error = validateDateRange(selectedStart, selectedEnd, bounds);
    const year = Math.floor(month / 12), selectedMonth = month % 12;
    const years = Array.from({ length: Math.floor(lastMonth / 12) - Math.floor(firstMonth / 12) + 1 }, (_, index) => Math.floor(firstMonth / 12) + index);
    host.innerHTML = `<p class="dr-availability">可选范围：${bounds.min}（平台创建）至 ${bounds.max}（今天）</p>
      <div class="dr-inputs"><label>开始日期<input type="date" data-range-input="start" aria-label="开始日期" min="${bounds.min}" max="${bounds.max}" value="${selectedStart}"></label><span>至</span><label>结束日期<input type="date" data-range-input="end" aria-label="结束日期" min="${selectedStart || bounds.min}" max="${bounds.max}" value="${selectedEnd}"></label></div>
      <div class="dr-navigation"><button type="button" data-month-step="-1" aria-label="上一月" ${month <= firstMonth ? 'disabled' : ''}>‹</button><div><select data-year aria-label="选择年份">${years.map(value => `<option value="${value}" ${year === value ? 'selected' : ''}>${value}年</option>`).join('')}</select><select data-month aria-label="选择月份">${Array.from({ length: 12 }, (_, index) => `<option value="${index}" ${selectedMonth === index ? 'selected' : ''} ${year * 12 + index < firstMonth || year * 12 + index > maxMonth ? 'disabled' : ''}>${index + 1}月</option>`).join('')}</select></div><button type="button" data-month-step="1" aria-label="下一月" ${month >= maxMonth ? 'disabled' : ''}>›</button></div>
      <div class="dr-calendars">${calendar(month)}</div>
      <div class="dr-shortcuts"><button type="button" class="link-btn" data-full-range>平台创建至今</button><button type="button" class="link-btn" data-today>今天</button><span>按北京时间统计，包含开始和结束日期</span></div>
      <p class="dr-status" role="status" aria-live="polite">${error || `${selectedStart} 至 ${selectedEnd} · 共 ${Math.round((dayStart(selectedEnd) - dayStart(selectedStart)) / DAY_MS) + 1} 天`}</p>
      <div class="dr-footer"><button type="button" class="btn" data-cancel>取消</button><button type="button" class="btn primary" data-apply ${error ? 'disabled' : ''}>应用</button></div>`;
    host.querySelectorAll('[data-date]').forEach(button => button.addEventListener('click', () => {
      const value = button.dataset.date;
      if (!pickingEnd) { selectedStart = value; selectedEnd = ''; pickingEnd = true; }
      else { selectedEnd = value; if (selectedEnd < selectedStart) [selectedStart, selectedEnd] = [selectedEnd, selectedStart]; pickingEnd = false; }
      render(value);
    }));
    host.querySelectorAll('[data-range-input]').forEach(input => input.addEventListener('change', () => {
      if (input.dataset.rangeInput === 'start') selectedStart = input.value; else selectedEnd = input.value;
      pickingEnd = Boolean(selectedStart && !selectedEnd); render();
      host.querySelector(`[data-range-input="${input.dataset.rangeInput}"]`).focus();
    }));
    host.querySelectorAll('[data-month-step]').forEach(button => button.addEventListener('click', () => { month = Math.max(firstMonth, Math.min(maxMonth, month + Number(button.dataset.monthStep))); render(); host.querySelector(`[data-month-step="${button.dataset.monthStep}"]:not(:disabled)`)?.focus(); }));
    host.querySelector('[data-year]').addEventListener('change', event => { month = Math.max(firstMonth, Math.min(maxMonth, Number(event.target.value) * 12 + selectedMonth)); render(); host.querySelector('[data-year]').focus(); });
    host.querySelector('[data-month]').addEventListener('change', event => { month = year * 12 + Number(event.target.value); render(); host.querySelector('[data-month]').focus(); });
    host.querySelector('[data-full-range]').addEventListener('click', () => { selectedStart = bounds.min; selectedEnd = bounds.max; pickingEnd = false; render(); host.querySelector('[data-apply]').focus(); });
    host.querySelector('[data-today]').addEventListener('click', () => { selectedStart = selectedEnd = today; month = maxMonth; pickingEnd = false; render(); host.querySelector('[data-apply]').focus(); });
    host.querySelector('[data-cancel]').addEventListener('click', close);
    host.querySelector('[data-apply]').addEventListener('click', () => { if (validateDateRange(selectedStart, selectedEnd, bounds)) return; close(false); onApply?.({ startDate: selectedStart, endDate: selectedEnd }); document.querySelector('.wb-custom-range')?.focus(); });
    if (focusDate) host.querySelector(`[data-date="${focusDate}"]`)?.focus();
    position();
  }
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    const button = event.target.closest('[data-date]');
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (button && move) {
      event.preventDefault(); const date = calendarDate(dayStart(button.dataset.date) + move * DAY_MS);
      if (date < bounds.min || date > bounds.max) return;
      const destination = monthNumber(date);
      if (destination !== month) month = Math.max(firstMonth, Math.min(maxMonth, destination));
      render(date); return;
    }
    if (event.key !== 'Tab') return;
    const fields = [...modal.querySelectorAll('button:not(:disabled),input,select')];
    const first = fields[0], last = fields.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  render(); host.querySelector('[data-range-input="start"]').focus();
}
