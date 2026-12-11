# Mapjesmaker – ontwerpsysteem

Donkere antraciet basis, blauw als merkkleur, geel voor de ene hoofdactie per scherm. Lettertype: Instrument Sans (variabel).

## Opbouw (`src/styles/`)
CSS-lagen, in deze volgorde (vastgelegd in `order.css`; `main.ts` importeert ze in dezelfde volgorde):

| Laag | Bestand | Inhoud |
|---|---|---|
| tokens | `tokens.css` | kleuren, typeschaal, spacing (4 px-raster), radii, controlehoogtes, beweging, z-lagen |
| base | `base.css` | reset, koppen, links, focusring, selectie |
| components | `components.css` | knoppen, velden, segmented, kaarten, meldingen, stappen, fotogrid/tegels, uitklappers, dialogen |
| layout | `layout.css` | kopbalk, merk, tabs (desktop) / tabbalk onderaan (telefoon), pagina, footer |
| views | `views-start.css`, `views-app.css`, `views-more.css` | per scherm: start, laden, vragen, controleren, lightbox, opslaan, mensen, persoon, Toen en nu, duel, uitleg, contact |
| motion | `motion.css` | alle keyframes en entrees, `prefers-reduced-motion` |

Regel: kleuren, afstanden en radii komen uit tokens; een view voegt alleen layout toe. Latere lagen winnen altijd van eerdere, dus er zijn geen specificiteitsgevechten.

## Kleur
- Vlakken: `--bg #111316`, `--surface #171a1e`, `--raised #1e2227`, `--overlay #272c33`. Diepte komt van vlakstappen, niet van schaduwen.
- Tekst: `--text #edf0f4`, `--muted #a3acb9`, `--faint #7a8493`.
- Blauw (`--brand #5b92ff`, `--brand-solid #2f68ec` voor vlakken met witte tekst): navigatie, links, focus, selectie, voortgang.
- Geel (`--accent #ffc233`, inkt `#1b1608`): de enige hoofdactie per scherm, mappen, highlights.
- Status: `--ok`, `--danger`, plus zachte varianten voor meldingen.

## Maten
Radii xs 4 / s 8 / m 12 / l 20 / full. Controles 32 / 40 / 52 px; aanraakdoel op telefoon 48 px. Navigatie 60 px (52 op telefoon), tabbalk 64 px.

## Telefoon (≤ 700 px)
- Tabbalk onderaan met icoon + label (teller als gele stip); kopbalk alleen merk.
- Hoofdactie van Controleren is een vaste balk boven de tabbalk.
- Mappen als horizontale chips, fotogrid met 3 kolommen, dialogen als bottom sheet, invoervelden 16 px (geen iOS-zoom).
- De kopbalk is op telefoon niet doorzichtig/geblurd: een `backdrop-filter` zou de vaste tabbalk erin vastzetten.

## Toegankelijkheid
Zichtbare focusring (blauw) overal, contrast ≥ 4,5:1 voor llopende tekst, `prefers-reduced-motion` schakelt animaties uit, tabs/tegels/lightbox blijven met toetsenbord bedienbaar.
