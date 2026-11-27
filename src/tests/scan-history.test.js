import test from 'node:test';
import assert from 'node:assert/strict';
import { scanHistorySnapshot as snapshot } from '../data/scan-history-data.js';
import { fullHistoricalScan } from '../domain/scan-history.js';
import { createScanService, scanReportMarkdown } from '../domain/scan-service.js';
import { scanFindingSummary } from '../domain/scan-findings.js';
import { scanSourceEvidence } from '../pages/scan-evidence.js';

test('完整迁移很重要的测试，保留全部候选状态、重复记录、补丁和日志',()=>{
  assert.equal(snapshot.project.name,'很重要的测试');
  assert.equal(snapshot.candidates.length,17);
  assert.equal(snapshot.findings.length,4);
  assert.equal(snapshot.logs.lines.length,105);
  assert.equal(snapshot.patches.length,1);
  assert.equal(snapshot.nodes.length,7);
  assert.deepEqual(snapshot.candidates.reduce((counts,item)=>(counts[item.status]=(counts[item.status]||0)+1,counts),{}),{probing:7,pending:3,promoted:4,rejected:3});
  const service=createScanService({assets:()=>[],models:()=>[]});
  const task=service.getTask('scan-history-openrt'),records=service.records(task.id);
  assert.equal(task.name,'很重要的测试');
  assert.deepEqual(task.logs.map(item=>item.message),snapshot.logs.lines.map(item=>item.msg));
  assert.deepEqual(task.candidates.map(item=>[item.originalId,item.status]),snapshot.candidates.map(item=>[item.id,item.status==='promoted'?'confirmed':item.status]));
  assert.deepEqual(scanFindingSummary(records),{total:18,confirmed:5,pending:3,probing:7,rejected:3,recommendations:3,patches:3,categories:[{label:'代码注入',count:5}]});
  const confirmation=records.find(item=>item.originalId==='VULN-DEMO-001');
  assert.ok(confirmation.sourceRecords.some(item=>item.id==='VULN-DEMO-101'));
  assert.match(scanSourceEvidence(confirmation),/3\/3 单元测试通过/);
  const rejected=records.find(item=>item.originalId==='VULN-003');
  assert.equal(rejected.status,'rejected');
  const markdown=scanReportMarkdown(task,service.results(task.id),records);
  for(const item of snapshot.candidates) assert.ok(markdown.includes(item.id));
  assert.match(markdown,/VULN-DEMO-101/);
  assert.match(markdown,/3\/3 单元测试通过/);
  // Caller edits must not mutate the source fixture.
  task.candidates[0].status='rejected';
  assert.equal(fullHistoricalScan.candidates[0].status,'probing');
  assert.equal(snapshot.candidates[0].status,'probing');
});
