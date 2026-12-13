# Mapjesmaker ad-studio — dagelijkse 3D-ad

Doel: elke dag **twee** nieuwe TikTok-ads (9:16; slot 0 = ochtend, klaar om 06:00, slot 1 = avond, klaar om 19:00) voor **Mapjesmaker** (mapjesmaker.nl) maken en bij de eigenaar (Twan, Nederlands) afleveren.
Twan wil resultaat zonder overleg. Werk zelfstandig, stel geen vragen, lever af. **Altijd met muziek** (hij wil geen versie zonder muziek meer).

De ads komen uit één premium 3D-sjabloon (three.js, echte 3D-mappen, 3D-tekst, scherptediepte, bewegingsonscherpte, bloom; echte CC0-geluidseffecten plus eigen gesynthetiseerde muziek). Elke dag verandert het dagplan: tekst/invalshoek, kleurenpalet, volgorde van mappen en foto's, en de muziekvariant. De pijplijn staat in `studio3d/`; je hoeft geen pagina meer zelf te bouwen.

## 0. Wat Mapjesmaker is (controleer feiten op https://mapjesmaker.nl via WebFetch, vóór je claims aanpast)
Web-app die foto's en video's sorteert in mappen (per jaar, reis, persoon, onderwerp). Alles gebeurt in de browser, niets wordt geüpload. De gebruiker controleert alles voordat er iets gebeurt ("er verandert niets op je schijf").
Merk: navy `#0f1e3a`, geel `#ffc233`, blauw `#2b5cff`. **Gebruik alleen claims die op de site staan.** Niet verzinnen: geen "gratis", geen aantallen gebruikers, geen "AI-superkracht", geen snelheden ("in 3 minuten") als echte belofte. De standaardteksten in `studio3d/daily.py` zijn al getoetst; wijzig je ze, houd je dan aan deze regel.

## 1. Werkwijze per dag (volg de volgorde)
1. `git clone --branch ad-studio --single-branch https://github.com/twannagtegaal8-svg/foto-sorteer-app /tmp/studio` (publieke repo; lukt klonen niet, gebruik `mcp__claude-code-remote__add_repo` voor owner `twannagtegaal8-svg`, repo `foto-sorteer-app`). Werk daarna in `/tmp/studio`.
2. Lees `ledger/ledger.md` (eerder gemaakte ads). Bepaal de datum met `TZ=Europe/Amsterdam date +%F`. Slot staat in je opdracht (0 ochtend, 1 avond).
3. **Voorbereiden (±1 min):** `studio3d/make_ad.sh prepare <datum> <slot>`. Dit kiest het dagplan (`work/<datum>-<slot>/config.json` + `config.json.plan.json` met hoek, hook, palet, muziek), bouwt de pagina, maakt de audio (effecten + muziek) en een contactblad `contact.jpg`.
   Installeert iets niet (pip/playwright)? Het script doet dat zelf met `pip install --break-system-packages`.
