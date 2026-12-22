# Moeilijk woord van de dag

Een kleine widget die elke dag een moeilijk Nederlands woord toont, met betekenis, afbreking, voorbeeldzin en herkomst.

- **Woord van de dag**: wisselt automatisch om middernacht (lokale tijd). Alle woorden komen aan bod voordat er één terugkomt.
- **Ander woord**: ververs voor een willekeurig ander woord (sneltoets `R`). Met *Terug naar vandaag* ga je terug.
- **Bewaren**: tik op *Bewaar* (sneltoets `B`) om een woord in je lijst te zetten. Je lijst blijft in je browser bewaard; je kunt zoeken, woorden verwijderen (met ongedaan maken) en de lijst kopiëren.

## Gebruiken

Open `index.html` in je browser, of zet GitHub Pages aan (Settings → Pages → branch `main`, map `/`).

## Woorden toevoegen

Voeg een regel toe aan `woorden.js` met `w` (woord), `a` (afbreking), `s` (woordsoort), `d` (betekenis), `v` (voorbeeldzin) en `h` (herkomst).

## Android-app met widget

In `apk/moeilijk-woord.apk` staat een kant-en-klare app voor Android 8 of nieuwer. Er zit een widget voor je startscherm in met het woord van de dag, de knop **Ander woord** en het gele lint om een woord te bewaren. De app zelf toont deze webpagina. Bewaarde woorden zie je zowel in de app als in de widget.

**Installeren:** download `apk/moeilijk-woord.apk` op je telefoon (op GitHub: open het bestand en tik op *Download raw file*). Open het en sta installeren uit deze bron toe als Android daarom vraagt. Houd daarna je startscherm ingedrukt, kies **Widgets** en sleep **Moeilijk woord van de dag** naar je scherm. Je kunt hem groter of kleiner maken: klein toont het woord, middel ook de betekenis, groot ook de voorbeeldzin en de herkomst.

**Zelf bouwen:** de broncode staat in `android/`. Met de Android SDK: `cd android && ./gradlew assembleRelease`. De app wordt ondertekend met `android/keystore/moeilijk-woord.keystore` (wachtwoord `moeilijkwoord`), zodat een nieuwe versie over de oude heen installeert. De woorden komen uit `woorden.js`.

## Barneveld op de fiets

In de map `barneveld/` staat een los project: een 3D-fietswereld van een deel van Barneveld, gemaakt uit open data. Zie [barneveld/README.md](barneveld/README.md).
