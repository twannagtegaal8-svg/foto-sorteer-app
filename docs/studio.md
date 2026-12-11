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

GitHub Pages kan geen server draaien en geen toegang afdwingen. `/admin` kan daar dus niet. De studio is een Node-server die je zelf host, altijd achter https. Er zijn twee voorbereide opzetten, beide op het subdomein `studio.mapjesmaker.nl`:

- **VPS, 24/7 (aanbevolen):** Ubuntu Server met systemd en Caddy, bijvoorbeeld een Theory7 Rebel V4. Je eigen pc hoeft niet aan. Zie `studio/deploy/INSTALLATIE-THEORY7.md` en "Hosten op een VPS" hieronder.
- **Je eigen Windows-pc met een Cloudflare Tunnel:** gratis, maar alleen beschikbaar zolang je pc aan staat (zie "Hosten op je eigen pc").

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
| `STUDIO_PUBLIC_URL` | `http://host:port/admin` | De openbare url, bijvoorbeeld `https://studio.mapjesmaker.nl/admin`. Nodig voor de TikTok-terugkeer-url. Hieruit worden de toegestane hostnaam en origin afgeleid. |
| `STUDIO_COOKIE_SECURE` | aan bij een https-`STUDIO_PUBLIC_URL` of niet-lokale host | Cookie alleen over https. |
| `STUDIO_PROXY` | `none` | Welke reverse proxy ervoor staat: `none`, `caddy` (laatste `X-Forwarded-For`, zoals Caddy of nginx hem zet) of `cloudflare` (`CF-Connecting-IP`, dan `X-Forwarded-For`). Bepaalt het adres voor de inlogbegrenzing. Proxy-headers worden alleen geloofd als de verbinding zelf van `127.0.0.1`/`::1` komt. Een onbekende waarde laat de start mislukken. Het oude `STUDIO_TRUST_PROXY=1` betekent `cloudflare`. |
| `STUDIO_ALLOWED_HOSTS` | afgeleid van `STUDIO_PUBLIC_URL` + `localhost`, `127.0.0.1` | Hostnamen (zonder poort) waarop de server antwoordt; elke andere `Host` krijgt een 404 (tegen DNS-rebinding). |
| `STUDIO_ALLOWED_ORIGINS` | leeg | Extra toegestane origins voor schrijvende verzoeken (de origin van `STUDIO_PUBLIC_URL` is altijd toegestaan). |
| `STUDIO_BACKUP_DIR` | `data/backups` | Doelmap van `npm run backup`. Kies bij voorkeur een andere schijf. |
| `STUDIO_BACKUP_KEEP` | `14` | Aantal databasekopieën dat blijft staan. |
| `STUDIO_FFMPEG_PARALLEL` | `1` | Hoeveel ffmpeg-processen tegelijk (elk piekt rond 430 MB). |
| `STUDIO_FFMPEG_THREADS`, `STUDIO_FFMPEG_NICE` | `2`, `10` | Threads per ffmpeg en prioriteit (0 normaal, 19 laagst). |
| `STUDIO_MIN_FREE_DISK_MB`, `STUDIO_MIN_FREE_MEM_MB` | `2048`, `350` | Een render start niet bij minder schijfruimte; hij wacht (tot 2 minuten) bij minder beschikbaar geheugen. |
| `STUDIO_DESIGN_DIR` | `studio/ui/design` | Eigen kopie van de ontwerpvariabelen en het lettertype van de beheeromgeving. |
| `STUDIO_SECRET` | automatisch (`data/secret.key`) | Sleutel waarmee opgeslagen koppelingen (TikTok-tokens) versleuteld worden. |
| `STUDIO_WORKER_CONCURRENCY` | `2` | Aantal gelijktijdige taken. |
| `STUDIO_ALLOW_PAID_PROVIDERS` | uit | Moet `1` zijn voordat een betaalde provider mag draaien. |
| `ANTHROPIC_API_KEY` | leeg | Alleen gebruikt als betaalde providers aan staan én jij de provider in Instellingen op Claude zet. Kost geld. |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | leeg | Van jouw TikTok-ontwikkelaarsapp. |
| `FFMPEG_PATH`, `FFPROBE_PATH`, `FONT_PATH` | `ffmpeg`, `ffprobe`, meegeleverd lettertype | Alleen als de standaard niet werkt. Het videolettertype (Instrument Sans Bold, SIL Open Font License) zit in `studio/assets/fonts`; er hoeven geen lettertypen op de server te staan. |