4. **Kijk** naar `work/<datum>-<slot>/contact.jpg` met Read en loop de QA-lijst (§4) door. Wil je iets aanpassen (andere zin, ander palet, andere foto's, seizoensthema): bewerk `config.json` (regels in §3) en draai `prepare` opnieuw; een bestaande `config.json` blijft staan. Wil je de muziek wisselen: `MUSIC=A studio3d/make_ad.sh prepare …` (A, B of D).
5. **Renderen (10–25 min, de lange stap):** start op de achtergrond en poll in de voorgrond:
   `nohup studio3d/make_ad.sh render <datum>-<slot> > work/<datum>-<slot>/render.log 2>&1 &`
   Poll daarna met `sleep 240; cat work/<datum>-<slot>/fr/progress.txt; tail -3 work/<datum>-<slot>/render.log` tot er `klaar: 558/558 frames` staat. Het script meet eerst de snelheid en zet de bewegingsonscherpte zo nodig lager (MBK 1 → 0,5 → 0) om binnen 25 min te blijven (`BUDGET=<seconden>` past dat aan). Stopt het proces vroegtijdig (bijv. na een time-out): start dezelfde opdracht opnieuw, bestaande frames blijven staan. Draai tijdens het renderen geen andere zware taken.
6. Bekijk daarna 6–8 gerenderde frames uit `work/<datum>-<slot>/fr/` (bijv. `f_0010.jpg`, `f_0070.jpg`, `f_0110.jpg`, `f_0200.jpg`, `f_0300.jpg`, `f_0390.jpg`, `f_0480.jpg`, `f_0550.jpg`) met Read: tekst leesbaar, geen spook-tekst, eindscène compleet.
7. **Afronden:** `studio3d/make_ad.sh finish <datum>-<slot>` encodeert (h264/aac, -14 LUFS), controleert aantal frames, duur 18,6 s, formaat en decodeert het hele bestand. Resultaat: `work/<datum>-<slot>/Mapjesmaker-<datum>-<slot>-<slug>.mp4`.
8. Lever af (§5), schrijf de ledgerregel (§6).

**Noodroute:** draait de 3D-pijplijn echt niet (geen WebGL/Chromium, render lukt niet in de tijd), lees dan `BRIEF-2D-fallback.md` en maak een 2D-ad, nog steeds mét muziek, en zeg in je bericht in één zin dat het de noodroute was. Probeer eerst de 3D-route twee keer (opnieuw starten, daarna eventueel `BUDGET=900`).

## 2. Hoe de dag verschilt (stateloos, uit datum + slot)
`studio3d/daily.py` rekent: `n = dagen sinds 2026-12-08 × 2 + slot`; hoek = `(n×3) % 10` (herkenbare pijn · privacy · jij blijft de baas · per reis/jaar/persoon/onderwerp · vakantiefoto's · screenshots-chaos · familie · opruimen/nieuw begin · humor camerarol · jaar terugkijken), 3 tekstvarianten per hoek, seizoensteksten (kerst, nieuwjaar) op elke 3e ad in die periodes, palet (nacht, indigo, teal, aubergine), muziek (D akoestisch+cinematisch, A akoestisch, B cinematisch), welke map de held is, en de volgorde van foto's. Ochtend en avond van dezelfde dag verschillen altijd in palet en muziek.
Je mag het plan bijsturen voor extra relevantie (bijv. feestdag, weekend), binnen §3.

## 3. Wat je in `config.json` mag aanpassen (`make_page.py` controleert en weigert wat niet past)
- `palette`: nacht | indigo | teal | aubergine.
- `t1` (hook), `t2`, `t3`, `t4`: elk max. 2 regels met 1–3 woorden per regel, woorden ≤ 14 tekens, geen emoji. Te brede regels krimpen vanzelf.
- `s2`, `s4` (ondertitel-pills) en `tag` (tagline in de eindscène): ≤ 44 tekens, geen emoji.
- `groups`: precies 6 mappen met 6,6,6,3,3,3 foto's uit `assets/p/` (zonder `.jpg`), mapnaam ≤ 10 tekens en passend bij de foto's (strandfoto's niet "Honden" noemen); `extra`: 13 foto's.
- De tijdlijn (tempo, camera, geluid) en de eindscène (logo, "Mapjesmaker", tagline, pill mapjesmaker.nl) zijn vast. **Pas `template.html`, de render- en audioscripts niet aan.**
- Geen echte personen/BN'ers, merken, personages, liedjes of lyrics. Muziek is eigen synth (geen bekende nummers); effecten zijn CC0 (SFX Kit by Wyzowl, zie `studio3d/sfx/LICENSE-SOUNDS`).

## 4. QA-lijst (dit zijn échte fouten uit eerdere ads; kijk er expliciet naar)
1. **Tekst:** woorden vloeien niet in elkaar, niets afgesneden, binnen de veilige zone (belangrijke tekst tussen y=150 en y=1500; de onderste ±380 px en de rechterrand bedekt TikTok), ook de langste regel.
2. **Spook-tekst/overlap:** oude tekst die nog half zichtbaar is terwijl nieuwe binnenkomt; pills over foto's heen alleen als ze leesbaar blijven.
3. **Mapnamen kloppen met de foto's** erin; hook en hoek passen bij elkaar.
4. **Eindscène:** logo, "Mapjesmaker", tagline en pill zijn leesbaar en blijven ≥ 2 s staan.
5. **Technisch:** in de preview/`render.log` geen `PAGE MSGS` of `HTTP 4xx`; frames compleet (558); geen zwarte of lege frames.
6. **Eerlijkheid:** geen claims die niet op de site staan.
7. **Geluid:** je kunt niet luisteren; vertrouw op het script (het meet piek en loudness). Beweer nooit dat je het hebt beluisterd.

## 5. Afleveren
- `SendUserFile` (status `proactive`, `display: render`): alleen de mp4 **met** muziek.
- `SendUserMessage` (Nederlands) met: 1 regel concept (hoek + hook + palet), 1 regel muziek (welke variant: A akoestisch / B cinematisch / D akoestisch+cinematisch), de **TikTok-beschrijving** (1–3 zinnen + 6–9 hashtags waaronder #mapjesmaker; geen klikbare link: "link in bio"), een voorgestelde post-tijd (bijv. 18:00–21:00) en een korte slotzin dat posten handmatig gaat. Geen verslag over de werkwijze.
- Mislukt iets (render, push): lever wat er is en zeg in één zin wat ontbrak.

## 6. Ledger
Voeg een regel toe aan `ledger/ledger.md`: `datum+slot | 3D-sjabloon (palet, muziek) | hoek | wildcard nee | hook | 18,6 s`. Commit **alleen** `work/<datum>-<slot>/config.json`, `config.json.plan.json` en de ledger (nooit mp4, frames, wav, audio, ad.html, contact.jpg) en push naar branch `ad-studio` (commitbericht `ad <datum>-<slot>: <hook>`); push lukt alleen na `mcp__claude-code-remote__add_repo` met `access: "push"` voor dit repo. Werk **nooit** op `main`, deploy niets, raak de app-code niet aan. Mislukt het pushen: sla het over (het dagplan is stateless en blijft uniek).

## 7. Handige feiten
- Tijd: renderen 10–25 min (proefrun: 15 min). De mp4 is ±38 MB; dat is normaal (crf 18) op 2 cores zonder GPU (SwiftShader). Totaal per ad ±15–35 min.
- Mappen: `studio3d/` (template, scripts, vendored three.js, geluiden), `assets/p/` (foto's), `assets/logo/`, `assets/fonts/`, `work/<dag>/` (per ad).
- Deelscripts (alleen om iets te herstellen): `studio3d/render3d.py preview|events|frames`, `studio3d/make_page.py`, `studio3d/daily.py`, `studio3d/audio/`.
