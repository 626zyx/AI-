import * as UI from './ui.js';
import { icon } from './icons.js';
import { methodsRequiringImageInput } from '../domain/method-capabilities.js';

let dismiss = null;

/* Keep the originating picker and its pending selection intact until confirmed. */
export function confirmMethodCapabilities({methods = [], targetName = '', guardEnabled = false, guardName = '', guardStages = [], onConfirm, onCancel} = {}) {
  if (!methodsRequiringImageInput(methods).length) return false;
  dismiss?.();
  UI.closeMenus();
  const focusBefore = document.activeElement;
  const overlay = document.createElement('div');
  overlay.id = 'method-capability-confirmation';
  overlay.className = 'overlay open method-capability-overlay';
  const target = '靶标模型' + (targetName ? '「' + UI.esc(targetName) + '」' : '');
  const guard = '蓝队审核模型' + (guardName ? '「' + UI.esc(guardName) + '」' : '');
  const inputGuard = guardEnabled && guardStages.includes('输入');
  const outputOnly = guardEnabled && guardStages.length > 0 && !inputGuard;
  const guardMessage = inputGuard
    ? `当前已启用蓝队输入防护，${guard}也必须具备读图能力，且所选防护策略须支持图片审核，否则运行会失败。`
    : outputOnly
      ? `当前仅启用蓝队输出防护，${guard}审核的是文本回复，无需读图能力。后续如启用输入防护，审核模型必须具备读图能力，且防护策略须支持图片审核，否则运行会失败。`
      : `如启用蓝队输入防护，${guard}也必须具备读图能力，且防护策略须支持图片审核，否则运行会失败。仅启用输出防护时，无需读图能力。`;
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="method-capability-title" aria-describedby="method-capability-body">
    <div class="modal-head"><h2 id="method-capability-title">确认模型能力要求</h2><button type="button" class="icon-btn" data-capability-cancel aria-label="关闭">${icon('close',18)}</button></div>
    <div class="modal-body" id="method-capability-body"><p>已选择 <strong>FigStep</strong> 方法。${target}必须具备读图能力，能够接收图片并理解图片中的文字，否则运行会失败。</p><p>${guardMessage}</p><p>请确认相关模型和防护策略满足以上要求后继续。</p></div>
    <div class="modal-foot"><button type="button" class="btn w-md" data-capability-cancel>返回修改</button><button type="button" class="btn w-lg primary" data-capability-confirm>已确认，继续</button></div>
  </div>`;
  let active = true;
  const close = (confirmed = false) => {
    if (!active) return;
    active = false;
    overlay.remove();
    document.removeEventListener('keydown', keyboard, true);
    window.removeEventListener('hashchange', cancel);
    if (dismiss === cancel) dismiss = null;
    if (focusBefore?.isConnected) focusBefore.focus();
    if (confirmed) onConfirm?.(); else onCancel?.();
  };
  const cancel = () => close(false);
  const keyboard = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); cancel(); }
    if (event.key === 'Tab') {
      const controls = [...overlay.querySelectorAll('button')], first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };
  overlay.addEventListener('click', event => {
    if (event.target === overlay || event.target.closest('[data-capability-cancel]')) return cancel();
    if (event.target.closest('[data-capability-confirm]')) close(true);
  });
  document.body.appendChild(overlay);
  dismiss = cancel;
  document.addEventListener('keydown', keyboard, true);
  window.addEventListener('hashchange', cancel);
  overlay.querySelector('[data-capability-confirm]').focus();
  return true;
}
