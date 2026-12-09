import type {Lead,MailboxAccount} from '../types/crm';
export const BUILTIN_VARIABLES = {owner_first_name:'First name',owner_last_name:'Last name',company:'Company',rep_name:'Rep name',rep_email:'Rep email',rep_phone:'Rep phone',estimated_offer:'Approval',avg_monthly_deposits:'Average deposits',revenue:'Revenue'};
export function validVariableName(name:string) { return /^[a-z][a-z0-9_]{0,39}$/.test(name) && !Object.prototype.hasOwnProperty.call(BUILTIN_VARIABLES,name) && !['constructor','prototype','__proto__'].includes(name); }
export function resolveVariables(text:string, values:Record<string,string>, escape=false) { const missing:string[]=[];const rendered=text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,(token,key)=>{if(!Object.prototype.hasOwnProperty.call(values,key)||!values[key]){if(!missing.includes(key))missing.push(key);return token;}return escape?values[key].replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c)):values[key];});return {rendered,missing}; }

export function leadVariableValues(lead:Lead|null|undefined,custom:Record<string,string>,mailbox?:MailboxAccount,repPhone?:string):Record<string,string>{
 const money=(v:number|null|undefined)=>v==null||!Number.isFinite(v)?'':`$${v.toLocaleString('en-US',{maximumFractionDigits:0})}`;
 const fullMonths=lead?.statements.filter(s=>!s.isMtd&&Number.isFinite(s.deposits))??[];
 return {...custom,owner_first_name:lead?.ownerFirstName??'',owner_last_name:lead?.ownerLastName??'',company:lead?.company??'',rep_name:lead?.assignedRep??mailbox?.displayName??'',rep_email:mailbox?.email??'',rep_phone:repPhone??'',estimated_offer:'',avg_monthly_deposits:fullMonths.length?money(fullMonths.reduce((sum,s)=>sum+s.deposits,0)/fullMonths.length):'',revenue:money(lead?.monthlyRevenue)};
}
