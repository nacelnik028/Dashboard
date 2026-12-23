#!/bin/bash
# Kontrola tabletu ve zkušebním Debianu z USB. Jen čte, nic nemění.
ok()  { printf '  \e[32mOK\e[0m      %s\n' "$1"; }
bad() { printf '  \e[31mPROBLÉM\e[0m %s\n' "$1"; }
echo
echo "Zařízení: $(cat /sys/class/dmi/id/product_name 2>/dev/null)"
echo

if grep -qiE 'touch|wacom|finger' /proc/bus/input/devices; then ok "Dotyková vrstva nalezena (vyzkoušej ji i prstem)"
else bad "Dotyková vrstva nenalezena"; fi

if compgen -G '/sys/class/net/*/wireless' >/dev/null; then ok "Wi-Fi karta funguje"
else bad "Wi-Fi karta nenalezena"; fi

if compgen -G '/sys/class/backlight/*' >/dev/null; then ok "Jas půjde ovládat"
else bad "Jas nepůjde ovládat"; fi

if compgen -G '/dev/nvme*n1' >/dev/null || lsblk -dno TRAN 2>/dev/null | grep -qx sata; then ok "Disk tabletu je vidět"
else bad "Disk tabletu není vidět. V BIOSu je nejspíš režim RAID. NEPŘEPÍNEJ ho, Windows by přestala startovat."; fi

if lsblk -no FSTYPE 2>/dev/null | grep -qi bitlocker; then
  printf '  \e[33mPOZOR\e[0m   Windows jsou šifrované BitLockerem. Před dual bootem si ulož obnovovací klíč.\n'
fi

if compgen -G '/sys/class/udc/*' >/dev/null; then ok "Tablet se umí tvářit jako USB zařízení, spojení s PC jedním USB kabelem půjde zkusit"
else echo "  -       Holý USB kabel k PC nepůjde. Na spojení kabelem je potřeba adaptér USB-C na LAN."; fi

if [ -d /sys/firmware/efi ]; then ok "Start přes UEFI"; else bad "Nenastartováno přes UEFI, dual boot by nefungoval"; fi

if [ -n "$1" ]; then
  if curl -fsSk -o /dev/null --max-time 4 "https://$1:8420/icon.svg"; then ok "Panel na PC odpovídá"
  else bad "Panel na adrese $1 neodpovídá. Běží na PC start.cmd?"; fi
fi
echo