Instellingen kun je ook in `studio/studio.env` zetten (kopieer `studio.env.example`; het bestand staat in `.gitignore` en `npm start` leest het automatisch).

Voorbeeld voor nginx op een eigen **subdomein** (alleen `/admin` naar de studio, ook voor de live-stream; zet dan `STUDIO_PROXY=caddy`, de naam geldt voor elke proxy die `X-Forwarded-For` zelf op het echte adres zet):

```nginx
location /admin/ {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;   # overschrijft wat de bezoeker meestuurt
    proxy_buffering off;          # nodig voor de live activiteit (SSE)
    proxy_read_timeout 1h;
}
```

Zet de studio **niet** onder `mapjesmaker.nl/admin` naast de foto-app: de service worker van de foto-app (`public/sw.js`) bewaart alle GET-verzoeken van dezelfde origin in zijn cache, en de cookies zouden gedeeld worden. Een eigen subdomein voorkomt dat.

## Beveiliging

- Eén beheerder; wachtwoord met scrypt; optioneel 2-staps inloggen met een authenticator-app (`npm run totp:setup`, uit te zetten met `npm run totp:off`; een code werkt maar één keer, wordt pas verbruikt nadat het wachtwoord klopt, en een mislukte inlogpoging telt mee voor de begrenzing); sessies met een willekeurig token waarvan alleen de hash is opgeslagen (12 uur inactief, 7 dagen absoluut); cookie `HttpOnly`, `SameSite=Strict`, `Secure` achter https.
- Alle controles gebeuren op de server. Zonder sessie geven `/admin/ui/*`, `/admin/design/*` en alle API's een 404 (niet 401), dus bezoekers zien niets. Alleen de inlogpagina is openbaar.
- Schrijvende verzoeken vereisen een CSRF-header en een controle op de Origin. Inloggen is begrensd (5 mislukte pogingen per 15 minuten per bezoeker, 40 per uur totaal). Welk adres als "de bezoeker" telt, bepaalt `STUDIO_PROXY`: staat er een proxy voor, dan moet dat op `caddy` of `cloudflare` staan, anders ziet de studio iedereen als `127.0.0.1` en kan één aanvaller de eigenaar buitensluiten. De studio waarschuwt daarvoor bij het starten.
- De server luistert alleen op `127.0.0.1` en antwoordt alleen op de eigen hostnaam (`STUDIO_ALLOWED_HOSTS`); de cookie heeft geen `Domain` en is dus alleen voor het studio-subdomein, nooit voor `mapjesmaker.nl`.
- Strikte headers (CSP zonder inline scripts, `noindex`, `no-store`, geen framing).
- Goedkeuringspoort in de database zelf, via triggers: een publicatie kan alleen bestaan voor een goedgekeurde video met een goedkeuringsregel met dezelfde sha256 als het bestand; goedkeuringsregels zijn onveranderlijk. Daarbovenop controleert de publisher vlak voor het posten opnieuw de hash van het bestand. Elke trigger is in de tests apart weggehaald om te bewijzen dat de tests dan falen.
- De enige route zonder sessie is de TikTok-terugkeer-url; die is alleen geldig met een eenmalige `state` die jij zelf hebt aangemaakt toen je op "Account koppelen" drukte.

## Hosten op een VPS (24/7)

De map `studio/deploy/` bevat alles voor een Ubuntu Server VPS (bijvoorbeeld een Theory7 Rebel V4: 4 vCPU, 4 GB RAM, 100 GB SSD):

