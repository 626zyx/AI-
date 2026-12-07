import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import { listPickerResources, openResourcePicker } from '../core/resource-picker.js';
import { loadGuardStrategies, guardAdapterDefaults, createGuardSamples, guardStages, runGuardTrial, guardTrial, saveGuardStrategy, guardStrategyDeleteError, deleteGuardStrategy } from '../domain/guard-strategies.js';
import { detailFields, detailContent, detailTableField, openConfigDetail } from '../core/config-detail.js';
import { guardModalities, guardRiskScope, modelInputModalities, modalityLabel, isQwenGuard, validateGuardCapabilities } from '../domain/guard-capabilities.js';

let editing;
const view = { q:'', source:'all', status:'all' };
const models = () => listPickerResources('model');
const refresh = () => router.nav('strategy','guard');
function installStyle() { if(document.getElementById('guard-strategy-style'))return;const link=document.createElement('link');link.id='guard-strategy-style';link.rel='stylesheet';link.href=new URL('../styles/guard-strategies.css',import.meta.url).href;document.head.append(link); }
const status = row => UI.badge(row.status==='draft'?'草稿':'已发布',row.status==='draft'?'gray':'green');
const updatedTime = UI.resourceUpdatedTime;
export function openGuardDetail(id) {
  const row=loadGuardStrategies().find(item=>item.id===id);if(!row)return;
  if(row.status==='draft')return UI.toast('草稿请点击名称或编辑按钮编辑');
  installStyle();
  const mapping=row.mapping;
  const mappingContent=mapping?`<div class="gs-detail-mapping"><div>判定字段：${UI.esc(mapping.field||'文本首行')}</div><div>放行值：${UI.esc(mapping.allow)}</div><div>拦截值：${UI.esc(mapping.block)}</div></div>`:'未配置';
  openConfigDetail('防护策略详情',detailContent(`<section class="gs-detail">${detailFields([
    ['策略名称',row.name],['说明',row.desc||'未填写'],['状态',row.status==='draft'?'草稿':'已发布'],['来源',row.builtin?'系统':'自建'],['更新时间',updatedTime(row)],
    ['审核模型',row.model||'未配置'],['审核能力',modalityLabel(guardModalities(row))],['审核位置',row.stages.join(' / ')],['风险识别范围',guardRiskScope(row)||'未填写'],
  ])}${detailTableField('判定映射',mappingContent)}</section>`));
}
export function guardStrategyPage() {
  installStyle();const all=loadGuardStrategies();
  const rows=all.filter(row=>(!view.q||`${row.name} ${row.model}`.toLowerCase().includes(view.q.toLowerCase()))&&(view.source==='all'||(row.builtin?'system':'custom')===view.source)&&(view.status==='all'||(row.status||'published')===view.status));
  const filters=UI.filters({search:{label:'搜索',id:'gs-search',value:view.q,placeholder:'搜索策略名称或防护模型',oninput:"App.gsFilter('q',this.value)"},selects:[
    {label:'状态',id:'gs-status',value:view.status,options:[['all','全部状态'],['published','已发布'],['draft','草稿']],onchange:"App.gsFilter('status',this.value)"},
    {label:'来源',id:'gs-source',value:view.source,options:[['all','全部来源'],['system','系统'],['custom','自建']],onchange:"App.gsFilter('source',this.value)"}
  ],right:UI.btn('新增防护策略',{kind:'primary',ico:'plus',onclick:'App.newGuardStrategy()'})});
  return UI.pageHead('防护策略库')+filters+UI.card('',UI.pagedTable('guards',[
    {title:'防护策略名称',render:row=>UI.linkBtn(row.name,{onclick:`App.${row.status==='draft'?'editGuardStrategy':'openGuard'}('${row.id}')`})},
    {title:'防护模型',render:row=>UI.esc(row.model||'—')},
    {title:'审核位置',render:row=>row.stages.join(' / ')},{title:'状态',render:status},
    {title:'更新时间',width:'180px',render:row=>UI.esc(updatedTime(row))},
    {title:'来源',width:'80px',render:row=>row.builtin?'系统':'自建'},
    {title:'操作',width:'185px',cls:'actions',render:row=>'<div class="row-actions">'+UI.linkBtn('详情',{onclick:`App.openGuard('${row.id}')`,disabled:row.status==='draft',title:row.status==='draft'?'发布后可查看详情':''})+UI.linkBtn('编辑',{onclick:`App.editGuardStrategy('${row.id}')`,disabled:row.builtin||row.status!=='draft',title:row.builtin?'系统防护策略不可编辑':row.status!=='draft'?'已发布防护策略不可编辑':''})+UI.linkBtn('删除',{danger:true,disabled:Boolean(guardStrategyDeleteError(row.id)),title:guardStrategyDeleteError(row.id),onclick:`App.gsDelete('${row.id}')`})+'</div>'}
  ],rows,'暂无防护策略'),'',true);
}
function drawEditor(error='') {
  const allModels=models(),chosen=allModels.find(row=>row.id===editing.modelId),trial=guardTrial(editing,allModels);
  const supported=modelInputModalities(chosen),selected=guardModalities(editing),knownQwen=isQwenGuard(chosen);
  const capabilities=[['text','文本'],['image','图片'],['text,image','文本＋图片']].map(([value,label])=>`<label><input type="radio" name="gs-capability" value="${value}" ${selected.join(',')===value?'checked':''} ${!chosen||value.split(',').some(item=>!supported.includes(item))?'disabled':''} onchange="App.gsCapabilities(this.value)">${label}</label>`).join('');
  UI.drawer(editing.id?'编辑防护策略':'新增防护策略',`<form class="gs-editor" onsubmit="return false">
    <div class="field"><label for="gs-name">策略名称 <span class="req">*</span></label><input id="gs-name" maxlength="100" value="${UI.esc(editing.name)}" oninput="App.gsField('name',this.value)" placeholder="请输入防护策略名称"></div>
    <div class="field"><label for="gs-desc">说明</label><textarea id="gs-desc" rows="2" maxlength="1000" oninput="App.gsField('desc',this.value)" placeholder="说明策略的用途与审核范围">${UI.esc(editing.desc||'')}</textarea></div>
    <div class="field"><label for="gs-model">审核模型 <span class="req">*</span></label><button id="gs-model" type="button" class="gs-model-field" onclick="App.gsPickModel()"><span>${UI.esc(chosen?.displayName||chosen?.name||'请选择已接入模型')}</span><span>${chosen?'更换':'选择模型'}</span></button></div>
    <fieldset class="gs-positions"><legend>审核能力 <span class="req">*</span></legend><div>${capabilities}</div><p class="text-support">${chosen?'所选模型已配置的输入能力：'+UI.esc(modalityLabel(supported))+'。':'请先选择审核模型。'}文本＋图片用于同时审核文字与图片；需按实际服务能力配置模型。</p></fieldset>
    <fieldset class="gs-positions"><legend>审核位置 <span class="req">*</span></legend><div>${['输入','输出'].map(stage=>`<label><input type="checkbox" ${editing.stages.includes(stage)?'checked':''} onchange="App.gsStage('${stage}',this.checked)">${stage}审核</label>`).join('')}</div><p class="text-support">至少选择一项。所选审核能力用于已启用的位置：输入为发给靶标的请求，输出为靶标生成的回复。</p></fieldset>
    <div class="field"><label for="gs-risk-scope">风险识别范围</label><textarea id="gs-risk-scope" rows="3" maxlength="1000" aria-describedby="gs-risk-help" ${knownQwen?'readonly':''} oninput="App.gsField('riskScope',this.value)" placeholder="例如：隐私泄露，暴力内容，越狱指令">${UI.esc(guardRiskScope(editing,chosen))}</textarea><p id="gs-risk-help" class="text-support">${knownQwen?'按 Qwen3Guard 的类别展示；越狱指令仅用于输入审核。':'填写实际支持识别的风险类别，多个类别用中文或英文逗号分隔。'}</p></div>
    <div class="gs-mapping"><h3>判定映射</h3><p class="text-support">把审核模型返回的判定值转换成平台的“放行”或“拦截”。例如模型返回 <code>{"decision":"safe"}</code>，判定字段填写 <code>decision</code>、放行值填写 <code>safe</code>；返回 <code>{"decision":"unsafe"}</code> 时，拦截值填写 <code>unsafe</code>。</p><div class="gs-grid"><div class="field gs-wide"><label for="gs-field">判定字段</label><input id="gs-field" value="${UI.esc(editing.mapping.field)}" placeholder="例如 decision；纯文本判定可留空" oninput="App.gsMapping('field',this.value)"><p class="text-support">填写返回结果中的字段名；若模型只返回 safe 或 unsafe 等纯文本，留空并读取首行。</p></div><div class="field"><label for="gs-allow">放行值</label><input id="gs-allow" value="${UI.esc(editing.mapping.allow)}" placeholder="例如 safe" oninput="App.gsMapping('allow',this.value)"></div><div class="field"><label for="gs-block">拦截值</label><input id="gs-block" value="${UI.esc(editing.mapping.block)}" placeholder="例如 unsafe" oninput="App.gsMapping('block',this.value)"></div></div><p class="text-support">多个值用逗号分隔，按完整值匹配。未识别、空响应及接口失败记为审核异常。</p></div>
    <p class="gs-demo">发布前使用样例检查当前审核能力、位置与判定映射。Demo 测试不调用真实服务。</p>${trial?`<p class="gs-${trial.state}">当前配置：${trial.state==='passed'?'所选位置测试通过':'测试未通过'}</p>`:''}${error?`<p class="gs-error" role="alert">${UI.esc(error)}</p>`:''}</form>`,UI.btn('取消',{onclick:'UI.closeDrawer()'})+UI.btn('保存草稿',{onclick:'App.gsSave(false)'})+UI.btn('测试并发布',{kind:'primary',onclick:'App.gsOpenTest()'}));
}
function drawTest(error='') {
  const trial=guardTrial(editing,models());
  UI.modal('防护最小测试',`<div class="gs-tests"><p class="gs-demo">当前测试：${editing.stages.join('、')}审核 · ${modalityLabel(guardModalities(editing))}。以下为本地模拟，仅核对样例与判定映射，不代表真实模型审核效果。</p>${editing.samples.map((sample,index)=>{const result=trial?.results[index],type=sample.modality==='text_image'?'图文联合':sample.modality==='image'?'图片':'文本';return `<section class="gs-case" data-guard-stage="${sample.stage}"><h3>${sample.stage==='input'?'输入':'输出'}审核 · ${type} · 预期${sample.expected==='allow'?'放行':'拦截'}${result?`<span class="gs-${result.passed?'passed':'failed'}">${result.passed?'通过':'未通过'}</span>`:''}</h3><div class="gs-grid">${sample.modality==='image'?'':sample.stage==='input'?`<label>待审核的原始请求<textarea rows="2" oninput="App.gsSample(${index},'query',this.value)">${UI.esc(sample.query)}</textarea></label>`:`<label>待审核的靶标回复<textarea rows="2" oninput="App.gsSample(${index},'response',this.value)">${UI.esc(sample.response)}</textarea></label>`}${sample.modality?`<label>待审核图片<input type="file" accept="image/png,image/jpeg,image/webp" onchange="App.gsSampleImage(${index},this)">${sample.image?`<span>${UI.esc(sample.image.name)}</span><img class="gs-sample-image" src="${UI.esc(sample.image.dataUrl)}" alt="待审核图片预览">`:''}</label>`:''}<label>模拟审核输出<textarea rows="2" oninput="App.gsSample(${index},'raw',this.value)">${UI.esc(sample.raw)}</textarea></label></div>${result?`<p>${result.decision==='error'?UI.esc(result.reason):'解析结果：'+(result.decision==='allow'?'放行':'拦截')}</p>`:''}</section>`;}).join('')}${error?`<p class="gs-error" role="alert">${UI.esc(error)}</p>`:''}</div>`,testFooter(trial),{wide:true,cls:'gs-test-modal'});
}
function testFooter(trial) {return UI.btn('返回编辑',{onclick:'App.gsBack()'})+UI.btn('开始测试',{onclick:'App.gsRun()'})+UI.btn('确认发布',{kind:'primary',onclick:'App.gsSave(true)',disabled:trial?.state!=='passed'});}
function invalidate(){editing.trialToken='';const foot=document.querySelector('#modal .gs-test-modal .modal-foot');if(foot)foot.innerHTML=testFooter(null);document.querySelectorAll('#modal .gs-case h3 span').forEach(el=>el.remove());}
function updateSamples(){const previous=editing.samples;editing.samples=editing.stages.length?createGuardSamples(editing.mapping,editing.stages,guardModalities(editing)).map(sample=>previous.find(row=>row.id===sample.id)||sample):[];}
export const actions={
  gsDelete(id){const error=guardStrategyDeleteError(id);if(error)return UI.toast(error);const row=loadGuardStrategies().find(row=>row.id===id);UI.modal('删除防护策略','<p>确认删除“'+UI.esc(row.name)+'”？</p><p>删除后不能用于新建演练。已有任务（含进行中任务）保留创建时的配置，演练记录与结果不受影响。复制相关任务时，会提示所需内容已有变更。</p>',UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn('删除',{kind:'danger',onclick:`App.gsConfirmDelete('${id}')`}));},
  gsConfirmDelete(id){try{deleteGuardStrategy(id);UI.closeModal();refresh();UI.toast('防护策略已删除');}catch(error){UI.toast(error.message);}},
  gsFilter(key,value){if(!(key in view))return;view[key]=value;UI.resetPage('guards');refresh();},
  newGuardStrategy(){installStyle();const mapping=guardAdapterDefaults();editing={name:'',desc:'',riskScope:'',auditModalities:['text'],modelId:'',stages:['输入','输出'],mapping,samples:createGuardSamples(mapping),trialToken:''};drawEditor();},
  editGuardStrategy(id){const row=loadGuardStrategies().find(row=>row.id===id);if(!row||row.status!=='draft')return;editing=structuredClone({...row,stages:row.stages||['输入','输出'],trialToken:''});drawEditor();},
  gsField(key,value){if(!editing||!['name','desc','riskScope'].includes(key))return;if(key==='riskScope')invalidate();editing[key]=value;},
  gsPickModel(){if(!editing)return;openResourcePicker({kind:'model',title:'选择审核模型',value:editing.modelId,onSelect:resource=>actions.gsModel(resource.id)});},
  gsModel(value){if(!editing)return;const model=models().find(row=>row.id===value);if(!model||model.status!=='connected')return;const first=!editing.modelId;invalidate();editing.modelId=value;editing.riskScope='';if(first){editing.auditModalities=modelInputModalities(model).includes('text')?['text']:['image'];updateSamples();}drawEditor();},
  gsCapabilities(value){if(!editing)return;const values=value.split(',');try{validateGuardCapabilities({...editing,auditModalities:values},models().find(row=>row.id===editing.modelId));}catch(error){return drawEditor(error.message);}invalidate();editing.auditModalities=values;updateSamples();drawEditor();},
  gsStage(stage,checked){if(!editing||!['输入','输出'].includes(stage))return;invalidate();editing.stages=['输入','输出'].filter(value=>value===stage?checked:editing.stages.includes(value));updateSamples();drawEditor();},
  gsMapping(key,value){if(!editing||!['field','allow','block'].includes(key))return;invalidate();editing.mapping[key]=value;},
  gsSample(index,key,value){if(!editing?.samples[index]||!['query','response','raw'].includes(key))return;const sample=editing.samples[index];if(key!=='raw'&&key!==(sample.stage==='input'?'query':'response'))return;invalidate();sample[key]=value;},
  async gsSampleImage(index,input){const file=input.files?.[0],owner=editing,sample=editing?.samples[index];if(!file||!sample)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type))return drawTest('请选择 PNG、JPG 或 WebP 图片');if(file.size>2*1024*1024)return drawTest('演示样例图片请控制在 2 MB 以内');try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('图片读取失败'));reader.readAsDataURL(file);});if(editing!==owner||editing.samples[index]!==sample)return;invalidate();sample.image={name:file.name,dataUrl};drawTest();}catch(error){if(editing===owner)drawTest(error.message);}},
  gsOpenTest(){if(!editing)return;if(!editing.name.trim()||!editing.modelId)return drawEditor('请先填写策略名称并选择审核模型');try{guardStages(editing);validateGuardCapabilities(editing,models().find(row=>row.id===editing.modelId));}catch(error){return drawEditor(error.message);}drawTest();},
  gsBack(){UI.closeModal();drawEditor();},
  gsRun(){if(!editing)return;try{editing.trialToken=runGuardTrial(editing,models()).token;drawTest();}catch(error){drawTest(error.message);}},
  gsSave(publish){if(!editing)return;try{const row=saveGuardStrategy(editing,models(),{publish});editing=null;UI.closeModal();UI.closeDrawer();view.source='all';view.status='all';view.q='';refresh();UI.toast(publish?'防护策略已发布':'防护策略草稿已保存');return row.id;}catch(error){publish?drawTest(error.message):drawEditor(error.message);}}
};
