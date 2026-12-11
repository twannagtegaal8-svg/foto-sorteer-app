# Mapjesmaker Studio (beheeromgeving)

Een verborgen beheeromgeving op `/admin` waarmee één eigenaar content (video's voor TikTok) laat maken door een team van twaalf AI-agents, en alles zelf goedkeurt voordat er iets wordt gepubliceerd.

De foto-app (`src/`) is er niet mee veranderd. De studio staat los in `studio/`, heeft een eigen `package.json` en geen runtime-afhankelijkheden.

## Wat het is, en wat niet

Wel:

- Twaalf agents (Trend Researcher, Marketing Strategist, Content Planner, Scriptwriter, Creative Director, Video Producer, Audio Specialist, Video Editor, Caption Writer, Quality Controller, Publishing Manager, Analytics Agent) die via één orchestrator samenwerken. Elke agent heeft een rol, status, taakgeschiedenis en opgeslagen resultaten.
- Echte videoproductie op de server met ffmpeg: 1080×1920, 30 fps, scènes, ingebrande ondertitels, zelf gegenereerde rechtenvrije muziek, SRT-bestand en thumbnail.
- Een worker die doorwerkt als je browser dicht is (apart proces, wachtrij in SQLite, herstart na crash).
- Een goedkeuringsoverzicht met bekijken, goedkeuren, afwijzen, aanpassingen vragen en bulk goedkeuren.
- Een harde goedkeuringspoort: zonder jouw goedkeuring kan er niets worden ingepland of gepost (zie Beveiliging).

Niet (eerlijk):

- De inhoud komt van een gratis, regelgebaseerde "lokale provider": een bank met tien onderwerpen en vier formaten (tips, mythe, voor/na, vraag) die variatie en jouw feedback verwerkt. Dat is **geen taalmodel**. De teksten zijn bruikbaar maar beperkt van bereik. Een betaalde Claude-provider is aanwezig maar staat uit en is nog niet tegen de echte API getest.
- Er is geen voice-over. Muziek is zelf gesynthetiseerd of komt uit jouw eigen bibliotheek met licentie.
- De TikTok-koppeling is geschreven naar de documentatie van TikTok en getest tegen een nepserver, **niet tegen het echte TikTok**. Zie "TikTok".
- Trendbronnen: alleen RSS-adressen die jij zelf instelt, plus trefwoorden. Zonder instellingen gebruikt de studio de eigen onderwerpenbank en maakt hij geen verbinding naar buiten.

## Waar het draait

GitHub Pages kan geen server draaien en geen toegang afdwingen. `/admin` kan daar dus niet. De studio is een Node-server die je zelf host (een VPS, een thuisserver, of een kleine container), met een reverse proxy ervoor die `mapjesmaker.nl/admin` naar de studio stuurt en de rest naar GitHub Pages, of de studio op een eigen subdomein. In alle gevallen: https.

Vereist: Node 22.18 of nieuwer (nodig voor TypeScript zonder build-stap en `node:sqlite`) en ffmpeg met libx264 en drawtext.

## Installeren en starten

```sh
cd studio
npm ci
npm run admin:create        # vraagt om gebruikersnaam en wachtwoord (minimaal 12 tekens)
npm start                   # server én worker, herstart bij een crash
```

Er is geen registratie. Het beheerdersaccount maak je alleen met deze opdracht op de server. `npm run admin:reset` zet een nieuw wachtwoord en beëindigt alle sessies.

De server luistert standaard op `127.0.0.1:8787/admin`. Los te draaien: `npm run server` en `npm run worker`.

## Instellingen (omgevingsvariabelen)

| Variabele | Standaard | Betekenis |
| --- | --- | --- |
| `STUDIO_DATA_DIR` | `studio/data` | Database, video's en sleutel. Maak hier een back-up van. |
| `STUDIO_HOST`, `STUDIO_PORT` | `127.0.0.1`, `8787` | Waar de server luistert. |
| `STUDIO_PUBLIC_URL` | `http://host:port/admin` | De openbare url, bijvoorbeeld `https://mapjesmaker.nl/admin`. Nodig voor de TikTok-terugkeer-url. |
| `STUDIO_COOKIE_SECURE` | aan, tenzij lokaal | Cookie alleen over https. Laat dit aan achter https. |
| `STUDIO_TRUST_PROXY` | uit | Zet aan achter je reverse proxy, zodat het IP-adres voor de inlogbegrenzing klopt. |
| `STUDIO_ALLOWED_ORIGINS` | leeg | Extra toegestane origins voor schrijvende verzoeken. |
| `STUDIO_SECRET` | automatisch (`data/secret.key`) | Sleutel waarmee opgeslagen koppelingen (TikTok-tokens) versleuteld worden. |
| `STUDIO_WORKER_CONCURRENCY` | `2` | Aantal gelijktijdige taken. |
| `STUDIO_ALLOW_PAID_PROVIDERS` | uit | Moet `1` zijn voordat een betaalde provider mag draaien. |
| `ANTHROPIC_API_KEY` | leeg | Alleen gebruikt als betaalde providers aan staan én jij de provider in Instellingen op Claude zet. Kost geld. |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | leeg | Van jouw TikTok-ontwikkelaarsapp. |
| `FFMPEG_PATH`, `FFPROBE_PATH`, `FONT_PATH` | `ffmpeg`, `ffprobe`, automatisch | Alleen als de standaard niet werkt. |

Voorbeeld voor nginx (alleen `/admin` naar de studio, ook voor de live-stream):

```nginx
location /admin/ {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_buffering off;          # nodig voor de live activiteit (SSE)
    proxy_read_timeout 1h;
}
```

## Beveiliging

- Eén beheerder; wachtwoord met scrypt; sessies met een willekeurig token waarvan alleen de hash is opgeslagen (12 uur inactief, 7 dagen absoluut); cookie `HttpOnly`, `SameSite=Strict`, `Secure` achter https.
- Alle controles gebeuren op de server. Zonder sessie geven `/admin/ui/*`, `/admin/design/*` en alle API's een 404 (niet 401), dus bezoekers zien niets. Alleen de inlogpagina is openbaar.
- Schrijvende verzoeken vereisen een CSRF-header en een controle op de Origin. Inloggen is begrensd (5 mislukte pogingen per 15 minuten per IP, 40 per uur totaal).
- Strikte headers (CSP zonder inline scripts, `noindex`, `no-store`, geen framing).
- Goedkeuringspoort in de database zelf, via triggers: een publicatie kan alleen bestaan voor een goedgekeurde video met een goedkeuringsregel met dezelfde sha256 als het bestand; goedkeuringsregels zijn onveranderlijk. Daarbovenop controleert de publisher vlak voor het posten opnieuw de hash van het bestand. Elke trigger is in de tests apart weggehaald om te bewijzen dat de tests dan falen.
- De enige route zonder sessie is de TikTok-terugkeer-url; die is alleen geldig met een eenmalige `state` die jij zelf hebt aangemaakt toen je op "Account koppelen" drukte.

## TikTok

1. Maak een app op developers.tiktok.com met het product Content Posting API en zet de terugkeer-url op `<STUDIO_PUBLIC_URL>/api/tiktok/callback`.
2. Zet `TIKTOK_CLIENT_KEY` en `TIKTOK_CLIENT_SECRET` op de server en start opnieuw.
3. Planning, "Account koppelen".

Belangrijk om te weten:

- Zolang TikTok je app niet heeft goedgekeurd (audit), mag een app alleen **privé** plaatsen (zichtbaarheid "Alleen ik"), en er geldt een beperking op het aantal accounts. Daarom zijn de standaardinstellingen: manier "Concept in mijn TikTok-inbox" en zichtbaarheid "Alleen ik".
- Er worden geen betaalde advertenties gebruikt, alleen organische posts. Muziek in de video is zelf gemaakt of heeft een licentie in je bibliotheek; er worden geen TikTok-geluiden of andermans muziek gebruikt.
- Wat niet is geverifieerd: de exacte veldnamen van het tokenverzoek en de statuswaarden zijn uit de documentatie en uit geheugen, niet tegen live TikTok getest. Test de eerste keer bewust met een privé-post.

## Eigen muziekbibliotheek

Zet bestanden in `STUDIO_DATA_DIR/audio-library/`. Een nummer wordt alleen gebruikt als er naast het audiobestand een `.json` met een schriftelijke licentie staat:

```json
{ "file": "rustig-1.mp3", "title": "Rustige pianoloop", "license": "CC0, bron: voorbeeld.nl/track/123", "source": "voorbeeld.nl", "mood": "rustig", "bpm": 84 }
```

`mood` is `rustig`, `energiek` of `speels` (weglaten = past overal). Zonder geldige licentie wordt het nummer genegeerd, en de kwaliteitscontrole noteert welke muziek is gebruikt.

## Autopilot

Staat standaard **uit** (Instellingen). Aan: de studio maakt zelf video's tot het opgegeven aantal per dag en pauzeert zodra er te veel op jouw beoordeling wachten. Ook dan wordt niets gepubliceerd zonder jouw goedkeuring.

## Ontwikkelen en testen

```sh
cd studio
npm run typecheck
npm test        # ongeveer twee minuten: een deel draait echte ffmpeg-producties
```

De tests gebruiken node:test, een tijdelijke database en een lokale nepserver voor TikTok. CI draait dit in `.github/workflows/studio.yml`, los van de bestaande controle van de foto-app.

## Uitbreiden

- Nieuw platform: schrijf een adapter naast `src/tiktok.ts` en roep die aan in `src/publisher.ts`. De goedkeuringspoort geldt automatisch.
- Nieuwe agent of fase: voeg toe aan `AGENTS` in `src/db.ts`, een functie in `src/agents.ts` en een stap in `PIPELINE`.
- Betere inhoud: implementeer de `Provider`-interface in `src/types.ts` (zie `providers/claude.ts`).
