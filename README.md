# Intro rounds — shared tracker

Fourteen intro meetings with the Barsys KPI-plan owners. Anyone with the link
can edit; edits are shared, not per-browser.

## Deploy

```bash
cd "/Users/dags/Desktop/barsys/intro-rounds"
vercel --prod
```

## Add storage (once, before edits will persist)

Until this is done the page loads and works, but shows
**Offline · saved on this device only** and nothing is shared.

1. Vercel dashboard → this project → **Storage** → **Marketplace Database Providers**
2. Add **Upstash** → **Redis** → free tier → connect to this project
3. Redeploy (`vercel --prod`) so the new env vars are picked up

The integration sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
`api/state.js` also accepts `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`
if the provider uses those names instead.

## How it works

- `api/state.js` — `GET` returns all rows, `POST {id, rec}` writes one row
- Storage is a single Redis hash, one field per person, so two people editing
  different rows at the same time never overwrite each other
- The page polls every 10s, and on tab focus, to pick up the other person's edits
- Polling never re-renders while a field is focused, so it can't interrupt typing
- `localStorage` mirrors everything as an offline fallback

## Editing the roster

Names and roles live in the `PEOPLE` array in `index.html`. Booked meetings that
should be there on a fresh store go in `SEED` in `api/state.js` — those use
`HSETNX`, so they seed an empty store and never overwrite a later edit.

## Notes

- No auth. Anyone with the URL can read and edit. `noindex` is set, so it won't
  be found through search, but the URL itself is the only thing protecting it.
- Field lengths are capped server-side (meeting 120 chars, notes 400).
