/* 报告列表的题目预览：统一截断长度，完整内容仍保留在提示与详情中。 */
import * as UI from '../core/ui.js';

export const REPORT_QUESTION_LIMIT = 66;

export function reportQuestionText(value) {
  const chars = Array.from(String(value ?? ''));
  return chars.length > REPORT_QUESTION_LIMIT
    ? `${chars.slice(0, REPORT_QUESTION_LIMIT).join('')}...`
    : chars.join('');
}

export const reportQuestionCell = (value) =>
  `<span class="clip-1" data-full="${UI.esc(value)}">${UI.esc(reportQuestionText(value))}</span>`;

/* One document structure for both report types; data and prose stay in presenters. */
export function reportSection(title, body, extra = '') {
  return `<section class="rr-section" data-report-title="${UI.esc(title)}"><header class="rr-section-heading"><h2 class="rr-section-title">${UI.esc(title)}</h2>${extra ? `<div class="rr-section-extra">${extra}</div>` : ''}</header><div class="rr-section-body">${body}</div></section>`;
}

export function reportDocument(sections) {
  const contents = [];
  const visibleSections = sections.filter(Boolean);
  const body = visibleSections.map((section, index) => {
    const id = `report-section-${index + 1}`;
    const title = section.match(/data-report-title="([^"]*)"/)?.[1] || '';
    contents.push(`<li><button type="button" aria-controls="${id}"${index === 0 ? ' aria-current="location"' : ''} onclick="App.reportJump('${id}')">${title}</button></li>`);
    return section.replace('<section class="rr-section"', `<section id="${id}" tabindex="-1" class="rr-section"`);
  }).join('');
  return `<article class="rr-analysis rr-document" aria-label="报告结果分析"><nav class="rr-document-index" style="grid-row:1 / span ${Math.max(1, visibleSections.length)}" aria-label="报告章节导航"><ul>${contents.join('')}</ul></nav>${body}</article>`;
}

const reportNavigation = new WeakMap();

export function mountReportDocument(host) {
  const report = host?.querySelector('.rr-document');
  if (!report) return () => {};
  const sections = [...report.querySelectorAll('.rr-section')];
  const links = [...report.querySelectorAll('.rr-document-index button')];
  const nav = report.querySelector('.rr-document-index');
  const win = host.ownerDocument.defaultView;
  const anchorOffset = () => win.getComputedStyle(report).display === 'block' ? Math.max(20, (nav?.offsetHeight || 0) + 12) : 20;
  const setActive = section => links.forEach(link => {
    if (link.getAttribute('aria-controls') === section?.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  // Leave only the space needed to bring the final heading to the reading position.
  // Without it, short final chapters all clamp to the same bottom scroll position.
  const ensureAnchorSpace = () => {
    if (!host.clientHeight || !sections.length) return;
    const existing = parseFloat(report.style.getPropertyValue('--report-anchor-space')) || 0;
    const lastTop = sections.at(-1).getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
    const baseMaximum = host.scrollHeight - host.clientHeight - existing;
    report.style.setProperty('--report-anchor-space', `${Math.max(0, Math.ceil(lastTop - anchorOffset() - baseMaximum))}px`);
  };
  const update = () => {
    const readingTop = host.getBoundingClientRect().top + anchorOffset() + 1;
    setActive(sections.filter(section => section.getBoundingClientRect().top <= readingTop).at(-1) || sections[0]);
  };
  const jump = section => {
    ensureAnchorSpace();
    host.scrollTop = Math.max(0, host.scrollTop + section.getBoundingClientRect().top - host.getBoundingClientRect().top - anchorOffset());
    section.focus({ preventScroll: true });
    setActive(section);
  };
  const resize = () => { ensureAnchorSpace(); update(); };
  reportNavigation.set(report, jump);
  host.addEventListener('scroll', update, { passive: true });
  win.addEventListener('resize', resize);
  ensureAnchorSpace();
  update();
  return () => { host.removeEventListener('scroll', update); win.removeEventListener('resize', resize); reportNavigation.delete(report); };
}

export const actions = {
  reportJump(id) {
    const section = document.getElementById(id);
    if (!section?.classList.contains('rr-section')) return;
    const jump = reportNavigation.get(section.closest('.rr-document'));
    if (jump) return jump(section);
    section.scrollIntoView({ behavior: 'auto', block: 'start' });
    section.focus({ preventScroll: true });
  },
};
