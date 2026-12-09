/* 应用外壳：顶栏（品牌 + 主导航 + 三个图标）+ 侧栏 + 主内容区。
 * 页面只返回内容 HTML，不碰外壳。 */
import { icon } from './icons.js';
import { esc } from './ui.js';
import { NAV, SIDE_NAV, SUB_PARENT } from '../domain/constants.js';
import * as router from './router.js';
import { isAuthenticated, isDemoReady, currentDemoUser } from '../domain/demo-session.js';

let shellEl = null;
let headerEl = null;
let sidebarEl = null;
let mainEl = null;
let publicLanding = null;

export function mount({ landingPage } = {}) {
  publicLanding = landingPage;
  shellEl = document.getElementById('app');
  headerEl = document.getElementById('app-header');
  sidebarEl = document.getElementById('app-sidebar');
  mainEl = document.getElementById('app-main');
}

/* 未读角标：条数由消息通知页面提供 */
function bellBadge() {
  const n = window.App?.ntUnread?.() || 0;
  return `<span class="bell-badge num" ${n ? '' : 'hidden'}>${n > 99 ? '99+' : n}</span>`;
}

function renderHeader(cur) {
  const loggedIn = isAuthenticated(), user = currentDemoUser();
  const nav = NAV.map(
    (n) =>
      `<button class="${(cur.page === 'agent' ? 'exercise' : cur.page) === n.id ? 'active' : ''}" onclick="Shell.go('${n.id}')">${esc(n.label)}</button>`,
  ).join('');
  headerEl.innerHTML = `
    <button class="brand" onclick="Shell.go('home','home')"><b>AI</b><b class="brand-accent"> Range</b></button>
    ${loggedIn ? `<nav class="top-nav" aria-label="平台主导航">${nav}</nav>` : ''}
    <div class="header-actions">
      ${loggedIn ? `<button class="guide-button" title="使用指南" aria-label="使用指南" onclick="App.openUserGuide()">${icon('book', 18)}<span>使用指南</span></button><button class="icon-btn bell-btn" title="消息通知" aria-label="消息通知" onclick="Shell.notify()">${icon('bell', 18)}${bellBadge()}</button>${user ? `<div class="header-user"><span>${esc(user.username)}</span><button class="link-btn" data-demo-login onclick="App.authLogout()">退出</button></div>` : ''}` : '<button type="button" class="btn primary header-login" data-demo-login onclick="App.authOpen()">登录</button>'}
    </div>`;
}

function renderSidebar(cur) {
  const page = cur.page;
  const items = SIDE_NAV[page] || [];
  if (!items.length) {
    sidebarEl.innerHTML = '';
    shellEl.classList.add('side-collapsed');
    return;
  }
  shellEl.classList.remove('side-collapsed');
  const activeId = cur.sub === 'authoring' ? (/^(openart-mid-|env-)/.test(cur.param || '') ? 'scenebanks' : 'attack') : SUB_PARENT[cur.sub] || cur.sub;
  const nav = items
    .map(
      (i) => i.heading ? `<div class="side-nav-group">${esc(i.label)}</div>` : `<button class="${activeId === i.id ? 'active' : ''} ${i.child ? 'child' : ''}" onclick="Shell.go('${i.page || page}','${i.id}')">
        ${icon(i.icon, 16)}${esc(i.label)}</button>`,
    )
    .join('');
  sidebarEl.innerHTML = `<nav class="side-nav" aria-label="当前栏目导航">${nav}</nav>`;
}

/* 重绘会重建整棵 DOM。列表筛选靠 oninput 触发重绘，
 * 所以重绘前后要把焦点和光标位置还原，否则搜索框每敲一个字就失焦。 */
function captureFocus() {
  const el = document.activeElement;
  if (!el || !el.id || !mainEl.contains(el)) return null;
  const isField = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
  return { id: el.id, start: isField ? el.selectionStart : null, end: isField ? el.selectionEnd : null };
}

function restoreFocus(snap) {
  if (!snap) return;
  const el = document.getElementById(snap.id);
  if (!el) return;
  el.focus();
  if (snap.start !== null && typeof el.setSelectionRange === 'function') {
    try {
      el.setSelectionRange(snap.start, snap.end);
    } catch {
      /* 部分 input 类型不支持选区，忽略 */
    }
  }
}

let lastKey = null;

export function render(cur) {
  const landing = !isDemoReady() && cur.page === 'home';
  const key = `${landing ? 'public' : 'workspace'}/${cur.page}/${cur.sub}/${cur.param || ''}`;
  /* 同一条路由的重绘（筛选、切标签）保留焦点与滚动位置；换页则从头开始。 */
  const samePage = key === lastKey;
  const snap = samePage ? captureFocus() : null;
  const scroll = samePage ? mainEl.scrollTop : 0;
  lastKey = key;
  shellEl.classList.toggle('is-landing',landing);
  renderHeader(cur);
  if (landing) {
    sidebarEl.innerHTML = '';
    sidebarEl.hidden = true;
    shellEl.classList.add('side-collapsed');
  } else {
    sidebarEl.hidden = false;
    renderSidebar(cur);
  }
  /* 切页即收起所有覆盖层：弹窗/抽屉属于上一个页面的上下文 */
  document.querySelectorAll('.overlay.open').forEach((el) => el.classList.remove('open'));
  const fn = router.resolve(cur.page, cur.sub);
  mainEl.innerHTML = landing ? publicLanding() : `<div class="page">${fn ? fn(cur) : ''}</div>`;
  mainEl.toggleAttribute('data-readonly', !isDemoReady() && !landing);
  if (!isDemoReady() && !landing) {
    mainEl.querySelectorAll('button,input,select,textarea').forEach(control=>{control.disabled=true;});
    mainEl.querySelectorAll('a,summary,[role="button"]').forEach(control=>{control.setAttribute('aria-disabled','true');control.setAttribute('tabindex','-1');});
  }
  mainEl.scrollTop = scroll;
  restoreFocus(snap);
  router.pushHash(cur.page, cur.sub, cur.param);
}

/* 供 onclick 调用的全局入口 */
export const api = {
  go(page, sub = null, param = null) {
    if (!isDemoReady() && page !== 'home') { window.App?.authOpen?.(); return; }
    router.nav(page, sub, param);
  },
  notify() {
    window.App?.openNotices?.();
  },
  settings() {
    router.nav('platform', 'intake');
  },
};
