---
name: release
description: Commit, push and deploy Lunibù to GitHub Pages safely (secret scan, tests, build, noreply author). Use when asked to commit, push, release or deploy.
---
# Rilascio

1. Aggiorna `version` in `package.json` (semver: correzioni → patch, funzioni nuove → minor) e aggiungi le novità in cima a `CHANGELOG.md`.

   Nuova funzionalità visibile → aggiungi una slide in `src/data/tour.js` con `since` = nuova versione (il giro mostra solo le slide non ancora viste).

```bash
npm run check:secrets      # blocca email personali, token, chiavi
npm test && npm run build
git -c user.name="Marketto" -c user.email="Marketto@users.noreply.github.com" commit -m "..."
git push origin main       # il workflow .github/workflows/deploy.yml pubblica su GitHub Pages
```
- Mai `git add` di `.env*`, `dist/`, `node_modules/`, screenshot o archivi.
- Il messaggio di commit termina con le righe di attribuzione richieste dalla sessione.
- Dopo il push: controlla l'esito con `gh run list --limit 1`.

**Pulizia**: a fine attività cancella file temporanei, schermate e report che hai creato e non servono più (restano solo gli archivi voluti).
