# studio3d
3D-advertentiepijplijn voor Mapjesmaker (1080x1920, 30 fps, 18,6 s).

| Onderdeel | Wat |
|---|---|
| `template.html` | three.js-pagina met deterministische `render(t)`; leest `window.CFG` (palet, teksten, mappen, foto's) |
| `daily.py` | dagplan uit datum + slot -> `config.json` |
| `make_page.py` | valideert de config en bouwt `ad.html` |
| `render3d.py` | headless Chrome (SwiftShader), frames, tijdmeting met automatische keuze van bewegingsonscherpte |
| `audio/` | `sfx_music5.py` bouwt het effectenspoor (op echte CC0-samples), `audio6.py` de muziek (A, B, D) en de mix |
| `sfx/` | uitgekozen geluiden uit SFX Kit by Wyzowl (CC0, zie `LICENSE-SOUNDS`) |
| `vendor/three/` | three.js r170 (MIT) met de gebruikte add-ons, zodat er niets van internet geladen hoeft te worden |

Gebruik: `studio3d/make_ad.sh prepare <datum> <slot>` -> `render <datum>-<slot>` -> `finish <datum>-<slot>`.
Muziek en effecten volgen `events.json` (uit de pagina) en blijven dus gelijk lopen met de beelden.
