#!/usr/bin/env python3
"""Contactsheet van sleutelmomenten. Gebruik: python3 tools/preview.py <pagina.html> <uit.jpg> t1 t2 t3 ...
Kijk er altijd naar vóór de volledige render (overlappende tekst, spook-tekst, lege gaten)."""
import sys, os
from playwright.sync_api import sync_playwright
from PIL import Image
page, out = sys.argv[1], sys.argv[2]; ts = [float(x) for x in sys.argv[3:]]
CHROME = next((p for p in ('/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser') if os.path.exists(p)), None)
ims = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch(args=['--no-sandbox'])
    pg = br.new_page(viewport={'width':1080,'height':1920})
    msgs=[]; pg.on('console', lambda m: msgs.append(m.text)); pg.on('pageerror', lambda e: msgs.append('ERR '+str(e)))
    pg.goto('file://'+os.path.abspath(page)); pg.wait_for_timeout(1500)
    for t in ts:
        pg.evaluate(f'render({t})'); pg.wait_for_timeout(100)
        pg.screenshot(path='/tmp/_pv.jpg', type='jpeg', quality=85); ims.append(Image.open('/tmp/_pv.jpg').resize((288,512)))
    print(msgs); br.close()
cols = min(7, len(ims)); rows = -(-len(ims)//cols)
s = Image.new('RGB', (288*cols, 512*rows), 'white')
for i, im in enumerate(ims): s.paste(im, ((i%cols)*288, (i//cols)*512))
s.save(out); print('sheet', out)
