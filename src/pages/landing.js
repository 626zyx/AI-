/* The public page shares the workspace header and button primitives. */
import { icon } from '../core/icons.js';

const features = [
  { icon: 'cpu', title: '演练场', description: '统一开展模型与智能体安全演练，测试模型响应、工具调用与任务执行。' },
  // Platform environment count supplied by the product owner; the demo contains a subset.
  { icon: 'layers', title: '演练策略', description: '内置 31 种模型演练方法、520 道题目与 1046 个智能体环境，支持灵活编排。' },
  { icon: 'settings', title: '业务定制', description: '围绕业务需求，自定义题目、环境、攻防策略和评估规则。' },
  { icon: 'file', title: '结果追溯', description: '查看攻防明细、执行过程与结果报告，追溯风险来源和判定证据。' },
];

export function landingPage() {
  return `
    <div id="landing-root" class="lp-root">
      <section class="lp-hero" aria-labelledby="lp-title">
        <div class="lp-hero-copy">
          <h1 id="lp-title"><span>AI</span> <span class="lp-title-accent">Range</span></h1>
          <p class="lp-slogan">大模型与智能体，一站式攻防演练</p>
          <button type="button" class="btn primary lp-enter" data-demo-login onclick="App.authOpen()">登录 · 进入平台</button>
        </div>
        <div class="lp-features" aria-label="核心功能">
          ${features.map(feature => `<article class="lp-feature"><span class="lp-feature-icon">${icon(feature.icon,22)}</span><h2>${feature.title}</h2><p>${feature.description}</p></article>`).join('')}
        </div>
      </section>
      <footer class="lp-footer">AI Range · AI 安全演练平台</footer>
    </div>`;
}