| Bestand | Doel |
| --- | --- |
| `INSTALLATIE-THEORY7.md` | De stap-voor-stap handleiding, inclusief wat nog niet getest is |
| `install.sh` | Herhaalbare installatie: Node 22, ffmpeg, Caddy, gebruiker, mappen, instellingen, database, units, firewall, swap, updates |
| `studioctl` | Beheer: `status`, `doctor`, `logs`, `backup`, `export`, `restore`, `update`, `admin-create`, `totp-setup`, ... |
| `systemd/` | Aparte services voor server en worker, back-up en dagelijkse timer |
| `caddy/Caddyfile` | HTTPS op `studio.mapjesmaker.nl`, alleen `/admin`, door naar `127.0.0.1:8787` |
| `studio.env.template` | Instellingen (`STUDIO_PROXY=caddy`, geheugen- en schijfgrenzen) |

Ontwerpkeuzes:

- Server en worker zijn losse services die vanzelf herstarten en na een herstart van de VPS hun werk hervatten (zie "Gemiste publicaties" bij het hosten op je eigen pc hieronder; het gedrag is hetzelfde).
- Op 4 GB RAM: één ffmpeg tegelijk, met lage prioriteit, een geheugengrens voor de worker en een schijfcontrole vóór elke render. Gemeten (testmachine, echte pijplijn, twee producties tegelijk): piek ca. 720 MB voor alles samen, waarvan ffmpeg ca. 430 MB.
- De code staat als root-eigendom in `/opt`, de gegevens in `/var/lib`; de service draait als gebruiker zonder login en mag alleen in zijn datamap schrijven.
- Back-ups: dagelijks om 03:30 met controle, plus `studioctl export` om een kopie naar je eigen pc te halen.

## Hosten op je eigen pc (Cloudflare Tunnel; voorbereid, nog niet ingesteld)

Opzet: de studio draait op je eigen pc, alleen op `127.0.0.1`. Een Cloudflare Tunnel (`cloudflared`, gratis) maakt hem bereikbaar op `https://studio.mapjesmaker.nl`. De foto-app blijft op GitHub Pages en weet niets van de studio. Een eigen subdomein heeft eigen cookies en een eigen origin, en de service worker van de foto-app (`public/sw.js`) heeft er geen bereik. Daarom is `/admin` onder `mapjesmaker.nl` zelf bewust niet gekozen.

Wat nodig is voordat het werkt (niets hiervan is al gedaan, en niets is automatisch):

1. Een gratis Cloudflare-account en `mapjesmaker.nl` als domein daarin. Cloudflare moet de nameservers van het domein overnemen; dat doe je bij je registrar (zet eerst DNSSEC uit en neem alle bestaande records, ook die van GitHub Pages, exact over). Controleer bij het aanmaken dat er geen betaalmiddel wordt gevraagd.
2. `cloudflared` als Windows-service, met één publieke hostnaam `studio.mapjesmaker.nl` die naar `http://127.0.0.1:8787` wijst.
3. In `studio/studio.env` de instellingen uit `studio.env.example` (vooral `STUDIO_PUBLIC_URL` en `STUDIO_PROXY=cloudflare`).
4. `npm run admin:create`, daarna `npm run totp:setup`.
5. Pas daarna de TikTok-app aanmaken, met terugkeer-url `https://studio.mapjesmaker.nl/admin/api/tiktok/callback`. TikTok vraagt voor de Content Posting API ook een bevestiging van de URL (domein of URL-voorvoegsel).

Beperkingen die je moet kennen:

