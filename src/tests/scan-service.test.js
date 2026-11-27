import test from 'node:test';
import assert from 'node:assert/strict';
import { createScanService, scanReportMarkdown, SCAN_STAGES } from '../domain/scan-service.js';

function fixture() {
  const assets=[{id:'asset-a',name:'业务应用',enterpriseVersion:'2.0',address:'sample/source.zip',versions:[{enterpriseVersion:'1.0',address:'sample/old.zip'}]}, {id:'asset-b',name:'其他应用',enterpriseVersion:'1.0'}];
  const models=[{id:'model-a',name:'可用模型',version:'V1',status:'ready',apiKey:'secret',credentialRef:'secret-ref'}];
  let time=Date.parse('2026-11-26T01:00:00Z');
  const service=createScanService({assets:()=>assets,models:()=>models,now:()=>new Date(time++),seed:false});
  const config=(override={})=>({name:'发布扫描',kind:'code',assetId:'asset-a',version:'1.0',modelId:'model-a@V1',mode:'standard',scenario:'baseline',material:{source:'path',path:'sample/source.zip',files:[]},...override});
  const run=(override={})=>{const row=service.saveDraft(config(override));service.start(row.id);for(let i=0;i<SCAN_STAGES.length;i++)service.tick();return service.getTask(row.id);};
  const fix=(row,version='2.0')=>{const issue=service.getFinding(service.results(row.id)[0].findingId);service.beginFix(issue.id);service.submitFix(issue.id,{version,note:'补充输入边界检查'});return service.getFinding(issue.id);};
  return {service,assets,models,config,run,fix};
}

test('启动必须显式选择现有资产、版本、可用模型、材料及演示场景',()=>{
  const {service,config,models}=fixture();
  for(const override of [{name:''},{kind:'web'},{assetId:'missing'},{version:'missing'},{modelId:'missing'},{scenario:''},{mode:'missing'},{material:{source:'path',path:''}},{material:{source:'files',files:[]}}])assert.throws(()=>service.validate(config(override)));
  models[0].status='failed';assert.throws(()=>service.validate(config()),/模型/);
  assert.equal(service.listTasks().length,0);
});

test('草稿允许不完整，启动重新校验资源；启动配置只读且不含凭据',()=>{
  const {service,config,models,assets}=fixture();
  const draft=service.saveDraft(config({name:'',assetId:'',version:'',modelId:'',scenario:''}));
  assert.equal(draft.status,'draft');assert.throws(()=>service.start(draft.id));
  service.saveDraft(config(),draft.id);models[0].status='failed';assert.throws(()=>service.start(draft.id));models[0].status='ready';service.start(draft.id);
  const snapshot=service.getTask(draft.id).configSnapshot;
  assert.equal(snapshot.modelSnapshot.apiKey,undefined);assert.equal(snapshot.modelSnapshot.credentialRef,undefined);
  assets[0].name='重命名';models[0].name='新模型名';
  assert.deepEqual(service.getTask(draft.id).configSnapshot,snapshot);
  snapshot.material.path='tampered';assert.notEqual(service.getTask(draft.id).configSnapshot.material.path,'tampered');
  assert.throws(()=>service.saveDraft(config(),draft.id),/只读/);assert.throws(()=>service.start(draft.id),/已启动/);
});

test('两类任务完成全部阶段、生成正确来源与报告，快速方案减少候选',()=>{
  const {service,run}=fixture();
  for(const kind of ['code','app']){
    const row=run({kind});assert.equal(row.status,'done');assert.equal(row.stages.length,7);assert.equal(row.progress,1);
    assert.equal(row.configSnapshot.resultSource,'simulation');assert.equal(service.results(row.id).length,1);
    const md=scanReportMarkdown(row,service.results(row.id));assert.doesNotMatch(md,/结果来源/);assert.match(md,/演示场景/);assert.match(md,/验证结论/);
    assert.match(row.findings[0].verification,/演示/);
    const quick=run({kind,mode:'quick'});assert.ok(quick.candidates.length<row.candidates.length);
  }
});

