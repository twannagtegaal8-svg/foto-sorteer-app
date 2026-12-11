#!/usr/bin/env bash
# Mapjesmaker Studio - installatie op een Ubuntu Server VPS (22.04 of 24.04), bijvoorbeeld een Theory7 Rebel V4.
#
# Gebruik (als root, in een checkout van de repository):
#   sudo bash studio/deploy/install.sh --domain studio.mapjesmaker.nl --email jij@voorbeeld.nl
#
# Het script is herhaalbaar: opnieuw draaien werkt de code en de instellingen bij en laat de data, het admin-account,
# de TOTP-sleutel en je studio.env ongemoeid. Het wijzigt GEEN DNS en maakt geen accounts bij externe diensten aan.
#
# Opties:
#   --domain NAAM        hostnaam van de studio (standaard studio.mapjesmaker.nl)
#   --email ADRES        e-mailadres voor Let's Encrypt-meldingen (optioneel)
#   --update             alleen code, units en Caddyfile bijwerken (geen pakketten, firewall of swap)
#   --skip-packages      geen apt-installaties (Node, ffmpeg, Caddy, ...)
#   --no-firewall        ufw niet instellen
#   --no-swap            geen swapbestand aanmaken
#   --keep-caddyfile     bestaande Caddyfile niet overschrijven
#   --skip-services      units wel installeren maar niets starten (voor tests)
#   --ssh-port N         SSH-poort voor de firewall (standaard: uit sshd gelezen, anders 22)
set -euo pipefail

DOMAIN="studio.mapjesmaker.nl"; ACME_EMAIL=""; UPDATE=0; SKIP_PACKAGES=0; NO_FIREWALL=0; NO_SWAP=0; KEEP_CADDYFILE=0; SKIP_SERVICES=0; SSH_PORT=""

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:?--domain heeft een waarde nodig}"; shift 2 ;;
    --email) ACME_EMAIL="${2:?--email heeft een waarde nodig}"; shift 2 ;;
    --ssh-port) SSH_PORT="${2:?--ssh-port heeft een waarde nodig}"; shift 2 ;;
    --update) UPDATE=1; SKIP_PACKAGES=1; NO_FIREWALL=1; NO_SWAP=1; shift ;;
    --skip-packages) SKIP_PACKAGES=1; shift ;;
    --no-firewall) NO_FIREWALL=1; shift ;;
    --no-swap) NO_SWAP=1; shift ;;
    --keep-caddyfile) KEEP_CADDYFILE=1; shift ;;
    --skip-services) SKIP_SERVICES=1; shift ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) echo "Onbekende optie: $1 (zie --help)" >&2; exit 2 ;;
  esac
done

# Locaties. Allemaal te overschrijven via de omgeving (handig om het script te testen zonder het systeem aan te raken).
STUDIO_USER="${STUDIO_USER:-studio}"
INSTALL_DIR="${INSTALL_DIR:-/opt/mapjesmaker-studio}"
DATA_DIR="${DATA_DIR:-/var/lib/mapjesmaker-studio}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/mapjesmaker-studio}"
ETC_DIR="${ETC_DIR:-/etc/mapjesmaker-studio}"
SYSTEMD_DIR="${SYSTEMD_DIR:-/etc/systemd/system}"
CADDYFILE="${CADDYFILE:-/etc/caddy/Caddyfile}"
BIN_DIR="${BIN_DIR:-/usr/local/bin}"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_STUDIO="$(cd "$HERE/.." && pwd)"
SOURCE_REPO="$(cd "$SOURCE_STUDIO/.." && pwd)"

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    ok: %s\n' "$*"; }
warn() { printf '    LET OP: %s\n' "$*" >&2; }
die()  { printf '\nFOUT: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Draai dit script als root (sudo bash $0)."
[ -f "$SOURCE_STUDIO/src/server.ts" ] || die "Dit script moet in studio/deploy/ van de repository staan (src/server.ts niet gevonden)."
[[ "$DOMAIN" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ ]] || die "Ongeldige domeinnaam: $DOMAIN"
if [ -n "$ACME_EMAIL" ]; then [[ "$ACME_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "Ongeldig e-mailadres: $ACME_EMAIL"; fi

# ---------------------------------------------------------------------------------------------------------------------
say "Controle van de VPS"
if [ "$SKIP_PACKAGES" -eq 0 ]; then
  [ -r /etc/os-release ] || die "Onbekend besturingssysteem."
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}:${VERSION_ID:-}" in
    ubuntu:22.04|ubuntu:24.04) ok "Ubuntu ${VERSION_ID}" ;;
    ubuntu:*|debian:*) warn "Getest op Ubuntu 22.04/24.04; je hebt ${PRETTY_NAME:-onbekend}. Het kan werken, maar het is niet getest." ;;
    *) die "Dit script is voor Ubuntu/Debian (apt). Je hebt: ${PRETTY_NAME:-onbekend}." ;;
  esac
  command -v apt-get >/dev/null || die "apt-get ontbreekt."
