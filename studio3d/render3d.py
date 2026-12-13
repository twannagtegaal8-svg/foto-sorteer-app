#!/usr/bin/env python3
"""Renderer voor de 3D-advertentiepagina (window.render(t), deterministisch).
Bedient ALLEEN studio3d/, assets/ en work/ van de repo, alleen op 127.0.0.1.

  python3 studio3d/render3d.py preview <pagina> <uit.jpg> t1 t2 ...     contactblad om zelf te bekijken
  python3 studio3d/render3d.py events  <pagina> <uit-events.json>        gebeurtenissen (voor de audio)
  python3 studio3d/render3d.py frames  <pagina> <uitmap> [--workers N] [--budget SEC] [--mbk X] [--secs 18.6] [--fps 30]
      Rendert alle frames f_0000.jpg ... Hervat vanzelf (bestaande frames blijven staan).
      Eerst een tijdmeting op 6 frames; past de bewegingsonscherpte (MBK 1 -> .5 -> 0) aan zodat het
      totaal binnen --budget seconden blijft (standaard 1500). --mbk X forceert een waarde.
      Voortgang staat in <uitmap>/progress.txt.
"""
import sys, os, subprocess, threading, http.server, socketserver, functools, json, time, argparse
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
CHROME = next((p for p in ('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser') if os.path.exists(p)), None)
ARGS = ['--no-sandbox', '--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb']
ALLOWED = ('/studio3d/', '/assets/', '/work/')

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        pth = self.path.split('?')[0]
        if pth == '/favicon.ico': self.send_response(204); self.end_headers(); return
        if not pth.startswith(ALLOWED): self.send_error(403); return
        super().do_GET()

def serve():
    s = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT)); s.allow_reuse_address = True
    threading.Thread(target=s.serve_forever, daemon=True).start(); return s

def url_of(page, port):
    rel = os.path.relpath(os.path.abspath(page), ROOT)
    assert not rel.startswith('..'), 'pagina moet binnen de repo staan'
    return f'http://127.0.0.1:{port}/' + rel.replace(os.sep, '/')

