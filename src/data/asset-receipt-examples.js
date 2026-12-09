// Read-only product examples. This module never writes assets or schedules work.
export function buildAssetReceiptExamples(apiAssets = []) {
  const unique=[...new Map(apiAssets.map(asset=>[asset.assetId,asset])).values()];
  const successItem=(index,status)=>{
    const asset=unique[index];
    return {index:index+1,assetId:asset?.assetId||`receipt-demo-accepted-${index+1}`,name:asset?.name||['知识检索应用','文档解析应用','财务助手应用'][index],
      version:asset?.enterpriseVersion||'1.0.0',status,errors:[],...(asset?{directoryId:asset.id}:{note:'仅用于说明成功状态的演示项，当前目录未登记。'})};
  };
  const failedItem=(index,assetId,name,reason)=>({index,assetId,name,version:'1.0.0',status:'failed',errors:[reason]});
  const note='预置演示批次，仅说明接收状态，不代表真实请求或本次写入；不会修改资产目录，也不会自动继续处理。';
  const batch=(id,time,status,items,extra={})=>({id:'receipt-demo-'+id,requestId:'enterprise-demo-'+id,receivedAt:'2026-12-09T'+time+'+08:00',status,total:items.length,items,errors:[],demonstration:true,note,...extra});
  return [
    batch('success','09:10:00','success',[successItem(0,'unchanged')]),
    batch('partial','09:20:00','partial',[successItem(0,'updated'),successItem(1,'created'),successItem(2,'unchanged'),
      failedItem(4,'receipt-demo-missing-address','研发知识库','资产地址（address）为空，校验未通过，未写入目录。'),
      failedItem(5,'receipt-demo-invalid-status','采购助手','发布状态（status）不在允许范围内，未写入目录。')]),
    batch('failed','09:30:00','failed',[
      failedItem(1,'receipt-demo-duplicate','重复标识应用 A','同一批次资产 ID 重复，该 ID 的全部条目均未写入。'),
      failedItem(2,'receipt-demo-duplicate','重复标识应用 B','同一批次资产 ID 重复，该 ID 的全部条目均未写入。')]),
    batch('unparseable','10:00:00','failed',[],{requestId:'',total:null,errors:['请求内容无法解析，未能取得 requestId 或资产数量；未进入逐条处理。请由企业修正请求格式后重新发送。']}),
  ];
}
