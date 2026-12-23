# Běžící aplikace, výstup zvuku v liště a úpravy vzhledu

Schválený návrh i postup v jednom.

**Proč:** panel se používá hlavně vedle hraní a hovorů. Má rychle přepínat a být čitelný i s hovorem na obrazovce.
**Neměnit:** klidový režim, rozložení, ostatní stránky, systém tabletu. Barva, kterou si uživatel tlačítku nastavil, platí dál.

## Přístupy

- **Vybráno:** upravit dnešní panel. Pomocník Windows jen vypíše okna, o tom, čí jsou, rozhoduje server (jde to testovat bez Windows).
- Rozhodovat v pomocníkovi: méně posílání, ale bez testů. Nový vzhled od základu: hodně práce, dnešní základ je dobrý.

## Chování

1. Tlačítko aplikace má tečku, když má aplikace otevřené okno. Aplikace schovaná u hodin tečku nemá a ťuknutí ji otevře jako dřív.
2. Ťuknutí přepne na okno, minimalizované obnoví. Bez okna aplikaci spustí. Totéž platí v sérii.
3. Podržení (500 ms) u běžící aplikace nabídne **Nové okno** (ne u her ze Steamu) a **Zavřít**. Zavření je běžná žádost oknům, nic se neukončuje násilím.
4. Dolní lišta ukazuje výstup zvuku. Dva výstupy ťuknutí prohodí, z více se vybírá v okně, s jedním tam tlačítko není.
5. Hudba ve středně vysoké kartě: název přes celou šířku, průběh, tlačítka.
6. Zvuk: měřič je tenký proužek u pravého kraje, sloupce vyplní šířku.
7. Tlačítka funkcí mají neutrální barvu.

## Čí je okno (`lib/windows.js`)

V tomto pořadí: vlastní ID okna = ID aplikace; okno s ID jiné známé aplikace nepatří; hra ze Steamu podle složky hry; Průzkumník podle `explorer.exe`;
stejný program (i ve složce `app-verze`, jak to dělá Discord); u Steamu i `steamwebhelper.exe`. Zástupce s parametry se podle programu nepáruje.

## Kroky

- [x] `helper.ps1`: `windows`, `front`, `close`, `target`; výstupy zvuku ve `state`
- [x] `lib/windows.js` + `test/windows.test.js`, napojení v `buttons.js`, `app.js`, `routes/pc.js`
- [x] `keys.js`: tečka, podržení a okno s nabídkou
- [x] `public/js/outputs.js`: tlačítko v liště, sdílené s `mixer.js`
- [x] `style.css`, `home.js`: body 5 až 7
- [x] testy, kontrola v prohlížeči, README

## Na co dát pozor

- okno zmizí mezi čtením a stiskem: čte se znovu při každém stisku
- seznam oken se nepřečte: aplikace se spustí jako dřív
- podržení nesmí po puštění ještě ťuknout a nesmí se plést s posouváním stránek
- dvě tlačítka se stejnou aplikací mají tečku obě
- výstup se odpojí, zatímco je okno s výběrem otevřené