fi
mem_mb=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo)
disk_mb=$(df -Pm / | awk 'NR==2 {print $4}')
ok "geheugen ${mem_mb} MB, vrije schijfruimte ${disk_mb} MB, CPU-kernen $(nproc)"
[ "$mem_mb" -ge 3500 ] || warn "Minder dan 4 GB RAM: zet STUDIO_FFMPEG_PARALLEL=1 en laat de swap aan; video's maken kan traag zijn."
[ "$disk_mb" -ge 10000 ] || warn "Minder dan 10 GB vrij: een video is al snel tientallen MB."

# ---------------------------------------------------------------------------------------------------------------------
node_ok() {
  command -v node >/dev/null || return 1
  local v major minor
  v="$(node -p 'process.versions.node')"; major="${v%%.*}"; minor="${v#*.}"; minor="${minor%%.*}"
  { [ "$major" -gt 22 ] || { [ "$major" -eq 22 ] && [ "$minor" -ge 18 ]; }; }
}

if [ "$SKIP_PACKAGES" -eq 0 ]; then
  say "Pakketten installeren (apt)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y --no-install-recommends ca-certificates curl gnupg openssl ffmpeg ufw fail2ban unattended-upgrades \
    debian-keyring debian-archive-keyring apt-transport-https
  ok "basispakketten en ffmpeg"

  if node_ok; then ok "Node.js $(node -v) is al aanwezig"; else
    say "Node.js 22 installeren (NodeSource-repository, met ondertekende sleutel)"
    install -d -m 0755 /etc/apt/keyrings
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
    chmod 0644 /etc/apt/keyrings/nodesource.gpg
    cat > /etc/apt/sources.list.d/nodesource.sources <<'EOS'
Types: deb
URIs: https://deb.nodesource.com/node_22.x/
Suites: nodistro
Components: main
Signed-By: /etc/apt/keyrings/nodesource.gpg
EOS
    apt-get update -y
    apt-get install -y nodejs
    node_ok || die "Node.js $(node -v 2>/dev/null || echo 'ontbreekt') is te oud; de studio vraagt 22.18 of nieuwer."
    ok "Node.js $(node -v)"
  fi

  if command -v caddy >/dev/null; then ok "Caddy is al aanwezig ($(caddy version | cut -d' ' -f1))"; else
    say "Caddy installeren (officiële Caddy-repository)"
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -y
    apt-get install -y caddy
    ok "Caddy geïnstalleerd"
  fi
else
  node_ok || warn "Node.js 22.18+ ontbreekt of is te oud (je koos --skip-packages/--update)."
fi

NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || die "node niet gevonden."
FFMPEG_BIN="$(command -v ffmpeg || true)"
if [ -n "$FFMPEG_BIN" ]; then
  say "ffmpeg controleren"
  filters="$("$FFMPEG_BIN" -hide_banner -filters 2>/dev/null || true)"; encoders="$("$FFMPEG_BIN" -hide_banner -encoders 2>/dev/null || true)"
  missing=""
  for f in drawtext gradients loudnorm signalstats overlay; do grep -qw "$f" <<<"$filters" || missing="$missing filter:$f"; done
  for e in libx264 aac; do grep -qw "$e" <<<"$encoders" || missing="$missing encoder:$e"; done
  [ -z "$missing" ] && ok "ffmpeg heeft alles wat de studio gebruikt" || die "ffmpeg mist:$missing (installeer het pakket 'ffmpeg' van Ubuntu)."
else
  warn "ffmpeg niet gevonden; video's maken werkt pas na: apt-get install ffmpeg"
fi

# ---------------------------------------------------------------------------------------------------------------------
say "Gebruiker en mappen"
if ! id -u "$STUDIO_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin "$STUDIO_USER"
  ok "systeemgebruiker $STUDIO_USER aangemaakt (kan niet inloggen)"
else ok "gebruiker $STUDIO_USER bestaat al"; fi
install -d -m 0755 "$INSTALL_DIR"
install -d -m 0750 -o "$STUDIO_USER" -g "$STUDIO_USER" "$DATA_DIR" "$DATA_DIR/videos"
install -d -m 0700 -o "$STUDIO_USER" -g "$STUDIO_USER" "$BACKUP_DIR"
install -d -m 0750 -o root -g "$STUDIO_USER" "$ETC_DIR"
ok "code: $INSTALL_DIR | data: $DATA_DIR | back-ups: $BACKUP_DIR | instellingen: $ETC_DIR"

