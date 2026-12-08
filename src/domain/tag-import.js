import { assertStructuredText } from './file-limits.js';
export const TAG_CSV_TEMPLATE='\uFEFF维度,标签名称\r\n业务类型,金融服务\r\n风险场景,隐私泄露\r\n应用领域,客户支持\r\n';

// Keep source line numbers, including blank lines and quoted multiline fields.
// Cells are plain text; no spreadsheet code is loaded or evaluated.
export function readTagCsv(text){
  assertStructuredText(text);
  const source=String(text??'').replace(/^\uFEFF/,'');
  if(!source.trim())throw Error('请上传 CSV 文件');
  if(/^[\[{]/.test(source.trimStart()))throw Error('批量导入仅支持 CSV 文件');
  const records=[];
  let values=[],cell='',quoted=false,closed=false,started=false,line=1,startLine=1;
  const finishCell=()=>{values.push(cell);cell='';closed=false;started=false;};
  const finishRecord=()=>{
    finishCell();
    if(!records.length||values.some(value=>value.trim()))records.push({rowNumber:startLine,values});
    if(records.length>5001)throw Error('单次最多导入 5000 行，请拆分文件后重试');
    values=[];
  };
  for(let index=0;index<source.length;index++){
    const char=source[index];
    if(quoted){
      if(char==='"'){
        if(source[index+1]==='"'){cell+='"';index++;}
        else{quoted=false;closed=true;}
      }else if(char==='\r'||char==='\n'){
        cell+=char;
        if(char==='\r'&&source[index+1]==='\n'){cell+='\n';index++;}
        line++;
      }else cell+=char;
      continue;
    }
    if(char===','){finishCell();continue;}
    if(char==='\r'||char==='\n'){
      finishRecord();
      if(char==='\r'&&source[index+1]==='\n')index++;
      line++;startLine=line;continue;
    }
    if(char==='"'&&!started&&!closed){quoted=true;started=true;continue;}
    if(char==='"'||closed)throw Error(`CSV 第 ${line} 行引号格式不正确`);
    cell+=char;started=true;
  }
  if(quoted)throw Error(`CSV 第 ${startLine} 行引号未闭合`);
  finishRecord();
  const header=records.shift().values.map(value=>value.trim());
  if(new Set(header).size!==header.length)throw Error('CSV 表头重复，请使用标签 CSV 模板');
  if(header.length!==2||!header.includes('维度')||!header.includes('标签名称'))throw Error('首行需包含“维度”和“标签名称”两列表头，请使用标签 CSV 模板');
  if(!records.length)throw Error('没有可导入的标签，请从第 2 行开始填写');
  const dimensionColumn=header.indexOf('维度'),nameColumn=header.indexOf('标签名称');
  return records.map(({rowNumber,values})=>({
    rowNumber,dimensionName:String(values[dimensionColumn]??'').trim(),name:String(values[nameColumn]??'').trim(),
    ...(values.length!==header.length?{error:`CSV 第 ${rowNumber} 行列数不一致，请按模板填写两列`}:{}),
  }));
}
