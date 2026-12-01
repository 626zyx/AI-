import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import { isAuthenticated, isDemoReady, activateDemo, signInDemo, signOutDemo } from '../domain/demo-session.js';
import { selectIntakeTab } from './asset-intake.js';
import { openPlatformConnection } from './platform-connection.js';

function openOnboarding() {
  UI.modal('欢迎使用 AI Range', `<div class="welcome-onboarding"><p>连接资产平台，创建任务并查看结果。</p><ol class="onboarding-steps"><li><b>01</b><strong>连接资产平台</strong><span>接入模型与应用资产</span></li><li><b>02</b><strong>查看演练策略</strong><span>查看或编辑演练所需策略</span></li><li><b>03</b><strong>创建任务</strong><span>选择任务类型，配置并创建任务</span></li><li><b>04</b><strong>查看结果</strong><span>查看任务详情与报告</span></li></ol></div>`, UI.btn('去连接资产平台',{kind:'primary',onclick:'App.authConnect()'}));
  document.querySelector('#modal .modal')?.classList.add('onboarding-modal');
}
export const actions = {
  authOpen() {
    if (isAuthenticated()) return;
    UI.modal('登录', `<form id="demo-login-form" class="demo-login-form" onsubmit="event.preventDefault(); App.authSubmit()"><label class="field"><span>用户名</span><input id="demo-username" name="username" autocomplete="username" maxlength="60" required placeholder="请输入用户名"></label><label class="field"><span>密码</span><input id="demo-password" name="password" type="password" autocomplete="off" required placeholder="请输入密码"></label><p id="demo-login-error" class="demo-login-error" role="alert"></p></form>`, '<button class="btn primary" type="submit" form="demo-login-form">登录</button>');
    document.querySelector('#modal .modal')?.classList.add('login-modal');
    document.getElementById('demo-username')?.focus();
  },
  authSubmit() {
    try {
      signInDemo(document.getElementById('demo-username')?.value,document.getElementById('demo-password')?.value);
      document.getElementById('demo-password').value = '';
      UI.closeModal(); router.nav('home','home',null,{replace:true});
      // The homepage remains in its initial state until the connection step.
      openOnboarding();
    } catch(error) { const target=document.getElementById('demo-login-error'); if(target)target.textContent=error.message; }
  },
  authLogout() { signOutDemo(); UI.closeModal(); UI.closeDrawer(); document.querySelectorAll('.resource-picker-layer,.environment-picker-layer,.application-picker-layer').forEach(el=>el.remove()); router.nav('home','home',null,{replace:true,sessionBoundary:true}); },
  authGuide() { if (isAuthenticated() && !isDemoReady()) openOnboarding(); },
  authConnect() {
    if (!activateDemo()) return;
    UI.closeModal();
    selectIntakeTab('connection');
    router.nav('platform','intake');
    openPlatformConnection(null,{onSaved:()=>router.nav('platform','intake',null,{replace:true})});
  },
};
