import test from 'node:test';
import assert from 'node:assert/strict';
import { scanFindingRecords, scanFindingSummary } from '../domain/scan-findings.js';

test('汇总区分待验证、验证中、已确认、已排除，分类及建议仅统计确认记录',()=>{
  const task={findings:[{key:'a',findingId:'f',severity:'high',category:'注入',recommendation:'建议',patch:'补丁'}],candidates:[
    {key:'a',status:'confirmed'}, {key:'b',status:'pending',severity:'low'},
    {key:'c',status:'probing',severity:'medium'}, {key:'d',status:'rejected',severity:'critical'},
  ]};
  const summary=scanFindingSummary(scanFindingRecords(task));
  assert.deepEqual(summary,{total:4,confirmed:1,pending:1,probing:1,rejected:1,recommendations:1,patches:1,categories:[{label:'注入',count:1}]});
  assert.equal(scanFindingRecords(task)[0].key,'d');
});

test('空记录汇总为零',()=>{
  const summary=scanFindingSummary(scanFindingRecords({}));
  assert.equal(summary.total,0);assert.deepEqual(summary.categories,[]);
});
