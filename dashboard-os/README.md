# Dashboard systém pro Dell Latitude 7210 2-in-1

Linux, který po zapnutí ukáže jen panel z PC. Je pro Debian 13 a pro Ubuntu 22.04 a novější. Když je PC vypnuté, ukazuje hodiny
a ztlumí jas. Spuštěný časovač doběhne a zazvoní i tak.

**Na skutečném tabletu to zatím nikdo nezkoušel.** Instalace, aktualizace i návrat ke staré verzi se zkouší automaticky, ale jen
v Ubuntu na GitHubu bez obrazovky. Dotyk, jas, zvuk, Wi-Fi a Debian ověřené nejsou. Proto začni částí 1, ta na disk nesahá.

Budeš potřebovat USB flashku (8 GB a víc, **smaže se**) a klávesnici k tabletu.
`ADRESA_PC` je číslo, které vypisuje okno `start.cmd`, bez `https://` a bez `:8420`.
Skripty se stahují z GitHubu, tablet k tomu potřebuje internet.

## Když už je na tabletu Ubuntu

Nic se neinstaluje znovu a Windows se nezmenšují. Části 1 až 3 přeskoč.

1. Zapni tablet do Ubuntu, připoj ho k síti a ve Firefoxu na `https://ADRESA_PC:8420` zkus, že funguje dotyk.
   Varování o certifikátu potvrď (**Pokročilé** → **Přijmout riziko a pokračovat**).
2. V Terminálu spusť:

       wget -O setup.sh https://github.com/nacelnik028/Dashboard/raw/main/dashboard-os/setup.sh
       sudo bash setup.sh ADRESA_PC
       sudo reboot

   Skript ukáže **otisk PC** a zeptá se, jestli je stejný jako v okně `start.cmd`. Když není, odpověz `n`.

Skript doinstaluje Google Chrome, protože Chromium v Ubuntu se na tohle nehodí. Tvoje soubory a programy zůstanou.

## Připojení kabelem místo Wi-Fi

Holý USB kabel mezi PC a tabletem síť neudělá: obě strany se chovají jako počítač a PC nemá Thunderbolt ani USB4.

Funguje **adaptér USB-C → LAN (RJ45)** v tabletu a síťový kabel do stejného routeru, kde je PC. Adaptér s nabíjením (PD)
tablet zároveň napájí. Ve Windows ani v dashboard systému se nic nenastavuje, stačí kabel zapojit a Wi-Fi vypnout.

Kontrolní skript v části 1 zjistí i to, jestli by tablet uměl jediný USB kabel. Většina notebooků to má vypnuté.

## 1. Zkouška z USB

1. Na PC stáhni `debian-live-13.8.0-amd64-gnome.iso` z <https://cdimage.debian.org/debian-cd/current-live/amd64/iso-hybrid/> (3,6 GB).
   Kontrola stažení v PowerShellu: `Get-FileHash debian-live-13.8.0-amd64-gnome.iso` má vyjít
   `2135003cc5d324312720ab26161c1546b5e0a1a382d5e1a18bf0092bdeb7ff9c`.
2. Zapiš ho na flashku programem Rufus. Když se zeptá na režim, vyber **DD**.
3. Na PC spusť `start.cmd`.
4. Zapni tablet z flashky (klávesa `F12` při zapnutí) a vyber **Live system**, ne instalaci.
5. Připoj Wi-Fi nebo síťový kabel, otevři Terminál a spusť:

       wget -O check.sh https://github.com/nacelnik028/Dashboard/raw/main/dashboard-os/check.sh
       bash check.sh ADRESA_PC

6. Ve Firefoxu otevři `https://ADRESA_PC:8420`, potvrď varování o certifikátu a vyzkoušej panel prstem.

Pokračuj, jen když je všechno **OK** a dotyk funguje.

## 2. Příprava ve Windows na tabletu

1. Zálohuj si data.
2. Ulož si obnovovací klíč BitLockeru mimo tablet: <https://aka.ms/myrecoverykey>. Windows si ho můžou po instalaci jednou vyžádat.
3. Správa disků → pravým na `C:` → **Zmenšit svazek** → uvolni aspoň 20 000 MB. Volné místo nech prázdné.

## 3. Instalace vedle Windows

1. Zapni tablet z flashky a v nabídce vyber instalaci (**Start installer**).
2. Heslo pro root nech **prázdné**, aby fungovalo `sudo`.
3. U disku vyber **Použít největší souvislé volné místo**.
   Nikdy ne „použít celý disk“, to by smazalo Windows. Když volba volného místa chybí, instalaci ukonči.
4. Po restartu se přihlas, připoj Wi-Fi nebo síťový kabel a v Terminálu spusť:

       wget -O setup.sh https://github.com/nacelnik028/Dashboard/raw/main/dashboard-os/setup.sh
       sudo bash setup.sh ADRESA_PC
       sudo reboot

   Porovnej **otisk PC**, který skript ukáže, s tím v okně `start.cmd`.
5. Opiš PIN z okna na PC. Tablet ho chce znovu, až když se 30 dní nepoužije nebo ho v panelu odpojíš.

## Používání

- **Windows:** vyber je v nabídce při startu, máš na to 5 sekund. Nabídka neumí dotyk, takže je potřeba klávesnice.
- **Vypnutí:** tlačítko napájení.
- **Úprava tlačítek:** přímo na tabletu, panel má vlastní klávesnici na obrazovce. Pohodlnější je to na PC přes `editor.cmd`.
- **Baterka:** její stav je vidět na panelu vlevo dole.
- **Jas, velikost, adresa PC:** `/etc/dashboard.conf`. V routeru nastav PC pevnou adresu, ať se nemění.
- **Běžná plocha:** v nabídce při startu vyber **Bezna plocha**. Bez restartu: `Ctrl+Alt+F2`, přihlásit se, `sudo systemctl isolate graphical.target`. Natrvalo ji vrátí `sudo bash setup.sh --undo`.
- **Nová verze:** po každém zapnutí se tablet podívá na GitHub a novější podepsanou verzi `setup.sh` si sám nainstaluje. Když s ní
  panel nenaběhne, vrátí se k předchozí. Jak to dopadlo, ukáže v běžné ploše `journalctl -b -u dashboard-update`.
- **Návrat k předchozí verzi ručně:** `sudo dashboard-update --back`. Tablet pak počká na další verzi.
- **Nové PC nebo smazaná složka `data`:** PC má jiný klíč a tablet s ním odmítne mluvit. Spusť znovu `sudo bash setup.sh ADRESA_PC`.
- **Když je obrazovka černá:** restartuj, vyber **Bezna plocha** a v Terminálu spusť `journalctl -b -1 -u dashboard`.
