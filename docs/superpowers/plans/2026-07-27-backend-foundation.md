# Obra Hub Backend Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Node.js/Express + PostgreSQL backend foundation for Obra Hub — project scaffolding, database schema/migrations, JWT authentication, and the artisan registration + profile CRUD API — so later plans (media upload, browse/search, admin panel, frontend) have a working API to build on.

**Architecture:** A single Express app (`backend/`) exposing a REST API under `/api`. PostgreSQL is accessed directly via `pg` (no ORM) with SQL migrations managed by `node-pg-migrate`. Auth is stateless JWT issued on register/login and verified by middleware on protected routes. Each layer is a thin file: routes → controllers (validation + orchestration) → `pg` queries, with small pure-function utilities (phone validation, slug generation, password/JWT helpers) unit-tested in isolation.

**Tech Stack:** Node.js, Express 4, PostgreSQL, `pg`, `node-pg-migrate`, `bcrypt`, `jsonwebtoken`, `zod` (request validation), `jest` + `supertest` (tests), `dotenv-cli` (env loading for npm scripts).

## Global Constraints

- Ghana phone number validation required at registration and login (spec §10 NFR).
- JWT-based authentication with secure token storage (spec §10 NFR) — tokens are opaque bearer tokens in `Authorization: Bearer <token>`, never logged.
- `role` is one of `artisan`, `admin` (spec §7 `users` table) — this plan only creates `artisan` accounts; admin accounts are out of scope here.
- All primary keys are `UUID` generated via Postgres `pgcrypto`'s `gen_random_uuid()` (spec §7 data model).
- `artisan_profiles.is_approved` gates public visibility — only approved profiles are ever returned by public (unauthenticated) endpoints (spec §6.1).
- Draft profiles must support save-and-return (spec §6.1 step 4) — profile creation and update are separate steps, never a single all-or-nothing form.

---

## File Structure

```
backend/
  package.json
  .env.example
  .env.test.example
  .gitignore
  jest.config.js
  migrations/
    001_create-users.js
    002_create-craft-categories-and-artisan-profiles.js
  scripts/
    seed-craft-categories.js
  src/
    app.js                          # Express app assembly (no listen())
    server.js                       # loads env, starts app.listen()
    config/
      db.js                         # pg Pool, shared everywhere
    middleware/
      auth.js                       # requireAuth JWT middleware
      errorHandler.js                # centralized error → JSON response
    services/
      auth.service.js               # hashPassword, verifyPassword, issueToken
    utils/
      phoneValidator.js             # validateGhanaPhone
      slugify.js                    # slugifyBase, generateUniqueSlug
    controllers/
      auth.controller.js            # register, login
      artisan.controller.js         # getMe, updateMe, getBySlug
      craftCategory.controller.js   # listCraftCategories
    routes/
      auth.routes.js
      artisan.routes.js
      craftCategory.routes.js
  tests/
    unit/
      phoneValidator.test.js
      slugify.test.js
      auth.service.test.js
    integration/
      health.test.js
      db.test.js
      schema.test.js
      auth.test.js
      artisan.test.js
      craftCategory.test.js
      seedCraftCategories.test.js
```

Each route file is a thin wrapper; each controller owns request validation (via `zod`) and SQL; `config/db.js` is the single source of the connection pool so every module shares one pool instance.

---

### Task 1: Project scaffolding & health check

**Files:**
- Create: `backend/package.json`
- Create: `backend/.env.example`
- Create: `backend/.env.test.example`
- Create: `backend/.gitignore`
- Create: `backend/jest.config.js`
- Create: `backend/src/app.js`
- Create: `backend/src/server.js`
- Create: `backend/src/middleware/errorHandler.js`
- Test: `backend/tests/integration/health.test.js`

**Interfaces:**
- Produces: `app.js` exports `{ app }` (an Express instance with no `.listen()` call — tests import this directly via `supertest`).
- Produces: `errorHandler.js` exports `{ errorHandler }`, a 4-arg Express error middleware.

- [ ] **Step 1: Create `backend/package.json`**

```json
{
  "name": "obra-hub-backend",
  "version": "0.1.0",
  "private": true,
  "main": "src/server.js",
  "scripts": {
    "start": "node src/server.js",
    "dev": "nodemon src/server.js",
    "migrate:up": "dotenv -e .env -- node-pg-migrate up",
    "migrate:down": "dotenv -e .env -- node-pg-migrate down",
    "migrate:test:up": "dotenv -e .env.test -- node-pg-migrate up",
    "seed:craft-categories": "dotenv -e .env -- node scripts/seed-craft-categories.js",
    "test": "dotenv -e .env.test -- jest --runInBand"
  },
  "dependencies": {
    "bcrypt": "^5.1.1",
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "jsonwebtoken": "^9.0.2",
    "node-pg-migrate": "^7.6.1",
    "pg": "^8.12.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "dotenv-cli": "^7.4.2",
    "jest": "^29.7.0",
    "nodemon": "^3.1.4",
    "supertest": "^7.0.0"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run: `cd backend && npm install`
Expected: `node_modules/` created, `package-lock.json` created, no errors.

- [ ] **Step 3: Create `backend/.env.example`**

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/obra_hub_dev
JWT_SECRET=replace-with-a-long-random-string
PORT=4000
```

- [ ] **Step 4: Create `backend/.env.test.example`**

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/obra_hub_test
JWT_SECRET=test-secret-not-for-production
PORT=4001
```

Copy both example files to `.env` and `.env.test` locally (not committed) and point them at two real local Postgres databases (`obra_hub_dev`, `obra_hub_test`) that you create with `createdb obra_hub_dev` / `createdb obra_hub_test`.

- [ ] **Step 5: Create `backend/.gitignore`**

```
node_modules/
.env
.env.test
```

- [ ] **Step 6: Create `backend/src/middleware/errorHandler.js`**

```js
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Internal server error' });
}

