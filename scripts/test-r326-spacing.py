"""Actual CSS and native scroll geometry; not a mounted React application."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
css=(root/'src/styles/application.css').read_text()
# Reuse the existing page fixture generator without executing the earlier tests.
fixture=(root/'scripts/test-layout-browser.py').read_text().split('with sync_playwright() as pw:')[0]
exec(compile(fixture,str(root/'scripts/test-layout-browser.py'),'exec'))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,ignore_default_args=['--hide-scrollbars'],args=['--no-sandbox'])
    for w,h in [(800,700),(1440,900),(1920,1080),(3440,1440)]:
        page=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce')
        page.set_content(page_html(campaign))
        page.wait_for_timeout(100)
        left=page.locator('.campaign-pane').first.bounding_box(); right=page.locator('.campaign-pane').last.bounding_box()
        assert abs(right['x']-left['x']-left['width']-6)<1, (w,left,right)
        email=page.locator('.cs-body').first.bounding_box(); msg=page.locator('.cs-body').last.bounding_box()
        assert email['height']>=210 and msg['height']>=250
        assert abs(msg['y']+msg['height']-email['y']-email['height'])<1, (w,email,msg)
        outer=page.locator('.workspace-page')
        assert outer.evaluate('el=>el.scrollHeight>=el.clientHeight')
        if w==800:
            assert outer.evaluate('el=>el.scrollWidth>el.clientWidth')
            outer.evaluate('el=>{el.scrollLeft=100;el.scrollTop=100}')
            assert outer.evaluate('el=>el.scrollLeft>0&&el.scrollTop>0')
        else:
            assert outer.evaluate('el=>el.scrollWidth<=el.clientWidth+2')
        print(f'PASS: Campaign {w}x{h}; body {email["height"]:.0f}/{msg["height"]:.0f}px; 6px gap; aligned footers; scroll reach.')
        page.close()
    page=browser.new_page(viewport={'width':800,'height':700})
    for name,markup in [('Leads','<main class="workspace-main" tabindex="0"><section class="sheet" style="min-width:920px;flex-shrink:0"><div class="scroll" style="height:200px"><div style="height:600px;width:1100px"></div></div></section></main>'),('Email','<main class="workspace-main" tabindex="0"><section class="sheet" style="min-width:920px;flex-shrink:0"><div class="gm-rows scroll" style="max-height:200px"><div style="height:600px;width:1100px"></div></div></section></main>'),('Scanner',scanner)]:
        page.set_content(page_html(markup))
        outer=page.locator('.workspace-main,.workspace-page')
        assert outer.evaluate('el=>getComputedStyle(el).overflowX')=='auto'
        assert outer.evaluate('el=>el.scrollWidth>el.clientWidth'),name
        outer.evaluate('el=>el.scrollLeft=80')
        assert outer.evaluate('el=>el.scrollLeft>0'),name
        inner=page.locator('.gm-rows,.scroll').first
        assert inner.evaluate('el=>getComputedStyle(el).overflowY')=='auto',name
        print('PASS:',name,'horizontal workspace and vertical scroll surface.')
    browser.close()
