#!/usr/bin/env python3
"""Bouwt work/<dag>/ad.html uit studio3d/template.html + een dagconfiguratie (JSON).
Gebruik: python3 studio3d/make_page.py <config.json> <uit-ad.html>
Config-velden (alles optioneel; wat ontbreekt valt terug op het standaardsjabloon):
  palette: naam uit PALETTES ("nacht","indigo","teal","aubergine")
  groups:  6 mappen [{"name":..,"files":[foto-namen zonder .jpg uit assets/p]}], samen 27 foto's (6,6,6,3,3,3)
  extra:   13 foto-namen die als losse kaarten door het beeld vliegen
  t1..t4:  tekst in 3D, lijst van max. 2 regels met 1-3 woorden per regel (hook, sorteren, held, privacy)
  s2, s4, tag: ondertitel-pills en de tagline in de eindscène
Valideert alles en stopt met een duidelijke fout als iets niet klopt."""
import sys, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)

def hexint(h): return int(h.lstrip('#'), 16)
PALETTES = {
 'nacht':     dict(a=[.006,.03,.17], b=[.0008,.0026,.011], l=[.03,.1,.42], fog='0f1e3a', rim='6f9bff', fillG='0f1e3a', cool=[.35,.58,1], cool2=[.45,.7,1], glow=[255,194,51]),
 'indigo':    dict(a=[.05,.02,.19], b=[.006,.002,.016], l=[.17,.07,.46], fog='1a1240', rim='9a86ff', fillG='1a1240', cool=[.55,.45,1], cool2=[.62,.55,1], glow=[255,194,51]),
 'teal':      dict(a=[.0,.075,.11], b=[.0,.006,.012], l=[.0,.26,.34], fog='07303a', rim='5fe0d0', fillG='07303a', cool=[.2,.8,.75], cool2=[.35,.85,.9], glow=[255,194,51]),
 'aubergine': dict(a=[.12,.02,.11], b=[.012,.002,.01], l=[.4,.08,.26], fog='2a0f2a', rim='ff8fb0', fillG='2a0f2a', cool=[1,.45,.6], cool2=[.9,.55,.9], glow=[255,194,51]),
}
def fail(m): print('CONFIG FOUT:', m); sys.exit(2)

def main(cfg_path, out):
    cfg = json.load(open(cfg_path)) if cfg_path != '-' else {}
    photos = {f[:-4] for f in os.listdir(os.path.join(ROOT, 'assets', 'p')) if f.endswith('.jpg')}
    out_cfg = {}
    pal = cfg.get('palette', 'nacht')
    if pal not in PALETTES: fail(f'onbekend palet {pal}')
    p = dict(PALETTES[pal])
    for k in ('fog', 'rim', 'fillG'): p[k] = hexint(p[k])
    out_cfg['palette'] = p
    if 'groups' in cfg:
        g = cfg['groups']
        if len(g) != 6 or [len(x['files']) for x in g] != [6, 6, 6, 3, 3, 3]: fail('groups: precies 6 mappen met 6,6,6,3,3,3 foto\'s')
        for x in g:
            if not x['name'] or len(x['name']) > 10: fail(f"mapnaam te lang/leeg: {x['name']!r} (max 10 tekens)")
            for f in x['files']:
                if f not in photos: fail(f'foto bestaat niet: {f}')
        out_cfg['groups'] = g
    if 'extra' in cfg:
        if len(cfg['extra']) != 13: fail('extra: precies 13 foto\'s')
        for f in cfg['extra']:
            if f not in photos: fail(f'foto bestaat niet: {f}')
        out_cfg['extra'] = cfg['extra']
    for k in ('t1', 't2', 't3', 't4', 'name'):
        if k in cfg:
            L = cfg[k]
            if not (1 <= len(L) <= 2) or any(not (1 <= len(l) <= 3) for l in L): fail(f'{k}: max 2 regels met 1-3 woorden')
            for l in L:
                for w in l:
                    if len(w) > 14 or re.search(r'[\U00010000-\U0010ffff☀-➿]', w): fail(f'{k}: woord te lang of emoji: {w!r}')
            out_cfg[k] = L
    for k in ('s2', 's4', 'tag'):
        if k in cfg:
            if len(cfg[k]) > 44 or re.search(r'[\U00010000-\U0010ffff☀-➿]', cfg[k]): fail(f'{k}: max 44 tekens, geen emoji')
            out_cfg[k] = cfg[k]
    html = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    marker = '<script>\n/* dagconfiguratie'
    assert marker in html
    inject = '<script>window.CFG=' + json.dumps(out_cfg, ensure_ascii=False) + ';</script>\n'
    assert html.count('<title>') == 1
    open(out, 'w', encoding='utf-8').write(html.replace('<title>', inject + '<title>'))
    print('pagina geschreven:', out, '| palet', pal)

if __name__ == '__main__':
    if len(sys.argv) != 3: print(__doc__); sys.exit(1)
    main(sys.argv[1], sys.argv[2])
