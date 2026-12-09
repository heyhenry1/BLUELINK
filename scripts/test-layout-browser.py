"""Tests actual application CSS geometry against structural fixtures, not a live React build."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
ROOT = Path(__file__).resolve().parents[1]
css = (ROOT/'src/styles/application.css').read_text()
# Minimal flex utilities corresponding to the Tailwind utility classes on the actual pages.
fixture_util = '''*{box-sizing:border-box}html,body{margin:0;height:100%;width:100%}button,input,select,textarea{font:inherit}button{border:0;cursor:pointer}button:not(.btn){background:transparent}h2,p{margin:0}.flex{display:flex}.flex-1{flex:1 1 0%}.scroll{overflow:auto}.min-w-0{min-width:0}.truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.items-baseline{align-items:baseline}.gap-2{gap:8px}'''
def page_html(content):
    return '<!doctype html><style>'+fixture_util+'</style><style>'+css+'</style><div class="workspace-root" style="display:flex;flex-direction:column;height:100%"><header class="topbar"><div class="topbar-left"><nav class="topnav"><button class="topnav-item">Leads</button><button class="topnav-item">Email</button><button class="topnav-item">Scanner</button><button class="topnav-item">Campaign</button></nav></div><div class="topbar-dialer-group">(516) 555-0100</div><div class="topbar-right">User</div></header>'+content+'</div>'
def table(cls='grid'):
    return '<div class="scroll grid-wrap"><table class="'+cls+'"><thead><tr><th>Company</th><th>Channel</th><th>Recipient</th><th>Rep</th><th>Status</th><th>Time</th></tr></thead><tbody>'+''.join('<tr><td>Sample company '+str(i)+'</td><td>Email</td><td>example@example.com</td><td>Ben</td><td>Ready</td><td>10:30</td></tr>' for i in range(20))+'</tbody></table></div>'
def editor(channel):
    return '<div class="sheet campaign-pane" data-channel="'+channel+'"><header class="cs-head"><span class="cs-title">'+channel.title()+'</span><span class="flex-1"></span><button class="cs-pick">Audience</button></header><div class="cs-stats">'+''.join('<button class="cs-stat"><span class="cs-stat-value">42</span><span class="cs-stat-label">'+s+'</span></button>' for s in ['Total','Delivered','Replied','Issues'])+'</div><div class="cs-compose"><div class="cs-compose-row"><button class="cs-template">Template</button></div>'+('<input class="cs-subject" placeholder="Subject">' if channel=='email' else '')+'<textarea class="cs-body">Sample message</textarea><div class="cs-foot"><span class="flex-1"></span><button class="btn btn-primary btn-sm">Review &amp; launch</button></div></div></div>'
campaign='<main class="workspace-page"><section class="campaign-split">'+editor('email')+editor('messages')+'</section><section class="sheet campaign-deck"><header class="campaign-head"><span class="campaign-switch">Campaign overview</span><button class="btn btn-primary">New campaign</button></header></section><section class="sheet campaign-results"><header class="campaign-results-head"><div class="campaign-result-heading"><h2>Activity</h2></div><div class="segmented"><button>All</button><button>Email</button><button>Messages</button></div><span class="flex-1"></span><label class="search campaign-result-search"><input placeholder="Search activity"></label></header>'+table('grid campaign-activity-grid')+'</section></main>'
scanner='<main class="workspace-page scanner-workspace"><section class="scan-deck"><div class="sheet scan-station"><header class="sheet-head">Scanner</header><div class="scan-body scroll"><div class="dropzone"><span>Drop documents here</span><button class="btn btn-secondary">Browse files</button></div><div class="scan-controls"><button class="btn btn-lg btn-primary">Scan</button><button class="btn btn-lg btn-secondary">Scan with OCR</button></div><div class="scan-progress">Ready for files<div class="progress"></div></div><div class="scan-summary-row">'+''.join('<button class="scan-summary-item"><span>'+s+'</span><strong>4</strong></button>' for s in ['Results','Needs review','Ready','Duplicates'])+'</div></div></div><div class="sheet scan-document-main"><div class="doc-preview-stage"><div style="aspect-ratio:8.5/11;height:90%;background:white;box-shadow:0 2px 10px #bbc4d0"></div></div><footer class="doc-preview-footer">Page 1 of 4</footer></div><div class="sheet scan-side-panel"><header class="scan-rail-heading">Document review</header><aside class="scan-field-review scroll"><div class="scan-review-source">Choose document</div>Extracted fields</aside></div></section><div class="scan-deck-resize" role="separator"></div><section class="sheet results"><header class="results-bar">Extracted results</header>'+table()+'</section></main>'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    for w,h in [(1440,900),(1920,1080),(3440,1440)]:
        page=browser.new_page(viewport={'width':w,'height':h},reduced_motion='reduce')
        for name,markup in [('campaign',campaign),('scanner',scanner)]:
            page.set_content(page_html(markup))
            # Wait for the existing staggered entrance animation before measuring geometry.
            page.wait_for_timeout(100)
            if name=='campaign':
                result=page.locator('.campaign-results').bounding_box();left=page.locator('.campaign-pane').first.bounding_box();right=page.locator('.campaign-pane').last.bounding_box()
                assert left['x']+left['width'] <= right['x']+0.5
                assert result['y'] >= left['y']+left['height']-0.5
                assert result['height'] >= 240
                assert page.locator('.campaign-activity-grid').count()==1
            else:
                deck=page.locator('.scan-deck').bounding_box();result=page.locator('.results').bounding_box();stage=page.locator('.doc-preview-stage').bounding_box()
                assert result['y']>=deck['y']+deck['height']-0.5
                assert result['height']>=650 and stage['height']>=300
                left=page.locator('.scan-station').bounding_box(); right=page.locator('.scan-side-panel').bounding_box(); assert abs(left['width']-right['width'])<1, (left,right)
                assert page.locator('.workspace-page').evaluate('(el)=>el.scrollHeight > el.clientHeight') or result['y']+result['height'] <= h+1
                page.locator('.workspace-page').evaluate('(el)=>el.scrollTop=el.scrollHeight')
                assert page.locator('.results').bounding_box()['y'] < h
                page.locator('.workspace-page').evaluate('(el)=>el.scrollTop=0')
                assert page.locator('.scan-field-review').evaluate('(el)=>getComputedStyle(el).display')=='flex'
                assert page.locator('.scan-thumbs-grid').count()==0
                page.locator('.scan-deck').evaluate('(el)=>el.style.height="360px"')
                page.wait_for_function('Math.abs(document.querySelector(".scan-deck").getBoundingClientRect().height - 360) < 1')
            assert page.locator('.workspace-page').evaluate('(el)=>el.scrollWidth <= el.clientWidth + 2'), (name,w,h)
        page.close()
        print(f'PASS: Campaign and Scanner CSS geometry at {w}x{h}.')
    browser.close()