test('报告独立删除，保留任务、漏洞证据及复测能力，删除后无法读取报告',()=>{
  const {service,run,config}=fixture();
  const row=run({kind:'app'}), evidence=service.results(row.id), findings=service.listFindings(), summary=service.summary();
  const snapshot=service.getReport(row.id);snapshot.name='修改副本';assert.notEqual(service.getReport(row.id).name,snapshot.name);
  assert.equal(service.listReports().length,1);
  service.deleteReport(row.id);
  assert.equal(service.listReports().length,0);assert.equal(service.getReport(row.id),null);
  assert.equal(service.getTask(row.id).status,'done');assert.equal(service.listTasks().length,1);
  assert.deepEqual(service.results(row.id),evidence);assert.deepEqual(service.listFindings(),findings);assert.deepEqual(service.summary(),summary);
  assert.ok(!service.notifications().some(n=>n.type==='report'));
  assert.ok(service.notifications().some(n=>n.type==='done'));
  assert.throws(()=>service.deleteReport(row.id),/不存在或已删除/);
  const draft=service.saveDraft(config());assert.throws(()=>service.deleteReport(draft.id),/不存在或已删除/);
  const retest=service.startRetest(row.id).task;for(let i=0;i<SCAN_STAGES.length;i++)service.tick();
  assert.equal(service.getReport(retest.id).status,'done');assert.equal(service.listReports().length,1);
  service.deleteTask(retest.id);assert.equal(service.getReport(retest.id),null);assert.equal(service.listReports().length,0);
});

test('一键复测直接启动关联任务，使用修复版本地址且不预设已修复结论',()=>{
  const {service,run,fix}=fixture();
  const parent=run({kind:'app',scenario:'fixed'});
  const original=service.getTask(parent.id);
  const repeated=service.startRetest(parent.id).task;
  assert.notEqual(repeated.id,parent.id);
  assert.deepEqual(service.getTask(parent.id),original);
  assert.equal(repeated.status,'running');assert.equal(repeated.parentId,parent.id);
  assert.equal(repeated.kind,'app');assert.equal(repeated.configSnapshot.scenario,'baseline');
  assert.equal(repeated.configSnapshot.material.path,'sample/old.zip');
  for(let i=0;i<SCAN_STAGES.length;i++)service.tick();
  const issue=fix(service.getTask(repeated.id));
  const {task:retest,skipped}=service.startRetest(repeated.id);
  assert.equal(skipped,0);assert.equal(retest.configSnapshot.version,'2.0');
  assert.equal(retest.configSnapshot.material.path,'sample/source.zip');
  assert.deepEqual(retest.retestFindingIds,[issue.id]);
  for(let i=0;i<SCAN_STAGES.length;i++)service.tick();
  assert.equal(service.getFinding(issue.id).status,'fixing');
  assert.equal(service.getTask(parent.id).status,'done');
});

test('一键复测校验任务状态与当前资源，失败不创建多余草稿',()=>{
  const {service,run,config,assets,models}=fixture();
  const parent=run({kind:'app'}),draft=service.saveDraft(config());
  const count=service.listTasks().length;
  assert.throws(()=>service.startRetest(draft.id),/结束/);
  service.start(draft.id);assert.throws(()=>service.startRetest(draft.id),/结束/);
  models[0].status='failed';assert.throws(()=>service.startRetest(parent.id),/模型/);
  models[0].status='ready';assets[0].versions[0].address='';assets[0].address='';
  assert.throws(()=>service.startRetest(parent.id),/地址/);
  assets.splice(0,1);assert.throws(()=>service.startRetest(parent.id),/资产/);
  assert.equal(service.listTasks().length,count);
});

test('一键复测按修复版本分组，不将其他版本的漏洞一并判定',()=>{
  const {service,run}=fixture();
  const parent=run({kind:'app',scenario:'changed'});
  const [first,second]=service.results(parent.id);
  for(const [item,version] of [[first,'2.0'],[second,'1.0']]){
    service.beginFix(item.findingId);service.submitFix(item.findingId,{version,note:'完成修复，等待验证'});
  }
  const {task,skipped}=service.startRetest(parent.id);
  assert.equal(skipped,1);assert.deepEqual(task.retestFindingIds,[first.findingId]);
  assert.equal(task.configSnapshot.version,'2.0');
  for(let i=0;i<SCAN_STAGES.length;i++)service.tick();
  assert.equal(service.getFinding(first.findingId).status,'fixing');
  assert.equal(service.getFinding(second.findingId).status,'retest');
});

