# Obra Hub

A portfolio-first artisan marketplace for Tema, Ghana. Artisans get a rich, shareable personal profile page; clients browse and contact them directly (WhatsApp/phone at MVP) rather than posting jobs.

Full product spec: [docs/superpowers/specs/2026-07-26-temacraft-artisan-hub-design.md](docs/superpowers/specs/2026-07-26-temacraft-artisan-hub-design.md)

## Status

Backend in active development. Shipped so far:

- Auth (registration/login with Ghana phone numbers as the primary identifier, JWT)
- Artisan profile creation/update, craft category assignment
- Public artisan browsing (approved profiles only)
- Admin panel: registration moderation (approve/reject), craft category CRUD, featured-slot toggling, analytics

Not yet started: Next.js frontend, Cloudinary media integration, portfolio items/reviews/contact events, browse/search/filter endpoints.

## Tech Stack

- **Backend:** Node.js / Express
- **Database:** PostgreSQL (raw `pg`, no ORM; migrations via `node-pg-migrate`)
- **Auth:** JWT (`jsonwebtoken`) + `bcrypt`
- **Validation:** `zod`
- **Testing:** `jest` + `supertest`
- **Frontend (planned):** Next.js

## Project Structure

```
backend/                 Express API
  src/
    routes/              Thin Express routers
    controllers/         Request validation + orchestration + SQL
    middleware/           Auth guards (requireAuth, requireAdmin)
    config/              Database pool setup
    services/ utils/     Pure-function helpers (phone validation, slugs, JWT, hashing)
  migrations/            node-pg-migrate migrations
  scripts/               One-off scripts (seed craft categories, seed admin)
  tests/                 Jest integration tests
docs/superpowers/
  specs/                 Design specs (one per feature)
  plans/                 Implementation plans (one per feature)
```

## Getting Started

Requires two PostgreSQL databases (a free [Neon](https://neon.tech) project works well): `obra_hub_dev` and `obra_hub_test`.

```bash
cd backend
npm install

cp .env.example .env
cp .env.test.example .env.test
# edit .env / .env.test with your database connection strings and a JWT secret

npm run migrate:up          # apply migrations to the dev database
npm run migrate:test:up     # apply migrations to the test database
npm run seed:craft-categories

npm run dev                 # starts the API on the port set in .env
```

## Commands

Run from `backend/`:

```bash
npm test                        # full test suite (jest --runInBand against .env.test)
npm test -- <file>.test.js      # run a single test file
npm run dev                     # nodemon src/server.js
npm run migrate:up              # apply migrations to the dev database
npm run migrate:test:up         # apply migrations to the test database
npm run seed:craft-categories   # seed craft_categories table
npm run seed:admin              # create an admin user (reads ADMIN_PHONE/ADMIN_PASSWORD/ADMIN_EMAIL from .env)
```

## Development Workflow

This repo follows a spec-driven development process: a design spec is written and approved before a plan, and the plan is executed task-by-task with tests written first. See [docs/superpowers/](docs/superpowers/) for the specs and plans behind every feature.
