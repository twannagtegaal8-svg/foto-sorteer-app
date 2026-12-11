# Mapjesmaker Studio installeren op een Theory7 VPS

Doel: de studio draait 24/7 op een eigen server en is bereikbaar op `https://studio.mapjesmaker.nl/admin`, zonder dat je eigen pc aan hoeft. De foto-app blijft op GitHub Pages en merkt hier niets van.

Niets in deze map bestelt, betaalt of wijzigt iets buiten de VPS. Je doet zelf: de VPS bestellen, het DNS-record toevoegen en (later, als je wilt) TikTok koppelen.

## Overzicht

```
bezoeker ──https──▶ Caddy (poort 443, certificaat van Let's Encrypt)
                      │  alleen /admin, rest is 404
                      ▼
                  studio-server  127.0.0.1:8787   (webserver, alleen lokaal bereikbaar)
                  studio-worker                    (agents, video's maken, geplande publicaties)
                      │
                      ▼  SQLite + video's in /var/lib/mapjesmaker-studio  (blijft bestaan bij herstart)
```

Server en worker zijn twee losse systemd-services. Ze starten vanzelf na een herstart van de VPS en na een crash. De worker pakt dan zijn taken weer op.

## Welke VPS

Minimaal: **4 vCPU, 4 GB RAM, 40 GB SSD, Ubuntu Server 24.04 LTS** (22.04 kan ook). De Theory7 **Rebel V4** (4 vCPU, 4 GB, 100 GB SSD, 500 GB verkeer) voldoet ruim:

| | Gemeten in de testomgeving | Beschikbaar op V4 |
| --- | --- | --- |
| Geheugen, server + worker + 1 ffmpeg samen (piek, 2 producties tegelijk) | ca. 720 MB | 4096 MB |
| Geheugen met `STUDIO_FFMPEG_PARALLEL=2` (piek) | ca. 1060 MB | 4096 MB |
| Eén ffmpeg (piek) | ca. 430 MB | |
| Eén video van 15 s | ca. 2 MB, werkmap ca. 9 MB | 100 GB |
| Verkeer: een video bekijken kost enkele MB | verwaarloosbaar | 500 GB per maand |

Die metingen zijn gedaan met de echte pijplijn op een testmachine met 2 kernen, niet op een Theory7-VPS. Op de V4 zijn de cijfers voor geheugen gelijk; de snelheid is bij 4 kernen hoger.

**Het systeem is zo ingericht dat videogeneratie de server niet kan laten vastlopen:** er draait standaard één ffmpeg tegelijk, met lage prioriteit (`nice 10`) en een eigen geheugengrens voor de worker (`MemoryMax=2G`). Bij geheugentekort wordt eerst de worker opgeofferd, nooit de webserver, Caddy of SSH (`OOMScoreAdjust`). Een render start niet bij minder dan 3 GB vrije schijfruimte en wacht (tot 2 minuten) bij minder dan 350 MB beschikbaar geheugen. Daarnaast maakt het installatiescript een swapbestand van 2 GB als vangnet.

### Vraag dit aan Theory7 vóór je bestelt

Dit staat niet (of niet duidelijk) in hun openbare voorwaarden, en ik heb het niet kunnen bevestigen:

1. De prijs per maand **inclusief btw** van een *unmanaged* Rebel V4 (op hun site: "unmanaged via support aanvragen"), en de **verlengprijs** na het eerste jaar.
2. Mag je er zelf Node.js 22, ffmpeg en eigen achtergrondprocessen (systemd) op draaien? (Bij unmanaged zou dat moeten, maar vraag het expliciet.)
3. Is er een **snapshot of volledige VM-back-up**, en wat kost dat? De back-ups in hun SLA lijken over webhosting te gaan; reken er voor deze VPS niet op. Dit script maakt daarom zelf dagelijkse back-ups en een manier om ze buiten de VPS te bewaren.
4. Kun je zelf een firewall instellen (ufw werkt op de VPS zelf) en is er een console (noVNC) voor als SSH niet meer werkt?
5. Opzegtermijn en looptijd (contract van een jaar, automatisch verlengd; voor speciaal bestelde VPS 2 maanden schriftelijk opzeggen, volgens hun voorwaarden).

## Stappen

### 1. VPS bestellen (door jou)

Kies Ubuntu Server 24.04 LTS (of 22.04). Noteer het IP-adres en hoe je de eerste keer inlogt (meestal `root` en een wachtwoord uit de bevestigingsmail).

### 2. Inloggen en beveiligen

Vanaf je pc (Windows 10/11 heeft `ssh` in PowerShell):

