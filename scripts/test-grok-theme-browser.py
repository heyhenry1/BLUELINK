"""Computed CSS/font checks using structural fixtures, not a mounted React application."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/fonts.css').read_text()+(root/'src/styles/application.css').read_text()
markup='''<div class="workspace-root" data-text-size="standard"><header class="topbar"><button class="topnav-item">Leads</button></header><div class="sheet"><div class="sheet-title">Leads</div><button class="lead-row" data-selected="true"><span class="lead-row-company">Example Company</span><span class="lead-row-revenue">$150,000</span><span class="lead-row-sub"><span>Example Owner</span><span class="num">10:30</span></span></button><h1 class="profile-name">Example Company</h1><div class="info-grid"><div><dt>Business Address</dt><dd>Example Address</dd></div></div><span class="contact-lane-label">Mobile</span><div class="contact-line">(555) 555-0123</div><div class="ledger-row ledger-cols">Deposits</div><div class="ledger-row">$100,000</div></div><div class="gm compact"><div class="gm-row"><span class="gm-row-names">Sender</span><span class="gm-row-subj">Subject</span></div><button class="gm-btn primary">Reply</button></div><div class="comms"><div class="msg in"><div class="bubble">Message</div></div></div><table class="grid"><thead><tr><th>Company</th></tr></thead><tbody><tr><td>Example</td></tr></tbody></table><section class="campaign-pane"><span class="cs-title">Messages</span><textarea class="cs-body">Message</textarea></section><div class="modal"><h2 class="modal-title">Settings</h2><span class="field-label">Name</span><input class="input" value="Example"></div><span class="status" data-tone="warning">Review</span><button class="btn btn-primary">Continue</button></div>'''
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1920,'height':1080})
 page.set_content('<!doctype html><style>button,input,textarea{font:inherit}*{box-sizing:border-box}</style><style>'+css+'</style>'+markup)
 page.evaluate('document.fonts.ready')
 assert page.evaluate('document.fonts.check("500 13.5px Inter")')
 assert page.evaluate('[...document.fonts].some(f=>f.family==="Inter" && f.status==="loaded")')
 def check(sel,**expect):
  actual=page.locator(sel).first.evaluate('(e)=>{const s=getComputedStyle(e);return Object.fromEntries(["fontSize","fontWeight","color","backgroundColor","fontFamily","lineHeight","borderBottomColor"].map(k=>[k,s[k]]))}')
  for key,value in expect.items():assert actual[key]==value,(sel,key,actual[key],value)
  assert actual['fontFamily'].startswith('Inter'),(sel,actual['fontFamily'])
 charcoal='rgb(26, 31, 38)'; graphite='rgb(47, 53, 60)'; muted='rgb(92, 103, 112)'; dim='rgb(139, 148, 158)'
 check('body',fontSize='13.5px',fontWeight='400',color=charcoal,backgroundColor='rgb(244, 245, 247)')
 check('.sheet',backgroundColor='rgb(255, 255, 255)')
 check('.lead-row',backgroundColor='rgb(234, 242, 255)')
 check('.lead-row-company',fontSize='15px',fontWeight='600',color=graphite)
 check('.lead-row-revenue',fontSize='14px',fontWeight='600',color=graphite)
 check('.lead-row-sub .num',fontSize='12.5px',color=muted)
 check('.profile-name',fontSize='23px',fontWeight='600',color=charcoal)
 check('.info-grid dt',fontSize='12px',fontWeight='400',color=dim)
 check('.info-grid dd',fontSize='13.5px',fontWeight='500',color=charcoal)
 check('.contact-lane-label',fontSize='13px',fontWeight='400',color=dim)
 check('.contact-line',fontSize='13.5px',fontWeight='500',color=charcoal)
 check('.gm-row-names',fontSize='15px',fontWeight='500',color=graphite)
 check('.gm-btn.primary',backgroundColor='rgb(11, 87, 208)',color='rgb(255, 255, 255)')
 check('.bubble',fontSize='13.5px',fontWeight='400',color=charcoal)
 check('.grid th',fontSize='13px',fontWeight='500',color=muted,borderBottomColor='rgb(232, 235, 239)')
 check('.grid td',fontSize='13.5px',fontWeight='400',color=charcoal)
 check('.cs-body',fontSize='13.5px',fontWeight='400',color=charcoal)
 check('.modal-title',fontSize='16px',fontWeight='600',color=charcoal)
 check('.field-label',fontSize='12px',fontWeight='400',color=muted)
 check('.input',fontSize='13.5px',fontWeight='400',color=charcoal)
 check('.status',color='rgb(180, 83, 9)')
 check('.btn-primary',backgroundColor='rgb(37, 99, 235)',color='rgb(255, 255, 255)')
 page.evaluate('document.documentElement.style.setProperty("--type-adjust",".5px")')
 check('.info-grid dd',fontSize='14px')
 browser.close()
 print('PASS: embedded Inter loaded; 23 computed theme/scale checks across Leads, Email, Communications, grids, Campaign, forms and controls.')
