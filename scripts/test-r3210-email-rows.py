"""Chromium fixture checks for per-email selection boxes; not a React app mount."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/application.css').read_text()
source=(root/'src/features/email/UnifiedEmailWorkspace.tsx').read_text()
row=source[source.index('<label className="gm-row-check"'):source.index('<div className="gm-row-hover"')]
assert 'type="checkbox"' in row and 'toggleSelect(thread.id, e)' in row
assert 'ThreadTrackingCheck' in row
assert all(x not in row for x in ['GmailImportantIcon','GmailStarIcon','gm-row-star','gm-row-imp'])
markup='''<div class="gm-row" role="button"><label class="gm-row-check"><input type="checkbox" aria-label="Select Sample email"></label><div class="gm-row-from"><span class="gm-trk"><svg viewBox="0 0 16 16"><path d="M2 7l4 4 8-8"/></svg></span><span class="gm-row-names">Sample sender</span></div><div class="gm-row-main"><span class="gm-row-subj">Sample email</span><span class="gm-row-snip">Email preview</span></div><span class="gm-row-date">10:30</span></div>'''
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mode,split,width in [('','none',900),('','vertical',420),('compact','none',360),('compact','none',460),('compact','vertical',460)]:
  p=b.new_page(viewport={'width':width,'height':500})
  p.set_content('<style>*{box-sizing:border-box}body{margin:0}'+css+'</style><section class="gm '+mode+'" data-split="'+split+'" style="width:100%;height:300px">'+markup+'</section>')
  checkbox=p.get_by_role('checkbox'); sender=p.locator('.gm-row-from'); before=sender.bounding_box()
  assert checkbox.is_visible() and checkbox.bounding_box()['width']>=15
  assert checkbox.bounding_box()['x']+checkbox.bounding_box()['width'] <= before['x']+1,(mode,split,width,checkbox.bounding_box(),before)
  checkbox.check();assert checkbox.is_checked();assert sender.bounding_box()==before
  checkbox.uncheck();assert not checkbox.is_checked()
  checkbox.focus();checkbox.press('Space');assert checkbox.is_checked()
  assert p.locator('.gm-trk').is_visible()
  print(f'PASS: {mode or "full"}/{split}/{width}px: visible left checkbox, stable sender position, mouse/keyboard selection, tracking retained.')
  p.close()
 b.close()
