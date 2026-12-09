"""Focused native scrollbar test using actual source and Chromium, not a CRM build.
Requires Python Playwright, Chromium and TypeScript on PATH.
"""
from pathlib import Path
import os, subprocess, tempfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['tsc', str(ROOT/'src/ui/proximityScrollbars.ts'), '--target', 'ES2022', '--module', 'ES2022', '--strict', '--outDir', tmp], check=True)
    js = (Path(tmp)/'proximityScrollbars.js').read_text().replace('export function', 'function')
    css = (ROOT/'src/styles/application.css').read_text()
    fixture = '''<style>body { display:flex; gap:24px; padding:25px; box-sizing:border-box; } .test {width:240px;height:220px;overflow:auto;flex:none;border:1px solid black;} .big {width:480px;height:650px;} .tall {height:650px;} #inner {width:120px;height:85px;overflow:auto;margin:10px;} #zoom {zoom:1.25;} .splitter {--gutter:1px;height:200px;} </style>
    <div id="one" class="test"><div class="big"></div></div>
    <div id="two" class="test"><div class="tall"><div id="inner"><div class="tall"></div></div></div></div>
    <div id="zoom" class="test"><div class="tall"></div></div>
    <div id="empty" class="test"></div><div id="split" class="splitter" tabindex="0"></div>'''
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'), headless=True, ignore_default_args=['--hide-scrollbars'], args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1440, 'height': 800})
        page.set_content('<style>'+css+'</style>'+fixture)
        page.add_script_tag(content=js+'\nwindow.disposeScrollbars = installProximityScrollbars();')
        def tracks(id):
            return page.locator('#'+id).evaluate('''el => {const r=el.getBoundingClientRect(), sx=r.width/el.offsetWidth,sy=r.height/el.offsetHeight;return {x:r.right-(el.offsetWidth-el.clientWidth)*sx/2,y:r.bottom-(el.offsetHeight-el.clientHeight)*sy/2,midX:(r.left+r.right)/2,midY:(r.top+r.bottom)/2}}''')
        def state():
            return page.evaluate('''() => [...document.querySelectorAll('[data-scrollbar-x],[data-scrollbar-y]')].map(e=>[e.id,e.hasAttribute('data-scrollbar-x')?'x':'y'])''')
        def move(x,y,expected):
            page.mouse.move(x,y); page.wait_for_timeout(35)
            assert state()==expected, (x,y,expected,state())
        a,b,z,i,e=map(tracks,['one','two','zoom','inner','empty'])
        move(a['midX'],a['midY'],[])
        move(a['x']-5,a['midY'],[])
        move(a['x']-4,a['midY'],[['one','y']])
        move(a['x'],a['midY'],[['one','y']])
        # Verify the native scrollbar thumb is actually painted, not just a data flag.
        from PIL import Image
        from io import BytesIO
        active = Image.open(BytesIO(page.screenshot())).convert('RGB')
        move(a['midX'],a['midY'],[])
        hidden = Image.open(BytesIO(page.screenshot())).convert('RGB')
        x = round(a['x'])
        y0 = round(a['midY']-80)
        y1 = round(a['midY']-50)
        assert any(active.getpixel((x,y)) != hidden.getpixel((x,y)) for y in range(y0,y1)), 'Native vertical thumb did not paint'
        move(a['x']+4,a['midY'],[['one','y']])
        move(a['x']+5,a['midY'],[])
        move(a['x'],a['midY']-80,[['one','y']])
        page.mouse.down(); page.mouse.move(a['x'],a['midY']-25,steps=8); page.mouse.up()
        assert page.locator('#one').evaluate('el=>el.scrollTop')>0, 'Native scrollbar drag failed'
        page.locator('#one').evaluate('el=>el.scrollTop=0')
        move(a['midX'],a['y']-5,[])
        move(a['midX'],a['y']-4,[['one','x']])
        move(a['midX'],a['y'],[['one','x']])
        move(b['x'],b['midY'],[['two','y']])
        move(i['x'],i['midY'],[['inner','y']])
        move(i['midX'],i['midY'],[])
        move(z['x']-5,z['midY'],[])
        move(z['x']-3,z['midY'],[['zoom','y']])
        move(z['x']-5,z['midY'],[])
        split = page.locator('#split')
        split.hover()
        assert split.evaluate("el=>getComputedStyle(el,'::after').content") == 'none'
        page.mouse.down(); assert split.evaluate("el=>getComputedStyle(el,'::after').content") == 'none'; page.mouse.up()
        move(e['x'],e['midY'],[])
        move(a['midX'],a['midY'],[])
        page.mouse.wheel(0,200); page.wait_for_timeout(100)
        assert page.locator('#one').evaluate('el=>el.scrollTop')>0
        assert state()==[]
        move(a['x'],a['midY'],[['one','y']])
        page.locator('#one').evaluate('el=>el.remove()'); page.wait_for_timeout(100)
        assert not any(item[0]=='one' for item in state())
        page.evaluate('window.disposeScrollbars()'); assert state()==[]
        print('PASS: Chromium native track proximity, painted native thumb, native drag, exact 4px boundary, horizontal isolation, nested isolation, scaled workspace, empty area, wheel scrolling, DOM removal and disposal.')
        browser.close()
