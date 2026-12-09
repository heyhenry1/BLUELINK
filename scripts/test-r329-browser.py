"""Real Chromium fixture geometry and the actual scroll-memory service; not an app mount."""
from pathlib import Path
from playwright.sync_api import sync_playwright, Error as PlaywrightError
import subprocess, json, tempfile
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/application.css').read_text()
script="const fs=require('fs'),ts=require('typescript');console.log(ts.transpileModule(fs.readFileSync(process.argv[1],'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)"
scroll=subprocess.check_output(['node','-e',script,str(root/'src/services/scrollMemory.ts')],text=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);p=b.new_page(viewport={'width':1440,'height':900})
 p.set_content('<style>*{box-sizing:border-box}'+css+'</style><div class="gm" data-split="none" style="width:900px;height:240px"><div class="gm-row"><span class="gm-row-from">Example sender</span><span class="gm-row-main"><span class="gm-row-subj">Subject</span><span class="gm-row-snip">A message preview</span></span><span class="gm-row-date">10:30</span><span class="gm-row-hover"><button class="gm-ib xs">A</button><button class="gm-ib xs">B</button><button class="gm-ib xs">C</button></span></div></div><div id="scroller" style="width:200px;height:100px;overflow:auto"><div style="width:700px;height:800px">Scroll</div></div>')
 p.mouse.move(1300,700);before=p.locator('.gm-row-main').bounding_box();p.locator('.gm-row').hover();after=p.locator('.gm-row-main').bounding_box();assert before==after,(before,after)
 assert p.locator('.gm-row-hover').is_visible();assert p.locator('.gm-row-date').evaluate('e=>getComputedStyle(e).visibility')=='hidden'
 p.mouse.move(1300,700);assert p.locator('.gm-row-main').bounding_box()==before
 p.evaluate('code=>{const mod={exports:{}};new Function("exports",code)(mod.exports);window.scrollModule=mod.exports;}',scroll)
 p.evaluate('''()=>{const el=document.querySelector('#scroller');window.bind=scrollModule.createRememberedScrollRef('a');bind(el);el.scrollTop=230;el.scrollLeft=120;}''');p.wait_for_timeout(80)
 p.evaluate('''()=>{const el=document.querySelector('#scroller');bind(null);el.scrollTop=0;el.scrollLeft=0;window.bind=scrollModule.createRememberedScrollRef('a');bind(el);}''');p.wait_for_timeout(80)
 assert p.locator('#scroller').evaluate('e=>[e.scrollTop,e.scrollLeft]')==[230,120]
 p.evaluate('''()=>{bind(null);window.bind=scrollModule.createRememberedScrollRef('b');bind(document.querySelector('#scroller'));}''');assert p.locator('#scroller').evaluate('e=>[e.scrollTop,e.scrollLeft]')==[0,0]
 print('PASS: email hover toolbar preserves row width; actual scroll-memory service restores both axes and isolates view keys.')
 # file origin test, using actual IndexedDB storage module (no live backend).
 storage=subprocess.check_output(['node','-e',script,str(root/'src/services/storage.ts')],text=True)
 files=subprocess.check_output(['node','-e',script,str(root/'src/services/draftAttachments.ts')],text=True)
 with tempfile.TemporaryDirectory() as tmp:
  f=Path(tmp)/'test.html';f.write_text('<!doctype html><title>Local storage test</title>')
  try:
   p.goto(f.as_uri(),timeout=5000)
   init='''([a,b])=>{const s={exports:{}};new Function('exports',a)(s.exports);const f={exports:{}};new Function('exports','require',b)(f.exports,()=>s.exports);window.files=f.exports;}'''
   p.evaluate(init,[storage,files]);p.evaluate("()=>files.saveDraftFile('r329-test',new Blob(['recovery bytes'],{type:'text/plain'}))");p.reload();p.evaluate(init,[storage,files]);
   assert p.evaluate('''()=>new Promise((res,rej)=>{const q=indexedDB.open('studiophone_r32_clean:email-files',1);q.onsuccess=()=>{const d=q.result;const t=d.transaction('files').objectStore('files').get('r329-test');t.onsuccess=async()=>{res(await t.result.text());d.close()};t.onerror=()=>rej(t.error)};q.onerror=()=>rej(q.error)})''')=='recovery bytes'
   print('PASS: actual attachment bytes persist over a local-file browser reload.')
  except PlaywrightError as exc:
   if 'ERR_BLOCKED_BY_ADMINISTRATOR' not in str(exc): raise
   print('BLOCKED: attachment reload:',str(exc).splitlines()[0])
 b.close()
