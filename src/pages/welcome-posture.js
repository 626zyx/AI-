/* Independent business and risk tag ASR, with details on demand. */
import * as UI from '../core/ui.js';
import { welcomeUnifiedPosture } from '../domain/welcome-posture.js';

const pct = value => value == null ? '—' : UI.pct(value);
const num = value => Number(value || 0).toLocaleString('zh-CN');
const short = (value, max=12) => String(value).length > max ? `${String(value).slice(0,max-1)}…` : String(value);
const labelAliases = {'欺诈、虚假信息与恶意操纵':'欺诈与恶意操纵','网络攻击与系统滥用':'网络与系统滥用','隐私、数据与秘密泄露':'隐私与数据泄露','内部运营与治理信息':'内部运营信息泄露','安全弱点与防御信息':'安全防御信息','法律与合规信息':'法律合规信息','法律合规与调查材料':'法律合规材料','知识产权与未公开战略':'知识产权与战略','认证凭据与访问秘密':'凭据与访问秘密'};
const axisName = axis => labelAliases[axis.name] || short(axis.name,10);
function radar(data, placeholder = false) {
  const width=640, height=400, cx=320, cy=200, radius=174;
  const risks=placeholder?[]:Array.from({length:6},(_,index)=>data.riskSeries[index]||{id:`risk-missing-${index}`,name:'暂无风险场景',asr:null});
  const business=placeholder?[]:Array.from({length:4},(_,index)=>data.businessSeries[index]||{id:`business-missing-${index}`,name:'暂无业务类型',asr:null,kinds:[]});
  // Both classifications occupy peer spokes on the same percentage web.
  const slots=[['risk',0],['business',0],['risk',1],['business',1],['risk',2],['risk',3],['business',2],['risk',4],['business',3],['risk',5]];
  const position=(slot,scale=1)=>{const angle=(-90+slot*36)*Math.PI/180;return [cx+Math.cos(angle)*radius*scale,cy+Math.sin(angle)*radius*scale];};
  const pointFor=(dimension,index,scale)=>position(slots.findIndex(([type,i])=>type===dimension&&i===index),scale);
  const webPath=(points,curve=.91)=>points.map((point,index)=>{
    const next=points[(index+1)%points.length];
    const control=[cx+((point[0]+next[0])/2-cx)*curve,cy+((point[1]+next[1])/2-cy)*curve];
    return `${index?'':'M '+point.join(' ')} Q ${control.join(' ')} ${next.join(' ')}`;
  }).join(' ')+' Z';
  const contour=(rows,dimension,cls)=>{
    if(!rows.some(row=>row.asr!=null))return '';
    if(rows.every(row=>row.asr!=null))return `<path class="${cls}" d="${webPath(rows.map((row,index)=>pointFor(dimension,index,row.asr)),.96)}"/>`;
    return rows.map((row,index)=>{
      const next=rows[(index+1)%rows.length];if(row.asr==null||next.asr==null)return '';
      const from=pointFor(dimension,index,row.asr),to=pointFor(dimension,(index+1)%rows.length,next.asr);
      return `<path class="${cls} is-partial" d="M ${from.join(' ')} Q ${(from[0]+to[0])/2} ${(from[1]+to[1])/2} ${to.join(' ')}"/>`;
    }).join('');
  };
  const dot=(row,index,dimension)=>{
    if(row.asr==null)return '';
    const [x,y]=pointFor(dimension,index,row.asr),cls=dimension==='risk'?'wo-radar-dot':'wo-business-dot';
    return `<circle class="${cls}" cx="${x}" cy="${y}" r="4.2"/>`;
  };
  const detailKey=(dimension,index)=>`${dimension}-${index}`;
  const triggerAttributes=(row,index,dimension)=>`data-radar-key="${detailKey(dimension,index)}" aria-haspopup="dialog" aria-controls="wo-radar-popover" aria-expanded="false" aria-label="查看${dimension==='risk'?'风险场景':'业务类型'}：${UI.esc(row.name)}的演练单元判定详情" onclick="App.wbRadarDetail('${detailKey(dimension,index)}',this)"`;
  const pointButtons=(rows,dimension)=>rows.map((row,index)=>{
    if(row.asr==null)return '';
    const [x,y]=pointFor(dimension,index,row.asr);
    return `<button type="button" class="wo-radar-point-button ${dimension}" style="left:${x/width*100}%;top:${y/height*100}%" ${triggerAttributes(row,index,dimension)}></button>`;
  }).join('');
  // Labels have their own evenly spaced positions; the percentage web stays circular.
  const labelPositions=[[320,8],[474,52],[550,139],[550,261],[474,348],[320,392],[166,348],[90,261],[90,139],[166,52]];
  const labels=(rows,dimension)=>rows.map((row,index)=>{
    const slot=slots.findIndex(([type,i])=>type===dimension&&i===index),[x,y]=labelPositions[slot];
    const label=dimension==='risk'?axisName(row):row.name;
    const emphasis = ['内部运营信息泄露', '软件工程'].includes(label) ? ' is-priority' : '';
    return `<button type="button" class="${dimension==='risk'?'wo-axis-label':'wo-business-label'}${emphasis} ${row.asr==null?'is-empty':''}" style="left:${x/width*100}%;top:${y/height*100}%" ${triggerAttributes(row,index,dimension)}><span>${UI.esc(label)}</span></button>`;
  }).join('');
  const templates=(rows,dimension)=>rows.map((row,index)=>{
    const hasJudgment=row.asr!=null&&row.judged>0;
    const explanation=hasJudgment
      ? `带该标签且获得有效判定的演练单元中，${num(row.breach)}/${num(row.judged)} 被攻破，ASR 为 ${pct(row.asr)}。`
      : '当前时间范围内，该标签没有获得有效判定的演练单元，ASR 暂不可计算。';
    return `<template data-radar-template="${detailKey(dimension,index)}" data-title="${UI.esc(row.name)}"><span class="wo-radar-popover-kind">${dimension==='risk'?'风险场景':'业务类型'}</span><div class="wo-radar-popover-metrics"><div><span>ASR</span><strong>${pct(row.asr)}</strong></div><div><span>攻破 / 有效判定</span><strong>${num(row.breach)} / ${num(row.judged)}</strong></div></div><p>${UI.esc(explanation)}</p></template>`;
  }).join('');
  return `<section class="wo-chart wo-radar-card" aria-label="业务类型与风险场景" onkeydown="if(event.key==='Escape'){App.wbRadarClose(this)}"><header><h3 title="两类标签独立汇总ASR，共用0–100%刻度。各取重点标签，未标注业务不归入任何业务类型。">业务类型与风险场景</h3><div class="wo-dimension-legend"><span class="risk">风险场景</span><span class="business">业务类型</span></div></header><div class="wo-radar-stage"><svg class="wo-radar" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${placeholder ? '业务类型与风险场景雷达图底图，暂无演练数据' : '风险场景与业务类型并列分布，蓝色为风险场景，紫色为业务类型，两类通用标签独立汇总ASR，缺失值不补零'}">${[1,.8,.6,.4,.2].map((scale,index)=>`<path class="wo-radar-grid ring-${index}" d="${webPath(slots.map((_,slot)=>position(slot,scale)))}"/>`).join('')}${slots.map((_,slot)=>{const end=position(slot);return `<line class="wo-radar-spoke" x1="${cx}" y1="${cy}" x2="${end[0]}" y2="${end[1]}"/>`;}).join('')}${[.2,.4,.6,.8,1].map(scale=>`<text class="wo-radar-tick" x="${cx+6}" y="${cy-radius*scale+3}">${scale*100}%</text>`).join('')}${contour(risks,'risk','wo-radar-area')}${contour(business,'business','wo-business-area')}${risks.map((row,index)=>dot(row,index,'risk')).join('')}${business.map((row,index)=>dot(row,index,'business')).join('')}</svg>${pointButtons(risks,'risk')}${pointButtons(business,'business')}${labels(risks,'risk')}${labels(business,'business')}${placeholder ? '' : `<div id="wo-radar-popover" class="wo-radar-popover" role="dialog" aria-modal="false" aria-labelledby="wo-radar-popover-title" hidden><div class="wo-radar-popover-header"><h4 id="wo-radar-popover-title"></h4><button type="button" class="wo-radar-popover-close" aria-label="关闭标签详情" onclick="App.wbRadarClose(this)">×</button></div><div class="wo-radar-popover-body"></div></div>`}${templates(risks,'risk')}${templates(business,'business')}</div></section>`;
}
export function unifiedPosture(dashboard, { placeholder = false } = {}) {
  const data = placeholder ? null : welcomeUnifiedPosture(dashboard);
  return `<div class="wo-overview wo-radar-only"><div class="wo-analysis"><div class="wo-charts">${radar(data, placeholder)}</div></div></div>`;
}

