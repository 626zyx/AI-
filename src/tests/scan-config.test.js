import test from 'node:test';
import assert from 'node:assert/strict';
import { configSummary, scanDrawerBody } from '../core/task-config.js';
import { createScanService, scanModeName, scanReportMarkdown } from '../domain/scan-service.js';
import { scanHistorySnapshot } from '../data/scan-history-data.js';

test('扫描任务使用统一模式名称，摘要与完整配置保留真实历史字段',()=>{
  const service=createScanService({assets:()=>[],models:()=>[]});
  const task=service.getTask('scan-history-openrt');
  const summary=configSummary(task,'scan');
  assert.deepEqual([...summary.matchAll(/<dt>(.*?)<\/dt>/g)].map(match=>match[1]),['任务 ID','扫描模式','被测对象','裁判模型']);
  assert.match(summary,/scan-history-openrt/);
  assert.match(summary,/通用扫描/);
  assert.doesNotMatch(summary,/本地候选|检测方案/);
  const drawer=scanDrawerBody(task);
  assert.match(drawer,/src_20260914_174801_197734/);
  assert.match(drawer,/历史快照未记录/);
  assert.match(drawer,/通用扫描/);
  assert.doesNotMatch(drawer,/执行说明|演示场景|模型版本|检测方案|本地候选|扫描材料|材料来源|材料路径|资产地址|扫描类型/);
  assert.match(drawer,/创建时间/);assert.match(drawer,/开始时间/);assert.match(drawer,/状态更新时间/);assert.doesNotMatch(drawer,/结束时间|历史快照<|OpenRT-main<|原任务 ID/);
  assert.equal(task.configSnapshot.assetSnapshot.name,scanHistorySnapshot.artifacts.summary.project.name);
  assert.equal(task.configSnapshot.material.path,scanHistorySnapshot.project.target);
  assert.equal(task.configSnapshot.assetSnapshot.address,scanHistorySnapshot.project.target);
  assert.equal(task.configSnapshot.version,'');
  assert.equal(task.createdAt,new Date(scanHistorySnapshot.project.created_at*1000).toISOString());
  assert.equal(task.startedAt,scanHistorySnapshot.artifacts.state.started_at);
  assert.equal(task.configSnapshot.sourceUpdatedAt,scanHistorySnapshot.artifacts.run_status.updated_at);
  assert.match(drawer,/2026-09-14 17:48:04/);
  assert.match(drawer,/2026-09-14 17:50:13/);
  const report=scanReportMarkdown(task,service.results(task.id));
  assert.match(report,/扫描模式：通用扫描/);
  assert.match(report,/裁判模型：历史快照未记录/);
});

test('新建扫描完整配置展示已选裁判模型及版本，缺失配置不猜测',()=>{
  const task={id:'scan-test',name:'测试',status:'draft',configSnapshot:{mode:'quick',resultSource:'simulation',assetSnapshot:{name:'资产 A',address:'app.zip'},version:'V2',modelSnapshot:{name:'裁判 A',version:'V3'},material:{source:'path',path:'app.zip'}}};
  assert.match(configSummary(task,'scan'),/快速检测/);
  assert.match(configSummary(task,'scan'),/裁判 A/);
  const drawer=scanDrawerBody(task);
  assert.match(drawer,/模型版本/);assert.match(drawer,/V3/);
  assert.doesNotMatch(drawer,/扫描材料|材料来源|材料路径|资产地址|扫描类型|app\.zip/);
  assert.equal(scanModeName({resultSource:'history',mode:'standard'}),'通用扫描');
  assert.equal(scanModeName({}),'未选择');
});
