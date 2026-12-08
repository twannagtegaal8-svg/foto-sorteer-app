#!/usr/bin/env python3
"""Parallel frame renderer. De pagina moet een globale render(t) hebben (t in seconden, deterministisch).
Gebruik: python3 tools/render.py <pagina.html> <uitmap> <seconden> [fps=30] [workers=5] [startframe eindframe]
Zonder start/eind worden alle frames gerenderd. Frames: <uitmap>/f_0000.jpg (1080x1920, JPEG q92)."""
import sys, os, subprocess
from playwright.sync_api import sync_playwright
CHROME = next((p for p in ('/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser') if os.path.exists(p)), None)
def work(page, out, a, b, fps):
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch(args=['--no-sandbox'])
        pg = br.new_page(viewport={'width':1080,'height':1920})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('file://'+os.path.abspath(page)); pg.wait_for_timeout(1500)
        for f in range(a, b):
            pg.evaluate(f'render({f/fps})')
            pg.screenshot(path=f'{out}/f_{f:04d}.jpg', type='jpeg', quality=92)
        if errs: print('PAGE ERRORS:', errs[:3])
        br.close()
if __name__ == '__main__':
    if len(sys.argv) > 6 and sys.argv[1] == '--chunk':
        _, _, page, out, a, b, fps = sys.argv; work(page, out, int(a), int(b), int(fps)); sys.exit()
    page, out, secs = sys.argv[1], sys.argv[2], float(sys.argv[3])
    fps = int(sys.argv[4]) if len(sys.argv) > 4 else 30
    workers = int(sys.argv[5]) if len(sys.argv) > 5 else 5
    os.makedirs(out, exist_ok=True)
    s, e = (int(sys.argv[6]), int(sys.argv[7])) if len(sys.argv) > 7 else (0, int(round(secs*fps)))
    step = -(-(e-s)//workers); procs = []
    for i in range(workers):
        a, b = s+i*step, min(e, s+(i+1)*step)
        if a < b: procs.append(subprocess.Popen([sys.executable, __file__, '--chunk', page, out, str(a), str(b), str(fps)]))
    for p in procs: p.wait()
    print('frames:', len([f for f in os.listdir(out) if f.endswith('.jpg')]))