```sh
ssh root@<ip-van-de-vps>
apt update && apt full-upgrade -y
adduser twan                 # kies een sterk wachtwoord
usermod -aG sudo twan
```

Zet je SSH-sleutel klaar. Op je pc: `ssh-keygen -t ed25519` (als je nog geen sleutel hebt) en dan `ssh-copy-id twan@<ip>` (in PowerShell zonder `ssh-copy-id`: kopieer de inhoud van `~/.ssh/id_ed25519.pub` naar `/home/twan/.ssh/authorized_keys` op de VPS).

**Test in een tweede venster dat `ssh twan@<ip>` met je sleutel werkt**, en pas daarna:

```sh
sudo tee /etc/ssh/sshd_config.d/10-studio.conf >/dev/null <<'EOF'
PasswordAuthentication no
PermitRootLogin no
EOF
sudo sshd -t && sudo systemctl reload ssh
```

Sluit je huidige sessie pas als een nieuwe sessie nog steeds binnenkomt. (Zo kom je niet buiten.) `fail2ban` en automatische beveiligingsupdates zet het installatiescript voor je aan.

### 3. DNS: één record toevoegen (door jou)

Bij degene die de DNS van `mapjesmaker.nl` beheert: voeg een **A-record** toe, naam `studio`, waarde het IP van de VPS, TTL 300. Heeft de VPS ook een IPv6-adres dat je wilt gebruiken, voeg dan een AAAA-record toe. Wijzig niets anders: geen nameservers, geen bestaande records. De foto-app op `mapjesmaker.nl` (GitHub Pages) blijft ongemoeid.

Controle (kan een paar minuten duren): `nslookup studio.mapjesmaker.nl` moet het IP van de VPS geven. Caddy kan pas een certificaat halen als dit klopt. Doe dit dus vóór of kort na de installatie.

### 4. Code ophalen en installeren

Op de VPS, als `twan`:

```sh
sudo apt install -y git
git clone https://github.com/twannagtegaal8-svg/foto-sorteer-app.git
cd foto-sorteer-app
git checkout feat/studio-vps-theory7     # na het mergen van de PR: niet nodig (main)
sudo bash studio/deploy/install.sh --domain studio.mapjesmaker.nl --email jouw@emailadres.nl
```

Het script (herhaalbaar, wijzigt geen DNS, maakt geen accounts bij externe diensten):

1. controleert Ubuntu, geheugen en schijfruimte;
2. installeert ffmpeg, Node.js 22 (NodeSource-repository met ondertekende sleutel) en Caddy (officiële Caddy-repository), plus `ufw`, `fail2ban` en `unattended-upgrades`;
3. controleert of ffmpeg alle filters en encoders heeft die de studio gebruikt;
4. maakt de systeemgebruiker `studio` (kan niet inloggen) en de mappen aan;
5. kopieert de code naar `/opt/mapjesmaker-studio` (eigendom van root: de service kan zijn eigen code niet aanpassen);
6. schrijft `/etc/mapjesmaker-studio/studio.env` (bestaat die al, dan blijft hij staan);
7. installeert de services en de back-uptimer, maakt de database aan (`db:init`: schema, 12 agents, integriteitscontrole);
8. schrijft de Caddyfile en keurt hem goed met `caddy validate` voordat hij wordt geladen;
9. zet de firewall aan (alleen SSH, 80 en 443), maakt 2 GB swap en zet automatische beveiligingsupdates aan (indien nodig één herstart om 04:30);
10. start alles.

Je SSH-poort wordt uit `sshd` gelezen en blijft open. Draai `--no-firewall` als je dat liever zelf doet.

### 5. Beheerder en 2-staps inloggen

```sh
sudo studioctl admin-create      # gebruikersnaam en wachtwoord (minimaal 12 tekens)
sudo studioctl totp-setup        # toont een sleutel voor je authenticator-app; typ de code om te bevestigen
sudo studioctl doctor            # volledige controle
```

Bewaar de TOTP-sleutel (die de opdracht toont) ergens veilig buiten de VPS. Een studio op internet hoort 2-staps inloggen te hebben; `doctor` markeert het als fout als het uit staat.

### 6. Eerste keer gebruiken

Open `https://studio.mapjesmaker.nl/admin`, log in, start een testproductie en keur de video goed of af. **Koppel TikTok nog niet.** Zonder koppeling wordt er niets gepost, en elke goedgekeurde video die niet binnen 2 uur gepost kan worden krijgt de status "Gemist" met de uitleg dat TikTok niet gekoppeld was. Zie `docs/studio.md` voor TikTok.

## Dagelijks gebruik: `studioctl`