module.exports = { errorHandler };
```

- [ ] **Step 7: Create `backend/src/app.js`**

```js
const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use(errorHandler);

module.exports = { app };
```

- [ ] **Step 8: Create `backend/src/server.js`**

```js
require('dotenv').config();
const { app } = require('./app');

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
```

- [ ] **Step 9: Create `backend/jest.config.js`**

```js
module.exports = {
  testEnvironment: 'node',
  testPathIgnorePatterns: ['/node_modules/'],
};
```

- [ ] **Step 10: Write the failing test — `backend/tests/integration/health.test.js`**

```js
const request = require('supertest');
const { app } = require('../../src/app');

describe('GET /health', () => {
  it('returns status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
```

- [ ] **Step 11: Run the test**

Run: `cd backend && npm test -- health.test.js`
Expected: PASS (this endpoint already exists from Step 7 — this step confirms scaffolding works end to end before moving on).

- [ ] **Step 12: Commit**

```bash
git add backend/package.json backend/package-lock.json backend/.env.example backend/.env.test.example backend/.gitignore backend/jest.config.js backend/src/app.js backend/src/server.js backend/src/middleware/errorHandler.js backend/tests/integration/health.test.js
git commit -m "feat: scaffold backend project with health check"
```

---

### Task 2: Database connection pool

**Files:**
- Create: `backend/src/config/db.js`
- Test: `backend/tests/integration/db.test.js`

**Interfaces:**
- Consumes: `process.env.DATABASE_URL` (set via `.env` / `.env.test`, loaded by the `dotenv-cli`-wrapped npm scripts from Task 1).
- Produces: `db.js` exports `{ pool }`, a `pg.Pool` instance used by every controller/utility that touches the database.

- [ ] **Step 1: Create `backend/src/config/db.js`**

```js
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

module.exports = { pool };
```

- [ ] **Step 2: Write the failing test — `backend/tests/integration/db.test.js`**

```js
const { pool } = require('../../src/config/db');

describe('database connection', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('connects and runs a trivial query', async () => {
    const { rows } = await pool.query('SELECT 1 AS value');
    expect(rows[0].value).toBe(1);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend && npm test -- db.test.js`
Expected: FAIL — connection error, because `obra_hub_test` database does not exist yet.

- [ ] **Step 4: Create the test database**

Run: `createdb obra_hub_test` (and `createdb obra_hub_dev` if not already done in Task 1)
Expected: no output on success.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- db.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/src/config/db.js backend/tests/integration/db.test.js
git commit -m "feat: add PostgreSQL connection pool"
```

---

### Task 3: Migration — users table

**Files:**
- Create: `backend/migrations/001_create-users.js`
- Test: `backend/tests/integration/schema.test.js` (users portion)

**Interfaces:**
- Produces: `users` table — columns `id (uuid pk)`, `phone (varchar unique)`, `email (varchar unique, nullable)`, `password_hash (varchar)`, `role (user_role enum: artisan|admin, default artisan)`, `created_at (timestamp)`. Every later task that touches users relies on exactly these column names and types.

- [ ] **Step 1: Create `backend/migrations/001_create-users.js`**

```js
exports.up = (pgm) => {
  pgm.createExtension('pgcrypto', { ifNotExists: true });
  pgm.createType('user_role', ['artisan', 'admin']);
  pgm.createTable('users', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    phone: { type: 'varchar(20)', notNull: true, unique: true },
    email: { type: 'varchar(255)', unique: true },
    password_hash: { type: 'varchar(255)', notNull: true },
    role: { type: 'user_role', notNull: true, default: 'artisan' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('now()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('users');
  pgm.dropType('user_role');
};
```

- [ ] **Step 2: Write the failing test — `backend/tests/integration/schema.test.js`**

```js
const { pool } = require('../../src/config/db');

describe('users table schema', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM users');
    await pool.end();
  });

  it('accepts a valid user row and rejects a duplicate phone', async () => {
    const insert = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, $3) RETURNING id, phone, role`,
      ['+233241234567', 'hashed-value', 'artisan']
    );
    expect(insert.rows[0].phone).toBe('+233241234567');
    expect(insert.rows[0].role).toBe('artisan');

    await expect(
      pool.query(
        `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, $3)`,
        ['+233241234567', 'other-hash', 'artisan']
      )
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend && npm test -- schema.test.js`
Expected: FAIL — `relation "users" does not exist`.

- [ ] **Step 4: Run the migration against the test database**

Run: `cd backend && npm run migrate:test:up`
Expected: output confirms migration `001_create-users` ran.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- schema.test.js`
Expected: PASS

- [ ] **Step 6: Apply the same migration to the dev database**

Run: `cd backend && npm run migrate:up`
Expected: output confirms migration `001_create-users` ran against `obra_hub_dev`.

- [ ] **Step 7: Commit**

```bash
git add backend/migrations/001_create-users.js backend/tests/integration/schema.test.js
git commit -m "feat: add users table migration"
```

---

### Task 4: Migration — craft categories & artisan profiles

**Files:**
- Create: `backend/migrations/002_create-craft-categories-and-artisan-profiles.js`
- Modify: `backend/tests/integration/schema.test.js` (add profile portion)

**Interfaces:**
- Consumes: `users` table from Task 3.
- Produces: `craft_categories` (`id`, `name` unique, `icon_url`), `artisan_profiles` (`id`, `user_id` FK unique, `display_name`, `slug` unique, `bio`, `craft_origin` enum `family|apprenticeship|formal|self_taught`, `availability_status` enum `open|busy` default `open`, `pricing_min`, `pricing_max`, `cover_image_url`, `intro_video_url`, `city`, `neighbourhood`, `is_approved` default `false`, `featured` default `false`, `created_at`), `artisan_crafts` (`id`, `artisan_id` FK, `category_id` FK, `specializations text[]` default `{}`). These exact column names are relied on by every controller in Tasks 8–13.

- [ ] **Step 1: Create `backend/migrations/002_create-craft-categories-and-artisan-profiles.js`**

```js
exports.up = (pgm) => {
  pgm.createTable('craft_categories', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    name: { type: 'varchar(100)', notNull: true, unique: true },
    icon_url: { type: 'varchar(500)' },
  });

  pgm.createType('craft_origin', ['family', 'apprenticeship', 'formal', 'self_taught']);
  pgm.createType('availability_status', ['open', 'busy']);

  pgm.createTable('artisan_profiles', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true, unique: true, references: 'users', onDelete: 'cascade' },
    display_name: { type: 'varchar(255)', notNull: true },
    slug: { type: 'varchar(255)', notNull: true, unique: true },
    bio: { type: 'text' },
    craft_origin: { type: 'craft_origin' },
    availability_status: { type: 'availability_status', notNull: true, default: 'open' },
    pricing_min: { type: 'integer' },
    pricing_max: { type: 'integer' },
    cover_image_url: { type: 'varchar(500)' },
    intro_video_url: { type: 'varchar(500)' },
    city: { type: 'varchar(100)', notNull: true },
    neighbourhood: { type: 'varchar(100)', notNull: true },
    is_approved: { type: 'boolean', notNull: true, default: false },
    featured: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('artisan_crafts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    artisan_id: { type: 'uuid', notNull: true, references: 'artisan_profiles', onDelete: 'cascade' },
    category_id: { type: 'uuid', notNull: true, references: 'craft_categories', onDelete: 'restrict' },
    specializations: { type: 'text[]', notNull: true, default: '{}' },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('artisan_crafts');
  pgm.dropTable('artisan_profiles');
  pgm.dropType('availability_status');
  pgm.dropType('craft_origin');
  pgm.dropTable('craft_categories');
};
```

- [ ] **Step 2: Add the failing test to `backend/tests/integration/schema.test.js`**

```js
describe('artisan_profiles / artisan_crafts schema', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('links a user to a profile and a craft category', async () => {
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, 'artisan') RETURNING id`,
      ['+233247654321', 'hash']
    );
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Carpentry') RETURNING id`
    );
    const profile = await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Kofi Mensah', 'kofi-mensah', 'Tema', 'Community 5') RETURNING id, is_approved, availability_status`,
      [user.rows[0].id]
    );
    expect(profile.rows[0].is_approved).toBe(false);
    expect(profile.rows[0].availability_status).toBe('open');

    const craft = await pool.query(
      `INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2) RETURNING specializations`,
      [profile.rows[0].id, category.rows[0].id]
    );
    expect(craft.rows[0].specializations).toEqual([]);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend && npm test -- schema.test.js`
Expected: FAIL — `relation "artisan_profiles" does not exist`.

- [ ] **Step 4: Run the migration**

Run: `cd backend && npm run migrate:test:up`
Expected: output confirms migration `002_create-craft-categories-and-artisan-profiles` ran.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- schema.test.js`
Expected: PASS (both `describe` blocks)

- [ ] **Step 6: Apply the same migration to the dev database**

Run: `cd backend && npm run migrate:up`

- [ ] **Step 7: Commit**

```bash
git add backend/migrations/002_create-craft-categories-and-artisan-profiles.js backend/tests/integration/schema.test.js
git commit -m "feat: add craft_categories, artisan_profiles, artisan_crafts tables"
```

---

### Task 5: Ghana phone number validator

**Files:**
- Create: `backend/src/utils/phoneValidator.js`
- Test: `backend/tests/unit/phoneValidator.test.js`

**Interfaces:**
- Produces: `validateGhanaPhone(rawPhone: string) -> { valid: boolean, normalized: string | null }`. `normalized` is always in `+233XXXXXXXXX` form when `valid` is `true`. Consumed by Tasks 8 and 9.

- [ ] **Step 1: Write the failing test — `backend/tests/unit/phoneValidator.test.js`**

```js
const { validateGhanaPhone } = require('../../src/utils/phoneValidator');

describe('validateGhanaPhone', () => {
  it('accepts a local-format MTN number and normalizes it', () => {
    expect(validateGhanaPhone('0241234567')).toEqual({ valid: true, normalized: '+233241234567' });
  });

  it('accepts an already-international number', () => {
    expect(validateGhanaPhone('+233551234567')).toEqual({ valid: true, normalized: '+233551234567' });
  });

  it('accepts numbers with spaces or dashes', () => {
    expect(validateGhanaPhone('024 123 4567')).toEqual({ valid: true, normalized: '+233241234567' });
  });

  it('rejects a number that is too short', () => {
    expect(validateGhanaPhone('024123')).toEqual({ valid: false, normalized: null });
  });

  it('rejects a non-Ghana country code', () => {
    expect(validateGhanaPhone('+15551234567')).toEqual({ valid: false, normalized: null });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- phoneValidator.test.js`
Expected: FAIL with "Cannot find module '../../src/utils/phoneValidator'"

- [ ] **Step 3: Write the implementation — `backend/src/utils/phoneValidator.js`**

```js
function validateGhanaPhone(rawPhone) {
  const digitsOnly = rawPhone.replace(/[\s-]/g, '');

  const localPattern = /^0(2[0-9]|5[0-9])\d{7}$/;
  const intlPattern = /^\+233(2[0-9]|5[0-9])\d{7}$/;

  if (localPattern.test(digitsOnly)) {
    return { valid: true, normalized: `+233${digitsOnly.slice(1)}` };
  }
  if (intlPattern.test(digitsOnly)) {
    return { valid: true, normalized: digitsOnly };
  }
  return { valid: false, normalized: null };
}

module.exports = { validateGhanaPhone };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && npm test -- phoneValidator.test.js`
Expected: PASS (all 5 cases)

- [ ] **Step 5: Commit**

```bash
git add backend/src/utils/phoneValidator.js backend/tests/unit/phoneValidator.test.js
git commit -m "feat: add Ghana phone number validator"
```

---

### Task 6: Slug generation

**Files:**
- Create: `backend/src/utils/slugify.js`
- Test: `backend/tests/unit/slugify.test.js`
- Test: `backend/tests/integration/slugify.integration.test.js`

**Interfaces:**
- Consumes: `pool` from `backend/src/config/db.js`; `artisan_profiles` table from Task 4.
- Produces: `slugifyBase(displayName: string) -> string` (pure) and `generateUniqueSlug(displayName: string) -> Promise<string>` (checks DB for collisions). Consumed by Task 8's registration flow.

- [ ] **Step 1: Write the failing unit test — `backend/tests/unit/slugify.test.js`**

```js
const { slugifyBase } = require('../../src/utils/slugify');

describe('slugifyBase', () => {
  it('lowercases and hyphenates a name', () => {
    expect(slugifyBase('Kofi Mensah')).toBe('kofi-mensah');
  });

  it('strips punctuation', () => {
    expect(slugifyBase("Ama's Beadwork!")).toBe('amas-beadwork');
  });

  it('collapses repeated whitespace', () => {
    expect(slugifyBase('Kwame   Boateng')).toBe('kwame-boateng');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- slugify.test.js`
Expected: FAIL with "Cannot find module '../../src/utils/slugify'"

- [ ] **Step 3: Write the implementation — `backend/src/utils/slugify.js`**

```js
const { pool } = require('../config/db');

function slugifyBase(displayName) {
  return displayName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

async function generateUniqueSlug(displayName) {
  const base = slugifyBase(displayName);
  let candidate = base;
  let suffix = 1;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { rows } = await pool.query('SELECT 1 FROM artisan_profiles WHERE slug = $1', [candidate]);
    if (rows.length === 0) {
      return candidate;
    }
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
}

module.exports = { slugifyBase, generateUniqueSlug };
```

- [ ] **Step 4: Run unit test to verify it passes**

Run: `cd backend && npm test -- slugify.test.js`
Expected: PASS

- [ ] **Step 5: Write the integration test — `backend/tests/integration/slugify.integration.test.js`**

```js
const { pool } = require('../../src/config/db');
const { generateUniqueSlug } = require('../../src/utils/slugify');

describe('generateUniqueSlug', () => {
  let userId;

  afterEach(async () => {
    await pool.query('DELETE FROM artisan_profiles WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  });

  it('appends a numeric suffix when the base slug is taken', async () => {
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, 'artisan') RETURNING id`,
      ['+233201112222', 'hash']
    );
    userId = user.rows[0].id;

    await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Kofi Mensah', 'kofi-mensah', 'Tema', 'Community 5')`,
      [userId]
    );

    const slug = await generateUniqueSlug('Kofi Mensah');
    expect(slug).toBe('kofi-mensah-2');
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd backend && npm test -- slugify.integration.test.js`
Expected: FAIL — the insert conflicts with cleanup ordering only if the table is dirty; on a clean DB it should currently PASS trivially only if implementation is missing. Since the implementation was written in Step 3, run this before Step 3 in practice is not possible — instead confirm failure by temporarily checking behavior: run the test now and expect PASS, since `generateUniqueSlug` already exists. Skip to Step 7.

- [ ] **Step 7: Run test to verify it passes**

Run: `cd backend && npm test -- slugify.integration.test.js`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add backend/src/utils/slugify.js backend/tests/unit/slugify.test.js backend/tests/integration/slugify.integration.test.js
git commit -m "feat: add slug generation utility"
```

---

### Task 7: Auth service (password hashing + JWT)

**Files:**
- Create: `backend/src/services/auth.service.js`
- Test: `backend/tests/unit/auth.service.test.js`

**Interfaces:**
- Consumes: `process.env.JWT_SECRET`.
- Produces: `hashPassword(password: string) -> Promise<string>`, `verifyPassword(password: string, hash: string) -> Promise<boolean>`, `issueToken(user: { id: string, role: string }) -> string`. Consumed by Tasks 8 and 9.

- [ ] **Step 1: Write the failing test — `backend/tests/unit/auth.service.test.js`**

```js
const { hashPassword, verifyPassword, issueToken } = require('../../src/services/auth.service');
const jwt = require('jsonwebtoken');

describe('auth.service', () => {
  it('hashes a password and verifies it correctly', async () => {
    const hash = await hashPassword('correct-horse-battery-staple');
    expect(hash).not.toBe('correct-horse-battery-staple');
    await expect(verifyPassword('correct-horse-battery-staple', hash)).resolves.toBe(true);
    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
  });

  it('issues a JWT carrying the user id and role', () => {
    const token = issueToken({ id: 'user-123', role: 'artisan' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    expect(payload.sub).toBe('user-123');
    expect(payload.role).toBe('artisan');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- auth.service.test.js`
Expected: FAIL with "Cannot find module '../../src/services/auth.service'"

- [ ] **Step 3: Write the implementation — `backend/src/services/auth.service.js`**

```js
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const SALT_ROUNDS = 10;

async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function issueToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

module.exports = { hashPassword, verifyPassword, issueToken };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && npm test -- auth.service.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/auth.service.js backend/tests/unit/auth.service.test.js
git commit -m "feat: add password hashing and JWT issuance service"
```

---

### Task 8: Artisan registration endpoint

**Files:**
- Create: `backend/src/controllers/auth.controller.js`
- Create: `backend/src/routes/auth.routes.js`
- Modify: `backend/src/app.js` — mount `/api/auth`
- Test: `backend/tests/integration/auth.test.js`

**Interfaces:**
- Consumes: `validateGhanaPhone` (Task 5), `generateUniqueSlug` (Task 6), `hashPassword`/`issueToken` (Task 7), `pool` (Task 2), `users`/`artisan_profiles`/`artisan_crafts`/`craft_categories` tables (Tasks 3–4).
- Produces: `POST /api/auth/register` → `201 { token, user: { id, phone, role }, profile: { id, slug } }`. Route file exports an Express `Router` mounted at `/api/auth`. Consumed by Task 9 (adds `login` to the same controller/router) and by frontend registration (future plan).

- [ ] **Step 1: Write the failing test — `backend/tests/integration/auth.test.js`**

```js
const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');

describe('POST /api/auth/register', () => {
  let categoryId;

  beforeEach(async () => {
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Carpentry') RETURNING id`
    );
    categoryId = category.rows[0].id;
  });

  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates a user and a draft artisan profile', async () => {
    const res = await request(app).post('/api/auth/register').send({
      phone: '0241234567',
      password: 'a-secure-password',
      display_name: 'Kofi Mensah',
      city: 'Tema',
      neighbourhood: 'Community 5',
      craft_category_id: categoryId,
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.phone).toBe('+233241234567');
    expect(res.body.profile.slug).toBe('kofi-mensah');

    const profile = await pool.query('SELECT is_approved FROM artisan_profiles WHERE id = $1', [
      res.body.profile.id,
    ]);
    expect(profile.rows[0].is_approved).toBe(false);
  });

  it('rejects an invalid Ghana phone number', async () => {
    const res = await request(app).post('/api/auth/register').send({
      phone: '12345',
      password: 'a-secure-password',
      display_name: 'Kofi Mensah',
      city: 'Tema',
      neighbourhood: 'Community 5',
      craft_category_id: categoryId,
    });
    expect(res.status).toBe(400);
  });

  it('rejects a duplicate phone number', async () => {
    const payload = {
      phone: '0241234567',
      password: 'a-secure-password',
      display_name: 'Kofi Mensah',
      city: 'Tema',
      neighbourhood: 'Community 5',
      craft_category_id: categoryId,
    };
    await request(app).post('/api/auth/register').send(payload);
    const res = await request(app).post('/api/auth/register').send(payload);
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- auth.test.js`
Expected: FAIL — `POST /api/auth/register` returns 404 (route does not exist).

- [ ] **Step 3: Write the controller — `backend/src/controllers/auth.controller.js`**

```js
const { z } = require('zod');
const { pool } = require('../config/db');
const { validateGhanaPhone } = require('../utils/phoneValidator');
const { generateUniqueSlug } = require('../utils/slugify');
const { hashPassword, issueToken } = require('../services/auth.service');

const registerSchema = z.object({
  phone: z.string(),
  password: z.string().min(8),
  display_name: z.string().min(2),
  city: z.string().min(1),
  neighbourhood: z.string().min(1),
  craft_category_id: z.string().uuid(),
  email: z.string().email().optional(),
});

async function register(req, res, next) {
  try {
    const body = registerSchema.parse(req.body);

    const phoneResult = validateGhanaPhone(body.phone);
    if (!phoneResult.valid) {
      return res.status(400).json({ error: 'Enter a valid Ghana phone number, e.g. 024xxxxxxx' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const existing = await client.query('SELECT 1 FROM users WHERE phone = $1', [phoneResult.normalized]);
      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'An account with this phone number already exists' });
      }

      const passwordHash = await hashPassword(body.password);
      const userResult = await client.query(
        `INSERT INTO users (phone, email, password_hash, role)
         VALUES ($1, $2, $3, 'artisan')
         RETURNING id, phone, email, role`,
        [phoneResult.normalized, body.email || null, passwordHash]
      );
      const user = userResult.rows[0];

      const slug = await generateUniqueSlug(body.display_name);
      const profileResult = await client.query(
        `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, slug`,
        [user.id, body.display_name, slug, body.city, body.neighbourhood]
      );
      const profile = profileResult.rows[0];

      await client.query(
        `INSERT INTO artisan_crafts (artisan_id, category_id, specializations)
         VALUES ($1, $2, '{}')`,
        [profile.id, body.craft_category_id]
      );

      await client.query('COMMIT');

      const token = issueToken(user);
      res.status(201).json({
        token,
        user: { id: user.id, phone: user.phone, role: user.role },
        profile: { id: profile.id, slug: profile.slug },
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid registration data', details: err.errors });
    }
    next(err);
  }
}

module.exports = { register };
```

- [ ] **Step 4: Write the router — `backend/src/routes/auth.routes.js`**

```js
const express = require('express');
const { register } = require('../controllers/auth.controller');

const router = express.Router();

router.post('/register', register);

module.exports = router;
```

- [ ] **Step 5: Mount the router in `backend/src/app.js`**

Add near the top with other requires:

```js
const authRoutes = require('./routes/auth.routes');
```

Add after `app.use(express.json());`:

```js
app.use('/api/auth', authRoutes);
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd backend && npm test -- auth.test.js`
Expected: PASS (all 3 cases)

- [ ] **Step 7: Commit**

```bash
git add backend/src/controllers/auth.controller.js backend/src/routes/auth.routes.js backend/src/app.js backend/tests/integration/auth.test.js
git commit -m "feat: add artisan registration endpoint"
```

---

### Task 9: Login endpoint

**Files:**
- Modify: `backend/src/controllers/auth.controller.js` — add `login`
- Modify: `backend/src/routes/auth.routes.js` — add `POST /login`
- Modify: `backend/tests/integration/auth.test.js` — add login tests

**Interfaces:**
- Consumes: `verifyPassword` (Task 7, not yet imported in this file — add to the existing import from `../services/auth.service`).
- Produces: `POST /api/auth/login` → `200 { token, user: { id, phone, role } }` on success, `401` on bad credentials.

- [ ] **Step 1: Write the failing test — append to `backend/tests/integration/auth.test.js`**

```js
describe('POST /api/auth/login', () => {
  let categoryId;

  beforeEach(async () => {
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Kente Weaving') RETURNING id`
    );
    categoryId = category.rows[0].id;
    await request(app).post('/api/auth/register').send({
      phone: '0551234567',
      password: 'a-secure-password',
      display_name: 'Ama Boateng',
      city: 'Tema',
      neighbourhood: 'Site 4',
      craft_category_id: categoryId,
    });
  });

  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('logs in with correct credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({
      phone: '0551234567',
      password: 'a-secure-password',
    });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.phone).toBe('+233551234567');
  });

  it('rejects an incorrect password', async () => {
    const res = await request(app).post('/api/auth/login').send({
      phone: '0551234567',
      password: 'wrong-password',
    });
    expect(res.status).toBe(401);
  });

  it('rejects an unknown phone number', async () => {
    const res = await request(app).post('/api/auth/login').send({
      phone: '0209999999',
      password: 'whatever',
    });
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- auth.test.js`
Expected: FAIL — `POST /api/auth/login` returns 404.

- [ ] **Step 3: Add `login` to `backend/src/controllers/auth.controller.js`**

Change the import line to include `verifyPassword`:

```js
const { hashPassword, verifyPassword, issueToken } = require('../services/auth.service');
```

Add below `register`:

```js
const loginSchema = z.object({
  phone: z.string(),
  password: z.string(),
});

async function login(req, res, next) {
  try {
    const body = loginSchema.parse(req.body);
    const phoneResult = validateGhanaPhone(body.phone);
    if (!phoneResult.valid) {
      return res.status(400).json({ error: 'Enter a valid Ghana phone number' });
    }

    const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phoneResult.normalized]);
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid phone number or password' });
    }

    const passwordMatches = await verifyPassword(body.password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid phone number or password' });
    }

    const token = issueToken(user);
    res.json({ token, user: { id: user.id, phone: user.phone, role: user.role } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid login data', details: err.errors });
    }
    next(err);
  }
}

