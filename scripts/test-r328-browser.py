from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/application.css').read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1920,'height':1080},reduced_motion='reduce')
 p.set_content('<style>*{box-sizing:border-box}'+css+'</style><div class="workspace-root" data-scale="normal"><button class="lead-row"><span class="lead-row-company">Company</span></button><div class="ios-row">Thread</div><div class="gm" data-density="default"><div class="gm-row">Mail</div></div><table class="grid campaign-activity-grid"><tbody><tr><td>Campaign</td></tr></tbody></table><button class="btn">Button</button><div class="comms"><div class="msg in"><div class="bubble">Text</div></div></div><section class="campaign-pane"><header class="cs-head">Email</header><div class="campaign-composer-content"><textarea class="cs-body">Draft</textarea></div></section></div>')
 def style(sel,prop):return p.locator(sel).first.evaluate('(e,k)=>getComputedStyle(e)[k]',prop)
 p.evaluate('''()=>{const s=document.documentElement.style; for(const [k,v] of Object.entries({'--weight-adjust':'50','--lead-row-custom':'104px','--comm-row-custom':'108px','--email-row-custom':'80px','--campaign-row-custom':'60px','--radius-control':'14px','--message-type-adjust':'2px','--message-spacing':'12px'}))s.setProperty(k,v)}''')
 for sel,prop,want in [('.lead-row-company','fontWeight','650'),('.lead-row','minHeight','104px'),('.ios-row','minHeight','108px'),('.gm-row','height','80px'),('.campaign-activity-grid td','height','60px'),('.btn','borderRadius','14px'),('.comms .bubble','fontSize','15.5px'),('.comms .msg','marginBottom','12px')]:
  got=style(sel,prop);assert got==want,(sel,prop,got,want)
 before=p.locator('.campaign-pane').bounding_box()['height'];p.locator('.campaign-composer-content').evaluate('e=>e.hidden=true');after=p.locator('.campaign-pane').bounding_box()['height'];assert after<before,(before,after);p.locator('.campaign-composer-content').evaluate('e=>e.hidden=false');assert p.locator('.cs-body').input_value()=='Draft'
 print('PASS: 8 live computed personalization checks; composer collapse geometry and retained draft fixture.')
 b.close()
