import { TEXT_LIMITS, characters, characterCount, textError } from '../domain/input-rules.js';

// Explicit field annotations keep prompts, IDs, URLs and code outside these rules.
export function mountTextInputs(doc = document) {
  const selector = 'input[data-text-rule],textarea[data-text-rule]';
  const snapshots = new WeakMap();
  const composing = new WeakSet();
  const limitFor = input => input.dataset.textRule === 'description' ? TEXT_LIMITS.description : TEXT_LIMITS.short;
  const valuesFor = (input, value) => input.dataset.textRule === 'names' ? value.split(/\r\n?|\n/) : [value];
  function exceedsLimit(input, value) {
    return valuesFor(input, value).some(text => characterCount(text) > limitFor(input));
  }
  function remember(input) {
    snapshots.set(input, { value: input.value, start: input.selectionStart, end: input.selectionEnd });
  }
  function update(input) {
    const kind = input.dataset.textRule;
    input.removeAttribute('maxlength'); // Enforce grapheme limits instead of native UTF-16 limits.
    // Do not add counters, warning rows or tooltips. Forms own their validation UI.
    const batch = kind === 'names', description = kind === 'description', search = kind === 'search';
    const values = batch ? input.value.split(/\r\n?|\n/) : [input.value];
    const error = values.map((value, i) => {
      const message = textError(value, description ? 'description' : 'short', search ? '搜索关键字' : '名称', { required: false });
      return message && (batch ? `第 ${i + 1} 行：${message}` : message);
    }).find(Boolean) || '';
    input.setCustomValidity(error);
    if (description && !input.required && input.dataset.textRequired !== 'true') {
      const label = [...(input.labels || [])].find(node => !node.querySelector('.text-rule-optional'));
      if (label && !/选填|\*/.test(label.textContent)) {
        const optional = doc.createElement('span'); optional.className = 'text-rule-optional'; optional.textContent = '（选填）';
        if (label.contains(input)) input.insertAdjacentElement('beforebegin', optional); else label.append(optional);
      }
    }
    return error;
  }
  const initialize = input => { update(input); remember(input); };
  const scan = root => { if (root.matches?.(selector)) initialize(root); root.querySelectorAll?.(selector).forEach(initialize); };
  scan(doc);
  const observer = new doc.defaultView.MutationObserver(records => {
    records.forEach(record => record.addedNodes.forEach(node => { if (node.nodeType === 1) scan(node); }));
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  function restore(input, snapshot) {
    input.value = snapshot.value;
    if (snapshot.start != null) input.setSelectionRange(snapshot.start, snapshot.end);
  }
  function enforce(input) {
    if (exceedsLimit(input, input.value)) {
      const previous = snapshots.get(input);
      if (previous && !exceedsLimit(input, previous.value)) restore(input, previous);
      else input.value = valuesFor(input, input.value).map(value => characters(value).slice(0, limitFor(input)).join('')).join('\n');
    }
  }
  function insertWithinLimit(input, text) {
    const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
    const prefix = input.value.slice(0, start), suffix = input.value.slice(end);
    let accepted = '';
    for (const character of characters(text)) {
      if (!exceedsLimit(input, prefix + accepted + character + suffix)) accepted += character;
    }
    input.value = prefix + accepted + suffix;
    if (input.selectionStart != null) input.setSelectionRange(prefix.length + accepted.length, prefix.length + accepted.length);
  }
  function dispatchInput(input) {
    input.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
  }
  function beforeInput(event) {
    const input = event.target;
    if (!input.matches?.(selector) || input.readOnly || input.disabled || event.isComposing || composing.has(input)) return;
    remember(input);
    if (!event.inputType?.startsWith('insert')) return;
    const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? (/^insert(LineBreak|Paragraph)$/.test(event.inputType) ? '\n' : null);
    if (text == null) return;
    const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
    if (!event.cancelable || !exceedsLimit(input, input.value.slice(0, start) + text + input.value.slice(end))) return;
    event.preventDefault();
    if (/^insertFrom(Paste|Drop)/.test(event.inputType)) {
      insertWithinLimit(input, text);
      dispatchInput(input);
    }
  }
  function paste(event) {
    const input = event.target;
    if (!input.matches?.(selector) || input.readOnly || input.disabled || !event.clipboardData || !event.cancelable) return;
    const text = event.clipboardData.getData('text/plain');
    const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
    if (!exceedsLimit(input, input.value.slice(0, start) + text + input.value.slice(end))) return;
    event.preventDefault();
    remember(input);
    insertWithinLimit(input, text);
    dispatchInput(input);
  }
  function inputEvent(event) {
    const input = event.target; if (!input.matches?.(selector)) return;
    if (event.isComposing || composing.has(input)) {
      event.stopImmediatePropagation();
      return;
    }
    enforce(input);
    const error = update(input);
    remember(input);
    if (input.dataset.textRule === 'search' && error) event.stopImmediatePropagation();
  }
  function compositionStart(event) {
    if (!event.target.matches?.(selector)) return;
    remember(event.target);
    composing.add(event.target);
  }
  function compositionEnd(event) {
    const input = event.target;
    if (!input.matches?.(selector)) return;
    composing.delete(input);
    enforce(input);
    dispatchInput(input);
  }
  function focus(event) {
    if (event.target.matches?.(selector)) remember(event.target);
  }
  doc.addEventListener('beforeinput', beforeInput, true);
  doc.addEventListener('paste', paste, true);
  doc.addEventListener('input', inputEvent, true);
  doc.addEventListener('compositionstart', compositionStart, true);
  doc.addEventListener('compositionend', compositionEnd, true);
  doc.addEventListener('focus', focus, true);
  return () => {
    observer.disconnect();
    doc.removeEventListener('beforeinput', beforeInput, true);
    doc.removeEventListener('paste', paste, true);
    doc.removeEventListener('input', inputEvent, true);
    doc.removeEventListener('compositionstart', compositionStart, true);
    doc.removeEventListener('compositionend', compositionEnd, true);
    doc.removeEventListener('focus', focus, true);
  };
}