| Opdracht | Wat het doet |
| --- | --- |
| `studioctl status` | worker, wachtrij, schijf, geheugen, laatste back-up |
| `studioctl doctor` | volledige controle met `[ok]`/`[FOUT]` per punt |
| `studioctl logs [server\|worker\|caddy]` | logboek volgen |
| `studioctl restart` / `stop` / `start` | studio herstarten, stoppen, starten |
| `studioctl backup` | nu een back-up maken |
| `studioctl export` | back-up als één `.tar.gz` klaarzetten om naar je pc te kopiëren |
| `studioctl restore` | een back-up terugzetten (zie "Herstellen") |
| `studioctl update` | back-up, `git pull`, installeren, `doctor` |
| `studioctl admin-reset` | nieuw wachtwoord; beëindigt alle sessies |
| `studioctl totp-off` | 2-staps inloggen uitzetten (als je je app kwijt bent) |

Instellingen staan in `/etc/mapjesmaker-studio/studio.env`. Na een wijziging: `sudo studioctl restart`.

## Wat staat waar

| Pad | Inhoud | Opslag |
| --- | --- | --- |
| `/opt/mapjesmaker-studio` | programmacode | wordt bij elke update vervangen |
| `/etc/mapjesmaker-studio/studio.env` | instellingen | blijft; neem mee bij een verhuizing |
| `/var/lib/mapjesmaker-studio/studio.db` | alle gegevens: account, TOTP, agents, producties, planning, TikTok-koppeling (versleuteld) | **permanent**, in de back-up |
| `/var/lib/mapjesmaker-studio/secret.key` | sleutel voor TOTP en TikTok-tokens | **permanent**, in de back-up; zonder deze sleutel werkt 2-staps inloggen niet meer na een herstel |
| `/var/lib/mapjesmaker-studio/videos` | de goedgekeurde/te keuren video's, omslag en ondertitels | **permanent**, in de back-up |
| `/var/lib/mapjesmaker-studio/work` | tussenbestanden van producties | wordt na 14 dagen opgeruimd voor afgeronde producties |
| `/var/backups/mapjesmaker-studio` | databasekopieën (14 laatste), secret.key, video's | zie "Back-ups" |

## Back-ups

- Elke nacht om 03:30 (UTC-tijdstempel in de bestandsnamen; de timer draait op de tijd van de VPS) maakt een timer een databasekopie met integriteitscontrole, kopieert `secret.key` en alle nieuwe video's en ruimt werkmappen van afgeronde producties op. Draaide de VPS toen niet, dan volgt de back-up kort na het opstarten. De 14 laatste databasekopieën blijven staan.
- **Die map staat op dezelfde VPS.** Bij verlies van de VPS is hij ook weg. Haal hem dus regelmatig naar je eigen pc:

  ```sh
  # op de VPS
  sudo studioctl export                    # maakt ~/studio-backup-<datum>.tar.gz (alleen voor jou leesbaar)
  # op je pc (PowerShell of terminal)
  scp twan@<ip-van-de-vps>:studio-backup-*.tar.gz .
  ```

  Het archief bevat `secret.key` en de database. Bewaar het op een plek die alleen jij kunt openen (of versleuteld, bijvoorbeeld met `gpg -c`). Doe dit minstens wekelijks en altijd vóór een update of een verhuizing.
- Theory7 noemt eigen back-ups in zijn SLA, maar het is niet bevestigd dat die de volledige VPS dekken. Reken er niet op.

## Herstellen

**Dezelfde VPS, gegevens kapot of per ongeluk gewist:**

```sh
sudo studioctl restore                 # zet de nieuwste back-up terug (vraagt om "ja")
sudo studioctl restore --db studio-20261201-013000.db   # of een bepaalde kopie
```

De studio wordt even gestopt. De toestand van vlak vóór het herstel blijft bewaard in `/var/lib/mapjesmaker-studio/pre-restore-<tijd>/`, zodat een herstel zelf ook terug te draaien is. Een beschadigde of van een nieuwere versie afkomstige kopie wordt geweigerd voordat er iets verandert.

**Nieuwe VPS na een ramp:** installeer de studio (stap 1 t/m 4), zet je back-uparchief op de nieuwe VPS, pak het uit en herstel:

```sh
scp studio-backup-....tar.gz twan@<nieuw-ip>:
tar -xzf studio-backup-....tar.gz
sudo studioctl restore --from ~/mapjesmaker-studio --yes      # de map heet zoals de back-upmap in het archief
sudo studioctl doctor
```

Database en `secret.key` komen samen terug, dus je account, 2-staps inloggen, planning en TikTok-koppeling werken weer. Pas daarna het DNS-record naar het nieuwe IP.

## Updaten

```sh
sudo studioctl update
```

