#!/bin/bash
# Předělá nainstalovaný Debian nebo Ubuntu na systém, který po zapnutí ukáže jen dashboard.
#   sudo bash setup.sh ADRESA_PC     zapne dashboard
#   sudo bash setup.sh --undo        vrátí běžnou plochu
# Po každém zapnutí si tablet sám zkontroluje tenhle soubor na GitHubu a novou verzi spustí s --update.
set -euo pipefail

SOURCE=https://raw.githubusercontent.com/nacelnik028/Dashboard/main/dashboard-os/setup.sh

die() { echo "Chyba: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "spusť to přes sudo."
. /etc/os-release
case "${ID:-}" in
  debian) BROWSER=chromium ;;
  # Chromium je v Ubuntu jen jako snap, který pod vlastním účtem dashboardu nefunguje.
  ubuntu) BROWSER=google-chrome-stable ;;
  *) die "tohle je pro Debian a Ubuntu, tady běží ${PRETTY_NAME:-něco jiného}." ;;
esac

if [ "${1:-}" = --undo ]; then
  systemctl set-default graphical.target
  systemctl enable getty@tty1.service
  systemctl disable --now dashboard-update.service 2>/dev/null || true
  rm -f /etc/systemd/logind.conf.d/dashboard.conf /etc/default/grub.d/dashboard.cfg /etc/grub.d/11_dashboard
  update-grub
  echo "Hotovo. Po restartu naběhne běžná plocha."
  exit 0
fi

# Nastavení z minula (jas, velikost, adresa PC) zůstane.
[ -r /etc/dashboard.conf ] && . /etc/dashboard.conf
UPDATE=
if [ "${1:-}" = --update ]; then UPDATE=1; else PC="${1:-${PC:-}}"; fi
[[ "${PC:-}" =~ ^[A-Za-z0-9.-]+$ ]] || die "napiš adresu PC, třeba: sudo bash setup.sh 192.168.1.20"
if grep -qwE 'boot=(live|casper)' /proc/cmdline; then die "tohle je zkušební systém z USB. Skript patří až do nainstalovaného systému."; fi
if [ -z "$UPDATE" ]; then
if command -v curl >/dev/null; then probe=(curl -fsS -o /dev/null --max-time 5); else probe=(wget -q -O /dev/null -T 5 -t 1); fi
"${probe[@]}" "http://$PC:8420/icon.svg" || die "panel na $PC neodpovídá. Běží na PC start.cmd?"
fi

pkgs=(cage curl python3 brightnessctl os-prober libpam-systemd fonts-roboto-unhinted fonts-noto-color-emoji)
[ "$ID" = debian ] && pkgs+=(chromium network-manager)
# Při aktualizaci se balíčky řeší, jen když nějaký chybí.
if [ -z "$UPDATE" ] || ! dpkg -s "${pkgs[@]}" >/dev/null 2>&1; then
echo "== Instaluju potřebné balíčky"
export DEBIAN_FRONTEND=noninteractive
apt=(apt-get -o DPkg::Lock::Timeout=300)
"${apt[@]}" update
# Bez roury: s pipefail by grep -q ukončil apt-cache předčasně a nalezený balíček by vypadal jako chybějící.
has() { [[ "$(apt-cache policy "$1")" == *'Candidate: '[0-9]* ]]; }
export LC_ALL=C.UTF-8
if ! has cage && command -v add-apt-repository >/dev/null; then add-apt-repository -y universe; "${apt[@]}" update; fi
has cage || die "${PRETTY_NAME} nemá balíček cage. Potřebuješ Ubuntu 22.04 nebo novější."
"${apt[@]}" install -y --no-install-recommends "${pkgs[@]}"
if [ "$ID" = ubuntu ] && ! command -v google-chrome-stable >/dev/null; then
  tmp="$(mktemp -d)"
  chmod 755 "$tmp"
  curl -fL --proto '=https' -o "$tmp/chrome.deb" https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
  "${apt[@]}" install -y "$tmp/chrome.deb"
  rm -rf "$tmp"
fi
fi
command -v "$BROWSER" >/dev/null || die "prohlížeč se nenainstaloval."

