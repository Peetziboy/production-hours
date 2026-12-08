# Production Hours

iPad-Web-App für Agenturen: Einsätze (Produktionen, Dienstreisen) mit Tätigkeiten und Uhrzeiten planen. Die App stuft jede Tätigkeit als Arbeitszeit, Reisezeit, Ruhepause oder Ruhezeit ein, prüft nach Arbeitszeitgesetz (§§ 3, 4, 5) und zeigt, ob ein Hotel nötig ist. Export als PDF.

- Läuft im Browser, lässt sich in Safari über „Teilen → Zum Home-Bildschirm“ als App installieren und startet offline.
- Alle Daten bleiben auf dem Gerät (localStorage), es gibt keinen Server.
- Planungshilfe, keine Rechtsberatung. Regeln unter „Einstellungen“ anpassbar.

Veröffentlicht wird automatisch per GitHub Actions auf GitHub Pages (bei jedem Push auf `main`). Bei jeder Änderung `CACHE` in `sw.js` hochzählen.