def open_page(p, port, page, mbk=None):
    br = p.chromium.launch(executable_path=CHROME, args=ARGS) if CHROME else p.chromium.launch(args=ARGS)
    pg = br.new_page(viewport={'width': 1080, 'height': 1920}); msgs = []
    pg.on('console', lambda m: msgs.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
    pg.on('pageerror', lambda e: msgs.append('ERR ' + str(e)))
    pg.on('response', lambda rs: msgs.append(f'HTTP {rs.status} {rs.url}') if rs.status >= 400 else None)
    if mbk is not None: pg.add_init_script(f'window.MBK={mbk}')
    pg.goto(url_of(page, port)); pg.wait_for_function('window.ready===true', timeout=180000)
    return br, pg, msgs

def chunk(page, out, frames, fps, mbk):
    s = serve()
    with sync_playwright() as p:
        br, pg, msgs = open_page(p, s.server_address[1], page, mbk)
        for f in frames:
            fn = f'{out}/f_{f:04d}.jpg'
            if os.path.exists(fn): continue
            pg.evaluate(f'render({f/fps})'); pg.screenshot(path=fn + '.tmp', type='jpeg', quality=93); os.replace(fn + '.tmp', fn)
        if msgs: print('PAGE MSGS:', msgs[:4], flush=True)
        br.close()
    s.shutdown()

def calibrate(page, fps, mbk_list, budget, workers, n_total):
    """Meet de gemiddelde tijd per frame op 7 vaste momenten (incl. snelle bewegingsstukken)."""
    ts = [1.0, 3.2, 6.0, 8.3, 11.6, 15.3, 17.0]; s = serve(); res = {}
    with sync_playwright() as p:
        for mbk in mbk_list:
            br, pg, msgs = open_page(p, s.server_address[1], page, mbk); pg.evaluate('render(0.5)')
            t0 = time.time()
            for t in ts: pg.evaluate(f'render({t})'); pg.screenshot(path='/tmp/_cal.jpg', type='jpeg', quality=93)
            per = (time.time() - t0) / len(ts); br.close()
            est = per * n_total / workers * 1.12                      # 12% marge voor opstart en I/O
            res[mbk] = (per, est); print(f'kalibratie MBK={mbk}: {per:.2f} s/frame -> geschat totaal {est/60:.1f} min met {workers} werkers', flush=True)
            if est <= budget: s.shutdown(); return mbk, res
    s.shutdown(); return mbk_list[-1], res

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('mode'); ap.add_argument('page'); ap.add_argument('out'); ap.add_argument('rest', nargs='*')
    ap.add_argument('--workers', type=int, default=os.cpu_count() or 2); ap.add_argument('--budget', type=float, default=1500)
    ap.add_argument('--mbk', type=float, default=None); ap.add_argument('--secs', type=float, default=18.6); ap.add_argument('--fps', type=int, default=30)
    a = ap.parse_args()
    if a.mode == 'preview':
        from PIL import Image
        ts = [float(x) for x in a.rest]; s = serve(); ims = []
        with sync_playwright() as p:
            br, pg, msgs = open_page(p, s.server_address[1], a.page, a.mbk)
            for t in ts:
                pg.evaluate(f'render({t})'); pg.screenshot(path='/tmp/_pv.jpg', type='jpeg', quality=88); ims.append(Image.open('/tmp/_pv.jpg').resize((360, 640)))
            print('msgs:', msgs[:5]); br.close()
        cols = min(6, len(ims)); rows = -(-len(ims) // cols); sheet = Image.new('RGB', (360 * cols, 640 * rows), 'white')
        for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * 360, (i // cols) * 640))
        sheet.save(a.out); print('contactblad', a.out); return
    if a.mode == 'events':
        s = serve()
        with sync_playwright() as p:
            br, pg, msgs = open_page(p, s.server_address[1], a.page)
            ev = pg.evaluate('JSON.stringify({E:EVENTS,D:DUR})'); br.close()
        open(a.out, 'w').write(ev); d = json.loads(ev); print('events:', len(d['E']), 'duur', d['D']); return
    if a.mode == 'frames':
        os.makedirs(a.out, exist_ok=True); n = int(round(a.secs * a.fps))
        have = sum(os.path.exists(f'{a.out}/f_{i:04d}.jpg') for i in range(n))
        mbk = a.mbk
        if mbk is None:
            saved = os.path.join(a.out, 'mbk.txt')
            if have and os.path.exists(saved): mbk = float(open(saved).read())       # hervatten: zelfde instelling houden
            else: mbk, _ = calibrate(a.page, a.fps, [1, .5, 0], a.budget, a.workers, n - have)
        open(os.path.join(a.out, 'mbk.txt'), 'w').write(str(mbk)); print('MBK =', mbk, flush=True)
        todo = [i for i in range(n) if not os.path.exists(f'{a.out}/f_{i:04d}.jpg')]
        # frames in blokken van 12 verdeeld over de werkers (snelle en trage stukken eerlijk gespreid)
        groups = [[] for _ in range(a.workers)]
        for k in range(0, len(todo), 12): groups[(k // 12) % a.workers] += todo[k:k + 12]
        procs = []; t0 = time.time()
        for g in groups:
            if g: procs.append(subprocess.Popen([sys.executable, '-c', 'import sys,json;sys.path.insert(0,%r);import render3d as r;r.chunk(%r,%r,json.loads(sys.argv[1]),%d,%r)' % (HERE, a.page, a.out, a.fps, mbk), json.dumps(g)]))
        while any(pr.poll() is None for pr in procs):
            time.sleep(10); done = sum(os.path.exists(f'{a.out}/f_{i:04d}.jpg') for i in range(n))
            open(os.path.join(a.out, 'progress.txt'), 'w').write(f'{done}/{n} frames, {time.time()-t0:.0f} s\n')
        done = sum(os.path.exists(f'{a.out}/f_{i:04d}.jpg') for i in range(n))
        print(f'klaar: {done}/{n} frames in {time.time()-t0:.0f} s', flush=True); sys.exit(0 if done == n else 3)

if __name__ == '__main__': main()
