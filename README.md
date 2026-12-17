# R&D Project Tracker

Tracks every book through the R&D working flowchart: stages, owners, deadlines, sign-offs, skipping, and final acceptance by the Production Manager.

Stack: Next.js (App Router) · Neon Postgres · Drizzle ORM · Better Auth · Tailwind.

## Run locally (no Neon needed)

```powershell
npm install
npm run dev
```

With `DATABASE_URL` empty, an embedded Postgres (PGlite) stores data in `.data/pglite`. On first start the five sections, the default stage template and the first Admin are created. The Admin login is `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env.local` (copy `.env.example`; the first Admin is only created while no users exist).

```powershell
npm test        # permissions, workflow logic, and database flows (in-memory Postgres)
npm run build
```

## Deploy (Neon + Vercel)

1. Create a Neon project and copy its connection string.
2. Put it in `.env.local` as `DATABASE_URL`, then run the migrations once from your machine:
   ```powershell
   npm run db:migrate
   ```
3. In Vercel, add the environment variables from `.env.example`: `DATABASE_URL`, `BETTER_AUTH_SECRET` (long random string), `BETTER_AUTH_URL` (your site URL), and `ADMIN_EMAIL` / `ADMIN_PASSWORD` for the first Admin.
4. Deploy. The first request seeds sections, the stage template and the first Admin.
5. Sign in, then change the Admin password in Users and remove `ADMIN_PASSWORD` from Vercel.

After changing `src/db/schema.ts`, run `npm run db:generate` and commit the new file in `drizzle/`.

## How the rules are enforced

All access rules live in `src/lib/permissions.ts` and are checked again in `src/server/services.ts` for every change, so hiding a button is never the only protection. Workflow rules (which stages unlock, back-scheduling, risk) are in `src/lib/workflow.ts`.

## Roles

| Role | Can |
|---|---|
| Admin | Everything; only role that edits users, sections, stage settings (incl. which stages are skippable) |
| R&D In-charge | All projects; create, assign, change deadlines, approve sign-offs, skip stages marked skippable |
| Section Head | Own section: create projects, assign, change deadlines, approve sign-offs |
| Senior Executive / Executive | See own section; update stages assigned to them |
| Production Manager | Sees only handed-over projects; accepts or rejects the final output |
