# Waterloo Scale — Point Source Recharge Calculator

A Vite + React application for screening the groundwater storage change associated with local artificial-recharge structures such as recharge shafts, check dams, percolation tanks, and recharge pits.

## Interpretation

The calculator computes:

```text
Q = Sy × Hr × A
Hr = net groundwater-level rise × apportionment / 100
```

`Q` is an indicative groundwater storage change under the entered assumptions. It is not measured recharge, a calibrated model result, or proof that a structure caused the observed water-level change. Scientific assumptions require hydrogeological review before operational or regulatory use.

## Quick start

```bash
npm install
npm run dev
```

The frontend runs at `http://localhost:3000`.

Optional PostGIS/API and model bridge:

```bash
cp .env.example .env
npm run db:init
npm run server
```

See `.env.example` for `DATABASE_URL`, session-auth settings (`SESSION_COOKIE_NAME`, `SESSION_DAYS`, `SECURE_COOKIES`), `CORS_ORIGIN`, and MODFLOW settings.

## Commands

```bash
npm test        # recharge, geometry, project, and monitoring tests
npm run lint    # TypeScript check
npm run build   # production build
npm run server  # optional Express/PostGIS + MODFLOW bridge
```

## Documentation

- `ENGINEERING_AUDIT.md` — audit findings, status, remediation log
- `METHODOLOGY_AND_FORMULAS.md` — formula interpretation and assumptions
- `DATA_DICTIONARY.md` — data model, storage keys, missing fields
- `CGWB_REFERENCE_REGISTER.md` — reference values requiring source verification
- `TEST_REPORT.md` — test coverage and remaining gaps
- `DEPLOYMENT_GUIDE.md` — deployment, security, and backup checklist
- `HYDROGEOLOGIST_REVIEW_REQUIRED.md` — pending scientific sign-off

## Production status

Not production-ready. Key remaining items include hydrogeological validation, verified CGWB/reference sources, user/role/project isolation, backup/migration procedures, full GIS overlap/CRS checks, MODFLOW convergence/mass-balance validation, and broader automated tests.
