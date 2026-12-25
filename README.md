# Panel pro tablet

Dotykový panel s tlačítky a údaji o PC. Aplikace běží na PC, tablet ji jen zobrazuje v prohlížeči.

## Spuštění

1. Na PC spusť `start.cmd`. Když se Windows zeptá na síť, povol **soukromé sítě**.
2. Na tabletu (ve stejné síti) otevři v Edge adresu, kterou vypíše okno na PC. Musí začínat `https://`.
3. Prohlížeč varuje, že certifikát nezná. Je to v pořádku, PC si ho vyrobilo samo: **Upřesnit** → **Pokračovat**.
4. Opiš PIN z okna. Tablet si PC zapamatuje. PIN chce znovu, až když se 30 dní nepoužije nebo ho odpojíš.
5. Klávesa `F11` přepne na celou obrazovku.

Aby tablet nezhasínal: Nastavení → Systém → Napájení → vypnutí obrazovky **Nikdy** (při napájení).

## Co panel umí

- **Domů:** hodiny, počasí, hudba, hovor na Discordu, vytížení PC, baterka tabletu a tvoje tlačítka.
- **Běžící aplikace:** tlačítko s tečkou má na PC otevřené okno a ťuknutí na něj přepne. Podržením otevřeš nové okno nebo aplikaci zavřeš.
- **Stránky podle aplikace:** zapneš hru a tablet sám přepne na stránku s hrami. Která aplikace otevře kterou stránku, vybereš v úpravách na PC.
- **VS Code:** stav gitu u projektu, který máš otevřený (jestli v gitu je, co půjde do commitu a co ještě není nahrané), a zkratky, které stačí ťuknout.
- **Zvuk:** hlasitost každé aplikace zvlášť a přepnutí výstupu, třeba ze sluchátek na monitor. Výstup jde přepnout i v dolní liště.
- **Výkon:** grafy procesoru, grafiky a paměti, síť, disky a co nejvíc zatěžuje PC.
- **Ovládání:** touchpad pro myš na PC, psaní do PC a často používané klávesy.
- **Časovač:** odpočet s upozorněním a stopky. Když prohlížeč na tabletu nesmí hrát, zazvoní místo něj PC.
- **Oznámení z PC:** co přijde na PC, vyjede i na panelu. Starší najdeš pod zvonečkem.
- **Klidový režim:** když se panelu chvíli nikdo nedotkne, zůstane jen čas se sekundami. Zpátky ho vrátí ťuknutí.

Barvy, město pro počasí, klidový režim, oznámení a klávesnice na obrazovce se nastavují ozubeným kolem.

## Zabezpečení

Kdo je spárovaný, může PC ovládat: psát, mačkat klávesy, hýbat myší i ho vypnout. Proto:

- **Spojení je šifrované.** Klíč leží v `data/tls-key.pem` a nikam ho nekopíruj. Bez šifrování funguje panel jen přímo na PC.
- **Otisk PC** vypisuje okno `start.cmd`. Samostatný systém na tabletu podle něj pozná, že mluví s tvým PC. Běžný prohlížeč
  to nepozná, varování o certifikátu proto odklikávej jen doma.
- **Bez varování v Edge:** na tabletu s Windows otevři `https://ADRESA_PC:8420/panel.crt`, stažený soubor otevři a dej **Nainstalovat
  certifikát** → **Místní počítač** → **Důvěryhodné kořenové certifikační autority**. Když se změní adresa PC, je to potřeba zopakovat.
- **Spárovaná zařízení** jsou dole v nastavení (ozubené kolo). Ztracený nebo cizí tablet tam odpojíš, ostatní zůstanou
  a okno na PC vypíše nový PIN. Víc než deset zařízení být nemůže. Jedenácté se zeptá, které se má odpojit.
- **Jen jedno zařízení:** v nastavení na PC (`editor.cmd` → **Nastavení**) napiš MAC adresu tabletu. Ostatní pak panel odmítne ještě
  před PINem, i když už byly spárované. Samotné PC se připojí vždycky. Adresu tabletu ukazuje nastavení panelu na tabletu
  a odmítnutou vypíše okno `start.cmd`. Na tabletu u domácí Wi-Fi vypni náhodnou (soukromou) MAC adresu, jinak se může změnit
  a panel ho přestane pouštět. MAC adresu jde napodobit, takže PIN a šifrování platí dál.