- **Pc uit of in slaapstand = studio uit.** De foto-app blijft gewoon werken. In de studio stopt dan alles: genereren, autopilot, geplande publicaties. Zet in Windows de slaapstand uit bij netstroom (`powercfg /change standby-timeout-ac 0`) en stel Windows Update in op actieve uren.
- **Gemiste publicaties worden niet te laat gepost.** Was een post meer dan 2 uur geleden gepland toen de studio weer opstartte, dan krijgt hij de status "Gemist" en blijft hij onder "Goedgekeurd, nog niet gepland" staan, zodat jij hem opnieuw inplant. Bleef een post hangen tijdens het posten (pc uit midden in een upload), dan wordt hij "Mislukt" en wordt hij nooit automatisch opnieuw geprobeerd: controleer eerst in TikTok of de video er al staat.
- Cloudflare beperkt op het gratis plan het streamen van video's en grote bestanden via een Tunnel. Eén persoon die zijn eigen previews bekijkt valt daar in de praktijk niet onder, maar houd previews klein en gebruik de tunnel niet voor iets anders.
- De activiteitenfeed (SSE) stuurt elke 15 seconden een levensteken, ruim binnen de time-out van Cloudflare. Video's worden met Range-verzoeken geleverd, dus scrubben werkt via de tunnel.
- TikTok: zolang de app niet is geauditeerd, zijn alle posts privé. Zie "TikTok".
- Je upload thuis bepaalt hoe snel previews laden. Video's staan alleen op je pc: maak back-ups.

### Windows

- Installeer Node 22.18+ en ffmpeg (ffmpeg moet in `PATH` staan, of zet `FFMPEG_PATH`/`FFPROBE_PATH`). Het lettertype zit in de studio zelf.
- Start met `windows\start-studio.cmd` (schrijft naar `data\studio.log`; het roept `node` rechtstreeks aan en niet via `npm`, zodat Ctrl+C het hoofdproces bereikt). Stoppen is netjes (lopende taken worden afgerond) ook op Windows, via een bericht tussen de processen in plaats van een signaal. Wordt het hoofdproces hard beëindigd, dan stoppen server en worker zichzelf.
- Automatisch starten bij inloggen: voer zelf `windows\install-autostart.ps1` uit in PowerShell; ongedaan maken met `uninstall-autostart.ps1`. Niets hiervan wordt door de studio zelf gedaan.
- Beperk de rechten op de map met `data` tot je eigen account; Windows kent geen `chmod 600` voor `secret.key`.
- Deze Windows-onderdelen zijn nog niet op een echte Windows-pc geprobeerd. De tests draaien op Linux.

### Back-up en herstel

Zie ook de back-up- en herstelsecties van `studio/deploy/INSTALLATIE-THEORY7.md`.

- `npm run backup` maakt een consistente kopie van de database (veilig terwijl de studio draait), controleert die kopie met de integriteitscontrole van SQLite, kopieert `secret.key` en nieuwe videobestanden naar `STUDIO_BACKUP_DIR` (standaard `data/backups`) en bewaart de laatste `STUDIO_BACKUP_KEEP` databasekopieën. Bestaande kopieën worden nooit overschreven. Alles is alleen voor de eigenaar leesbaar (`0700`/`0600`).
- `npm run restore -- --from <map> [--db <bestand>] [--yes] [--force]` zet de nieuwste (of de gekozen) kopie terug: database, de bijbehorende `secret.key` en ontbrekende video's. Er gebeurt niets voordat de kopie is gecontroleerd (integriteit, schemaversie). Draait de studio nog, dan weigert het herstel. De toestand van vlak ervoor blijft bewaard in `data/pre-restore-<tijd>/`.
- `npm run status` toont de toestand (`--json` voor machineleesbaar), `npm run cleanup` ruimt werkmappen van afgeronde producties ouder dan 14 dagen op, `npm run db:init` maakt de database aan of controleert hem.

Bewaar een kopie **buiten** de machine waarop de studio draait; een back-up op dezelfde schijf beschermt niet tegen het verlies van die schijf.

### Terugdraaien

Alle wijzigingen zitten in `studio/`, `docs/studio.md` en de bijbehorende branches/PR's. De foto-app, de workflows en `public/` zijn niet aangeraakt. Het schema kreeg één extra tabel (`admin_totp`); hij wordt alleen gebruikt als je `totp:setup` draait.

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
