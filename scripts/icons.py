# Draws the app icons with Chrome (python3 scripts/icons.py). Only needed if you change the icon.
from playwright.sync_api import sync_playwright
import pathlib, base64
root = pathlib.Path(__file__).parent.parent
def svg(bg, scale, clip=''):
    r = 100 * scale
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" style="display:block;width:100vw;height:100vh"><g {clip}><rect width="200" height="200" fill="{bg}"/>
<g transform="translate(100 100) rotate(18) scale({scale}) translate(-100 -100)" fill="none" stroke="#fff"><circle cx="100" cy="100" r="96" fill="#c41a36" stroke="none"/>
<path stroke-width="4" d="M78 7C120 62 120 138 78 193M100 4c42 58 42 134 0 192"/><path stroke-width="12" stroke-dasharray="4 11" d="M64 11c42 54 42 124 0 178M114 5c42 60 42 130 0 190"/></g></g></svg>'''
jobs = [(192,'icon-192.png','#5d0716',.8),(512,'icon-512.png','#5d0716',.8)]
jobs = [(s, root/'public'/n, bg, k) for s,n,bg,k in jobs]
res = root/'android/app/src/main/res'
for d,m in dict(mdpi=1,hdpi=1.5,xhdpi=2,xxhdpi=3,xxxhdpi=4).items():
    for n in ('ic_launcher','ic_launcher_round'): jobs.append((int(48*m), res/f'mipmap-{d}'/f'{n}.png', '#5d0716', .8))
    jobs.append((int(108*m), res/f'mipmap-{d}'/'ic_launcher_foreground.png', 'none', .52))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg = b.new_page()
    for size, path, bg, k in jobs:
        pg.set_viewport_size({'width':size,'height':size}); pg.set_content('<body style="margin:0;background:transparent">'+svg(bg,k)); pg.screenshot(path=str(path), omit_background=True)
    b.close()
