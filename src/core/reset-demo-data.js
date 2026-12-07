/* Run before importing any catalog: some domains restore data during module
 * evaluation. Only this demo's known keys are cleared, never the whole origin. */
export const DEMO_DATA_STORAGE_KEYS = Object.freeze([
  'ai-range-platform-connections-v1',
  'ai-range.application-assets.v1',
  'ai-range-custom-guards-v1',
  'ai-range-qwen3guard-preset-v1',
  'ai-range-model-evaluators-v1',
  'openart-agent-environments-v1',
  'ai-range-resource-tags-v1',
  'ai-range-resource-groups-v1',
  'ai-range-question-display-numbers-v1',
  'ai-range.method-defaults.v1',
  'ai-range.result-level-rules.v1',
  'openart.tasks.v1',
  'ai-range.demo-onboarding.v1',
  'ai-range.demo-session.v1',
]);

export function resetDemoData() {
  for (const name of ['localStorage', 'sessionStorage']) {
    let storage;
    try { storage = globalThis[name] || globalThis.window?.[name]; }
    catch { continue; }
    for (const key of DEMO_DATA_STORAGE_KEYS) {
      try { storage?.removeItem(key); }
      catch { /* Keep startup available when browser storage is disabled. */ }
    }
  }
}

resetDemoData();
