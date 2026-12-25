# Handoff

## 2026-12-25 maintenance pass (branch `swarm/2026-12-25`)

### What changed

- **Dependencies:** everything on latest, majors included (helmet 9, motion 15, jsdom 31,
  jest-dom 8, typescript 7.1, vite 8.4, ws 8.23). `npm audit`: 0 vulnerabilities. The
  `esbuild` override stays at `^0.25.0` because drizzle-kit and tsx resolve through it.
- **Docker and CI:** `node:26-alpine` (Node 26 is the active LTS) and `node-version: 26` in CI.
  The image was built and smoke-run locally (health, index page and argon2 all work).
- **`.dockerignore`:** patterns now match at any depth. Before, `apps/server/.env` and
  `apps/web/node_modules` went into the build context.
- **Security:**
  - pino-http logged the raw session token from `Set-Cookie` (and the CSRF header). Both are
    now redacted (`LOG_REDACT_PATHS` in `src/logger.ts`).
  - Wrong event passwords are now counted per room and identity for 15 minutes. Before, the
    count was per socket, so a script could reconnect and keep guessing.
  - Room creation (no account needed, rooms live in memory) gets a per-IP rate limit
    (30 per 10 min) and a cap of 5000 open rooms (503 above that).
- **Bugs:**
  - The SPA catch-all answered unknown `/api/*` routes and missing files with `index.html` and a 200. They now 404.
  - A room that played a thin catalogue (for example 4 songs) kept that length for every later
    game. It now starts each game from the length that was asked for.
  - An unused helper in the shared mailer copy made `npm run lint` fail on main.

Every fix has a test (`test/unit/logger.test.ts`, `eventRoom.test.ts`,
`multiplayerService.test.ts`, `test/integration/security.test.ts`).

### Not done in this pass

- Performance, UI polish (with phone and desktop screenshots), small features and song bank
  growth were not reached.
- Chorus has no word lists. Its content is the Deezer song bank (`data/song-bank/`), and
  growing it needs Deezer lookups and curation (`npm run song-bank`).

### For the owner

- Merge `swarm/2026-12-25` after review. Nothing was deployed.
- If you sync `src/mail/mailer.js` from the shared mailer again, drop the unused `pixels`
  helper there too, or lint fails again.
- The room-creation limit of 30 per 10 minutes per IP is a guess. Raise it if a venue on one
  NAT address creates many friend rooms.
