"""Test actual CSS and IndexedDB module in Chromium, without substituting a React runtime."""
from pathlib import Path
import subprocess,os,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/application.css').read_text()
node='''const ts=require('typescript'),fs=require('fs'); for(const file of process.argv.slice(1)){const text=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;console.log(JSON.stringify(text))}'''
env={**os.environ,'NODE_PATH':subprocess.check_output(['npm','root','-g'],text=True).strip()+':/usr/share/nodejs'}
mods=[json.loads(s) for s in subprocess.check_output(['node','-e',node,str(root/'src/services/storage.ts'),str(root/'src/services/draftAttachments.ts')],env=env,text=True).splitlines()]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1920,'height':1080})
 import tempfile
 tmp=tempfile.TemporaryDirectory()
 fixture=Path(tmp.name)/'r327.html'
 fixture.write_text('<style>*{box-sizing:border-box}'+css+'</style><div class="topbar"><div class="topbar-left"><nav class="topnav"><button class="topnav-item">Leads</button></nav></div><div class="topbar-dialer-group">Dialer</div><div class="topbar-right">User</div></div><div class="sheet"><div class="info-grid"><div><dt>Label</dt><dd>Value</dd></div></div><button class="scan-ocr-trigger">Scan OCR<span class="count-square ocr-count">12</span></button><div class="comms-tabs"><button class="tab-btn"><span class="tab-label">Messages</span><i class="tab-badge count-square">3</i></button></div></div>')
 p.set_content(fixture.read_text())
 assert p.locator('.info-grid dd').evaluate('e=>getComputedStyle(e).fontSize')=='13.5px'
 p.evaluate('''()=>{const s=document.documentElement.style;s.setProperty('--topbar-custom','#E8E8E8');s.setProperty('--topbar-ink','#1A1F26');s.setProperty('--surface','#F8FAFF');s.setProperty('--type-adjust','.5px');}''')
 assert p.locator('.topbar').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(232, 232, 232)'
 assert p.locator('.sheet').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(248, 250, 255)'
 assert p.locator('.info-grid dd').evaluate('e=>getComputedStyle(e).fontSize')=='14px'
 for sel in ['.scan-ocr-trigger','.tab-btn']:
  el=p.locator(sel);before=el.bounding_box();el.locator('.count-square').evaluate('e=>e.textContent="999"');after=el.bounding_box();assert before==after,(sel,before,after)
 print('PASS: live CSS color/size updates and fixed badge geometry.')
 init='''([storageCode,fileCode])=>{const storage={exports:{}};new Function('exports',storageCode)(storage.exports);const files={exports:{}};new Function('exports','require',fileCode)(files.exports,()=>storage.exports);window.files=files.exports;}'''
 p.route('http://studio.test/**',lambda route:route.fulfill(status=200,content_type='text/html',body=fixture.read_text()))
 try:
  p.goto('http://studio.test/')
 except Exception as exc:
  print('BLOCKED: IndexedDB origin navigation:', str(exc).splitlines()[0]);b.close();raise SystemExit(77)
 p.evaluate(init,mods);p.evaluate("()=>files.saveDraftFile('test-file',new Blob(['real draft bytes'],{type:'text/plain'}))")
 p.reload();p.evaluate(init,mods)
 assert p.evaluate('''()=>new Promise((res,rej)=>{const r=indexedDB.open('studiophone_r32_clean:email-files',1);r.onsuccess=()=>{const db=r.result;const q=db.transaction('files').objectStore('files').get('test-file');q.onsuccess=async()=>{const text=await q.result.text();db.close();res(text)};q.onerror=rej};r.onerror=rej})''')=='real draft bytes'
 print('PASS: actual IndexedDB attachment bytes survive page reload.')
 b.close()
