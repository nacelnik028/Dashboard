# Stránka pro VS Code: stav gitu a zkratky

Schválený návrh i postup v jednom.

**Proč:** při práci ve VS Code je na tabletu vidět, jestli je projekt v gitu a co se bude commitovat, bez překlikávání na PC. Zkratky jsou po ruce a dají se
z nich naučit.
**Neměnit:** ostatní stránky, karty vedle tlačítek, stránky podle aplikace. Panel v gitu nic nemění, jen čte.

## Přístupy

- **Vybráno:** obyčejná stránka s tlačítky, která má navíc nahoře kartu gitu. Otevírání podle aplikace i úpravy zkratek už panel umí.
- Samostatná položka v liště: sama by se neotevřela a zkratky by nešly upravit.
- Karta vedle hodin: na seznam souborů je malá a zabírala by místo i mimo VS Code.

## Chování

1. Stránka se zapnutým gitem (`git: true`) má nahoře kartu. Zapíná se v editoru u stránky.
2. Karta ukazuje projekt z naposledy použitého okna VS Code: název, větev, co je nahrané, co půjde do commitu, co je změněné a poslední commit.
3. Složka, která v gitu není, má velké **Není v gitu**. Zavřené VS Code, okno bez složky a chyba gitu mají vlastní větu.
4. Karta má stálou výšku, aby tlačítka pod ní při změně souborů neuskočila. Delší seznam se v ní posouvá.
5. Čte se každé 2,5 vteřiny a jen když je stránka vidět.
6. Nový panel dostane stránku **VS Code** s dvanácti zkratkami rovnou, když je VS Code na PC. Do stávajícího se přidá jednou ručně.

## Odkud se co bere

- **Složka** (`lib/project.js`): okno VS Code má v titulku jen název složky. Celá cesta je v záznamech VS Code (`%APPDATA%\Code\User\workspaceStorage\*\workspace.json`).
  Ze stejně pojmenovaných platí ta použitá naposled.
- **Git** (`lib/git.js`): `status --porcelain=v2 --branch -z`, `remote` a `log -1`. Bez zámků, aby nepřekážel VS Code, a bez `core.fsmonitor`, aby nastavení projektu
  nemohlo nic spustit. Složka se předává přes `-C`, takže se nespustí ani cizí `git.exe` z projektu.
- `GET /api/git` vrací `{ state }`: `closed`, `nofolder`, `none`, `failed` (s `why`), nebo `git` s `branch`, `remote`, `upstream`, `ahead`, `behind`, `staged`, `changed`, `last`.

## Kroky

- [x] `test/git.test.js` a `lib/project.js`: složka z titulku a ze záznamů VS Code
- [x] `helper.ps1`: titulky oken, `lib/windows.js`: naposledy přečtená okna
- [x] `lib/git.js` + testy nad opravdovým repozitářem, cesta `GET /api/git`
- [x] `lib/config.js`: `git` u stránky a připravená stránka VS Code
- [x] `public/js/git.js`, `keys.js`, `style.css`: karta; přepínač v editoru
- [x] testy, kontrola v prohlížeči, README, stránka do stávajícího panelu

## Na co dát pozor

- soubor nebo složka s ` - ` nebo s diakritikou v názvu
- repozitář bez commitu, větev bez protějšku na serveru, stav mimo větev, konflikt
- přejmenovaný soubor má v odpovědi gitu dvě cesty
- git na PC není, nebo složka patří jinému účtu
- stovky změněných souborů
