import type { Lead } from '../types/crm';
import { formatCurrentTimeShort } from '../utils/formatters';
import { csvEscape } from './scannerExport';
import { reserveMasterSheetName, reserveRepSplitSheetName } from './scannerNaming';

export const leadSheet = (lead: Lead) => lead.sheetName || 'Unfiled';
export type LeadInput = Omit<Lead, 'id' | 'sortTimestamp' | 'lastActivityTime' | 'followUps' | 'activities'>;
export function makeLead(input: LeadInput, id = `lead-${Array.from(crypto.getRandomValues(new Uint32Array(4)),v=>v.toString(16).padStart(8,"0")).join("")}`): Lead {
  const now=formatCurrentTimeShort();
  return {...input, id, sortTimestamp: Math.floor(Date.now()/1000), lastActivityTime: now, followUps: [], activities: [{id:`act-${id}`,type:"note",summary:"Lead created in workspace",detail:input.company,timestamp:`Today, ${now}`,actor:input.assignedRep||"Local workspace"}]};
}
export function emptyLeadInput(company: string): LeadInput {
  return {company, ownerFirstName:'', ownerLastName:'', monthlyRevenue:null, localTime:'', status:'New', mobiles:[], landlines:[], emails:[], bankName:'', accountNumber:'', statements:[], assignedRep:'', lastContact:'', nextFollowUp:'', salesPitch:'', notes:''};
}
export const sheetNames = (leads: Lead[]) => [...new Set(leads.map(leadSheet).filter(s=>s!=='Unfiled'))].sort();
export function nextSheet(leads: Lead[], date = new Date().toISOString()) { return reserveMasterSheetName(date, sheetNames(leads)).name; }
export function splitSheet(leads: Lead[], selected: Set<string>, reps: string[], sourceDate: string) {
  const names = sheetNames(leads); const buckets = new Map<string,string>();
  reps.forEach(rep=> {const name=reserveRepSplitSheetName(sourceDate,rep,names).name; names.push(name); buckets.set(rep,name);});
  let i=0; return leads.map(lead=>{ if(!selected.has(lead.id))return lead; const rep=reps[i++%reps.length]; return {...lead, assignedRep:rep, sheetName:buckets.get(rep), sheetDate:sourceDate}; });
}
export function parseCsv(text: string): string[][] {
  const rows:string[][]=[]; let row:string[]=[]; let field=''; let quoted=false; let closed=false;
  text=text.replace(/^\uFEFF/,'');
  const finishField=()=>{row.push(field);field='';closed=false;};
  const finishRow=()=>{finishField();if(row.some(v=>v.trim()))rows.push(row);row=[];};
  for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
    if(c===','){finishField();continue;} if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;finishRow();continue;}
    if(closed)throw Error('Unexpected text after a quoted field');
    if(c==='"'){if(field)throw Error('Unexpected quote');quoted=true;}else field+=c;
  } if(quoted)throw Error('Unclosed quoted field');if(row.length||field||closed)finishRow();return rows;
}
export const HEADERS=['Company','Owner First Name','Owner Last Name','Mobile','Landline','Email','Monthly Revenue','Rep','Sheet'];
const splitValues=(s:string)=>s.split(';').map(v=>v.trim()).filter(Boolean);
export function reviewCsv(text:string, existing:Lead[]): {leads:LeadInput[]; issues:string[]} {
  return reviewLeadRows(parseCsv(text),existing);
}
export function reviewLeadRows(data:string[][], existing:Lead[]): {leads:LeadInput[]; issues:string[]} {
  const [header,...rows]=data;if(!header)throw Error('Spreadsheet is empty');
  const keys=header.map(v=>v.trim().toLowerCase());if(!keys.includes('company'))throw Error('CSV must include a Company column');
  const seen=new Set(existing.map(l=>l.company.trim().toLowerCase()));const leads:LeadInput[]=[];const issues:string[]=[];
  rows.forEach((row,i)=>{const get=(k:string)=>keys.includes(k)?(row[keys.indexOf(k)]||'').trim():'';const company=get('company');const rev=get('monthly revenue');const n=rev?Number(rev.replace(/[$,]/g,'')):null;const importedSheet=get('sheet');
    if(row.length!==keys.length||!company||seen.has(company.toLowerCase())||(n!==null&&(!Number.isFinite(n)||n<0))){issues.push(`Row ${i+2}: ${!company?'missing company':seen.has(company.toLowerCase())?'duplicate company':'invalid columns or revenue'}`);return;}
    const emails=splitValues(get('email'));if(emails.some(e=>!/^\S+@[^\s@]+\.[^\s@]+$/.test(e))){issues.push(`Row ${i+2}: invalid email`);return;}
    if(importedSheet && importedSheet !== 'Unfiled' && (!/^LS-[A-Z0-9_-]{2,24}$/.test(importedSheet) || importedSheet.length > 27)){issues.push(`Row ${i+2}: invalid sheet name`);return;}
    seen.add(company.toLowerCase());leads.push({...emptyLeadInput(company),ownerFirstName:get('owner first name'),ownerLastName:get('owner last name'),mobiles:splitValues(get('mobile')),landlines:splitValues(get('landline')),emails,monthlyRevenue:n,assignedRep:get('rep'),sheetName:importedSheet && importedSheet !== 'Unfiled'?importedSheet:undefined});
  });return {leads,issues};
}
export function leadExportRows(leads:Lead[]) {return [HEADERS,...leads.map(l=>[l.company,l.ownerFirstName,l.ownerLastName,l.mobiles.join('; '),l.landlines.join('; '),l.emails.join('; '),String(l.monthlyRevenue??''),l.assignedRep,leadSheet(l)])];}
export function exportLeads(leads:Lead[]) {return '\uFEFF'+leadExportRows(leads).map(r=>r.map(csvEscape).join(',')).join('\r\n');}