say "Code installeren"
# Alleen wat de studio nodig heeft (geen tests, geen Windows-scripts, geen node_modules). De code is eigendom van root:
# de service kan zijn eigen programma niet aanpassen.
for part in src ui assets deploy; do rm -rf "${INSTALL_DIR:?}/$part"; cp -a "$SOURCE_STUDIO/$part" "$INSTALL_DIR/$part"; done
cp -a "$SOURCE_STUDIO/package.json" "$SOURCE_STUDIO/tsconfig.json" "$INSTALL_DIR/"
chown -R root:root "$INSTALL_DIR"
chmod -R go-w "$INSTALL_DIR"
ok "studio gekopieerd naar $INSTALL_DIR"

say "Instellingen"
if [ -f "$ETC_DIR/studio.env" ]; then
  ok "$ETC_DIR/studio.env bestaat al en blijft zoals het is"
else
  sed -e "s|@DOMAIN@|$DOMAIN|g" -e "s|@DATA_DIR@|$DATA_DIR|g" -e "s|@BACKUP_DIR@|$BACKUP_DIR|g" -e "s|@ETC_DIR@|$ETC_DIR|g" -e "s|@USER@|$STUDIO_USER|g" \
    "$SOURCE_STUDIO/deploy/studio.env.template" > "$ETC_DIR/studio.env"
  chown root:"$STUDIO_USER" "$ETC_DIR/studio.env"; chmod 0640 "$ETC_DIR/studio.env"
  ok "$ETC_DIR/studio.env aangemaakt"
fi
cat > "$ETC_DIR/paths.conf" <<EOF
# Door install.sh geschreven; gebruikt door studioctl.
STUDIO_USER="$STUDIO_USER"
INSTALL_DIR="$INSTALL_DIR"
DATA_DIR="$DATA_DIR"
BACKUP_DIR="$BACKUP_DIR"
ETC_DIR="$ETC_DIR"
NODE_BIN="$NODE_BIN"
DOMAIN="$DOMAIN"
SOURCE_REPO="$SOURCE_REPO"
EOF
chmod 0644 "$ETC_DIR/paths.conf"
install -m 0755 "$SOURCE_STUDIO/deploy/studioctl" "$BIN_DIR/studioctl"
ok "hulpprogramma: $BIN_DIR/studioctl"

# ---------------------------------------------------------------------------------------------------------------------
say "systemd-units"
for unit in mapjesmaker-studio-server.service mapjesmaker-studio-worker.service mapjesmaker-studio-backup.service mapjesmaker-studio-backup.timer; do
  sed -e "s|@USER@|$STUDIO_USER|g" -e "s|@INSTALL_DIR@|$INSTALL_DIR|g" -e "s|@DATA_DIR@|$DATA_DIR|g" -e "s|@BACKUP_DIR@|$BACKUP_DIR|g" \
      -e "s|@ETC_DIR@|$ETC_DIR|g" -e "s|@NODE@|$NODE_BIN|g" "$SOURCE_STUDIO/deploy/systemd/$unit" > "$SYSTEMD_DIR/$unit"
  chmod 0644 "$SYSTEMD_DIR/$unit"
done
ok "units geschreven naar $SYSTEMD_DIR"

# ---------------------------------------------------------------------------------------------------------------------
say "Database klaarzetten"
# Dit maakt data/studio.db (schema + de 12 agents) en data/secret.key aan voordat de services starten.
(cd "$INSTALL_DIR" && runuser -u "$STUDIO_USER" -- "$NODE_BIN" --no-warnings --env-file="$ETC_DIR/studio.env" src/cli.ts db:init)

