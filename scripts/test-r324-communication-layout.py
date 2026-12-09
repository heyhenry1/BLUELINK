"""Browser tests of the revised CSS with representative markup, not React integration."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/fonts.css').read_text()+(root/'src/styles/application.css').read_text()
markup='''<div class="workspace-root" data-text-size="standard" data-scale="normal" style="width:100%;height:100%;display:flex"><div style="width:100%;max-width:520px"><header class="comm-head comms-tabs"><button class="tab-btn">All</button><button class="tab-btn active"><span class="tab-badge">2</span><span class="tab-label">Messages</span></button><button class="tab-btn">Calls</button><button class="tab-btn">Email</button></header><div class="comms"><div class="ios-nav" data-filter="true"><span></span><div class="ios-seg"><button class="on">Messages</button><button>WhatsApp</button></div><div class="ios-tools"><button class="comm-icon-btn">+</button><button class="comm-icon-btn">+</button></div></div><button class="ios-row"><span class="unread-dot"></span><span class="ios-main"><span class="ios-top"><span class="ios-name">Elena Vance</span></span><span class="ios-preview">Latest message</span></span><span class="ios-right"><span class="ios-time">9:46 AM</span><span class="ios-channel">Messages</span></span></button><button class="wa-row"><span class="wa-badge">1</span><span class="wa-main"><span class="wa-line"><span class="wa-name">Elena Vance</span><span class="wa-when">9:46 AM</span></span><span class="wa-line"><span class="wa-preview">Latest message</span><span class="ios-channel">WhatsApp</span></span></span></button><div class="chat wa"><div class="msg in"><div class="bubble">Hello</div></div><div class="msg out"><div class="bubble">Thank you</div></div></div></div></div><section style="width:400px" class="campaign-pane" data-channel="email"><div class="cs-head">Email</div><textarea class="cs-body"></textarea></section><section style="width:400px" class="campaign-pane" data-channel="messages"><div class="cs-head">Messages</div><textarea class="cs-body"></textarea></section><div class="gm" style="width:350px"><button class="gm-btn primary">Send</button><div class="gm-compose">Compose</div><div class="composer" data-variant="inline" data-compact="true"><div class="cmp-body">Reply</div><div class="cmp-footer"><button class="cmp-send-btn">Send</button></div></div></div></div>'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    for w,h in [(1440,900),(1920,1080),(3440,1440)]:
        page=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce')
        page.set_content('<!doctype html><style>*{box-sizing:border-box}button,input,textarea{font:inherit}</style><style>'+css+'</style>'+markup)
        def box(sel): return page.locator(sel).first.bounding_box()
        def color(sel): return page.locator(sel).first.evaluate('(e)=>getComputedStyle(e).backgroundColor')
        assert box('.ios-row')['height']>=84
        assert box('.wa-row')['height']>=84
        assert box('.comm-head')['height']>=56
        assert box('.ios-seg')['width']<=250
        assert box('.ios-seg')['x']+box('.ios-seg')['width']<=box('.ios-tools')['x']+1
        assert box('.wa-badge')['x']<box('.wa-name')['x']
        assert color('.chat.wa')=='rgb(239, 234, 226)'
        assert color('.chat.wa .msg.in .bubble')=='rgb(255, 255, 255)'
        assert color('.chat.wa .msg.out .bubble')=='rgb(217, 253, 211)'
        assert color('.gm-btn.primary')=='rgb(11, 87, 208)'
        assert box('.cmp-body')['height']>=200
        assert box('.cs-body')['height']>=145
        assert color('.campaign-pane[data-channel="email"] .cs-head') != color('.campaign-pane[data-channel="messages"] .cs-head')
        print(f'PASS: thread rows, compact switcher, badges, chat colors, Gmail button/reply, campaign editor and accents at {w}x{h}.')
        page.close()
    browser.close()
