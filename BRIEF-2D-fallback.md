> **Alleen noodroute.** Dit is de oude 2D-werkwijze. Gebruik hem alleen als de 3D-pijplijn (zie BRIEF.md) echt niet draait (geen WebGL/Chromium, render onmogelijk). Twee dingen zijn veranderd: lever altijd **mét muziek** (geen versie zonder muziek meer), en gebruik waar mogelijk de echte CC0-effecten uit `studio3d/sfx` (zie `studio3d/audio/`).

# Mapjesmaker ad-studio — dagelijkse ad

Doel: elke dag **twee** nieuwe, unieke TikTok-ads (9:16; slot 0 = ochtend, klaar om 06:00, slot 1 = avond, klaar om 19:00) voor **Mapjesmaker** (mapjesmaker.nl) maken en bij de eigenaar (Twan, Nederlands) afleveren.
Twan wil resultaat zonder overleg. Werk zelfstandig, stel geen vragen, lever af.

## 0. Wat Mapjesmaker is (controleer feiten op https://mapjesmaker.nl via WebFetch, vóór je claims gebruikt)
Web-app die foto's en video's sorteert in mappen (per jaar, reis, persoon, onderwerp). Alles gebeurt in de browser, niets wordt geüpload. De gebruiker controleert alles voordat er iets gebeurt ("er verandert niets op je schijf").
Merk: navy `#0f1e3a`, geel `#ffc233` / donkergeel `#eba90e`, blauw `#2b5cff`, lichtgrijs `#f1f4f9`. Lettertypes in `assets/fonts` (Bricolage Grotesque = koppen, Figtree = tekst). Logo: `assets/logo/` (icon.svg = mappictogram, op donkere tegel gebruiken: geel-op-geel is onzichtbaar).
**Gebruik alleen claims die op de site staan.** Niet verzinnen: geen "gratis", geen aantallen gebruikers, geen "AI-superkracht", geen snelheden ("in 3 minuten") als echte belofte. Verhaal-details (zoals een stopwatch in een grap) zijn oké als ze duidelijk illustratief zijn.