if [ -z "$UPDATE" ]; then
echo "== Wi-Fi"
# Heslo uložené jen pro přihlášeného uživatele by bez přihlášení nefungovalo.
if command -v nmcli >/dev/null; then
while IFS=: read -r uuid type; do
  [ "$type" = 802-11-wireless ] || continue
  flags="$(nmcli -g 802-11-wireless-security.psk-flags connection show "$uuid" 2>/dev/null | cut -d' ' -f1 || true)"
  nmcli connection modify "$uuid" connection.permissions "" connection.autoconnect yes
  if [ -n "$flags" ] && [ "$flags" != 0 ]; then
    name="$(nmcli -g connection.id connection show "$uuid")"
    read -rsp "Heslo k Wi-Fi $name: " psk </dev/tty; echo
    nmcli connection modify "$uuid" 802-11-wireless-security.psk-flags 0 802-11-wireless-security.psk "$psk"
  fi
done < <(nmcli -t -f UUID,TYPE connection show --active)
fi
fi

echo "== Účet a nastavení"
id dashboard >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/dashboard --shell /usr/sbin/nologin dashboard
for g in video render input; do getent group "$g" >/dev/null && usermod -aG "$g" dashboard; done

cat > /etc/dashboard.conf <<CONF
# Adresa PC, na kterém běží panel
PC=$PC
# Zvětšení obrazu (1.5 sedí na 12" displej 1920x1280)
SCALE=${SCALE:-1.5}
# Jas v procentech, když PC běží a když je vypnuté
BRIGHTNESS=${BRIGHTNESS:-80}
BRIGHTNESS_IDLE=${BRIGHTNESS_IDLE:-4}
BROWSER=$BROWSER
CONF

