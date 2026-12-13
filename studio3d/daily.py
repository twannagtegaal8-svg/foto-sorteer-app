#!/usr/bin/env python3
"""Dagplan voor de 3D-advertentie: kiest stateloos (uit datum + slot) invalshoek, tekstvariant, palet,
muziekvariant en volgorde van mappen/foto's en schrijft de configuratie voor make_page.py.
Gebruik: python3 studio3d/daily.py <YYYY-MM-DD> <slot 0|1> <uit-config.json>
Schrijft ook <uit-config>.plan.json (n, hoek, palet, muziek, hook) en print een korte samenvatting.
De agent mag het resultaat aanpassen (bijv. voor een feestdag), zolang de regels uit BRIEF.md blijven gelden."""
import sys, json, datetime
ANGLES = ['herkenbare pijn', 'privacy', 'jij blijft de baas', 'per reis/jaar/persoon/onderwerp', 'vakantiefoto\'s na de reis',
          'screenshots-chaos', 'familie/gezichten', 'opruimen als nieuw begin', 'humor over de camerarol', 'jaar terugkijken']
# hook (t1) per hoek: drie varianten; elke hook is max 2 regels van max 3 woorden
HOOKS = [
 [[['Waar','is','die'],['ene','foto?']], [['Zoek','je','weer'],['een','foto?']], [['Tien','minuten','zoeken'],['naar','één','foto?']]],
 [[['Jouw','foto’s.'],['Jouw','apparaat.']], [['Sorteren','zonder'],['uploaden.']], [['Je','foto’s'],['blijven','van','jou.']]],
 [[['Jij','houdt','de'],['controle.']], [['Niets','gebeurt'],['zonder','jou.']], [['Jij','kijkt','alles'],['eerst','na.']]],
 [[['Per','reis.'],['Per','jaar.']], [['Per','persoon.'],['Per','onderwerp.']], [['Elke','reis'],['een','eigen','map.']]],
 [[['Net','terug','van'],['vakantie?']], [['Vakantiefoto’s'],['terugvinden?']], [['Honderden','foto’s'],['van','je','reis?']]],
 [[['Vol','met'],['screenshots?']], [['Screenshots','tussen'],['je','foto’s?']], [['Je','camerarol','vol'],['screenshots?']]],
 [[['Wie','is','dit'],['ook','alweer?']], [['Foto’s','van'],['de','familie?']], [['Alle','foto’s','van'],['één','persoon?']]],
 [[['Nieuwe','maand.'],['Nieuw','begin.']], [['Tijd','voor','een'],['opruimbeurt?']], [['Begin','opgeruimd'],['aan','de','maand.']]],
 [[['Je','camerarol:'],['een','zoekplaatje.']], [['Je','camerarol'],['is','chaos.']], [['Foto’s','zoeken'],['is','geen','hobby.']]],
 [[['Je','jaar'],['terugkijken?']], [['Jouw','jaar,'],['in','mappen.']], [['Dit','jaar'],['in','foto’s.']]],
]
SEASON = {  # (maand, dag-van, dag-tot): hooks die de hoek vervangen op elke 3e advertentie
 (12, 10, 31): [[['Waar','zijn','de'],['kerstfoto’s?']], [['Kerstfoto’s'],['terugvinden?']], [['Kerst','voorbij.'],['Foto’s','ordenen?']]],
 (1, 1, 15):   [[['Nieuw','jaar.'],['Nieuwe','mappen.']], [['Oud','en','nieuw'],['foto’s','ordenen?']], [['Begin','het','jaar'],['opgeruimd.']]],
}
T2 = [[['Vanzelf','in'],['nette','mappen.']], [['Netjes','in','mappen.'],['Vanzelf.']], [['Per','onderwerp'],['een','map.']]]
T3 = [[['Alles','op'],['z’n','plek.']], [['Jij','kijkt'],['alles','na.']], [['Eindelijk'],['overzicht.']], [['Rust','in','je'],['camerarol.']]]
T4S4 = [([['Niets','wordt'],['geüpload.']], 'Alles blijft op je eigen apparaat.'), ([['Alles','blijft'],['bij','jou.']], 'Niets wordt geüpload.')]
S2 = ['Mapjesmaker sorteert je foto’s en video’s.', 'Foto’s en video’s, vanzelf in mappen.']
TAG = ['Foto’s en video’s vanzelf sorteren.', 'Je foto’s en video’s, netjes in mappen.']
PALETTES = ['nacht', 'indigo', 'teal', 'aubergine']
MUSIC = ['D', 'A', 'D', 'B']      # D = akoestisch + cinematisch (hybride), A = akoestisch, B = cinematisch
SIX = {'beach': ('Strand', ['beach0','beach1','beach2','beach3','beach4','beach5']),
       'family': ('Familie', ['family0','family1','family2','family3','family4','family5']),
       'eten': ('Eten', ['eten1','eten2','eten3','food3','food4','food5'])}
THREE = {'hond': ('Honden', ['hond1','hond2','hond3']), 'stad': ('Stad', ['stad1','stad2','stad3']), 'strand': ('Reizen', ['strand1','strand2','strand3'])}
EXTRA = ['food0','food1','food2','beach0','family1','hond2','stad2','strand2','eten1','family4','food4','beach3','hond1']

def plan(date, slot):
    d = datetime.date.fromisoformat(date); n = (d - datetime.date(2026, 12, 8)).days * 2 + slot
    angle = (n * 3) % 10; var = (n // 10) % 3
    hook = HOOKS[angle][var]; season = None
    for (m, a, b), hs in SEASON.items():
        if d.month == m and a <= d.day <= b and n % 3 == 0: hook = hs[(n // 3) % len(hs)]; season = f'{m}-{a}..{b}'
    t4, s4 = T4S4[(n // 2) % 2]
    six = ['beach', 'family', 'eten']; r = n % 3; six = six[r:] + six[:r]
    three = ['hond', 'stad', 'strand']; r = (n // 3) % 3; three = three[r:] + three[:r]
    groups = []
    for k in six: nm, fl = SIX[k]; groups.append({'name': nm, 'files': fl})
    for k in three: nm, fl = THREE[k]; groups.append({'name': nm, 'files': fl})
    if angle == 4: groups[0 if six[0] == 'beach' else [g['name'] for g in groups].index('Strand')]['name'] = 'Vakantie'
    r = (n * 5) % 13; extra = EXTRA[r:] + EXTRA[:r]
    cfg = {'palette': PALETTES[(n + n // 4) % 4], 'groups': groups, 'extra': extra, 't1': hook, 't2': T2[(n // 4) % 3], 't3': T3[(n // 2) % 4],
           't4': t4, 's4': s4, 's2': S2[(n // 3) % 2], 'tag': TAG[(n // 5) % 2]}
    info = {'datum': date, 'slot': slot, 'n': n, 'hoek_nr': angle, 'hoek': ANGLES[angle], 'seizoen': season, 'palet': cfg['palette'], 'muziek': MUSIC[n % 4],
            'hook': ' / '.join(' '.join(l) for l in hook), 'held_map': groups[0]['name']}
    return cfg, info

if __name__ == '__main__':
    if len(sys.argv) != 4: print(__doc__); sys.exit(1)
    cfg, info = plan(sys.argv[1], int(sys.argv[2]))
    json.dump(cfg, open(sys.argv[3], 'w'), ensure_ascii=False, indent=1); json.dump(info, open(sys.argv[3] + '.plan.json', 'w'), ensure_ascii=False, indent=1)
    print(json.dumps(info, ensure_ascii=False))