test('候选判定必须有依据、只允许一次，确认后列表、报告和指标一致',()=>{
  const {service,run}=fixture();const row=run(),candidate=row.candidates[0];
  assert.equal(service.summary().open,1);assert.throws(()=>service.decideCandidate(row.id,candidate.id,'confirmed',''));
  service.decideCandidate(row.id,candidate.id,'confirmed','人工复核确认输入可控');
  assert.equal(service.results(row.id).length,2);assert.equal(service.listFindings().length,2);assert.equal(service.summary().open,2);
  assert.throws(()=>service.decideCandidate(row.id,candidate.id,'rejected','重复判定'),/已判定/);
  const issue=service.results(row.id).find(item=>item.key===candidate.key);
  service.rejectFinding(issue.findingId,'确认不可利用');
  assert.equal(service.results(row.id).length,1);assert.equal(service.summary().open,1);
  const report=scanReportMarkdown(service.getTask(row.id),service.results(row.id));
  assert.equal(report.split('## 执行记录')[0].includes(candidate.title),false);
});

test('候选排除保留原因且不会进入漏洞管理',()=>{
  const {service,run}=fixture();const row=run();service.decideCandidate(row.id,row.candidates[0].id,'rejected','符号不进入发布包');
  assert.equal(service.listFindings().length,1);assert.equal(service.getTask(row.id).candidates[0].reason,'符号不进入发布包');
});

