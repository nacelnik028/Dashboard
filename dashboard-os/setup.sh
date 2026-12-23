#!/bin/bash
# Předělá nainstalovaný Debian nebo Ubuntu na systém, který po zapnutí ukáže jen dashboard.
#   sudo bash setup.sh ADRESA_PC     zapne dashboard
#   sudo bash setup.sh --undo        vrátí běžnou plochu
set -euo pipefail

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
  rm -f /etc/systemd/logind.conf.d/dashboard.conf /etc/default/grub.d/dashboard.cfg /etc/grub.d/11_dashboard
  update-grub
  echo "Hotovo. Po restartu naběhne běžná plocha."
  exit 0
fi

PC="${1:-}"
[[ "$PC" =~ ^[A-Za-z0-9.-]+$ ]] || die "napiš adresu PC, třeba: sudo bash setup.sh 192.168.1.20"
if grep -qwE 'boot=(live|casper)' /proc/cmdline; then die "tohle je zkušební systém z USB. Skript patří až do nainstalovaného systému."; fi
if command -v curl >/dev/null; then probe=(curl -fsS -o /dev/null --max-time 5); else probe=(wget -q -O /dev/null -T 5 -t 1); fi
"${probe[@]}" "http://$PC:8420/icon.svg" || die "panel na $PC neodpovídá. Běží na PC start.cmd?"

echo "== Instaluju potřebné balíčky"
export DEBIAN_FRONTEND=noninteractive
apt=(apt-get -o DPkg::Lock::Timeout=300)
"${apt[@]}" update
# Bez roury: s pipefail by grep -q ukončil apt-cache předčasně a nalezený balíček by vypadal jako chybějící.
has() { [[ "$(apt-cache policy "$1")" == *'Candidate: '[0-9]* ]]; }
export LC_ALL=C.UTF-8
if ! has cage && command -v add-apt-repository >/dev/null; then add-apt-repository -y universe; "${apt[@]}" update; fi
has cage || die "${PRETTY_NAME} nemá balíček cage. Potřebuješ Ubuntu 22.04 nebo novější."
pkgs=(cage curl python3 brightnessctl os-prober libpam-systemd fonts-roboto-unhinted fonts-noto-color-emoji)
[ "$ID" = debian ] && pkgs+=(chromium network-manager)
"${apt[@]}" install -y --no-install-recommends "${pkgs[@]}"
if [ "$ID" = ubuntu ] && ! command -v google-chrome-stable >/dev/null; then
  tmp="$(mktemp -d)"
  chmod 755 "$tmp"
  curl -fL --proto '=https' -o "$tmp/chrome.deb" https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
  "${apt[@]}" install -y "$tmp/chrome.deb"
  rm -rf "$tmp"
fi
command -v "$BROWSER" >/dev/null || die "prohlížeč se nenainstaloval."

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

echo "== Účet a nastavení"
id dashboard >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/dashboard --shell /usr/sbin/nologin dashboard
for g in video render input; do getent group "$g" >/dev/null && usermod -aG "$g" dashboard; done

cat > /etc/dashboard.conf <<CONF
# Adresa PC, na kterém běží panel
PC=$PC
# Zvětšení obrazu (1.5 sedí na 12" displej 1920x1280)
SCALE=1.5
# Jas v procentech, když PC běží a když je vypnuté
BRIGHTNESS=80
BRIGHTNESS_IDLE=4
BROWSER=$BROWSER
CONF

install -d /usr/local/share/dashboard
cat > /usr/local/share/dashboard/wait.html <<'HTML'
<!DOCTYPE html>
<html lang="cs"><meta charset="utf-8"><title>Dashboard</title>
<style>
html,body{height:100%;margin:0}
body{background:#111b23;color:#eaf1f4;font-family:Roboto,sans-serif;display:grid;place-content:center;text-align:center;cursor:none;user-select:none}
time{font-size:26vw;line-height:1;font-weight:600;font-variant-numeric:tabular-nums}
p{margin:24px 0 0;font-size:22px;color:#9db1bd}
</style>
<time id="t"></time><p>Čekám na PC</p>
<script>
const f=()=>{document.getElementById('t').textContent=new Date().toLocaleTimeString('cs-CZ',{hour:'numeric',minute:'2-digit'})};
f();setInterval(f,1000);
</script></html>
HTML

cat > /usr/local/bin/dashboard-session <<'SESSION'
#!/bin/bash
# Běží uvnitř cage: dokud PC neodpovídá, ukazuje hodiny, pak otevře panel.
. /etc/dashboard.conf
url="http://$PC:8420/"
flags=(--ozone-platform=wayland --kiosk --no-first-run --noerrdialogs --disable-infobars
  --hide-crash-restore-bubble --password-store=basic --disable-pinch --overscroll-history-navigation=0
  --user-data-dir="$HOME/chromium")
pid=
up()   { curl -fsS -o /dev/null --max-time 2 "${url}icon.svg"; }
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
  show "$url"
  # Panel sám hlásí výpadek PC. Po dvou minutách bez odpovědi přejdi na hodiny.
  miss=0
  while kill -0 "$pid" 2>/dev/null && [ "$miss" -lt 12 ]; do
    sleep 10
    if up; then miss=0; else miss=$((miss + 1)); fi
  done
  hide
  sleep 1
done
SESSION
chmod 755 /usr/local/bin/dashboard-session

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

systemctl daemon-reload
systemctl disable getty@tty1.service
systemctl set-default dashboard.target

echo
echo "Hotovo. Po restartu naběhne rovnou dashboard:  sudo reboot"
echo "Běžnou plochu vybereš v nabídce při startu (Bezna plocha). Natrvalo ji vrátí  sudo bash setup.sh --undo"
