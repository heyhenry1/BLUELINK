"""CSS-only Chromium regression for email and messaging composer isolation."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/fonts.css').read_text()+(root/'src/styles/application.css').read_text()
util='''*{box-sizing:border-box}body{margin:0}button,input,textarea{font:inherit}button{border:0;background:transparent} .flex{display:flex}.flex-1{flex:1 1 0%}.min-w-0{min-width:0}.flex-wrap{flex-wrap:wrap}.items-center{align-items:center}.truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.shrink-0{flex-shrink:0}.scroll{overflow:auto}'''
markup='''<div class="workspace-root"><div class="comms"><div class="gm compact" style="height:800px"><section class="gm-readpane"><div class="gm-bar gm-reader-actions"><button class="gm-ib sm">←</button><button class="gm-ib sm">A</button><button class="gm-ib sm">D</button><button class="gm-ib sm">…</button><span class="flex-1"></span><button class="gm-link">Open full page</button></div><div class="gm-read scroll" data-compact="true"><article class="gm-msg"><header class="gm-msg-head">Sender</header><div class="gm-msg-body">Original message.</div></article><div class="gm-replybar"><div class="composer" data-variant="inline" data-compact="true"><div class="cmp-inline-bar"><button class="scope-trigger">Reply</button><span class="min-w-0 flex-1 truncate">from daniel@example.com</span><button>↗</button></div><div class="cmp-fields"><div class="cmp-field"><span class="cmp-label">To</span><div class="flex min-w-0 flex-1 flex-wrap items-center"><span class="recipient">elena@example.com</span><input class="cmp-input min-w-0 flex-1"></div><button class="cc-toggle">Cc Bcc</button></div></div><div class="cmp-body scroll"><div class="email-prose cmp-editor" contenteditable="true">Write reply</div></div><div class="cmp-footer"><button class="cmp-send-btn">Send</button><button class="cmp-tool-btn">T</button><button class="cmp-tool-btn">+</button><span class="flex-1"></span><button class="cmp-tool-btn">…</button><button class="cmp-tool-btn">D</button></div></div></div></div></section></div><div class="composer chat-composer wa"><div class="cmp-row"><div class="cmp-field"><textarea class="cmp-input">Message</textarea></div></div></div></div></div>'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    for w in [360,420,600,900]:
        p=browser.new_page(viewport={'width':w,'height':1000},reduced_motion='reduce')
        p.set_content('<!doctype html><style>'+util+css+'</style>'+markup)
        def box(s):return p.locator(s).bounding_box()
        def style(s,k):return p.locator(s).evaluate('(e,k)=>getComputedStyle(e)[k]',k)
        email='.composer[data-variant="inline"]'; field=email+' .cmp-field'; chat='.chat-composer .cmp-field'
        assert style(field,'borderRadius')=='0px',style(field,'borderRadius')
        assert style(chat,'borderRadius')=='18px'
        assert box(email+' .cmp-body')['height']>=240
        assert box(email+' .cmp-footer')['y']>=box(email+' .cmp-body')['y']+box(email+' .cmp-body')['height']-1
        assert p.locator(email).evaluate('e=>e.scrollWidth<=e.clientWidth+2'),w
        assert p.locator('.gm-reader-actions').evaluate('e=>e.scrollWidth<=e.clientWidth+2'),w
        print(f'PASS: separate chat/email fields, full-width 240px editor, footer, and reader toolbar at {w}px.')
        p.close()
    browser.close()
