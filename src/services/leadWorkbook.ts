// Native, dependency-free XLSX support for the first worksheet of a normal workbook.
// Formula cells are rejected rather than evaluated or silently using a stale cache.
import {buildStoreZip,triggerBlobDownload} from './scannerExport';
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=(value:string)=>value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function colName(index:number){let n=index+1,out='';while(n){n--;out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26);}return out;}
export function exportWorkbook(rows:string[][]){
 const sheet=rows.map((row,i)=>`<row r="${i+1}">${row.map((cell,j)=>`<c r="${colName(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${esc(cell)}</t></is></c>`).join('')}</row>`).join('');
 return buildStoreZip([
 {name:'[Content_Types].xml',content:`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`},
 {name:'_rels/.rels',content:`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
 {name:'xl/workbook.xml',content:`${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>`},
 {name:'xl/_rels/workbook.xml.rels',content:`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`},
 {name:'xl/worksheets/sheet1.xml',content:`${XML}<worksheet xmlns="${NS}"><sheetData>${sheet}</sheetData></worksheet>`}]);
}
export const downloadWorkbook=(rows:string[][],name:string)=>triggerBlobDownload(exportWorkbook(rows),name);
async function readZip(bytes:ArrayBuffer){
 const data=new Uint8Array(bytes),view=new DataView(bytes);let end=-1;
 for(let p=data.length-22;p>=Math.max(0,data.length-65557);p--)if(view.getUint32(p,true)===0x06054b50&&p+22+view.getUint16(p+20,true)===data.length){end=p;break;}
 if(end<0)throw Error('Invalid XLSX archive');const count=view.getUint16(end+10,true);let p=view.getUint32(end+16,true);if(count>500||p>=end)throw Error('Unsupported workbook archive');
 const files=new Map<string,()=>Promise<string>>();let expanded=0;
 for(let i=0;i<count;i++){
  if(p+46>end||view.getUint32(p,true)!==0x02014b50)throw Error('Invalid ZIP directory');
  const flags=view.getUint16(p+8,true),method=view.getUint16(p+10,true),size=view.getUint32(p+20,true),length=view.getUint32(p+24,true),nameLen=view.getUint16(p+28,true),extra=view.getUint16(p+30,true),comment=view.getUint16(p+32,true),offset=view.getUint32(p+42,true);
  const name=new TextDecoder().decode(data.subarray(p+46,p+46+nameLen));p+=46+nameLen+extra+comment;
  expanded+=length;if(expanded>30*1024*1024||flags&1||offset+30>data.length)throw Error('Workbook is encrypted or exceeds expansion limit');
  if(!name.endsWith('.xml')&&!name.endsWith('.rels'))continue;
  files.set(name,async()=>{if(view.getUint32(offset,true)!==0x04034b50)throw Error('Invalid ZIP entry');const start=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);if(start+size>data.length)throw Error('Truncated ZIP entry');const chunk=data.slice(start,start+size);let out:Uint8Array;if(method===0)out=chunk;else if(method===8){const reader=new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const parts:Uint8Array[]=[];let total=0;for(;;){const next=await reader.read();if(next.done)break;total+=next.value.length;if(total>length||total>30*1024*1024){await reader.cancel();throw Error('Invalid expansion size');}parts.push(next.value);}out=new Uint8Array(total);let pos=0;for(const part of parts){out.set(part,pos);pos+=part.length;}}else throw Error('Unsupported ZIP compression');if(out.length!==length)throw Error('Invalid ZIP length');return new TextDecoder().decode(out);});
 }
 return files;
}
function parseXml(text:string){if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported XML declaration');const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Invalid workbook XML');return doc;}
const elements=(node:Document|Element,tag:string)=>Array.from(node.getElementsByTagNameNS('*',tag));
export async function readWorkbook(bytes:ArrayBuffer):Promise<string[][]>{
 const files=await readZip(bytes);const read=async(name:string)=>{const file=files.get(name);if(!file)throw Error(`Missing workbook part: ${name}`);return parseXml(await file());};
 const book=await read('xl/workbook.xml');const first=elements(book,'sheet')[0];if(!first)throw Error('Workbook has no worksheet');const id=first.getAttributeNS(REL,'id')||first.getAttribute('r:id');const relationships=await read('xl/_rels/workbook.xml.rels');const rel=elements(relationships,'Relationship').find(e=>e.getAttribute('Id')===id);const target=rel?.getAttribute('Target');if(!target||rel?.getAttribute('TargetMode')==='External')throw Error('Invalid first worksheet relationship');const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');if(path.includes('..'))throw Error('Unsupported worksheet path');
 const shared=files.has('xl/sharedStrings.xml')?elements(await read('xl/sharedStrings.xml'),'si').map(el=>elements(el,'t').map(t=>t.textContent||'').join('')):[];
 const doc=await read(path);const rows:string[][]=[];let width=0;
 for(const r of elements(doc,'row')){const row:string[]=[];for(const c of elements(r,'c')){if(elements(c,'f').length)throw Error('Formula cells are not supported. Paste values first.');const ref=c.getAttribute('r')||'';const letters=ref.match(/^[A-Z]+/)?.[0];const index=letters?[...letters].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1:row.length;if(index>255)throw Error('Workbook exceeds 256 columns');const type=c.getAttribute('t');const value=elements(c,'v')[0]?.textContent||'';if(type==='e')throw Error('Spreadsheet contains an error cell');row[index]=type==='s'?shared[Number(value)]??'':type==='inlineStr'?elements(c,'t').map(t=>t.textContent||'').join(''):value;}if(row.some(v=>v?.trim())){rows.push(row);width=Math.max(width,row.length);}if(rows.length>10000)throw Error('Workbook exceeds 10,000 rows');}
 return rows.map(row=>Array.from({length:width},(_,i)=>row[i]||''));
}