test('统一漏洞列表去重确认候选，保留排除状态及证据',()=>{
  const {service,run}=fixture();const row=run(),candidate=row.candidates[0];
  assert.equal(service.records(row.id).length,2);
  assert.equal(service.records(row.id).find(item=>item.id===candidate.id).status,'pending');
  service.decideCandidate(row.id,candidate.id,'confirmed','已验证调用链');
  let records=service.records(row.id);
  assert.equal(records.length,2);assert.equal(records.filter(item=>item.status==='confirmed').length,2);
  const promoted=records.find(item=>item.key===candidate.key);
  assert.ok(promoted.findingId);assert.equal(promoted.verification,'已验证调用链');
  service.rejectFinding(promoted.findingId,'经复核排除');
  records=service.records(row.id);
  assert.equal(records.length,2);assert.equal(records.find(item=>item.key===candidate.key).status,'rejected');
  assert.equal(service.results(row.id).length,1);
  const md=scanReportMarkdown(service.getTask(row.id),service.results(row.id),records);
  assert.match(md,/已确认：1 个/);assert.match(md,/已排除：1 个/);assert.match(md,/## 漏洞类型分布/);
});

test('重复扫描以资产和类型去重，观察记录保留每次任务',()=>{
  const {service,run}=fixture();const a=run(),b=run();assert.equal(service.listFindings().length,1);
  assert.equal(service.listFindings()[0].observations.length,2);assert.equal(service.summary().open,1);
  assert.equal(service.records(a.id).length, service.records(b.id).length);
  run({assetId:'asset-b'});run({kind:'app'});assert.equal(service.listFindings().length,3);
});

test('修复必须填写依据、关联有效版本，复测保持同一资产和类型',()=>{
  const {service,config,run,fix}=fixture();const row=run(),issue=service.results(row.id)[0].findingId;
  assert.throws(()=>service.submitFix(issue,{version:'unknown',note:'修复'}));assert.throws(()=>service.submitFix(issue,{version:'2.0',note:''}));
  fix(row);const base={parentId:row.id,retestFindingIds:[issue],version:'2.0'};
  for(const override of [{assetId:'asset-b'},{kind:'app'},{version:'1.0'}])assert.throws(()=>service.saveDraft(config({...base,...override})));
});

test('复测失败和终止不能关闭漏洞；成功复测使用修复版本',()=>{
  const {service,config,run,fix}=fixture();const row=run(),issue=fix(row);const base={parentId:row.id,retestFindingIds:[issue.id],version:'2.0'};
  const failed=run({...base,scenario:'error'});assert.equal(failed.status,'error');assert.equal(service.getFinding(issue.id).status,'retest');
  const stopped=service.saveDraft(config({...base,scenario:'fixed'}));service.start(stopped.id);service.tick();service.stop(stopped.id);service.tick();
  assert.equal(service.getTask(stopped.id).status,'stopped');assert.equal(service.getFinding(issue.id).status,'retest');
  const success=run({...base,scenario:'fixed'});assert.equal(success.status,'done');assert.equal(service.getFinding(issue.id).status,'fixed');
  assert.equal(service.results(row.id).length,1);assert.equal(service.results(success.id).length,0);
  assert.equal(success.retestResults[0].status,'fixed');
});

test('残留复测回到修复中，修复后再次发现会重新打开',()=>{
  const {service,run,fix}=fixture();const row=run(),issue=fix(row);const scope={parentId:row.id,retestFindingIds:[issue.id],version:'2.0'};
  run(scope);assert.equal(service.getFinding(issue.id).status,'fixing');
  service.submitFix(issue.id,{version:'2.0',note:'再次修复'});run({...scope,scenario:'fixed'});assert.equal(service.getFinding(issue.id).status,'fixed');
  run({version:'2.0'});assert.equal(service.getFinding(issue.id).status,'open');
});

test('普通扫描未发现不等于已修复，进行中更改修复目标不能误关闭',()=>{
  const {service,run,fix}=fixture();const row=run(),issue=fix(row);
  run({version:'2.0',scenario:'fixed'});assert.equal(service.getFinding(issue.id).status,'retest');
  const draft=service.saveDraft({...row.configSnapshot,parentId:row.id,retestFindingIds:[issue.id],version:'2.0',scenario:'fixed'});service.start(draft.id);
  service.submitFix(issue.id,{version:'1.0',note:'更改修复目标'});for(let i=0;i<7;i++)service.tick();
  assert.equal(service.getFinding(issue.id).status,'retest');
});

test('人工确认的候选在复测仍待判定时保留状态，裁决后再更新修复结果',()=>{
  for(const decision of ['confirmed','rejected']){
    const {service,run}=fixture();const original=run(),candidate=original.candidates[0];service.decideCandidate(original.id,candidate.id,'confirmed','证据确认');
    const issue=service.listFindings().find(item=>item.key===candidate.key);service.submitFix(issue.id,{version:'2.0',note:'修复候选问题'});
    const next=run({version:'2.0',parentId:original.id,retestFindingIds:[issue.id]});assert.equal(service.getFinding(issue.id).status,'retest');
    service.decideCandidate(next.id,next.candidates[0].id,decision,'人工复核复测证据');assert.equal(service.getFinding(issue.id).status,decision==='confirmed'?'fixing':'fixed');
  }
});

test('快速方案未覆盖人工确认候选时，不得把未发现记为已修复',()=>{
  const {service,run}=fixture();const row=run(),candidate=row.candidates[0];service.decideCandidate(row.id,candidate.id,'confirmed','复核证据');
  const issue=service.listFindings().find(item=>item.key===candidate.key);service.submitFix(issue.id,{version:'2.0',note:'已修复'});
  run({mode:'quick',scenario:'fixed',version:'2.0',parentId:row.id,retestFindingIds:[issue.id]});
  assert.equal(service.getFinding(issue.id).status,'retest');assert.match(service.getFinding(issue.id).history[0].text,/未覆盖/);
});

test('软删除不丢失漏洞证据，也不破坏已关联复测，运行任务不可删除',()=>{
  const {service,run,fix,config}=fixture();const row=run(),issue=fix(row);service.deleteTask(row.id);assert.equal(service.getTask(row.id),null);
  assert.equal(service.getFinding(issue.id).observations[0].taskId,row.id);
  run({version:'2.0',scenario:'fixed',parentId:row.id,retestFindingIds:[issue.id]});assert.equal(service.getFinding(issue.id).status,'fixed');
  const running=service.saveDraft(config());service.start(running.id);assert.throws(()=>service.deleteTask(running.id));
});

test('历史快照不伪造模型来源，消息含开始、完成、异常、报告事件',()=>{
  const seeded=createScanService({assets:()=>[],models:()=>[{id:'current',version:'V1'}]});assert.equal(seeded.getTask('scan-history-openrt').configSnapshot.modelSnapshot,null);
  assert.equal(seeded.results('scan-history-openrt').length,5);
  const {service,run}=fixture();run();run({scenario:'error'});assert.deepEqual(new Set(service.notifications().map(n=>n.type)),new Set(['start','done','report','error']));
});

test('初始流程样例有独立资产标识，不向新登记资产自动分配演示漏洞',()=>{
  const assets=[{id:'new-asset',name:'刚登记的资产',enterpriseVersion:'1.0'}];
  const service=createScanService({assets:()=>assets,models:()=>[]});
  assert.ok(service.listFindings().every(issue=>issue.assetId!=='new-asset'));
  assert.deepEqual(assets,[{id:'new-asset',name:'刚登记的资产',enterpriseVersion:'1.0'}]);
});