Dat maakt eerst een back-up, haalt de nieuwste code op, installeert hem, herstart de services en draait `doctor`. Mislukt de back-up of de `git pull`, dan wordt er niets gewijzigd.

## Na een herstart van de VPS

Er hoeft niets te gebeuren. Test het eenmalig: `sudo reboot`, wacht een minuut, `sudo studioctl doctor`. Wat de studio zelf doet na een herstart:

- Taken die bezig waren worden opnieuw ingepland en afgemaakt.
- Geplande publicaties die te laat zijn (meer dan 2 uur) worden niet alsnog gepost maar krijgen de status "Gemist", zodat jij ze opnieuw inplant.
- Een publicatie die tijdens het posten hing wordt "Mislukt" en nooit automatisch herhaald; controleer eerst in TikTok of de video er al staat.

## Als er iets mis is

| Symptoom | Oorzaak en oplossing |
| --- | --- |
| `https://studio…` niet bereikbaar, certificaatfout | DNS wijst nog niet naar de VPS, of poort 80/443 is dicht. `studioctl doctor`, `studioctl logs caddy`. |
| 502 van Caddy | De server draait niet: `studioctl logs server`. |
| "Te veel pogingen" bij het inloggen | 5 foute pogingen vanaf één adres: 15 minuten wachten. Anderen raakt dit niet. |
| TOTP-code wordt geweigerd | Controleer de tijd op je telefoon (automatisch instellen). Elke code werkt maar één keer. |
| Je bent de authenticator-app kwijt | Op de VPS: `sudo studioctl totp-off`, daarna weer `totp-setup`. |
| Worker niet actief | `studioctl logs worker`; `studioctl restart`. |
| "Te weinig schijfruimte" | `studioctl cleanup`; oude video's of back-ups verwijderen. |
| Productie duurt lang | Normaal 30 à 90 seconden per video; er draait één ffmpeg tegelijk. Op een VPS met meer kernen kan `STUDIO_FFMPEG_PARALLEL=2` in `studio.env`. |

## Beveiliging in het kort

- Alleen poort 80/443 (en SSH met sleutel) staan open. De studio zelf luistert alleen op `127.0.0.1`.
- De studio antwoordt alleen op de eigen hostnaam en alleen onder `/admin`; Caddy geeft de rest een 404.
- Inloggen: wachtwoord (scrypt) + TOTP, CSRF-controle, Origin-controle, begrensde pogingen **per bezoeker** (Caddy zet het echte adres in `X-Forwarded-For`; de studio gelooft die header alleen als de verbinding van de VPS zelf komt, dus niemand kan hem verzinnen door rechtstreeks verbinding te maken). Een geldige TOTP-code wordt pas verbruikt als het wachtwoord klopt.
- Goedkeuringspoort: niets wordt gepost zonder jouw goedkeuring van exact dat bestand (database-triggers plus controle vlak voor het posten).
- De service draait als gebruiker zonder login, mag alleen in zijn datamap schrijven en kan zijn eigen code niet wijzigen.

## Wat niet getest is

Eerlijk, zodat je het weet voordat je bestelt:

- **Niet op een echte Theory7-VPS of op een schone Ubuntu-installatie uitgevoerd.** Getest is: het installatiescript in een testomgeving met alle onderdelen behalve het installeren van pakketten, de firewall, swap en het echt starten van systemd-services; de systemd-units met `systemd-analyze verify`; de scripts met `shellcheck`; en de geïnstalleerde studio draaiend als aparte gebruiker zonder de rest van de repository.
- **Caddy en NodeSource waren vanuit de testomgeving niet bereikbaar.** De Caddyfile is dus nooit door `caddy validate` gehaald, en de installatiestappen voor Caddy en Node zijn gevolgd uit de officiële documentatie maar niet uitgevoerd. Het installatiescript valideert de Caddyfile zelf en stopt als Caddy hem afkeurt.
- Let's Encrypt (certificaat ophalen), DNS, de firewall en een herstart van een echte VPS zijn niet geprobeerd.
- TikTok is, net als eerder, alleen tegen een nepserver getest.

## Verwijderen

```sh
sudo systemctl disable --now mapjesmaker-studio-server mapjesmaker-studio-worker mapjesmaker-studio-backup.timer
sudo rm /etc/systemd/system/mapjesmaker-studio-* /usr/local/bin/studioctl
sudo systemctl daemon-reload
# gegevens (onomkeerbaar; maak eerst een export): /var/lib/mapjesmaker-studio, /var/backups/mapjesmaker-studio, /etc/mapjesmaker-studio, /opt/mapjesmaker-studio
```

Verwijder daarna het A-record `studio` bij je DNS-beheerder en zeg de VPS op volgens de voorwaarden van Theory7.
