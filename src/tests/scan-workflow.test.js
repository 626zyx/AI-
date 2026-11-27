import test from 'node:test';
import assert from 'node:assert/strict';
import { historicalWorkflow } from '../data/scan-workflow-data.js';
import { scanWorkflow } from '../domain/scan-workflow.js';

test('历史运行保留全部节点、智能体明细及原始汇总，完成节点修正残留运行态',()=>{
  const flow=scanWorkflow({configSnapshot:{resultSource:'history'}});
  assert.equal(flow.nodes.length,historicalWorkflow.nodes.length);
  assert.equal(flow.nodes.flatMap(node=>node.agents).length,historicalWorkflow.activity.agents.length);
  for(const node of flow.nodes){
    assert.deepEqual(node.summary,historicalWorkflow.nodes.find(item=>item.id===node.id).summary);
    for(const agent of node.agents){
      const original=historicalWorkflow.activity.agents.find(item=>item.label===agent.label);
      assert.ok(original);assert.deepEqual(agent.metadata,original.metadata);
      assert.equal(agent.elapsed_seconds,original.elapsed_seconds);
    }
  }
  assert.equal(flow.activity.completed_total,21);
  assert.equal(flow.nodes.find(item=>item.id==='discovery').agents.length,8);
  assert.equal(flow.nodes.find(item=>item.id==='validation').agents.length,12);
});

test('演示节点跟随阶段推进，不伪造历史数据和执行耗时',()=>{
  const flow=scanWorkflow({status:'running',stageIndex:2,stages:[{status:'done'},{status:'done'}],logs:[],configSnapshot:{resultSource:'simulation'}});
  assert.deepEqual(flow.nodes.map(item=>item.status),['done','done','running','idle','idle','idle','idle']);
  assert.equal(flow.activity.running_total,1);assert.equal(flow.activity.completed_total,2);
  assert.equal(flow.nodes[2].agents[0].simulation,true);
  assert.equal(flow.nodes[2].agents[0].elapsed_seconds,null);
});

test('异常与终止的未执行阶段保留停止状态',()=>{
  const flow=scanWorkflow({status:'error',stageIndex:2,stages:[{status:'done'},{status:'done'},{status:'error'}],configSnapshot:{},error:'环境异常'});
  assert.equal(flow.nodes[2].status,'error');assert.equal(flow.nodes[3].status,'stopped');assert.equal(flow.error,'环境异常');
});