## 1. Werkwijze per dag (volg de volgorde)
1. `git clone --branch ad-studio --single-branch https://github.com/twannagtegaal8-svg/foto-sorteer-app /tmp/studio` (publieke repo; lukt klonen niet, gebruik `mcp__claude-code-remote__add_repo` voor owner `twannagtegaal8-svg`, repo `foto-sorteer-app`). Werk daarna in `/tmp/studio`.
2. Lees `ledger/ledger.md` (eerder gemaakte ads) en kies het concept (zie §2).
3. Bepaal datum met `date +%F` (Europe/Amsterdam). Maak map `work/<datum>-<slot>/` (gebruik overal `work/<datum>-<slot>/` waar hieronder `work/<datum>/` staat).
4. Schrijf `work/<datum>/ad.html`: één pagina van 1080x1920 met een globale, **deterministische** functie `render(t)` (t = seconden) die alles op tijd `t` zet. Kijk naar `reference/ad_verhaal_zoeken.html` (chat-verhaal, camerarol -> mappen) en `reference/ad_demo_telefoon.html` (telefoon-mockup met echte app-opnames, vingertaps, camera, mappen-payoff, privacy-beat, outro) voor werkende bouwstenen: woord-voor-woord bijschriften (`build`/`capAnim`), eBack/eIO-easings, telefoon in 3D, vingertap + ripple, vliegende foto's langs bezier-bogen, map-achter/kaart/map-voor-lagen, cirkel-wipe, logo-outro. Kopieer wat past, maar **maak elke dag een eigen compositie**, geen kopie.
   Assets via relatieve paden vanuit `work/<datum>/`: `../../assets/p/…` (foto's), `../../assets/app/…` (echte app-schermen), `../../assets/fonts/…`, `../../assets/logo/…`.
5. Bekijk sleutelframes: `python3 tools/preview.py work/<datum>/ad.html /tmp/pv.jpg t1 t2 …` (±14 momenten, ook **tijdens** overgangen) en bekijk de afbeelding met Read. Doorloop de QA-lijst (§4), fix, herhaal tot schoon.
6. Audio: schrijf `work/<datum>/audio.py` met `tools/audiolib.py` (zie `reference/audio_*.py`): een muziek-/groovebed passend bij het concept + geluid bij elke actie (tik, whoosh, pop, impact). Maak **twee** wavs: met muziek en alleen effecten (`sfx_only=True`).
7. Render: `python3 tools/render.py work/<datum>/ad.html work/<datum>/fr <seconden>` (parallel, 30 fps). Encodeer: `tools/encode.sh work/<datum>/fr music.wav work/<datum>/Mapjesmaker-<datum>-<slug>.mp4 -14` en dezelfde met sfx.wav (LUFS -16) als `…-zonder-muziek.mp4`. Doel < 12 MB per bestand, lengte 15–24 s.
8. Controleer 6–8 frames uit de gerenderde frames nog één keer (begin, midden, overgangen, einde).
9. Lever af (§5). Schrijf ledger-regel (§6). **Verwijder frames/wavs niet uit /tmp maar commit ze niet** (alleen `ad.html`, `audio.py` en ledger; geen mp4/frames/wav in git).

## 2. Concept kiezen (elke dag uniek, soms heel anders)
**Format-lijst** (index 0–17):
0 Chat-verhaal (vriend vraagt foto, jij vindt hem) · 1 Telefoon-demo met echte app-opnames · 2 Satisfying/ASMR: mappen en foto's die tactiel op hun plek klikken, bijna zonder tekst, loopbaar · 3 Alleen typografie: kinetische tekst op felle kleurvlakken met 2–3 foto's · 4 Splitscreen chaos vs. rust (rommelige bestandsnamen "IMG_0001 (kopie) (2).jpg" links, nette mappen rechts) · 5 Quiz "Wat voor fotoverzamelaar ben jij?" (relatable types, eindigt met CTA) · 6 Lijstje "5 foto's die iedereen op zijn telefoon heeft" (screenshot van boodschappenlijst, 14x dezelfde zonsondergang…) · 7 Papier-collage / stop-motion-look (uitgeknipte foto's, tape, lichte schokkerige beweging op 8–12 fps) · 8 Retro-computer/Y2K-bureaublad-parodie met eigen verzonnen UI (geen echt merk of OS-logo) · 9 Stripverhaal in panelen (eigen illustratie-stijl in SVG/CSS) · 10 Isometrische fabriek/lopende band die foto's in bakken sorteert · 11 Terminal/"sorteerlog" met voortgangsregels die in mappen uitmonden · 12 Nieuwsflits-parodie ("Man vindt na 3 jaar foto van oma terug") · 13 Seizoen/feestdag-ad (zie hieronder) met echte foto's · 14 Voor/na-wipe over een camerarol · 15 "Praat met de camera"-stijl alleen met ondertitels (geen echt persoon: tekst-bubbels, emoji-vrij) · 16 Rustig premium productbeeld: één 3D-map die roteert met licht-glans, minimale tekst · 17 Tijdlijn/jaaroverzicht: scroll door een jaar dat zichzelf in mapjes opdeelt.
**Formatkeuze (stateloos, altijd goed):** `dagnr = dagen sinds 2026-12-08` (die dag = 0); `n = dagnr*2 + slot` (slot 0 ochtend, 1 avond); `format = (n*7) % 18`. Zit dat format in de laatste 5 ledger-regels, neem dan het eerstvolgende dat dat niet is.
**Wildcard:** elke 4e ad (`n % 4 == 3`) moet de ad opvallend anders zijn dan alle eerdere: ander kleurpalet (logo moet aan het eind wel duidelijk en leesbaar zijn), ander tempo, ander materiaal/techniek (bijv. pixel-art, risograph-print, blauwdruk, krijt op schoolbord, VHS-ruis, brutalistisch typografisch, paperclip-kantoor). Verzin binnen het gekozen format een eigen invalshoek.
**Invalshoek (copy):** `hoek = (n*3) % 10`: 0 herkenbare pijn (10 min zoeken naar één foto) · 1 privacy (niets wordt geüpload) · 2 jij blijft de baas (jij controleert alles) · 3 per reis/jaar/persoon/onderwerp sorteren · 4 vakantiefoto's na de reis · 5 screenshots-chaos · 6 familie-/gezichtenmap ("Wie is dit?") · 7 opruimen als nieuw-begin (nieuwe maand/jaar) · 8 humor over de camerarol · 9 de browser-app die niets installeert. **Seizoensoverride:** ligt er binnen 10 dagen een moment (Sinterklaas 5 dec, kerst, oud & nieuw, Valentijn, Koningsdag, zomervakantie, herfstvakantie, begin schooljaar…), maak dan dáár de hoek van; foto's/teksten passen bij dat moment.
De ochtend-ad en de avond-ad van dezelfde dag moeten er duidelijk anders uitzien (ander format, andere kleur/tempo); pas de toon aan het moment aan (ochtend: frisse start/opruimen; avond: relaxen, vakantiefoto's terugkijken). Gebruik de hook-regel: in de **eerste 1,5 s** moet iets herkenbaars en tekst in beeld staan; frame 0 moet al een sterke thumbnail zijn (geen lege start).

## 3. Productie-eisen
- 1080x1920, 30 fps, 15–24 s, h264/aac mp4, `+faststart`.
- Nederlands, informeel maar netjes. Korte zinnen. Eindscène: logo (icoon op navy tegel), "Mapjesmaker", korte tagline, pill **mapjesmaker.nl**, 2+ s stilstaand genoeg om te lezen.
- TikTok-veilige zone: houd belangrijke tekst tussen y=150 en y=1500 en laat de rechterrand (x>930, y 800–1700) vrij; onderste ±380 px wordt door TikTok-UI bedekt.
- Foto's: alleen die in `assets/p/` (Unsplash-licentie + AI-gegenereerd, geen herkenbare echte personen) of zelf getekende/gegenereerde graphics. **Geen** echte personen/BN'ers, geen merken, logo's, personages, films, liedjes of lyrics. Geen emoji in tekst (rendert niet; teken eventueel SVG-icoontjes). Echte app-schermen staan in `assets/app/`; overige UI-schermen bouw je zelf na of laat ze weg.
- Muziek: eigen synth, geen bekende nummers (de eigenaar zet zelf een TikTok-sound onder de versie zonder muziek).

## 4. QA-lijst (dit zijn échte fouten uit eerdere ads — kijk er expliciet naar, ook halverwege overgangen)
1. **Spook-tekst:** oude tekst die nog half zichtbaar is terwijl de nieuwe binnenkomt of terwijl er een scène overheen schuift. Uit-animaties moeten klaar zijn vóór de volgende erin begint.
2. **Overlap:** pills/bubbels/bijschriften die over elkaar of over foto's/rasters heen liggen.
3. **Restanten:** vormen van verdwenen elementen (map-achterkant, schaduw) die tussen nieuwe elementen blijven kijken.
4. **Leesbaarheid:** tekst op drukke foto's alleen met scrim/vlak; contrast; geel-op-geel; teksten niet afgesneden (controleer lange regels bij 100px+; `white-space:nowrap` kan afknijpen).
5. **Dode lucht:** lege frames of >0,3 s stilstaan zonder beweging of geluid; of een scène die te vol/te leeg is.
6. **Technisch:** console/page errors, ontbrekende afbeeldingen (preview toont `[]` bij geen fouten), geen emoji-tofu, tekst binnen veilige zone, eindscène leesbaar.
7. **Eerlijkheid:** geen claims die niet op de site staan.

## 5. Afleveren
- `SendUserFile` (status `proactive`): eerst de versie **met** muziek (`display: render`), daarna de versie **zonder** muziek (`display: attach`).
- `SendUserMessage` met: 1 regel concept (format + hoek), de **TikTok-beschrijving** (Nederlands, 1–3 zinnen + 6–9 hashtags waaronder #mapjesmaker; geen klikbare link: "link in bio"), en een voorgestelde post-tijd (bijv. 18:00–21:00). Eén korte slotzin dat posten handmatig gaat. Verder geen verslag over de werkwijze.
- Mislukt iets (render, push): lever wat er is en zeg in één zin wat ontbrak.

## 6. Ledger
Voeg een regel toe aan `ledger/ledger.md`: `datum+slot | format | hoek | wildcard ja/nee | titel/hook | duur`. Commit en push op branch `ad-studio` (bericht: `ad <datum>: <slug>`); push lukt alleen na `mcp__claude-code-remote__add_repo` met `access: "push"` voor dit repo. Werk **nooit** op `main`, deploy niets, raak de app-code niet aan.
Mislukt het pushen: sla het over (de formatkeuze is stateless en blijft uniek).