install -d /usr/local/share/dashboard
# Stejné písmo jako panel. Když PC zrovna neběží, stačí Roboto.
font=/usr/local/share/dashboard/Geist.ttf
[ -s "$font" ] || { curl -fsS --max-time 10 -o "$font.new" "http://$PC:8420/fonts/Geist.ttf" && mv "$font.new" "$font"; } || rm -f "$font.new"
cat > /usr/local/share/dashboard/wait.html <<'HTML'
<!DOCTYPE html>
<html lang="cs"><meta charset="utf-8"><title>Dashboard</title>
<style>
@font-face{font-family:Geist;src:url(Geist.ttf);font-weight:100 900}
html,body{height:100%;margin:0}
body{background:radial-gradient(70% 90% at 50% 115%,#2a3568,transparent 75%),#050608;color:#e3e8fb;font-family:Geist,Roboto,sans-serif;display:grid;place-content:center;text-align:center;cursor:none;user-select:none;overflow:hidden}
main{transition:transform 4s ease-in-out}
time{display:block;font-size:27vw;line-height:.8;font-weight:600;letter-spacing:-.045em;font-variant-numeric:tabular-nums}
p{margin:44px 0 0;font-size:24px;color:#b4bdd8}
p::first-letter{text-transform:uppercase}
</style>
<main id="m"><time id="t"></time><p id="d"></p></main>
<script>
const $=i=>document.getElementById(i),f=()=>{
  const n=new Date(),k=n.getHours()*60+n.getMinutes();
  $('t').textContent=n.toLocaleTimeString('cs-CZ',{hour:'numeric',minute:'2-digit'});
  $('d').textContent=n.toLocaleDateString('cs-CZ',{weekday:'long',day:'numeric',month:'long'})+', PC je vypnuté';
  $('m').style.transform=`translate(${Math.sin(k/7)*3}vw,${Math.cos(k/11)*4}vh)`;
};
f();setInterval(f,1000);
</script></html>
HTML

# Přes .new a mv: běžící skript se nesmí přepsat pod rukama.
cat > /usr/local/bin/dashboard-session.new <<'SESSION'
#!/bin/bash
# Běží uvnitř cage: dokud PC neodpovídá, ukazuje hodiny, pak otevře panel.
. /etc/dashboard.conf
url="http://$PC:8420/"
flags=(--ozone-platform=wayland --kiosk --no-first-run --noerrdialogs --disable-infobars
  --hide-crash-restore-bubble --password-store=basic --disable-pinch --overscroll-history-navigation=0
  --user-data-dir="$HOME/chromium")
pid=
up()   { curl -fsS -o /dev/null --max-time 2 "${url}icon.svg"; }
version="$(sha256sum /usr/local/share/dashboard/setup.sh 2>/dev/null | cut -c1-12)"
# Prohlížeč přes nešifrované spojení baterii neprozradí, tak ji panelu hlásí systém.
battery() {
  local b state on
  for b in /sys/class/power_supply/BAT*; do
    [ -r "$b/capacity" ] || continue
    state="$(cat "$b/status" 2>/dev/null || true)"
    on=true; [ "$state" = Discharging ] && on=false
    curl -fsS -o /dev/null --max-time 2 -H 'X-Deck: 1' -H 'Content-Type: application/json' \
      -d "{\"battery\":$(cat "$b/capacity"),\"charging\":$on,\"version\":\"$version\"}" "${url}api/tablet" 2>/dev/null || true
    return 0
  done
}
glow() { brightnessctl -q -c backlight set "$1%" 2>/dev/null || true; }
# Zvětšení jde přes lupu prohlížeče: --force-device-scale-factor by na Waylandu zmenšil okno na čtvrtinu displeje.
prefs() {
  python3 - "$HOME/chromium/Default/Preferences" "${SCALE:-1.5}" <<'PY' || true
import json, math, os, sys
path, scale = sys.argv[1], float(sys.argv[2])
try:
    with open(path, encoding="utf-8") as f: data = json.load(f)
except (OSError, ValueError):
    data = {}
data.setdefault("partition", {})["default_zoom_level"] = {"x": math.log(scale) / math.log(1.2)}
data.setdefault("translate", {})["enabled"] = False
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path + ".new", "w", encoding="utf-8") as f: json.dump(data, f)
os.replace(path + ".new", path)
PY
}
show() { prefs; "$BROWSER" "${flags[@]}" --app="$1" & pid=$!; }
hide() { [ -z "$pid" ] || { kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; pid=; }; }
trap hide EXIT
trap 'exit 0' TERM INT

while true; do
  glow "${BRIGHTNESS:-80}"
  if ! up; then
    show file:///usr/local/share/dashboard/wait.html
    n=0
    until up; do
      kill -0 "$pid" 2>/dev/null || break
      n=$((n + 1))
      [ "$n" -eq 60 ] && glow "${BRIGHTNESS_IDLE:-4}"
      sleep 2
    done
    hide
    glow "${BRIGHTNESS:-80}"
    up || { sleep 1; continue; }
  fi
  battery
  show "$url"
  # Panel sám hlásí výpadek PC. Po dvou minutách bez odpovědi přejdi na hodiny.
  miss=0
  while kill -0 "$pid" 2>/dev/null && [ "$miss" -lt 12 ]; do
    sleep 10
    if up; then miss=0; battery; else miss=$((miss + 1)); fi
  done
  hide
  sleep 1
done
SESSION
chmod 755 /usr/local/bin/dashboard-session.new
mv /usr/local/bin/dashboard-session.new /usr/local/bin/dashboard-session

cat > /usr/local/sbin/dashboard-update.new <<UPDATER
#!/bin/bash
# Po zapnutí se podívá na GitHub. Když je tam jiná verze setup.sh, nainstaluje ji.
url=$SOURCE
have=/usr/local/share/dashboard/setup.sh
UPDATER
cat >> /usr/local/sbin/dashboard-update.new <<'UPDATER'
new="$(mktemp)"
trap 'rm -f "$new"' EXIT
got=
for _ in $(seq 30); do
  curl -fsSL --proto '=https' --max-time 20 -o "$new" "$url" && { got=1; break; }
  [ $? -eq 22 ] && break   # GitHub odpověděl, ale soubor nedal
  sleep 10
done
[ -n "$got" ] || { echo "Z GitHubu nejde stáhnout verze, zkusím to při dalším zapnutí."; exit 0; }
cmp -s "$new" "$have" && { echo "Systém tabletu je aktuální."; exit 0; }
if [ "$(head -n 1 "$new")" != '#!/bin/bash' ] || ! bash -n "$new"; then echo "Stažený soubor je poškozený, nechávám starou verzi."; exit 1; fi
echo "Instaluju novou verzi z GitHubu."
bash "$new" --update
UPDATER
chmod 755 /usr/local/sbin/dashboard-update.new
mv /usr/local/sbin/dashboard-update.new /usr/local/sbin/dashboard-update
cat > /etc/systemd/system/dashboard-update.service <<'UNIT'
[Unit]
Description=Aktualizace dashboardu z GitHubu
Wants=network-online.target
After=network-online.target

[Service]
ExecStart=/usr/local/sbin/dashboard-update

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/pam.d/dashboard <<'PAM'
auth     required pam_unix.so
account  required pam_unix.so
session  required pam_unix.so
session  required pam_systemd.so type=wayland class=user
PAM

# Přepnutí na textovou konzoli (Ctrl+Alt+F2), pokud ho tahle verze cage umí.
help="$(cage -h 2>&1 || true)"
VT=
if [[ "$help" =~ [[:space:]]-s[[:space:]] ]]; then VT='-s '; fi
cat > /etc/systemd/system/dashboard.service <<UNIT
[Unit]
Description=Dashboard přes celou obrazovku
After=systemd-user-sessions.service systemd-logind.service dbus.socket plymouth-quit-wait.service getty@tty1.service
Wants=systemd-logind.service dbus.socket
Conflicts=getty@tty1.service display-manager.service
ConditionPathExists=/dev/tty0
StartLimitIntervalSec=0

[Service]
User=dashboard
PAMName=dashboard
TTYPath=/dev/tty1
TTYReset=yes
TTYVHangup=yes
TTYVTDisallocate=yes
StandardInput=tty-fail
StandardOutput=journal
StandardError=journal
UtmpIdentifier=tty1
UtmpMode=user
ExecStart=/usr/bin/cage $VT-- /usr/local/bin/dashboard-session
Restart=always
RestartSec=2
UNIT

# Vlastní cíl startu: plocha zůstane nainstalovaná, jen se nespustí.
cat > /etc/systemd/system/dashboard.target <<'UNIT'
[Unit]
Description=Jen dashboard
Requires=multi-user.target
Wants=dashboard.service
After=multi-user.target
Conflicts=rescue.service rescue.target
AllowIsolate=yes
UNIT

install -d /etc/systemd/logind.conf.d
cat > /etc/systemd/logind.conf.d/dashboard.conf <<'CONF'
[Login]
HandlePowerKey=poweroff
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
IdleAction=ignore
CONF

if [ -z "$UPDATE" ]; then
echo "== Nabídka při startu"
install -d /etc/default/grub.d
cat > /etc/default/grub.d/dashboard.cfg <<'CONF'
GRUB_TIMEOUT=5
GRUB_TIMEOUT_STYLE=menu
GRUB_DISABLE_OS_PROBER=false
CONF
# Druhá položka nabídky spustí stejný systém s běžnou plochou.
cat > /etc/grub.d/11_dashboard <<'GRUB'
#!/bin/sh
[ -x /etc/grub.d/10_linux ] || exit 0
GRUB_CMDLINE_LINUX="$GRUB_CMDLINE_LINUX systemd.unit=graphical.target" /etc/grub.d/10_linux 2>/dev/null | awk '
  !p && /^menuentry / { p = 1; sub(/^menuentry \047[^\047]*\047/, "menuentry \047Bezna plocha\047"); sub(/gnulinux-simple-/, "dashboard-desktop-") }
  p { print }
  p && /^}/ { exit }'
exit 0
GRUB
chmod 755 /etc/grub.d/11_dashboard
update-grub
if grep -q 'Windows Boot Manager' /boot/grub/grub.cfg; then echo "Windows jsou v nabídce."
else echo "Pozor: Windows v nabídce nejsou. Spustíš je přes F12 při zapnutí."; fi
fi

systemctl daemon-reload
systemctl enable dashboard-update.service
# Až tady: kdyby instalace selhala, zkusí se při dalším zapnutí znovu.
cp "$0" /usr/local/share/dashboard/setup.sh.new
chmod 644 /usr/local/share/dashboard/setup.sh.new
mv /usr/local/share/dashboard/setup.sh.new /usr/local/share/dashboard/setup.sh
if [ -n "$UPDATE" ]; then
  systemctl try-restart dashboard.service
  echo "Hotovo, nová verze běží."
  exit 0
fi
systemctl disable getty@tty1.service
systemctl set-default dashboard.target

echo
echo "Hotovo. Po restartu naběhne rovnou dashboard:  sudo reboot"
echo "Běžnou plochu vybereš v nabídce při startu (Bezna plocha). Natrvalo ji vrátí  sudo bash setup.sh --undo"
