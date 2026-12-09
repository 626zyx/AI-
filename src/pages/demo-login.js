import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import { isAuthenticated, activateDemo, signInDemo, signOutDemo } from '../domain/demo-session.js';

export const actions = {
  authOpen() {
    if (isAuthenticated()) return router.nav('home','home',null,{replace:true});
    const returnFocus = document.activeElement;
    UI.modal('登录 AI Range', `<form id="demo-login-form" class="demo-login-form" onsubmit="event.preventDefault(); App.authSubmit()"><label class="field"><span>用户名</span><input id="demo-username" name="username" autocomplete="username" maxlength="60" required placeholder="请输入用户名"></label><label class="field"><span>密码</span><input id="demo-password" name="password" type="password" autocomplete="off" required placeholder="请输入密码"></label><p id="demo-login-error" class="demo-login-error" role="alert"></p></form>`, '<button class="btn primary login-submit" type="submit" form="demo-login-form">登录并进入</button>');
    const modal = document.querySelector('#modal .modal');
    modal?.classList.add('login-modal','landing-login-modal');
    if (modal) { modal.querySelector('h2').id = 'demo-login-title'; modal.setAttribute('aria-labelledby','demo-login-title'); }
    let closeObserver = null;
    const restoreFocus = () => { closeObserver?.disconnect(); if (returnFocus?.isConnected) returnFocus.focus(); };
    const overlay = document.getElementById('modal');
    if (window.MutationObserver) {
      closeObserver = new window.MutationObserver(() => { if (!overlay.classList.contains('open')) restoreFocus(); });
      closeObserver.observe(overlay,{attributes:true,attributeFilter:['class']});
    }
    modal?.querySelector('.modal-head button')?.addEventListener('click',restoreFocus);
    modal?.addEventListener('keydown',event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); UI.closeModal(); restoreFocus(); return; }
      if (event.key !== 'Tab') return;
      const fields = [...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')];
      const first = fields[0], last = fields.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    document.getElementById('demo-username')?.focus();
  },
  authSubmit() {
    try {
      signInDemo(document.getElementById('demo-username')?.value,document.getElementById('demo-password')?.value);
      activateDemo();
      document.getElementById('demo-password').value = '';
      UI.closeModal(); router.nav('home','home',null,{replace:true});
    } catch(error) { const target=document.getElementById('demo-login-error'); if(target)target.textContent=error.message; }
  },
  authLogout() { signOutDemo(); UI.closeModal(); UI.closeDrawer(); document.querySelectorAll('.resource-picker-layer,.environment-picker-layer,.application-picker-layer').forEach(el=>el.remove()); router.nav('home','home',null,{replace:true,sessionBoundary:true}); },
};
