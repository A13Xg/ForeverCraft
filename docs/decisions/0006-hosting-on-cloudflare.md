# 0006. Hosting on Cloudflare (free tier)

Status: Proposed
Date: 2026-12-23
Supersedes: none

## Context

The project needs a host for the static client and, later, a server for the AI judge and the registry (BUILDSPEC §12, ADR 0001). The earlier answer was GitHub Pages with a separate database. GitHub Pages serves static files only, so it cannot run the judge or the server-side resolution step (BUILDSPEC §3). The host must be free for a small project and must have a database option that fits the registry.

## Decision

1. **Static client:** Cloudflare Pages.
2. **Server (from Phase 4):** Cloudflare Workers, with **D1** (Cloudflare's SQLite database) for the registry. D1 is also the default for D-9.
3. **Not in the slice.** The slice has no server and runs locally with `npm start`, which serves static files with a zero-dependency Node script. Deployment is part of the release work (roadmap item P6.2).
4. Vercel is the fallback. Its Hobby plan is free but limited to non-commercial use, so it is not the first choice if the project ever sells the game.

## Consequences

- One provider covers the static client, the server, and the database.
- Workers have no writable persistent disk. This meets trigger 2 in ADR 0001, so the registry uses D1 rather than a JSON Lines file once the judge is hosted there.
- The server must follow Workers' runtime rules, not Node's. The slice has no server, so nothing needs porting yet. Keep the judge code in its own folder so it can be moved when Phase 4 starts.
- Free-tier limits (requests, D1 reads and writes, storage) must be checked against the current Cloudflare pricing page before launch. They are not recorded here because they change.
- Follow-up: P6.2 Web deployment. Registry storage on D1 is part of P4.1.

## Alternatives considered

- **GitHub Pages with a separate database:** rejected. Pages serves static files only, so it cannot run the server or the judge.
- **Vercel:** kept as fallback. Free for hobby use, but its terms restrict commercial use.
- **Self-hosting on a home server:** rejected. Needs an always-on machine and HTTPS setup, and is harder to keep online.
