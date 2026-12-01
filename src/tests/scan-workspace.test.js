import test from 'node:test';
import assert from 'node:assert/strict';
import { createScanService } from '../domain/scan-service.js';
import { scanProcessWorkspace, scanFindingsWorkspace, scanAgentElapsed } from '../pages/scan-workspace.js';
import { scanMetrics, scanDiscoveryCard } from '../pages/scans.js';

test('漏洞发现环图按真实严重度计数，保留提示级并正确展示空结果',()=>{
  const html=scanDiscoveryCard([{severity:'critical'},{severity:'high'},{severity:'info'}],2);
  assert.match(html,/确认漏洞严重度分布，共 3 个/);
  assert.match(html,/>提示<\/dt><dd class="num">1</);
  assert.match(html,/>修复建议<\/dt><dd class="num">2</);
  assert.equal((html.match(/stroke-dashoffset=/g)||[]).length,3);
  const empty=scanDiscoveryCard([]);
  assert.match(empty,/共 0 个/);
  assert.doesNotMatch(empty,/NaN|Infinity|stroke-dashoffset/);
});

test('扫描进程仅展示阶段和执行卡片，移除右侧详情及来源说明',()=>{
  const task={id:'history',configSnapshot:{resultSource:'history'}};
  const html=scanProcessWorkspace(task,{node:'discovery'});
  assert.doesNotMatch(html,/<details|data-scan-fold|节点信息|scan-agent-detail|执行详情|旧项目|运行快照|scanSelectAgent/);
  assert.equal((html.match(/data-scan-agent=/g)||[]).length,8);
  assert.match(html,/aria-label="执行节点画布"/);
  assert.equal((html.match(/class="scan-flow-node card /g)||[]).length,7);
  assert.match(html,/aria-pressed="true" aria-label="候选发现"/);
  assert.doesNotMatch(html.split('</nav>')[0],/<table|个智能体|scan-flow-count/);
  assert.match(html,/role="img" aria-label="已完成"/);
  assert.match(html,/ID：discover-08-general-shard-01/);
  const validation=scanProcessWorkspace(task,{node:'validation'});
  assert.equal((validation.match(/data-scan-agent=/g)||[]).length,12);
  assert.match(validation,/漏洞验证-batch-016/);
  assert.match(validation,/ID：batch-016/);
  assert.match(validation,/5 秒/);
  assert.match(scanProcessWorkspace(task,{node:'profile'}),/暂无执行记录/);
  const demo=scanProcessWorkspace({id:'demo',configSnapshot:{},stages:[]},{});
  assert.doesNotMatch(demo,/演示执行记录|未发起真实|旧项目/);
});

test('计时保留历史耗时，仅为有开始时间的运行记录更新秒数',()=>{
  const now=Date.parse('2026-11-27T10:00:10+08:00');
  assert.equal(scanAgentElapsed({status:'done',elapsed_seconds:5},now),'5 秒');
  assert.equal(scanAgentElapsed({status:'running',started_at:'2026-11-27T10:00:00'},now),'10 秒');
  assert.equal(scanAgentElapsed({status:'running',started_at:'2026-11-27T02:00:00Z'},now),'10 秒');
  assert.equal(scanAgentElapsed({status:'running'},now),'未记录');
  assert.equal(scanAgentElapsed({status:'done',started_at:'2026-11-27T10:00:00'},now),'未记录');
  assert.equal(scanAgentElapsed({status:'running',started_at:'invalid'},now),'未记录');
});

test('候选详情只显示有效内容，顶部展示名称及确认和忽略操作',()=>{
  const service=createScanService({assets:()=>[],models:()=>[]});
  const task=service.getTask('scan-history-openrt');
  const candidate=task.candidates[0];
  const view={record:candidate.key};
  const html=scanFindingsWorkspace(task,service.records(task.id),view,id=>service.getFinding(id));
  assert.match(html,/aria-label="漏洞详情面板"/);
  assert.doesNotMatch(html,/候选复核|scan-candidate-reason|App.scanCandidate/);
  const [header,body]=html.split('data-scan-finding-detail');
  assert.match(header,/aria-label="漏洞操作"/);
  assert.match(header,/<h4[^>]*>动态代码执行缺少输入约束<\/h4>/);
  assert.match(header,/确认漏洞/);assert.match(header,/忽略/);
  assert.doesNotMatch(body,/排除候选|确认漏洞|修复建议|补丁／缓解建议/);
  assert.match(html,/bert_toxic.py:13/);
  assert.match(html,/>漏洞分析</);
  assert.match(html,/>可疑信号</);assert.match(html,/>代码证据</);
  assert.doesNotMatch(html,/>下一步<|>后续验证</);
  assert.match(html,/<ol class="ud-text scan-signal-list"><li>Dynamic code execution API is used\.<\/li><li>User-controlled expressions can execute arbitrary code\.<\/li><\/ol>/);
  assert.equal((html.match(/13  /g)||[]).length,1);
  assert.deepEqual([...html.split('</thead>')[0].matchAll(/<th>(.*?)<\/th>/g)].map(match=>match[1]),['漏洞名称','分类／CWE','严重度','置信度','状态']);
  const list=html.split('</table>')[0];
  assert.match(list,/代码注入 \/ CWE-94/);
  assert.doesNotMatch(list,/<small|bert_toxic.py|scanFocusReview/);
  assert.match(list,/title="动态代码执行缺少输入约束" aria-pressed="true" onclick="App.scanSelectRecord/);
  service.decideCandidate(task.id,candidate.id,'confirmed','确认调用链证据');
  const confirmed=scanFindingsWorkspace(service.getTask(task.id),service.records(task.id),view,id=>service.getFinding(id));
  assert.doesNotMatch(confirmed,/>候选复核<|查看处理记录/);
  assert.match(confirmed.split('data-scan-finding-detail')[0],/应用补丁/);
  assert.match(confirmed.split('data-scan-finding-detail')[0],/忽略/);
  assert.match(confirmed,/确认调用链证据/);
  const issue=service.records(task.id).find(item=>item.key===candidate.key);
  service.rejectFinding(issue.findingId,'用户手动忽略漏洞');
  const ignored=scanFindingsWorkspace(service.getTask(task.id),service.records(task.id),view,id=>service.getFinding(id));
  assert.match(ignored,/排除原因<\/span><pre class="ud-text">用户手动忽略漏洞/);
});

test('漏洞详情只展示当前选择记录，不串入同位置其他状态及证据',()=>{
  const service=createScanService({assets:()=>[],models:()=>[]});
  const task=service.getTask('scan-history-openrt'),records=service.records(task.id);
  for(const id of ['VULN-DEMO-001','VULN-001','VULN-003','VULN-DEMO-103']) {
    const chosen=records.find(item=>item.originalId===id);
    const html=scanFindingsWorkspace(task,records,{record:chosen.key},value=>service.getFinding(value));
    const detail=html.split('aria-label="漏洞详情面板"')[1];
    assert.match(detail,new RegExp(`记录 ID</th><td>${id}<`));
    assert.doesNotMatch(detail,/记录 VULN-|确认记录|候选记录/);
    if(id==='VULN-003') {
      assert.match(detail,/>已排除</);
      assert.doesNotMatch(detail,/VULN-DEMO-103|查看处理记录/);
    }
    assert.doesNotMatch(detail,/修复验证|PATCH-DEMO-001/);
    if(id==='VULN-DEMO-001') {
      assert.match(detail,/<pre class="ud-text scan-code"><code>/);
      assert.match(detail,/data-diff="add"/);assert.match(detail,/data-diff="remove"/);
      assert.ok(detail.indexOf('>描述<')<detail.indexOf('>代码证据<'));
      assert.ok(detail.indexOf('>代码证据<')<detail.indexOf('>影响范围<'));
      assert.doesNotMatch(detail,/>漏洞分析</);
    }
  }
});

test('待验证、验证中、已排除共用候选详情结构',()=>{
  const service=createScanService({assets:()=>[],models:()=>[]});
  const task=service.getTask('scan-history-openrt'),records=service.records(task.id);
  for (const status of ['pending','probing','rejected']) {
    const chosen=records.find(item=>item.status===status);
    const html=scanFindingsWorkspace(task,records,{record:chosen.key},id=>service.getFinding(id));
    const detail=html.split('aria-label="漏洞详情面板"')[1];
    assert.deepEqual([...detail.matchAll(/class="ud-mod-title">(.*?)<\/h4>/g)].map(match=>match[1]),['基本信息','漏洞分析']);
    assert.match(detail,/确认漏洞/);assert.match(detail,/忽略/);
    assert.match(detail,/scan-signal-list/);assert.match(detail,/scan-code/);
    assert.doesNotMatch(detail,/下一步|候选复核|修复建议|修复验证/);
  }
});

test('检测漏斗与去重列表同源，待验证合并验证中，忽略后更新对应数量',()=>{
  const service=createScanService({assets:()=>[],models:()=>[]});
  const task=service.getTask('scan-history-openrt');
  const render=()=>scanMetrics(service.getTask(task.id),service.results(task.id),service.records(task.id));
  const chart=html=>[...html.matchAll(/<b class="num">(\d+)<\/b>/g)].map(match=>Number(match[1]));
  assert.deepEqual(chart(render()),[18,5,3,10]);
  assert.match(render(),/aria-label="检测漏斗"/);
  assert.match(render(),/scan-funnel-bar is-pending/);
  assert.match(render(),/待验证 3，验证中 7/);
  assert.doesNotMatch(render(),/aria-label="待复核候选"|aria-label="已确认漏洞"/);
  const candidate=task.candidates.find(item=>item.status==='pending');
  service.decideCandidate(task.id,candidate.id,'rejected','用户手动忽略候选');
  assert.deepEqual(chart(render()),[18,5,4,9]);
  const empty=scanMetrics({stages:[],status:'draft'},[],[]);
  assert.deepEqual(chart(empty),[0,0,0,0]);
  assert.doesNotMatch(empty,/NaN|Infinity/);
});
