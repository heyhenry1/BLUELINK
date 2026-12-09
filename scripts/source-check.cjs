/* Source-only checks. Does not claim that a Vite build or browser test passed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const postcss = require('postcss');
const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
const files = fs.readdirSync(src, { recursive: true }).map(f => path.join(src, f)).filter(f => fs.statSync(f).isFile());
const scripts = files.filter(f => /\.[jt]sx?$/.test(f));
let imports = 0;
for (const file of scripts) {
  const content = fs.readFileSync(file, 'utf8');
  const parsed = ts.createSourceFile(file, content, ts.ScriptTarget.ESNext, true);
  assert.equal(parsed.parseDiagnostics.length, 0, `${file}: ${parsed.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n')}`);
  for (const entry of parsed.statements) {
    if (!ts.isImportDeclaration(entry) && !ts.isExportDeclaration(entry)) continue;
    const specifier = entry.moduleSpecifier?.text;
    if (!specifier?.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), specifier);
    assert([target, ...['.ts','.tsx','.js','.jsx','.css'].map(ext => target + ext), ...['index.ts','index.tsx','index.js'].map(name => path.join(target, name))].some(p => fs.existsSync(p) && fs.statSync(p).isFile()), `${file}: missing ${specifier}`);
    imports++;
  }
}
console.log(`PASS: ${scripts.length} JS/TS/TSX source files parse; ${imports} relative imports resolve.`);
const styles = files.filter(f => f.endsWith('.css'));
for (const file of styles) postcss.parse(fs.readFileSync(file, 'utf8'), { from: file });
console.log(`PASS: ${styles.length} CSS files parse.`);
const css = postcss.parse(fs.readFileSync(path.join(src,'styles/application.css'),'utf8'));
const counts = new Map();
for (const node of css.nodes) if (node.type === 'rule') counts.set(node.selector, (counts.get(node.selector) || 0) + 1);
const repeatedSelectors = [...counts.values()].reduce((sum,n) => sum+n-1,0);
let importantCount=0; css.walkDecls(d=>{if(d.important)importantCount++;});
assert.ok(repeatedSelectors < 402, 'Duplicate selector count regressed to the original baseline');
assert.ok(importantCount <= 46, 'Important declaration count exceeds original baseline');
console.log(`PASS: stylesheet consolidation reduced original 402 repeated top-level selectors to ${repeatedSelectors}; ${importantCount} important declarations remain. Full cascade/visual equivalence not tested.`);
const packageJson = require(path.join(root,'package.json'));
const lock = require(path.join(root,'package-lock.json'));
assert.equal(packageJson.name,lock.name);
assert.equal(packageJson.version,lock.version);
assert.deepEqual(packageJson.dependencies,lock.packages[''].dependencies);
assert.deepEqual(packageJson.devDependencies,lock.packages[''].devDependencies);
console.log('PASS: package manifest matches lockfile root dependencies.');
// Transpile pure TypeScript business modules for local unit tests; no React runtime is substituted.
const prev = require.extensions['.ts'];
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'), {fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
try {
  const storage=require(path.join(src,'services/storage.ts'));
  assert.equal(storage.storageKey('state'),'studiophone_r32_clean:state');
  assert.equal(storage.ownsStorageKey(storage.storageKey('state')),true);
  assert.equal(storage.ownsStorageKey('iphonelink_crm_v21_4'),false);
  assert.equal(storage.ownsStorageKey('studiophone_r32_clean-other:state'),false);
  console.log('PASS: 4 namespace isolation assertions.');
  const naming=require(path.join(src,'services/scannerNaming.ts'));
  const stamp='2026-12-07T17:00:00Z';
  assert.equal(naming.reserveMasterSheetName(stamp,[]).name,'LS-1207');
  assert.equal(naming.reserveRepSplitSheetName(stamp,'Ben',[]).name,'LS-1207B');
  assert.equal(naming.reserveRepSplitSheetName(stamp,'Eric',[]).name,'LS-1207E');
  assert.equal(naming.reserveRepSplitSheetName(stamp,'Ben',['ls-1207b','LS-1207B2']).name,'LS-1207B3');
  const scanner=require(path.join(src,'services/scannerApi.ts'));
  assert.equal(scanner.detectScannerBackendStatus().online,false);
  assert.equal(scanner.inferDocType('statement.pdf'),'bank_statement');
  assert.equal(scanner.inferDocType('application.pdf'),'iso_application');
  assert.equal(scanner.inferDocType('archive.zip'),'zip_archive');
  const inputs=[new File(['test'],'statement.pdf',{type:'application/pdf',lastModified:1}), new File(['test'],'statement.pdf',{type:'application/pdf',lastModified:1}), new File([],'empty.pdf'), new File(['test'],'invalid.exe')];
  const outcome=scanner.validateAndStageLocalFiles(inputs,new Set());
  assert.equal(outcome.accepted.length,1); assert.equal(outcome.duplicates.length,1); assert.equal(outcome.rejected.length,2);
  for(const doc of outcome.accepted) if(doc.objectUrl) URL.revokeObjectURL(doc.objectUrl);
  const campaign=require(path.join(src,'services/campaignHelpers.ts'));
  const lead={id:'test',company:'Synthetic',primaryEmail:'main@example.com',additionalEmails:['MAIN@example.com','other@example.com','bad','blocked@example.com'],invalidEmails:['blocked@example.com']};
  const group=campaign.buildLeadEmailPrivacyGroup(lead);
  assert.equal(group.primaryTo,'main@example.com'); assert.deepEqual(group.bcc,['other@example.com']); assert.equal(group.dedupedRemoved.length,1);
  assert.deepEqual(campaign.buildLeadEmailPrivacyGroup({...lead,dnc:true}).bcc,[]);
  assert.equal(campaign.buildLeadEmailPrivacyGroup({...lead,dnc:true}).primaryTo,null);
  const noPrimary=campaign.buildLeadEmailPrivacyGroup({...lead,primaryEmail:'invalid'});
  assert.equal(noPrimary.needsPrimaryReview,true); assert.equal(noPrimary.primaryTo,null);
  console.log('PASS: scanner naming, staging validation, duplicates, offline status and campaign same-lead recipient privacy/suppression (18 assertions).');
  const activity=require(path.join(src,'services/campaignResults.ts'));
  const rows=[
    {id:'em1',company:'Alpha',channel:'email',status:'open_detected',repName:'Ben',sheetName:'LS-1207B',sortTimestamp:1},
    {id:'em2',company:'Beta',channel:'email',status:'bounced',repName:'Eric',sheetName:'LS-1207E',sortTimestamp:2},
    {id:'em3',company:'Gamma',channel:'email',status:'suppressed',repName:'Ben',sheetName:'LS-1207B',sortTimestamp:3},
    {id:'wa1',company:'Alpha',channel:'whatsapp',status:'skipped',repName:'Ben',sheetName:'LS-1207B',sortTimestamp:4},
    {id:'sm1',company:'Delta',channel:'sms',status:'delivered',repName:'Eric',sheetName:'LS-1207E',sortTimestamp:5},
    {id:'sm2',company:'Alpha',channel:'sms',status:'failed',repName:'Ben',sheetName:'LS-1207B',sortTimestamp:6},
  ];
  const baseline={view:'all',platform:'all',status:'all',search:'',rep:'all',sheet:'all',sort:'time',direction:'desc'};
  const ids=(filters={})=>activity.filterCampaignActivity(rows,{...baseline,...filters}).map(r=>r.id);
  assert.deepEqual(ids(),['sm2','sm1','wa1','em3','em2','em1']);
  assert.deepEqual(ids({view:'email'}),['em3','em2','em1']);
  assert.deepEqual(ids({view:'messages'}),['sm2','sm1','wa1']);
  assert.deepEqual(ids({view:'messages',platform:'whatsapp'}),['wa1']);
  assert.deepEqual(ids({view:'messages',platform:'sms'}),['sm2','sm1']);
  assert.deepEqual(ids({view:'email',status:'email_issues'}),['em3','em2']);
  assert.deepEqual(ids({view:'messages',status:'message_issues'}),['sm2','wa1']);
  assert.deepEqual(ids({view:'email',status:'open_detected'}),['em1']);
  assert.deepEqual(ids({search:' ALPHA '}),['sm2','wa1','em1']);
  assert.deepEqual(ids({rep:'Eric'}),['sm1','em2']);
  assert.deepEqual(ids({sheet:'LS-1207B',view:'email'}),['em3','em1']);
  assert.deepEqual(ids({sort:'company',direction:'asc'}),['em1','wa1','sm2','em2','sm1','em3']);
  assert.deepEqual(ids({search:'not-found'}),[]);
  assert.deepEqual(rows.map(r=>r.id),['em1','em2','em3','wa1','sm1','sm2']);
  console.log('PASS: 14 shared campaign activity assertions (channels, platform, outcomes, search, rep/sheet scope, sorting and non-mutation).');
  const review=require(path.join(src,'services/scannerReview.ts'));
  const row={id:'row-A',documentId:'doc-A',company:'Example',ownerName:'Owner',phones:[],emails:[],appRevenue:null,status:'needs_review',ocrNeeded:true};
  const other={...row,id:'row-B',documentId:'doc-B',ocrNeeded:false};
  const docs=[{id:'doc-B',ocrRecommended:false},{id:'doc-A',ocrRecommended:false},{id:'doc-C',ocrRecommended:true}];
  assert.deepEqual(review.flaggedDocuments(docs,[row,other]).map(d=>d.id),['doc-A','doc-C']);
  assert.deepEqual(review.missingReviewFields(row).map(f=>f.key),['phones','emails','appRevenue']);
  assert.equal(review.missingReviewFields({...row,status:'committed'}).length,0);
  assert.equal(review.missingReviewFields({...row,appRevenue:0}).some(f=>f.key==='appRevenue'),false);
  assert.equal(review.reviewCellValue(row,'phones'),'');
  assert.deepEqual(review.parseReviewValue('phones','(516) 555-0123; (516) 555-0123'),{patch:{phones:['(516) 555-0123']},correctedValue:'(516) 555-0123'});
  assert.ok('error' in review.parseReviewValue('phones','bad'));
  assert.ok('error' in review.parseReviewValue('emails','bad'));
  assert.deepEqual(review.parseReviewValue('emails','test@example.com; second@example.com').patch,{emails:['test@example.com','second@example.com']});
  assert.deepEqual(review.parseReviewValue('appRevenue','$12,345.67').patch,{appRevenue:12345.67});
  assert.ok('error' in review.parseReviewValue('appRevenue','-1'));
  assert.ok('error' in review.parseReviewValue('company',' '));
  assert.deepEqual(review.parseReviewValue('ownerName','  Owner Name  ').patch,{ownerName:'Owner Name'});
  assert.equal(other.phones.length,0);
  const imageOutcome=scanner.validateAndStageLocalFiles([new File(['test'],'test.png',{lastModified:5})],new Set());
  assert.equal(imageOutcome.accepted[0].mimeType,'image/png');
  URL.revokeObjectURL(imageOutcome.accepted[0].objectUrl);
  console.log('PASS: 15 additional OCR-file, missing-field, value-validation, independent-row and MIME fallback assertions.');

} finally {
  if(prev) require.extensions['.ts']=prev; else delete require.extensions['.ts'];
}