- **Hádání PINu:** po několika špatných pokusech se párování na minutu zamkne a každé další zamčení trvá dvakrát déle, nejvýš hodinu.
- **Složka `data`** je přístupná jen tvému účtu a správcům PC. Práva se nastaví při každém spuštění `start.cmd`, jiné účty
  a programy běžící pod nimi se do ní pak nedostanou.
- Používej ho jen v domácí síti. Z internetu se panel připojit nenechá.
  Na tabletu otevírej adresu, kterou vypíše okno na PC, nebo jméno PC v domácí síti. Na jinou adresu panel neodpoví.

## Úpravy na PC

Když běží `start.cmd`, spusť `editor.cmd` (nebo otevři `http://localhost:8420/editor`). Poprvé opiš do náhledu PIN.
Uprostřed je živý náhled panelu, vpravo úpravy. Všechno se ukládá samo a tablet se hned překreslí. Upravovat můžeš na PC i na
tabletu zároveň, změny se spojí. Když na obou změníš stejné tlačítko, panel se zeptá, které platí.

- **Domů:** které karty jsou vedle tlačítek a v jakém pořadí, na které straně, vlastní poznámka a stránky v liště.
- **Tlačítka:** klikni v náhledu na tlačítko, nebo ho přetáhni. Jde nahrát i vlastní obrázek.
- **Kdy se stránka otevře sama:** u stránky vyber aplikace, nebo **Jakákoli hra**. Když je na PC přepneš dopředu, tablet stránku ukáže
  do pár vteřin. Stránka, kterou si pak vybereš ručně, zůstane, dokud nepřepneš jinam. Během úprav panel nepřepíná.
- **Nahoře ukázat git:** stránka má nad tlačítky kartu s gitem projektu, který je otevřený ve VS Code. Panel git jen čte, commit uděláš ve VS Code.
- **Nastavení:** stejné jako na tabletu, a navíc záloha.

**Záloha** uloží tlačítka, stránky, nastavení a vlastní obrázky do jednoho souboru a na stejném místě ho zase načte, i na jiném PC.
Discord a tablet je na novém PC potřeba propojit znovu, přihlášení ani klíče v záloze nejsou.

Hry ze Steamu mají na tlačítku obal z knihovny Steamu. Přepnout na ikonu nebo posunout výřez jde dole u tlačítka.

## Úprava tlačítek na tabletu

Ťukni na **Upravit** a pak na tlačítko, které chceš změnit. Přetažením ho přesuneš. Ťuknutím na název otevřené stránky ji
přejmenuješ nebo smažeš.

Ťuknutím vedle okna se změny uloží a okno se zavře, zahodíš je tlačítkem **Zrušit**. Úpravy ukončíš ťuknutím mimo tlačítka.
Před smazáním se panel zeptá a pak ještě chvíli nabízí **Vrátit**.

Tlačítko umí spustit aplikaci, otevřít web, stisknout klávesovou zkratku, napsat text, připojit se do hovoru, pustit zvuk
ze soundboardu, spustit jednu z připravených funkcí nebo víc tlačítek po sobě.

## Oznámení

Panel ukazuje oznámení, která jsou v centru oznámení Windows. V nastavení jde ukazovat jen názvy aplikací, některé aplikace
ztlumit, nebo oznámení vypnout. Panel je nikam neukládá.

## Discord

Panel ukazuje hovor, kdo mluví a kdo je ztlumený nebo neslyší, a umí ztlumit mikrofon i zvuk, odejít, přepnout kanál a změnit hlasitost lidí.

- **Kdo je v kanálu:** u serverů je počet lidí v hovorech a u kanálů jejich jména, ještě než se připojíš.
- **Zvuky:** soundboard v hovoru. Zvuk může být i tlačítko na domovské obrazovce: **Přidat → Zvuk**. Zvuky z jiných serverů Discord pouští jen s Nitrem.
- **Kamera a sdílení obrazovky:** poprvé to panel nabídne povolit a na PC to potvrdíš v okně Discordu. Co chceš
  sdílet, vybereš na tabletu ťuknutím na náhled okna nebo celé obrazovky. Discord se na PC mezitím schová za okraj obrazovky.

Soundboard, kamera a sdílení nejsou v oficiálním návodu Discordu, takže je může změnit bez varování.

Když panel po aktualizaci Discordu nepozná tlačítko pro sdílení, nic nemačká a nabídne **Vybrat na PC**. Co v okně viděl, uloží
do `data/discord-okno.json` (bez jmen lidí a kanálů). Názvy, podle kterých hledá, jsou v `lib/discord-ui.json` a stačí je tam doplnit.

