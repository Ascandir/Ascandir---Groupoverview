# Ascandir - Groupoverview

Schlichte Gruppenanzeige für Foundry VTT v14 und dnd5e 6.x.

Jedes Gruppenmitglied wird als kleine Karte angezeigt: Porträt, Name, RK, Trefferpunkte (mit temporären TP), Zustände/Effekte und Zauberplätze (inkl. Paktmagie). Bei 0 TP erscheinen die Todesrettungswürfe. Wer im Kampf am Zug ist, wird hervorgehoben.

## Installation

Manifest-URL in Foundry unter *Add-on-Module → Modul installieren* einfügen:

```
https://github.com/Ascandir/Ascandir---Groupoverview/releases/latest/download/module.json
```

## Bedienung

**SL:** *Spieleinstellungen → Module konfigurieren → Ascandir - Groupoverview → Gruppe bearbeiten*. Charaktere anhaken, Reihenfolge mit den Pfeilen festlegen, speichern. Mit „Aus primärer dnd5e-Gruppe übernehmen“ wird die Gruppe aus dem dnd5e-Gruppen-Actor übernommen.

**Spieler (und SL):** Links in der Token-Werkzeugleiste gibt es zwei neue Knöpfe:

- 👥 **Gruppenanzeige ein-/ausblenden**
- ✥ **Entsperren** – danach das Fenster mit der Maus an die gewünschte Stelle ziehen, über den runden Griff unten rechts oder mit dem Mausrad skalieren. Ein erneuter Klick auf den Knopf sperrt es wieder.

Position und Größe merkt sich jeder Spieler selbst.

Im gesperrten Zustand: Klick auf eine Karte springt zum Token, Doppelklick öffnet den Charakterbogen (wenn man die Rechte dazu hat).

## Einstellungen

- **Trefferpunkte für Spieler** (SL): genaue Werte, nur Balken oder nur Verletzungsgrad als Text (Unverletzt, Leicht verletzt, Verletzt, Schwer verletzt, Dem Tode nahe, Am Boden, Tot). Eigene Charaktere und der SL sehen immer die Zahlen.
- **Ausrichtung** (pro Spieler): untereinander oder nebeneinander.
- **Porträt-Quelle** (pro Spieler): Bild aus dem Charakterbogen oder Token-Bild.
- **Zauberplätze anzeigen** (SL, gilt für alle).
- **Todesrettungswürfe anzeigen** (SL, standardmäßig aus).
