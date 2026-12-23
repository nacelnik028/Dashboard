# Panel pro tablet

Dotykový panel s tlačítky a údaji o PC. Aplikace běží na PC, tablet ji jen zobrazuje v prohlížeči.

## Spuštění

1. Na PC spusť `start.cmd`. Když se Windows zeptá na síť, povol **soukromé sítě**.
2. Na tabletu (ve stejné síti) otevři v Edge adresu, kterou vypíše okno na PC.
3. Opiš PIN z okna. Tablet si PC zapamatuje, podruhé už PIN nechce.
4. Klávesa `F11` přepne na celou obrazovku.

Aby tablet nezhasínal: Nastavení → Systém → Napájení → vypnutí obrazovky **Nikdy** (při napájení).

## Co panel umí

- **Domů:** hodiny, počasí, hudba, hovor na Discordu, vytížení PC, baterka tabletu a tvoje tlačítka.
- **Zvuk:** hlasitost každé aplikace zvlášť a přepnutí výstupu, třeba ze sluchátek na monitor.
- **Výkon:** grafy procesoru, grafiky a paměti, síť, disky a co nejvíc zatěžuje PC.
- **Ovládání:** touchpad pro myš na PC, psaní do PC a často používané klávesy.
- **Časovač:** odpočet s upozorněním a stopky.
- **Oznámení z PC:** co přijde na PC, vyjede i na panelu. Starší najdeš pod zvonečkem.
- **Klidový režim:** když se panelu chvíli nikdo nedotkne, zůstane jen čas se sekundami. Zpátky ho vrátí ťuknutí.

Barvy, město pro počasí, klidový režim, oznámení a klávesnice na obrazovce se nastavují ozubeným kolem.

## Úpravy na PC

Když běží `start.cmd`, spusť `editor.cmd` (nebo otevři `http://localhost:8420/editor`). Poprvé opiš do náhledu PIN.
Uprostřed je živý náhled panelu, vpravo úpravy. Všechno se ukládá samo a tablet se hned překreslí.

- **Domů:** které karty jsou vedle tlačítek a v jakém pořadí, na které straně, vlastní poznámka a stránky v liště.
- **Tlačítka:** klikni v náhledu na tlačítko, nebo ho přetáhni. Jde nahrát i vlastní obrázek.
- **Nastavení:** stejné jako na tabletu.

Hry ze Steamu mají na tlačítku obal z knihovny Steamu. Přepnout na ikonu nebo posunout výřez jde dole u tlačítka.

## Úprava tlačítek na tabletu

Ťukni na **Upravit** a pak na tlačítko, které chceš změnit. Přetažením ho přesuneš. Ťuknutím na název otevřené stránky ji
přejmenuješ nebo smažeš.

Ťuknutím vedle okna se změny uloží a okno se zavře, zahodíš je tlačítkem **Zrušit**. Úpravy ukončíš ťuknutím mimo tlačítka.

Tlačítko umí spustit aplikaci, otevřít web, stisknout klávesovou zkratku, napsat text, připojit se do hovoru, pustit zvuk
ze soundboardu, spustit jednu z připravených funkcí nebo víc tlačítek po sobě.

## Oznámení

Panel ukazuje oznámení, která jsou v centru oznámení Windows. V nastavení jde ukazovat jen názvy aplikací, některé aplikace
ztlumit, nebo oznámení vypnout. Panel je nikam neukládá.

Spojení s tabletem není šifrované, takže text zpráv jde domácí sítí čitelně. Komu to vadí, ať zvolí **Jen aplikace**.

## Discord

Panel ukazuje hovor, kdo mluví a kdo je ztlumený nebo neslyší, a umí ztlumit mikrofon i zvuk, odejít, přepnout kanál a změnit hlasitost lidí.

- **Kdo je v kanálu:** u serverů je počet lidí v hovorech a u kanálů jejich jména, ještě než se připojíš.
- **Zvuky:** soundboard v hovoru. Zvuk může být i tlačítko na domovské obrazovce: **Přidat → Zvuk**. Zvuky z jiných serverů Discord pouští jen s Nitrem.
- **Kamera a sdílení obrazovky:** poprvé to panel nabídne povolit a na PC to potvrdíš v okně Discordu. Co chceš
  sdílet, vybereš na tabletu ťuknutím na náhled okna nebo celé obrazovky. Discord se na PC mezitím schová za okraj obrazovky. Spuštěnou hru, kterou Discord zná, začne sdílet rovnou.

Soundboard, kamera a sdílení nejsou v oficiálním návodu Discordu, takže je může změnit bez varování.

Jednou je potřeba ho propojit. Nejlíp na PC, na adrese `http://localhost:8420`, stránka **Discord**:

1. Na <https://discord.com/developers/applications> dej **New Application** a zvol si název.
2. V části **OAuth2** zapni **Public Client**, do **Redirects** přidej `http://localhost` a ulož.
3. Zkopíruj **Application ID** z **General Information** do panelu, dej **Propojit** a potvrď okno v Discordu.

Kanál, kam chodíš nejčastěji, si můžeš dát jako tlačítko: **Upravit → Přidat → Hovor**.

Když panel zavřeš, Discord podle své dokumentace vrátí hlasová nastavení, která panel změnil. Po ztlumení z panelu tedy
může být mikrofon po jeho zavření zase zapnutý.

## Nová verze

Vzhled i funkce bere tablet z PC. Po změně souborů na PC zavři okno `start.cmd` a spusť ho znovu, tablet se načte sám.

Systém tabletu (`dashboard-os/setup.sh`) se aktualizuje z GitHubu: tablet se tam po každém zapnutí podívá a jinou verzi si
nainstaluje. Stačí ji nahrát do větve `main`. Skript na tabletu běží jako správce, takže kdo může zapisovat do repozitáře,
ovládá tablet. Účet na GitHubu si chraň dvoufázovým přihlášením.

## Samostatný systém na tabletu

Jak z tabletu udělat zařízení jen na dashboard (vedle Windows): [dashboard-os/README.md](dashboard-os/README.md).

## Dobré vědět

- Potřebuje Node.js. Nic dalšího se neinstaluje.
- Údaje o grafice fungují jen s kartou NVIDIA. Teplotu procesoru Windows bez ovladače navíc neprozradí.
- Zkratky nedojdou do programů spuštěných jako správce.
- Spojení není šifrované, používej ho jen v domácí síti. Z internetu se panel připojit nenechá.
- Přihlášení k Discordu je v `data/discord.json`. Složku `data` nikam nenahrávej (Git ji vynechává).
- Počasí je z Open-Meteo. Dokud si nevybereš město, nikam se nic neposílá.
- Baterku tabletu posílá jen samostatný systém (viz výš), z Windows na tabletu ne.
- Tlačítka a domovská obrazovka jsou v `data/config.json`, nastavení v `data/settings.json`, vlastní obrázky v `data/images`. Smazáním `data/pairing.json` a restartem odpojíš všechny tablety.
