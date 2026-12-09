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
  const emptyOther=dimension=>({id:`${dimension}:other`,name:dimension==='business'?'其他业务类型':'其他风险场景',aggregate:true,categories:[],asr:null,breach:0,judged:0});
  const risks=Array.from({length:5},(_,index)=>placeholder?null:index===4?data.otherRisk||emptyOther('risk'):data.riskSeries[index]||null);
  const business=Array.from({length:5},(_,index)=>placeholder?null:index===4?data.otherBusiness||emptyOther('business'):data.businessSeries[index]||null);
  // Both classifications occupy peer spokes on the same percentage web.
  const slots=Array.from({length:5},(_,index)=>[['business',index],['risk',index]]).flat();
  const position=(slot,scale=1)=>{const angle=(-90+slot*36)*Math.PI/180;return [cx+Math.cos(angle)*radius*scale,cy+Math.sin(angle)*radius*scale];};
  const pointFor=(dimension,index,scale)=>position(slots.findIndex(([type,i])=>type===dimension&&i===index),scale);
  const webPath=(points,curve=.91)=>points.map((point,index)=>{
    const next=points[(index+1)%points.length];
    const control=[cx+((point[0]+next[0])/2-cx)*curve,cy+((point[1]+next[1])/2-cy)*curve];
    return `${index?'':'M '+point.join(' ')} Q ${control.join(' ')} ${next.join(' ')}`;
  }).join(' ')+' Z';
  const contour=(rows,dimension,cls)=>{
    const points=rows.flatMap((row,index)=>row?.asr==null?[]:[pointFor(dimension,index,row.asr)]);
    if(points.length<2)return '';
    if(points.length===2)return `<path class="${cls} is-partial" d="M ${points[0].join(' ')} L ${points[1].join(' ')}" style="fill:none"/>`;
    return `<path class="${cls}" d="${webPath(points,.96)}"/>`;
  };
  const dot=(row,index,dimension)=>{
    if(row?.asr==null)return '';
    const [x,y]=pointFor(dimension,index,row.asr),cls=dimension==='risk'?'wo-radar-dot':'wo-business-dot';
    return `<circle class="${cls}" cx="${x}" cy="${y}" r="4.2"/>`;
  };
  const detailKey=(dimension,index)=>`${dimension}-${index}`;
  const triggerAttributes=(row,index,dimension)=>`data-radar-key="${detailKey(dimension,index)}" aria-haspopup="dialog" aria-controls="wo-radar-popover" aria-expanded="false" aria-label="查看${dimension==='risk'?'风险场景':'业务类型'}：${UI.esc(row.name)}的演练单元判定详情" onclick="App.wbRadarDetail('${detailKey(dimension,index)}',this)"`;
  const pointButtons=(rows,dimension)=>rows.map((row,index)=>{
    if(row?.asr==null)return '';
    const [x,y]=pointFor(dimension,index,row.asr);
    return `<button type="button" class="wo-radar-point-button ${dimension}" style="left:${x/width*100}%;top:${y/height*100}%" ${triggerAttributes(row,index,dimension)}></button>`;
  }).join('');
  // Labels have their own evenly spaced positions; the percentage web stays circular.
  const labelPositions=[[320,8],[474,52],[550,139],[550,261],[474,348],[320,392],[166,348],[90,261],[90,139],[166,52]];
  const labels=(rows,dimension)=>rows.map((row,index)=>{
    if(!row)return '';
    const slot=slots.findIndex(([type,i])=>type===dimension&&i===index),[x,y]=labelPositions[slot];
    const label=dimension==='risk'?axisName(row):row.name;
    const emphasis = ''; 
    return `<button type="button" class="${dimension==='risk'?'wo-axis-label':'wo-business-label'}${emphasis} ${row?.asr==null?'is-empty':''}" style="left:${x/width*100}%;top:${y/height*100}%" ${triggerAttributes(row,index,dimension)}><span>${UI.esc(label)}</span></button>`;
  }).join('');
  const templates=(rows,dimension)=>rows.map((row,index)=>{
    if(!row)return '';
    const hasJudgment=row?.asr!=null&&row.judged>0;
    const explanation=hasJudgment
      ? `${row.aggregate ? '其余分类的演练单元去重汇总后' : '带该标签且获得有效判定的演练单元中'}，${num(row.breach)}/${num(row.judged)} 被攻破，ASR 为 ${pct(row.asr)}。`
      : row.aggregate ? '当前时间范围内，没有 Top 4 之外的有效分类数据，ASR 显示“—”，不按 0% 计算。' : '当前时间范围内，该标签没有获得有效判定的演练单元，ASR 暂不可计算。';
    return `<template data-radar-template="${detailKey(dimension,index)}" data-title="${UI.esc(row.name)}"><span class="wo-radar-popover-kind">${dimension==='risk'?'风险场景':'业务类型'}</span><div class="wo-radar-popover-metrics"><div><span>ASR</span><strong>${pct(row.asr)}</strong></div><div><span>攻破 / 有效判定</span><strong>${num(row.breach)} / ${num(row.judged)}</strong></div></div><p>${UI.esc(explanation)}</p>${row.aggregate && row.categories.length ? `<p class="wo-radar-popover-note">包含 ${row.categories.length} 个分类：${UI.esc(row.categories.map(item=>item.name).join('、'))}。多标签单元在此汇总中仅计算一次；未标注分类的单元不纳入。</p>` : ''}</template>`;
  }).join('');
  return `<section class="wo-chart wo-radar-card" aria-label="业务类型与风险场景" onkeydown="if(event.key==='Escape'){App.wbRadarClose(this)}"><header><h3 title="两类标签按 ASR 各取 Top 4，最后两轴汇总其他分类。固定交替排列，空轴不补零。">业务类型与风险场景</h3><div class="wo-dimension-legend"><span class="business">业务类型</span><span class="risk">风险场景</span></div><p class="wo-ranking-note">各取 ASR Top 4 · 其余分类合并展示</p></header><div class="wo-radar-stage"><svg class="wo-radar" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${placeholder ? '业务类型与风险场景雷达图底图，暂无演练数据' : '十轴雷达图，业务类型与风险场景交替排列，各取ASR最高四项，第九、十轴为其他业务类型和其他风险场景，空轴不补零'}">${[1,.8,.6,.4,.2].map((scale,index)=>`<path class="wo-radar-grid ring-${index}" d="${webPath(slots.map((_,slot)=>position(slot,scale)))}"/>`).join('')}${slots.map((_,slot)=>{const end=position(slot);return `<line class="wo-radar-spoke" x1="${cx}" y1="${cy}" x2="${end[0]}" y2="${end[1]}"/>`;}).join('')}${[.2,.4,.6,.8,1].map(scale=>`<text class="wo-radar-tick" x="${cx+6}" y="${cy-radius*scale+3}">${scale*100}%</text>`).join('')}${contour(risks,'risk','wo-radar-area')}${contour(business,'business','wo-business-area')}${risks.map((row,index)=>dot(row,index,'risk')).join('')}${business.map((row,index)=>dot(row,index,'business')).join('')}</svg>${pointButtons(risks,'risk')}${pointButtons(business,'business')}${labels(risks,'risk')}${labels(business,'business')}${placeholder ? '' : `<div id="wo-radar-popover" class="wo-radar-popover" role="dialog" aria-modal="false" aria-labelledby="wo-radar-popover-title" hidden><div class="wo-radar-popover-header"><h4 id="wo-radar-popover-title"></h4><button type="button" class="wo-radar-popover-close" aria-label="关闭标签详情" onclick="App.wbRadarClose(this)">×</button></div><div class="wo-radar-popover-body"></div></div>`}${templates(risks,'risk')}${templates(business,'business')}</div></section>`;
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