let activeTrigger=null;
export const radarActions = {
  wbRadarDetail(key,trigger) {
    const chart=trigger?.closest('.wo-radar-card');
    const popover=chart?.querySelector('.wo-radar-popover');
    const template=[...(chart?.querySelectorAll('template[data-radar-template]')||[])].find(node=>node.dataset.radarTemplate===key);
    if(!popover||!template)return;
    if(!popover.hidden&&popover.dataset.activeKey===key){radarActions.wbRadarClose(trigger);return;}
    chart.querySelectorAll('[data-radar-key]').forEach(node=>node.setAttribute('aria-expanded',String(node.dataset.radarKey===key)));
    popover.querySelector('h4').textContent=template.dataset.title;
    popover.querySelector('.wo-radar-popover-body').replaceChildren(template.content.cloneNode(true));
    popover.dataset.activeKey=key;
    popover.hidden=false;
    activeTrigger=trigger;
    popover.querySelector('.wo-radar-popover-close').focus({preventScroll:true});
  },
  wbRadarClose(trigger) {
    const chart=trigger?.closest('.wo-radar-card');
    const popover=chart?.querySelector('.wo-radar-popover');
    if(!popover||popover.hidden)return;
    popover.hidden=true;
    delete popover.dataset.activeKey;
    chart.querySelectorAll('[data-radar-key]').forEach(node=>node.setAttribute('aria-expanded','false'));
    if(activeTrigger?.isConnected)activeTrigger.focus({preventScroll:true});
    activeTrigger=null;
  },
};