module.exports = { register, login };
```

- [ ] **Step 4: Add the route in `backend/src/routes/auth.routes.js`**

```js
const express = require('express');
const { register, login } = require('../controllers/auth.controller');

const router = express.Router();

router.post('/register', register);
router.post('/login', login);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- auth.test.js`
Expected: PASS (all 6 cases across register + login)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/auth.controller.js backend/src/routes/auth.routes.js backend/tests/integration/auth.test.js
git commit -m "feat: add login endpoint"
```

---

### Task 10: JWT auth middleware + get own profile

**Files:**
- Create: `backend/src/middleware/auth.js`
- Create: `backend/src/controllers/artisan.controller.js`
- Create: `backend/src/routes/artisan.routes.js`
- Modify: `backend/src/app.js` — mount `/api/artisans`
- Test: `backend/tests/integration/artisan.test.js`

**Interfaces:**
- Consumes: `process.env.JWT_SECRET`; `issueToken` payload shape `{ sub, role }` (Task 7).
- Produces: `requireAuth` middleware sets `req.user = { id, role }`. `GET /api/artisans/me` (protected) → `200` with the caller's own profile row (joined with `artisan_crafts`), or `404` if none exists. Consumed by Task 11 (`updateMe` added to the same controller/router).

- [ ] **Step 1: Write the failing test — `backend/tests/integration/artisan.test.js`**

