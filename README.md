# Panel pro tablet

Dotykový panel s tlačítky a údaji o PC. Aplikace běží na PC, tablet ji jen zobrazuje v prohlížeči.

## Spuštění

1. Na PC spusť `start.cmd`. Když se Windows zeptá na síť, povol **soukromé sítě**.
2. Na tabletu (ve stejné síti) otevři v Edge adresu, kterou vypíše okno na PC.
3. Opiš PIN z okna. Tablet si PC zapamatuje, podruhé už PIN nechce.
4. Klávesa `F11` přepne na celou obrazovku.

Aby tablet nezhasínal: Nastavení → Systém → Napájení → vypnutí obrazovky **Nikdy** (při napájení).

## Úprava tlačítek

Ťukni na **Upravit** a pak na tlačítko, které chceš změnit. Ťuknutím na název otevřené stránky ji přejmenuješ nebo smažeš.

Tlačítko umí spustit aplikaci, otevřít web, stisknout klávesovou zkratku nebo jednu z připravených funkcí.

## Discord

Panel ukazuje hovor, kdo mluví, a umí ztlumit mikrofon i zvuk, odejít, přepnout kanál a změnit hlasitost lidí.

Jednou je potřeba ho propojit. Nejlíp na PC, na adrese `http://localhost:8420`, stránka **Discord**:

1. Na <https://discord.com/developers/applications> dej **New Application** a zvol si název.
2. V části **OAuth2** zapni **Public Client**, do **Redirects** přidej `http://localhost` a ulož.
3. Zkopíruj **Application ID** z **General Information** do panelu, dej **Propojit** a potvrď okno v Discordu.

Kanál, kam chodíš nejčastěji, si můžeš dát jako tlačítko: **Upravit → Přidat → Hovor**.

Když panel zavřeš, Discord podle své dokumentace vrátí hlasová nastavení, která panel změnil. Po ztlumení z panelu tedy
může být mikrofon po jeho zavření zase zapnutý.

## Samostatný systém na tabletu

Jak z tabletu udělat zařízení jen na dashboard (vedle Windows): [dashboard-os/README.md](dashboard-os/README.md).

## Dobré vědět

- Potřebuje Node.js. Nic dalšího se neinstaluje.
- Údaje o grafice fungují jen s kartou NVIDIA. Teplotu procesoru Windows bez ovladače navíc neprozradí.
- Zkratky nedojdou do programů spuštěných jako správce.
- Spojení není šifrované, používej ho jen v domácí síti. Z internetu se panel připojit nenechá.
- Přihlášení k Discordu je v `data/discord.json`. Složku `data` nikam nenahrávej (Git ji vynechává).
- Tlačítka jsou v `data/config.json`. Smazáním `data/pairing.json` a restartem odpojíš všechny tablety.