# ---------------------------------------------------------------------------------------------------------------------
say "Caddy (HTTPS)"
if [ "$KEEP_CADDYFILE" -eq 1 ] && [ -f "$CADDYFILE" ]; then ok "bestaande Caddyfile blijft staan (--keep-caddyfile)"
elif [ -d "$(dirname "$CADDYFILE")" ] || [ "$SKIP_PACKAGES" -eq 0 ]; then
  install -d -m 0755 "$(dirname "$CADDYFILE")"
  new_caddyfile="$(mktemp)"
  if [ -n "$ACME_EMAIL" ]; then email_line="email $ACME_EMAIL"; else email_line=""; fi
  sed -e "s|@DOMAIN@|$DOMAIN|g" -e "s|@ACME_EMAIL_LINE@|$email_line|" "$SOURCE_STUDIO/deploy/caddy/Caddyfile" > "$new_caddyfile"
  if [ -f "$CADDYFILE" ] && ! cmp -s "$CADDYFILE" "$new_caddyfile"; then
    if head -n1 "$CADDYFILE" | grep -q '^# Beheerd door mapjesmaker-studio'; then ok "Caddyfile van deze studio wordt bijgewerkt"
    else cp -a "$CADDYFILE" "$CADDYFILE.bak-$(date +%Y%m%d-%H%M%S)"; warn "er stond al een andere Caddyfile; een kopie staat naast het bestand (.bak-...)"; fi
  fi
  install -m 0644 "$new_caddyfile" "$CADDYFILE"; rm -f "$new_caddyfile"
  if command -v caddy >/dev/null; then
    caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1 && ok "Caddyfile is geldig" || die "Caddy keurt $CADDYFILE af. Draai: caddy validate --config $CADDYFILE --adapter caddyfile"
  fi
fi

# ---------------------------------------------------------------------------------------------------------------------
if [ "$NO_FIREWALL" -eq 0 ]; then
  say "Firewall (ufw): alleen SSH, 80 en 443"
  if [ -z "$SSH_PORT" ]; then SSH_PORT="$( (sshd -T 2>/dev/null || true) | awk '$1=="port"{print $2; exit}')"; SSH_PORT="${SSH_PORT:-22}"; fi
  [[ "$SSH_PORT" =~ ^[0-9]+$ ]] || die "Ongeldige SSH-poort: $SSH_PORT"
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw allow "$SSH_PORT/tcp" >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw --force enable >/dev/null
  ok "ufw aan; SSH-poort $SSH_PORT blijft open (controleer dat je nog kunt inloggen vóór je de sessie sluit)"
fi

if [ "$NO_SWAP" -eq 0 ] && [ "$SKIP_PACKAGES" -eq 0 ]; then
  if [ -z "$(swapon --show --noheadings 2>/dev/null)" ] && [ "$mem_mb" -lt 6000 ]; then
    say "Swapbestand van 2 GB (vangnet bij een geheugenpiek)"
    if [ "$disk_mb" -gt 15000 ] && fallocate -l 2G /swapfile 2>/dev/null; then
      chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
      grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
      printf 'vm.swappiness=10\n' > /etc/sysctl.d/99-mapjesmaker-studio.conf; sysctl -q -p /etc/sysctl.d/99-mapjesmaker-studio.conf || true
      ok "swap aan"
    else warn "swap niet aangemaakt (te weinig schijfruimte of niet ondersteund op deze VPS)"; fi
  else ok "swap niet nodig of al aanwezig"; fi
fi

if [ "$SKIP_PACKAGES" -eq 0 ]; then
  say "Automatische beveiligingsupdates"
  cat > /etc/apt/apt.conf.d/52mapjesmaker-studio <<'EOS'
// Beveiligingsupdates automatisch; zo nodig één herstart 's nachts. De studio start vanzelf weer op en hervat zijn taken.
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOS
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
  ok "unattended-upgrades aan (herstart indien nodig om 04:30)"
fi

# ---------------------------------------------------------------------------------------------------------------------
if [ "$SKIP_SERVICES" -eq 1 ]; then
  say "Klaar (zonder services te starten: --skip-services)"
else
  say "Services starten"
  systemctl daemon-reload
  systemctl enable --now mapjesmaker-studio-server.service mapjesmaker-studio-worker.service mapjesmaker-studio-backup.timer
  if [ "$UPDATE" -eq 1 ]; then systemctl restart mapjesmaker-studio-server.service mapjesmaker-studio-worker.service; fi
  if command -v caddy >/dev/null; then systemctl enable caddy >/dev/null 2>&1 || true; systemctl reload-or-restart caddy; fi
  ok "server, worker, dagelijkse back-up en Caddy draaien"
fi

cat <<EOF

============================================================================================
Installatie klaar.

Volgende stappen:
  1. DNS (bij de beheerder van mapjesmaker.nl): voeg een A-record toe  ${DOMAIN%%.*}  ->  het IP-adres van deze VPS.
     Zet daarbij niets anders om. Caddy haalt het certificaat zelf op zodra de naam naar deze VPS wijst.
  2. Maak je beheerdersaccount:      sudo studioctl admin-create
  3. Zet 2-staps inloggen aan:       sudo studioctl totp-setup
  4. Controleer alles:               sudo studioctl doctor
  5. Open https://${DOMAIN}/admin en log in.
Dagelijks gebruik: studioctl status | logs | backup | restore | update   (zie studioctl help)
============================================================================================
EOF