Jednou je potřeba ho propojit. Nejlíp na PC, na adrese `http://localhost:8420`, stránka **Discord**:

1. Na <https://discord.com/developers/applications> dej **New Application** a zvol si název.
2. V části **OAuth2** zapni **Public Client**, do **Redirects** přidej `http://localhost` a ulož.
3. Zkopíruj **Application ID** z **General Information** do panelu, dej **Propojit** a potvrď okno v Discordu.

Kanál, kam chodíš nejčastěji, si můžeš dát jako tlačítko: **Upravit → Přidat → Hovor**.

Když panel zavřeš, Discord podle své dokumentace vrátí hlasová nastavení, která panel změnil. Po ztlumení z panelu tedy
může být mikrofon po jeho zavření zase zapnutý.

## Nová verze

Vzhled i funkce bere tablet z PC. Po změně souborů na PC zavři okno `start.cmd` a spusť ho znovu, tablet se načte sám.

Systém tabletu (`dashboard-os/setup.sh`) se aktualizuje z GitHubu: tablet se tam po každém zapnutí podívá a novější verzi si
nainstaluje. Po úpravě skriptu:

1. `npm run sign` zvedne číslo verze a skript podepíše. Bez platného podpisu ho tablet nevezme, ani kdyby se někdo dostal
   k účtu na GitHubu.
2. Nahraj ho do větve `main`.

Podpisový klíč je v `data/release-key.pem` jen na tomhle PC. **Zálohuj si ho.** Bez něj už tablety žádnou aktualizaci nepřijmou
a skript by se na nich musel spustit ručně.

Když se s novou verzí panel do dvou minut nerozběhne, tablet se sám vrátí k předchozí.

## Testy

`npm test` vyzkouší server, skripty panelu i aktualizace tabletu. Windows a Discord jen napodobuje, takže na PC nic nezmáčkne.
Po každém nahrání na GitHub se navíc v čistém Ubuntu 22.04 a 24.04 opravdu nainstaluje systém tabletu, zkusí se nová i vadná verze
a návrat ke staré.

## Kde co je

- `server.js` jen spouští, celý server je v `lib/` a cesty, na které odpovídá, v `lib/routes/`.
- `helper.ps1` dělá všechno, co potřebuje Windows: zvuk, myš, klávesy, okna.
- `public/` jsou stránky, `public/js/` jejich skripty (`panel.js` pro tablet, `editor.js` pro úpravy na PC).
- `dashboard-os/` je samostatný systém pro tablet.

## Samostatný systém na tabletu

Jak z tabletu udělat zařízení jen na dashboard (vedle Windows): [dashboard-os/README.md](dashboard-os/README.md).

## Dobré vědět

- Potřebuje Node.js. Nic dalšího se neinstaluje.
- Údaje o grafice fungují jen s kartou NVIDIA. Teplotu procesoru Windows bez ovladače navíc neprozradí.
- Zkratky nedojdou do programů spuštěných jako správce. Dostane je vždycky to okno, které je na PC vpředu.
- Git se bere z naposledy použitého okna VS Code. Workspace s víc složkami a složky na jiném počítači (WSL, SSH) panel nepozná.
- **Jakákoli hra** pozná hry ze Steamu, Epicu, Riotu, Xboxu, GOG, Ubisoftu a EA podle složky, a k tomu Roblox a Minecraft. Jinou hru přidej jménem.
- Tečku nemá aplikace schovaná u hodin a hra spouštěná přes jiný program (třeba VALORANT přes Riot Client). Ťuknutí je otevře jako obvykle.
- Přihlášení k Discordu je v `data/discord.json`. Složku `data` nikam nenahrávej (Git ji vynechává).
- Počasí je z Open-Meteo. Dokud si nevybereš město, nikam se nic neposílá.
- Baterku tabletu posílá jen samostatný systém (viz výš), z Windows na tabletu ne.
- Když se soubor s tlačítky nebo nastavením poškodí, panel ho uloží do `data` jako `config.vadny-….json` nebo `settings.vadny-….json`
  a pokračuje s tím, co šlo zachránit. Obrázky ze zálohy zůstanou, dokud ji nesmažeš.
- Tlačítka a domovská obrazovka jsou v `data/config.json`, nastavení v `data/settings.json`, vlastní obrázky v `data/images`.
