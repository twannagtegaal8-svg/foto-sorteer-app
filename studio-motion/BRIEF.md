# Mapjesmaker motion-ad (nieuwe stijl, sinds 13-12-2026)

Lichte, strakke motion graphic van 7 s (9:16, 60 fps) in de logokleuren: losse foto's in 3D, scanbalk, mapjes, overzicht, logo.
Muziek en effecten worden door het script gemaakt (eigen synth). **Altijd met muziek.**

## Stappen
1. Datum: `TZ=Europe/Amsterdam date +%F`. Slot staat in je opdracht (0 ochtend, 1 avond).
2. `timeout 900 python3 studio-motion/make.py <datum> <slot> > /tmp/motion.log 2>&1 &` (±5 min); poll tot `klaar:` in de log staat.
3. Bekijk `work/motion-<datum>-<slot>/contact.jpg`: tekst leesbaar, geen lege frames, eindscène compleet.
4. Alleen als er iets mis is of voor een feestdag: pas `config.json` in die map aan (theme light|dark|blue, caps = 4 korte regels) en draai opnieuw.
   Pas template, audio en scripts niet aan. Alleen claims die op https://mapjesmaker.nl staan; geen emoji, merken of echte personen.
5. Lever de mp4 af. Ledgerregel in `ledger/ledger.md`: `datum+slot | motion 7 s (thema) | hook`.
   Commit alleen `config.json` en de ledger naar branch `ad-studio`. Nooit naar main, niets deployen.

Lukt dit twee keer niet: gebruik de oude 3D-route uit `BRIEF.md` in de hoofdmap en meld dat in één zin.