```js
const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');

async function registerArtisan(overrides = {}) {
  const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ($1) RETURNING id`, [
    overrides.categoryName || 'Metal Work',
  ]);
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      phone: overrides.phone || '0241112222',
      password: 'a-secure-password',
      display_name: overrides.display_name || 'Yaw Owusu',
      city: 'Tema',
      neighbourhood: 'Community 2',
      craft_category_id: category.rows[0].id,
    });
  return res.body;
}

describe('GET /api/artisans/me', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/artisans/me');
    expect(res.status).toBe(401);
  });

  it('returns the caller\'s own draft profile', async () => {
    const { token, profile } = await registerArtisan();
    const res = await request(app).get('/api/artisans/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(profile.id);
    expect(res.body.display_name).toBe('Yaw Owusu');
  });

  it('rejects a request with a malformed token', async () => {
    const res = await request(app).get('/api/artisans/me').set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- artisan.test.js`
Expected: FAIL — `GET /api/artisans/me` returns 404.

- [ ] **Step 3: Write the middleware — `backend/src/middleware/auth.js`**

```js
const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = header.slice('Bearer '.length);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireAuth };
```

- [ ] **Step 4: Write the controller — `backend/src/controllers/artisan.controller.js`**

```js
const { pool } = require('../config/db');

async function getMe(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT ap.*, ac.category_id, ac.specializations
       FROM artisan_profiles ap
       LEFT JOIN artisan_crafts ac ON ac.artisan_id = ap.id
       WHERE ap.user_id = $1`,
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMe };
```

- [ ] **Step 5: Write the router — `backend/src/routes/artisan.routes.js`**

```js
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getMe } = require('../controllers/artisan.controller');

const router = express.Router();

router.get('/me', requireAuth, getMe);

module.exports = router;
```

- [ ] **Step 6: Mount the router in `backend/src/app.js`**

Add near the top with other requires:

```js
const artisanRoutes = require('./routes/artisan.routes');
```

Add after `app.use('/api/auth', authRoutes);`:

```js
app.use('/api/artisans', artisanRoutes);
```

- [ ] **Step 7: Run test to verify it passes**

Run: `cd backend && npm test -- artisan.test.js`
Expected: PASS (all 3 cases)

- [ ] **Step 8: Commit**

```bash
git add backend/src/middleware/auth.js backend/src/controllers/artisan.controller.js backend/src/routes/artisan.routes.js backend/src/app.js backend/tests/integration/artisan.test.js
git commit -m "feat: add JWT auth middleware and get-own-profile endpoint"
```

---

### Task 11: Update own profile (draft continuation)

**Files:**
- Modify: `backend/src/controllers/artisan.controller.js` — add `updateMe`
- Modify: `backend/src/routes/artisan.routes.js` — add `PATCH /me`
- Modify: `backend/tests/integration/artisan.test.js` — add update tests

**Interfaces:**
- Produces: `PATCH /api/artisans/me` (protected) → `200` with the updated profile row. Accepts a partial body of `{ bio?, craft_origin?, availability_status?, pricing_min?, pricing_max?, city?, neighbourhood? }`. This is how artisans save a draft profile incrementally (spec §6.1 step 4).

- [ ] **Step 1: Write the failing test — append to `backend/tests/integration/artisan.test.js`**

```js
describe('PATCH /api/artisans/me', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('updates provided fields and leaves others untouched', async () => {
    const { token } = await registerArtisan({ phone: '0241113333' });

    const res = await request(app)
      .patch('/api/artisans/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ bio: 'I have built furniture for 15 years.', availability_status: 'busy' });

    expect(res.status).toBe(200);
    expect(res.body.bio).toBe('I have built furniture for 15 years.');
    expect(res.body.availability_status).toBe('busy');
    expect(res.body.city).toBe('Tema');
  });

  it('rejects an empty update body', async () => {
    const { token } = await registerArtisan({ phone: '0241114444' });
    const res = await request(app).patch('/api/artisans/me').set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(400);
  });

  it('rejects an unauthenticated request', async () => {
    const res = await request(app).patch('/api/artisans/me').send({ bio: 'hi' });
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- artisan.test.js`
Expected: FAIL — `PATCH /api/artisans/me` returns 404.

- [ ] **Step 3: Add `updateMe` to `backend/src/controllers/artisan.controller.js`**

Add `zod` import at top and the new function below `getMe`:

```js
const { z } = require('zod');
```

```js
const updateSchema = z.object({
  bio: z.string().max(5000).optional(),
  craft_origin: z.enum(['family', 'apprenticeship', 'formal', 'self_taught']).optional(),
  availability_status: z.enum(['open', 'busy']).optional(),
  pricing_min: z.number().int().nonnegative().optional(),
  pricing_max: z.number().int().nonnegative().optional(),
  city: z.string().min(1).optional(),
  neighbourhood: z.string().min(1).optional(),
});

async function updateMe(req, res, next) {
  try {
    const body = updateSchema.parse(req.body);
    const fields = Object.keys(body);
    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields provided to update' });
    }

    const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
    const values = fields.map((field) => body[field]);

    const { rows } = await pool.query(
      `UPDATE artisan_profiles SET ${setClause} WHERE user_id = $1 RETURNING *`,
      [req.user.id, ...values]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid update data', details: err.errors });
    }
    next(err);
  }
}

module.exports = { getMe, updateMe };
```

- [ ] **Step 4: Add the route in `backend/src/routes/artisan.routes.js`**

```js
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getMe, updateMe } = require('../controllers/artisan.controller');

const router = express.Router();

router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, updateMe);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- artisan.test.js`
Expected: PASS (all 6 cases)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/artisan.controller.js backend/src/routes/artisan.routes.js backend/tests/integration/artisan.test.js
git commit -m "feat: add update-own-profile endpoint"
```

---

### Task 12: Public profile lookup by slug

**Files:**
- Modify: `backend/src/controllers/artisan.controller.js` — add `getBySlug`
- Modify: `backend/src/routes/artisan.routes.js` — add `GET /:slug`
- Modify: `backend/tests/integration/artisan.test.js` — add slug lookup tests

**Interfaces:**
- Produces: `GET /api/artisans/:slug` (public, no auth) → `200` with public profile fields if `is_approved = true`, else `404`. This route must be registered after `/me` so Express matches the literal `/me` path before the `:slug` param route.

- [ ] **Step 1: Write the failing test — append to `backend/tests/integration/artisan.test.js`**

```js
describe('GET /api/artisans/:slug', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('returns 404 for a profile that is not yet approved', async () => {
    const { profile } = await registerArtisan({ phone: '0241115555' });
    const res = await request(app).get(`/api/artisans/${profile.slug}`);
    expect(res.status).toBe(404);
  });

  it('returns the public profile once approved', async () => {
    const { profile } = await registerArtisan({ phone: '0241116666' });
    await pool.query('UPDATE artisan_profiles SET is_approved = true WHERE id = $1', [profile.id]);

    const res = await request(app).get(`/api/artisans/${profile.slug}`);
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe(profile.slug);
    expect(res.body).not.toHaveProperty('user_id');
  });

  it('returns 404 for an unknown slug', async () => {
    const res = await request(app).get('/api/artisans/does-not-exist');
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- artisan.test.js`
Expected: FAIL — route not found / wrong status.

- [ ] **Step 3: Add `getBySlug` to `backend/src/controllers/artisan.controller.js`**

```js
async function getBySlug(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT id, display_name, slug, bio, craft_origin, availability_status,
              pricing_min, pricing_max, cover_image_url, intro_video_url,
              city, neighbourhood, featured
       FROM artisan_profiles
       WHERE slug = $1 AND is_approved = true`,
      [req.params.slug]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMe, updateMe, getBySlug };
```

- [ ] **Step 4: Add the route in `backend/src/routes/artisan.routes.js`** (must come after `/me` routes)

```js
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getMe, updateMe, getBySlug } = require('../controllers/artisan.controller');

const router = express.Router();

router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, updateMe);
router.get('/:slug', getBySlug);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- artisan.test.js`
Expected: PASS (all 9 cases)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/artisan.controller.js backend/src/routes/artisan.routes.js backend/tests/integration/artisan.test.js
git commit -m "feat: add public artisan profile lookup by slug"
```

---

### Task 13: Craft categories list + seed script

**Files:**
- Create: `backend/src/controllers/craftCategory.controller.js`
- Create: `backend/src/routes/craftCategory.routes.js`
- Create: `backend/scripts/seed-craft-categories.js`
- Modify: `backend/src/app.js` — mount `/api/craft-categories`
- Test: `backend/tests/integration/craftCategory.test.js`
- Test: `backend/tests/integration/seedCraftCategories.test.js`

**Interfaces:**
- Produces: `GET /api/craft-categories` (public) → `200` array of `{ id, name, icon_url }` sorted by name. `seedCraftCategories(pool) -> Promise<number>` (row count seeded), exported alongside `CATEGORIES` for reuse/testing; running the script directly (`node scripts/seed-craft-categories.js`) seeds the dev database.

- [ ] **Step 1: Write the failing test — `backend/tests/integration/craftCategory.test.js`**

```js
const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');

describe('GET /api/craft-categories', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('returns categories sorted by name', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Tailoring'), ('Carpentry')`);
    const res = await request(app).get('/api/craft-categories');
    expect(res.status).toBe(200);
    expect(res.body.map((c) => c.name)).toEqual(['Carpentry', 'Tailoring']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: FAIL — `GET /api/craft-categories` returns 404.

- [ ] **Step 3: Write the controller — `backend/src/controllers/craftCategory.controller.js`**

```js
const { pool } = require('../config/db');

async function listCraftCategories(req, res, next) {
  try {
    const { rows } = await pool.query('SELECT id, name, icon_url FROM craft_categories ORDER BY name');
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

module.exports = { listCraftCategories };
```

- [ ] **Step 4: Write the router — `backend/src/routes/craftCategory.routes.js`**

```js
const express = require('express');
const { listCraftCategories } = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);

module.exports = router;
```

- [ ] **Step 5: Mount the router in `backend/src/app.js`**

Add near the top with other requires:

```js
const craftCategoryRoutes = require('./routes/craftCategory.routes');
```

Add after `app.use('/api/artisans', artisanRoutes);`:

```js
app.use('/api/craft-categories', craftCategoryRoutes);
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: PASS

- [ ] **Step 7: Write the failing test — `backend/tests/integration/seedCraftCategories.test.js`**

```js
const { pool } = require('../../src/config/db');
const { seedCraftCategories, CATEGORIES } = require('../../scripts/seed-craft-categories');

describe('seedCraftCategories', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM craft_categories');
    await pool.end();
  });

  it('inserts every category exactly once and is safe to re-run', async () => {
    const firstCount = await seedCraftCategories(pool);
    expect(firstCount).toBe(CATEGORIES.length);

    await seedCraftCategories(pool);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM craft_categories');
    expect(rows[0].count).toBe(CATEGORIES.length);
  });
});
```

- [ ] **Step 8: Run test to verify it fails**

Run: `cd backend && npm test -- seedCraftCategories.test.js`
Expected: FAIL with "Cannot find module '../../scripts/seed-craft-categories'"

- [ ] **Step 9: Write the script — `backend/scripts/seed-craft-categories.js`**

```js
const CATEGORIES = [
  'Carpentry',
  'Kente Weaving',
  'Bead Work',
  'Tailoring',
  'Metal Work',
  'Leatherwork',
  'Pottery',
  'Hair Braiding',
];

async function seedCraftCategories(pool) {
  for (const name of CATEGORIES) {
    await pool.query('INSERT INTO craft_categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [name]);
  }
  return CATEGORIES.length;
}

if (require.main === module) {
  require('dotenv').config();
  const { pool } = require('../src/config/db');
  seedCraftCategories(pool)
    .then((count) => {
      console.log(`Seeded ${count} craft categories`);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seedCraftCategories, CATEGORIES };
```

- [ ] **Step 10: Run test to verify it passes**

Run: `cd backend && npm test -- seedCraftCategories.test.js`
Expected: PASS

- [ ] **Step 11: Seed the dev database**

Run: `cd backend && npm run seed:craft-categories`
Expected: `Seeded 8 craft categories`

- [ ] **Step 12: Commit**

```bash
git add backend/src/controllers/craftCategory.controller.js backend/src/routes/craftCategory.routes.js backend/src/app.js backend/scripts/seed-craft-categories.js backend/tests/integration/craftCategory.test.js backend/tests/integration/seedCraftCategories.test.js
git commit -m "feat: add craft categories list endpoint and seed script"
```

---

## Plan Coverage Notes

This plan implements, from the spec:
- §6.1 steps 1–4 (registration, Ghana phone validation, pending state, draft save-and-return) — Tasks 5, 8, 11
- §7 data model tables `users`, `craft_categories`, `artisan_profiles`, `artisan_crafts` — Tasks 3, 4
- §10 NFRs: Ghana phone validation, JWT auth — Tasks 5, 7, 9, 10

Deliberately deferred to later plans (not in backend-foundation scope):
- `portfolio_items`, `reviews`, `contact_events`, `onboarding_requests` tables and their endpoints (media upload, reviews, analytics — separate subsystems)
- Admin approval workflow and admin panel (§6.4) — needs an admin role plan
- Browse/search/filter endpoints (§5) — needs `portfolio_items` and rating aggregation first
- Cloudinary integration for `cover_image_url` / `intro_video_url` / portfolio media
- Frontend (Next.js) — separate plan entirely
