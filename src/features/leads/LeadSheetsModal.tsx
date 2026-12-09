import React,{useMemo,useState} from 'react';
import {useCrm} from '../../app/store';
import {Modal} from '../../components/Modal';
import {ArrowDown,ArrowUp,Download,Search,Upload} from 'lucide-react';
import {Menu} from '../../ui';
import {GridResizeHandle} from '../../components/GridResizeHandle';
import {exportLeads,leadExportRows,leadSheet,makeLead,nextSheet,reviewCsv,reviewLeadRows,sheetNames,splitSheet} from '../../services/leadSheets';
import {downloadWorkbook,readWorkbook} from '../../services/leadWorkbook';
import {downloadCsvFile} from '../../services/scannerExport';
import type {Lead} from '../../types/crm';
const columns=[{key:'company',label:'Company',width:240,value:(l:Lead)=>l.company},{key:'owner',label:'Owner',width:170,value:(l:Lead)=>`${l.ownerFirstName} ${l.ownerLastName}`.trim()},{key:'revenue',label:'Revenue',width:120,value:(l:Lead)=>l.monthlyRevenue??''},{key:'rep',label:'Rep',width:155,value:(l:Lead)=>l.assignedRep},{key:'sheet',label:'Sheet',width:125,value:leadSheet},{key:'status',label:'Status',width:125,value:(l:Lead)=>l.status}];
export function LeadSheetsModal({onClose}:{onClose:()=>void}){
 const {leads,mutateLeads,selectLead,showToast}=useCrm();const [scope,setScope]=useState('All leads');const [query,setQuery]=useState('');const [selected,setSelected]=useState<Set<string>>(new Set());const [sort,setSort]=useState({key:'company',asc:true});const [widths,setWidths]=useState<Record<string,number>>({});const [action,setAction]=useState('');const [target,setTarget]=useState('');const [rep,setRep]=useState('Ben');const [splitReps,setSplitReps]=useState('Ben, Eric');const [notice,setNotice]=useState('');const [review,setReview]=useState<ReturnType<typeof reviewCsv>|null>(null);
 const names=sheetNames(leads);const visible=useMemo(()=>{const col=columns.find(c=>c.key===sort.key)!;return leads.filter(l=>(scope==='All leads'||leadSheet(l)===scope)&&(!query||[l.company,l.ownerFirstName,l.ownerLastName,l.assignedRep,...l.mobiles,...l.landlines,...(l.unclassifiedPhones??[]),...l.emails].join(' ').toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>{const x=col.value(a),y=col.value(b);return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y)))*(sort.asc?1:-1);});},[leads,scope,query,sort]);
 const chosen=leads.filter(l=>selected.has(l.id));const all=visible.length>0&&visible.every(l=>selected.has(l.id));const toggle=(id:string)=>setSelected(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);return n;});const switchScope=(s:string)=>{setScope(s);setSelected(new Set());setAction('');};
 function apply(){const date=new Date().toISOString();const ids=new Set(selected);let destination=target.trim().toUpperCase();let affected=chosen;
   if(action==='rename'||action==='merge'){affected=leads.filter(l=>leadSheet(l)===scope);if(scope==='All leads'||scope==='Unfiled'||!affected.length){setNotice('Choose a named sheet first.');return;} }
   if(action==='new')destination=nextSheet(leads,date);if(action==='rename'&&(!/^LS-[A-Z0-9_-]{2,24}$/.test(destination)||names.includes(destination))){setNotice('Use a unique LS- sheet name.');return;}
   if((action==='move'||action==='merge')&&(!names.includes(destination)||destination===scope)){setNotice('Choose a different existing sheet.');return;}
   if(!affected.length){setNotice('Select leads first.');return;}
   if(action==='split'){const reps=[...new Set(splitReps.split(',').map(s=>s.trim()).filter(Boolean))];if(reps.length<2||affected.length<reps.length){setNotice('Select enough leads for at least two reps.');return;}const dates=[...new Set(affected.map(l=>l.sheetDate||date))];if(dates.length!==1){setNotice('Split one original sheet date at a time.');return;}mutateLeads(prev=>splitSheet(prev,ids,reps,dates[0]));}
   else if(action==='assign'){if(!rep.trim()){setNotice('Enter a rep name.');return;}mutateLeads(prev=>prev.map(l=>ids.has(l.id)?{...l,assignedRep:rep.trim()}:l));}
   else {const set=new Set(affected.map(l=>l.id));mutateLeads(prev=>prev.map(l=>set.has(l.id)?{...l,sheetName:destination,sheetDate:l.sheetDate||date}:l));setScope(destination);}
   setNotice(`${affected.length} leads updated locally.`);setSelected(new Set());setAction('');
 }
 async function readFile(file:File){try{if(file.size>5*1024*1024)throw Error('Spreadsheet exceeds 5 MB');setReview(file.name.toLowerCase().endsWith('.xlsx')?reviewLeadRows(await readWorkbook(await file.arrayBuffer()),leads):reviewCsv(await file.text(),leads));setNotice('');}catch(e){setNotice(String(e));setReview(null);}}
 function importRows(){if(!review?.leads.length)return;const date=new Date().toISOString();const name=nextSheet(leads,date);const newRows=review.leads.map(l=>makeLead({...l,sheetName:l.sheetName||name,sheetDate:date}));mutateLeads(prev=>[...newRows,...prev]);setReview(null);switchScope(new Set(newRows.map(l=>leadSheet(l))).size===1?leadSheet(newRows[0]):'All leads');setNotice(`${newRows.length} leads imported locally.`);}

 const ACTIONS:Record<string,string>={new:'Create sheet from selection',move:'Move selection to sheet',assign:'Assign rep',split:'Split between reps',rename:'Rename current sheet',merge:'Merge current sheet into'};
 const exportRows=chosen.length?chosen:visible;
 return (
  <Modal open title="Lead sheets" subtitle="Organize, review and distribute local CRM leads" widthClass="max-w-[1180px]" onClose={onClose} hasUnsavedChanges={!!review} footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}>
   <div className="split-modal sheets-modal">
    <nav className="split-nav" aria-label="Lead sheets">
     <div className="section-label">Sheets</div>
     {['All leads','Unfiled',...names].map(s=>(
      <button key={s} type="button" className="split-nav-item" aria-current={scope===s?'page':undefined} onClick={()=>switchScope(s)}>
       <span className="flex-1 truncate">{s}</span>
       <span className="num split-nav-meta">{s==='All leads'?leads.length:leads.filter(l=>leadSheet(l)===s).length}</span>
      </button>
     ))}
    </nav>

    <section className="sheets-main">
     <div className="sheets-bar">
      <label className="search flex-1">
       <Search/>
       <input aria-label="Search sheet leads" placeholder="Search company, owner, rep, phone or email" value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>
      <label className="btn btn-ghost cursor-pointer focus-within:ring-2 focus-within:ring-[var(--indigo-600)]">
       <Upload className="h-4 w-4"/>Import
       <input type="file" className="sr-only" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Import lead file" onChange={e=>{const f=e.target.files?.[0];if(f)void readFile(f);e.target.value='';}}/>
      </label>
      <Menu label="Export" width={240} trigger={({ref,open,toggle})=>(
       <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="btn btn-ghost" aria-expanded={open} onClick={toggle}><Download className="h-4 w-4"/>Export</button>
      )} items={[
       {section:chosen.length?`${chosen.length} selected leads`:`${visible.length} leads in view`},
       {label:'CSV file',onSelect:()=>downloadCsvFile(exportLeads(exportRows),'lead-sheet.csv')},
       {label:'Excel workbook',onSelect:()=>downloadWorkbook(leadExportRows(exportRows),'lead-sheet.xlsx')},
      ]}/>
     </div>

     <div className="sheets-actions">
      <span className="num muted">{chosen.length>0?<><strong className="strong">{chosen.length}</strong> of {visible.length} selected</>:<>{visible.length} leads</>}</span>
      <span className="flex-1"/>
      {action?(
       <div className="action-form">
        <span className="strong">{ACTIONS[action]}</span>
        {['move','merge'].includes(action)&&<select className="select select-sm" aria-label="Destination sheet" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose sheet</option>{names.filter(n=>n!==scope).map(n=><option key={n}>{n}</option>)}</select>}
        {action==='rename'&&<input className="input input-sm num" aria-label="New sheet name" placeholder="LS-NAME" value={target} onChange={e=>setTarget(e.target.value)} autoFocus/>}
        {action==='assign'&&<input className="input input-sm" aria-label="Rep name" value={rep} onChange={e=>setRep(e.target.value)} autoFocus/>}
        {action==='split'&&<input className="input input-sm" aria-label="Split reps" placeholder="Ben, Eric" value={splitReps} onChange={e=>setSplitReps(e.target.value)} autoFocus/>}
        <button type="button" className="link link-muted" onClick={()=>setAction('')}>Cancel</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={apply}>Apply</button>
       </div>
      ):(
       <Menu label="Sheet actions" width={260} trigger={({ref,open,toggle})=>(
        <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={toggle}>Organize</button>
       )} items={[
        {section:'Selection'},
        {label:ACTIONS.new,onSelect:()=>{setAction('new');setTarget('');}},
        {label:ACTIONS.move,onSelect:()=>{setAction('move');setTarget('');}},
        {label:ACTIONS.assign,onSelect:()=>{setAction('assign');setTarget('');}},
        {label:ACTIONS.split,onSelect:()=>{setAction('split');setTarget('');}},
        {section:'Current sheet'},
        {label:ACTIONS.rename,onSelect:()=>{setAction('rename');setTarget('');}},
        {label:ACTIONS.merge,onSelect:()=>{setAction('merge');setTarget('');}},
       ]}/>
      )}
     </div>

     {notice&&<div className="inline-notice mb-3 rounded-[9px]" role="status"><span>{notice}</span><button type="button" className="link" onClick={()=>setNotice('')}>Dismiss</button></div>}

     {review&&(
      <div className="import-review">
       <div className="flex items-baseline justify-between gap-4">
        <strong className="strong">Import review</strong>
        <span className="num muted"><span className="text-[var(--emerald-600)]">{review.leads.length} valid</span>, {review.issues.length} skipped</span>
       </div>
       <ul className="import-lines">
        {review.leads.slice(0,8).map(l=><li key={l.company}>{l.company}</li>)}
        {review.issues.slice(0,8).map(i=><li key={i} data-issue>{i}</li>)}
       </ul>
       <div className="flex items-center justify-end gap-4">
        <button type="button" className="link link-muted" onClick={()=>setReview(null)}>Cancel import</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!review.leads.length} onClick={importRows}>Import valid rows</button>
       </div>
      </div>
     )}

     <div className="scroll sheets-grid">
      {!visible.length?(
       <div className="empty h-full"><strong>No leads in this view</strong></div>
      ):(
       <table className="grid">
        <thead><tr>
         <th className="check-col"><input aria-label="Select all sheet leads" type="checkbox" checked={all} onChange={()=>setSelected(prev=>{const n=new Set(prev);visible.forEach(l=>all?n.delete(l.id):n.add(l.id));return n;})}/></th>
         {columns.map(c=>(
          <th key={c.key} className="relative" style={{width:widths[c.key]??c.width,minWidth:widths[c.key]??c.width}}>
           <button type="button" className="th-sort" data-active={sort.key===c.key||undefined} onClick={()=>setSort({key:c.key,asc:sort.key===c.key?!sort.asc:true})}>
            {c.label}{sort.key===c.key&&(sort.asc?<ArrowUp className="h-3.5 w-3.5"/>:<ArrowDown className="h-3.5 w-3.5"/>)}
           </button>
           <GridResizeHandle label={c.label} width={widths[c.key]??c.width} onResize={w=>setWidths(p=>({...p,[c.key]:w}))}/>
          </th>
         ))}
        </tr></thead>
        <tbody>{visible.map(l=>(
         <tr key={l.id} data-selected={selected.has(l.id)}>
          <td className="check-col"><input type="checkbox" aria-label={`Select ${l.company}`} checked={selected.has(l.id)} onChange={()=>toggle(l.id)}/></td>
          {columns.map(c=><td key={c.key} className={c.key==='revenue'||c.key==='sheet'?'num':''}>{c.key==='company'?<button type="button" className="cell-link" onClick={()=>{selectLead(l.id);onClose();}}>{l.company}</button>:c.key==='revenue'&&l.monthlyRevenue!=null?l.monthlyRevenue.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}):c.value(l)}</td>)}
         </tr>
        ))}</tbody>
       </table>
      )}
     </div>
    </section>
   </div>
  </Modal>
 );
}
