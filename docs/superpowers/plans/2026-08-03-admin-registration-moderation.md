# Admin Registration Moderation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give admins a way to log in, list artisan registrations by status, and approve or reject them with a required reason — the first slice of the admin panel (spec §6.4).

**Architecture:** Pure application-layer work on the existing Express/PostgreSQL backend — no new tables or migrations. A one-off seed script bootstraps the first admin account; a `requireAdmin` middleware composes after the existing `requireAuth`; a new `admin.controller.js`/`admin.routes.js` pair exposes list/detail/approve/reject endpoints under `/api/admin/artisans`, all built on the `profile_status`/`rejection_reason` columns already on `artisan_profiles`.

**Tech Stack:** Node.js, Express 4, PostgreSQL via `pg` (no ORM), `bcrypt`, `jsonwebtoken`, `zod`, `jest` + `supertest`, `dotenv-cli`.

## Global Constraints

- Admin panel access restricted to `role = 'admin'` only (spec §10 NFR).
- Rejections must include a specific, actionable reason — never just "rejected" (spec §6.3). The reject endpoint's `reason` field is required and non-empty.
- `profile_status` is one of `pending`, `live`, `rejected` (existing enum from migration `004`); `rejection_reason` is a nullable `text` column on the same table.
- JWT payload shape is `{ sub: userId, role }`; `requireAuth` sets `req.user = { id, role }` — already implemented, unchanged by this plan.
- No new tables or migrations in this plan — everything builds on the existing schema.
- Approve/reject/list endpoints are the only scope here — craft category management, featured-slot management, analytics, and admin edit/assist on profile content are explicitly deferred (see spec §"Explicitly out of scope").

---

## File Structure

```
backend/
  package.json                          # Modify: add seed:admin script
  scripts/
    seed-admin.js                        # Create: admin bootstrap
  src/
    middleware/
      auth.js                            # Modify: add requireAdmin
    controllers/
      admin.controller.js                # Create: listArtisans, getArtisanById, approveArtisan, rejectArtisan
    routes/
      admin.routes.js                    # Create: mounts the four admin endpoints
    app.js                               # Modify: mount /api/admin/artisans
  tests/
    unit/
      requireAdmin.test.js               # Create
    integration/
      seedAdmin.test.js                  # Create
      admin.test.js                      # Create
```

Each new route file is a thin wrapper; `admin.controller.js` owns request validation (via `zod`) and SQL, following the exact pattern of the existing `artisan.controller.js`.

---

### Task 1: Admin bootstrap seed script

**Files:**
- Create: `backend/scripts/seed-admin.js`
- Modify: `backend/package.json` (add `seed:admin` script)
- Test: `backend/tests/integration/seedAdmin.test.js`

**Interfaces:**
- Consumes: `validateGhanaPhone` (`backend/src/utils/phoneValidator.js`), `hashPassword` (`backend/src/services/auth.service.js`), `pool` (`backend/src/config/db.js`).
- Produces: `seedAdmin(pool, { phone, password, email }) -> Promise<string | null>` — resolves to the new user's `id` if created, or `null` if a user with that phone already exists (idempotent, safe to re-run). Rejects if `phone` fails `validateGhanaPhone`. Exported alongside a `require.main === module` direct-execution path that reads `ADMIN_PHONE`, `ADMIN_PASSWORD`, `ADMIN_EMAIL` from the environment. Not consumed by any other task in this plan — it's a standalone operational script, same as `seed-craft-categories.js`.

- [x] **Step 1: Write the failing test — `backend/tests/integration/seedAdmin.test.js`**

```js
const { pool } = require('../../src/config/db');
const { seedAdmin } = require('../../scripts/seed-admin');

describe('seedAdmin', () => {
  afterEach(async () => {
    await pool.query("DELETE FROM users WHERE phone = '+233241119999'");
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates an admin user with a hashed password and normalized phone', async () => {
    const userId = await seedAdmin(pool, {
      phone: '0241119999',
      password: 'a-secure-admin-password',
      email: 'admin@example.com',
    });
    expect(userId).toEqual(expect.any(String));

    const { rows } = await pool.query('SELECT phone, role, password_hash FROM users WHERE id = $1', [
      userId,
    ]);
    expect(rows[0].phone).toBe('+233241119999');
    expect(rows[0].role).toBe('admin');
    expect(rows[0].password_hash).not.toBe('a-secure-admin-password');
  });

  it('is idempotent -- re-running with the same phone makes no changes', async () => {
    await seedAdmin(pool, {
      phone: '0241119999',
      password: 'a-secure-admin-password',
    });
    const secondRun = await seedAdmin(pool, {
      phone: '0241119999',
      password: 'a-different-password',
    });
    expect(secondRun).toBeNull();

    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users WHERE phone = $1', [
      '+233241119999',
    ]);
    expect(rows[0].count).toBe(1);
  });

  it('rejects an invalid Ghana phone number', async () => {
    await expect(
      seedAdmin(pool, { phone: '12345', password: 'a-secure-admin-password' })
    ).rejects.toThrow('Invalid Ghana phone number');
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- seedAdmin.test.js`
Expected: FAIL with "Cannot find module '../../scripts/seed-admin'"

- [x] **Step 3: Write the implementation — `backend/scripts/seed-admin.js`**

```js
const { validateGhanaPhone } = require('../src/utils/phoneValidator');
const { hashPassword } = require('../src/services/auth.service');

async function seedAdmin(pool, { phone, password, email }) {
  const phoneResult = validateGhanaPhone(phone);
  if (!phoneResult.valid) {
    throw new Error(`Invalid Ghana phone number: ${phone}`);
  }

  const passwordHash = await hashPassword(password);
  const { rows } = await pool.query(
    `INSERT INTO users (phone, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (phone) DO NOTHING
     RETURNING id`,
    [phoneResult.normalized, email || null, passwordHash]
  );

  return rows[0]?.id ?? null;
}

if (require.main === module) {
  require('dotenv').config();
  const { pool } = require('../src/config/db');
  seedAdmin(pool, {
    phone: process.env.ADMIN_PHONE,
    password: process.env.ADMIN_PASSWORD,
    email: process.env.ADMIN_EMAIL,
  })
    .then((userId) => {
      if (userId) {
        console.log(`Created admin user ${userId}`);
      } else {
        console.log('Admin user already exists, no changes made');
      }
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seedAdmin };
```

- [x] **Step 4: Add the npm script — `backend/package.json`**

Add to `"scripts"`, alongside the existing `seed:craft-categories` line:

```json
"seed:admin": "dotenv -e .env -- node scripts/seed-admin.js",
```

- [x] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- seedAdmin.test.js`
Expected: PASS (all 3 cases)

- [x] **Step 6: Commit**

```bash
git add backend/scripts/seed-admin.js backend/package.json backend/tests/integration/seedAdmin.test.js
git commit -m "feat: add admin bootstrap seed script"
```

---

### Task 2: `requireAdmin` middleware

**Files:**
- Modify: `backend/src/middleware/auth.js` — add `requireAdmin`
- Test: `backend/tests/unit/requireAdmin.test.js`

**Interfaces:**
- Consumes: `req.user` as set by the existing `requireAuth` (`{ id, role }`) — this task does not touch `requireAuth` itself.
- Produces: `requireAdmin(req, res, next)`, an Express middleware that responds `403 { error: 'Admin access required' }` when `req.user.role !== 'admin'`, otherwise calls `next()`. Exported alongside `requireAuth` from the same file. Consumed by Task 3's `admin.routes.js` as `router.get('/', requireAuth, requireAdmin, listArtisans)`.

- [x] **Step 1: Write the failing test — `backend/tests/unit/requireAdmin.test.js`**

```js
const { requireAdmin } = require('../../src/middleware/auth');

describe('requireAdmin', () => {
  it('calls next when the caller is an admin', () => {
    const req = { user: { id: 'user-1', role: 'admin' } };
    const res = { status: jest.fn(), json: jest.fn() };
    const next = jest.fn();

    requireAdmin(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects a non-admin caller with 403', () => {
    const req = { user: { id: 'user-1', role: 'artisan' } };
    const statusMock = jest.fn().mockReturnThis();
    const jsonMock = jest.fn();
    const res = { status: statusMock, json: jsonMock };
    const next = jest.fn();

    requireAdmin(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(statusMock).toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Admin access required' });
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- requireAdmin.test.js`
Expected: FAIL with "requireAdmin is not a function" (or similar — the export doesn't exist yet)

- [x] **Step 3: Add `requireAdmin` to `backend/src/middleware/auth.js`**

The file currently ends with:

```js
module.exports = { requireAuth };
```

Add the new function above that line, and update the export:

```js
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
```

- [x] **Step 4: Run test to verify it passes**

Run: `cd backend && npm test -- requireAdmin.test.js`
Expected: PASS (both cases)

- [x] **Step 5: Commit**

```bash
git add backend/src/middleware/auth.js backend/tests/unit/requireAdmin.test.js
git commit -m "feat: add requireAdmin middleware"
```

---

### Task 3: List artisan registrations (`GET /api/admin/artisans`)

**Files:**
- Create: `backend/src/controllers/admin.controller.js`
- Create: `backend/src/routes/admin.routes.js`
- Modify: `backend/src/app.js` — mount `/api/admin/artisans`
- Test: `backend/tests/integration/admin.test.js`

**Interfaces:**
- Consumes: `requireAuth`, `requireAdmin` (Task 2, `backend/src/middleware/auth.js`); `pool` (`backend/src/config/db.js`); `issueToken` (`backend/src/services/auth.service.js`, used only by tests to mint admin/artisan tokens directly — `requireAuth` verifies the JWT signature and reads `role` from its payload, so no admin user needs to exist in the database for these tests).
- Produces: `GET /api/admin/artisans?status=&limit=&offset=` → `200 { data: [...], total: N }`. Each item in `data` has the shape `{ id, user_id, display_name, slug, bio, craft_origin, availability_status, pricing_min, pricing_max, cover_image_url, intro_video_url, city, neighbourhood, profile_status, rejection_reason, featured, created_at, crafts: [{ category_id, specializations }, ...] }`. `admin.controller.js` exports `{ listArtisans }` (grows in later tasks); `admin.routes.js` exports an Express `Router` mounted at `/api/admin/artisans`. Consumed by Task 4 (adds `getArtisanById` to the same controller/router).

- [x] **Step 1: Write the failing test — `backend/tests/integration/admin.test.js`**

```js
const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');
const { issueToken } = require('../../src/services/auth.service');

const adminToken = issueToken({ id: '00000000-0000-0000-0000-000000000001', role: 'admin' });
const artisanToken = issueToken({ id: '00000000-0000-0000-0000-000000000002', role: 'artisan' });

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

afterAll(async () => {
  await pool.end();
});

describe('GET /api/admin/artisans', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/admin/artisans');
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .get('/api/admin/artisans')
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('defaults to listing pending profiles', async () => {
    const { profile: pendingProfile } = await registerArtisan({
      phone: '0241113333',
      categoryName: 'Metal Work 1',
    });
    const { profile: liveProfile } = await registerArtisan({
      phone: '0241114444',
      display_name: 'Ama Boateng',
      categoryName: 'Metal Work 2',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [
      liveProfile.id,
    ]);

    const res = await request(app)
      .get('/api/admin/artisans')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(pendingProfile.id);
    expect(res.body.data[0].crafts).toEqual([
      { category_id: expect.any(String), specializations: [] },
    ]);
    expect(res.body.total).toBe(1);
  });

  it('filters by an explicit status', async () => {
    const { profile: liveProfile } = await registerArtisan({
      phone: '0241115555',
      categoryName: 'Metal Work 3',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [
      liveProfile.id,
    ]);
    await registerArtisan({
      phone: '0241116666',
      display_name: 'Ama Boateng',
      categoryName: 'Metal Work 4',
    });

    const res = await request(app)
      .get('/api/admin/artisans?status=live')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(liveProfile.id);
  });

  it('returns every profile when status=all', async () => {
    await registerArtisan({ phone: '0241117777', categoryName: 'Metal Work 5' });
    await registerArtisan({
      phone: '0241118888',
      display_name: 'Ama Boateng',
      categoryName: 'Metal Work 6',
    });

    const res = await request(app)
      .get('/api/admin/artisans?status=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBe(2);
  });

  it('paginates with limit and offset', async () => {
    await registerArtisan({
      phone: '0241119991',
      display_name: 'Artisan One',
      categoryName: 'Metal Work 7',
    });
    await registerArtisan({
      phone: '0241119992',
      display_name: 'Artisan Two',
      categoryName: 'Metal Work 8',
    });
    await registerArtisan({
      phone: '0241119993',
      display_name: 'Artisan Three',
      categoryName: 'Metal Work 9',
    });

    const res = await request(app)
      .get('/api/admin/artisans?status=all&limit=2&offset=1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBe(3);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- admin.test.js`
Expected: FAIL — `GET /api/admin/artisans` returns 404 (route does not exist).

- [x] **Step 3: Write the controller — `backend/src/controllers/admin.controller.js`**

```js
const { z } = require('zod');
const { pool } = require('../config/db');

const PROFILE_FIELDS = `id, user_id, display_name, slug, bio, craft_origin, availability_status,
       pricing_min, pricing_max, cover_image_url, intro_video_url,
       city, neighbourhood, profile_status, rejection_reason, featured, created_at`;

async function attachCrafts(profiles) {
  if (profiles.length === 0) {
    return profiles;
  }
  const ids = profiles.map((profile) => profile.id);
  const { rows: crafts } = await pool.query(
    `SELECT artisan_id, category_id, specializations FROM artisan_crafts WHERE artisan_id = ANY($1::uuid[])`,
    [ids]
  );
  const craftsByArtisan = new Map();
  for (const craft of crafts) {
    const existing = craftsByArtisan.get(craft.artisan_id) || [];
    existing.push({ category_id: craft.category_id, specializations: craft.specializations });
    craftsByArtisan.set(craft.artisan_id, existing);
  }
  return profiles.map((profile) => ({
    ...profile,
    crafts: craftsByArtisan.get(profile.id) || [],
  }));
}

const listQuerySchema = z.object({
  status: z.enum(['pending', 'live', 'rejected', 'all']).default('pending'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

async function listArtisans(req, res, next) {
  try {
    const { status, limit, offset } = listQuerySchema.parse(req.query);

    const whereClause = status === 'all' ? '' : 'WHERE profile_status = $1';
    const filterParams = status === 'all' ? [] : [status];

    const totalResult = await pool.query(
      `SELECT COUNT(*)::int AS count FROM artisan_profiles ${whereClause}`,
      filterParams
    );

    const dataResult = await pool.query(
      `SELECT ${PROFILE_FIELDS} FROM artisan_profiles ${whereClause}
       ORDER BY created_at ASC
       LIMIT $${filterParams.length + 1} OFFSET $${filterParams.length + 2}`,
      [...filterParams, limit, offset]
    );

    const data = await attachCrafts(dataResult.rows);

    res.json({ data, total: totalResult.rows[0].count });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid query parameters', details: err.errors });
    }
    next(err);
  }
}

module.exports = { listArtisans };
```

- [x] **Step 4: Write the router — `backend/src/routes/admin.routes.js`**

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listArtisans } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);

module.exports = router;
```

- [x] **Step 5: Mount the router in `backend/src/app.js`**

Add near the top with the other route requires:

```js
const adminRoutes = require('./routes/admin.routes');
```

Add after the existing `app.use('/api/craft-categories', craftCategoryRoutes);`:

```js
app.use('/api/admin/artisans', adminRoutes);
```

- [x] **Step 6: Run test to verify it passes**

Run: `cd backend && npm test -- admin.test.js`
Expected: PASS (all 6 cases)

- [x] **Step 7: Commit**

```bash
git add backend/src/controllers/admin.controller.js backend/src/routes/admin.routes.js backend/src/app.js backend/tests/integration/admin.test.js
git commit -m "feat: add admin artisan listing endpoint"
```

---

### Task 4: Single profile lookup (`GET /api/admin/artisans/:id`)

**Files:**
- Modify: `backend/src/controllers/admin.controller.js` — add `getArtisanById`
- Modify: `backend/src/routes/admin.routes.js` — add `GET /:id`
- Modify: `backend/tests/integration/admin.test.js` — add detail tests

**Interfaces:**
- Consumes: `PROFILE_FIELDS`, `attachCrafts` (both already defined in `admin.controller.js` from Task 3 — reuse them directly, no new imports).
- Produces: `GET /api/admin/artisans/:id` (protected) → `200` with the same row shape as one item from Task 3's `data` array, or `404` if `:id` doesn't match any `artisan_profiles.id`.

- [x] **Step 1: Write the failing test — append to `backend/tests/integration/admin.test.js`**

```js
describe('GET /api/admin/artisans/:id', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/admin/artisans/00000000-0000-0000-0000-000000000099');
    expect(res.status).toBe(401);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .get('/api/admin/artisans/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('returns the profile with its crafts', async () => {
    const { profile } = await registerArtisan({ phone: '0241121111' });

    const res = await request(app)
      .get(`/api/admin/artisans/${profile.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(profile.id);
    expect(res.body.profile_status).toBe('pending');
    expect(res.body.crafts).toHaveLength(1);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- admin.test.js`
Expected: FAIL — `GET /api/admin/artisans/:id` returns 404 from Express's default handler (no matching route), which happens to share a status code with the "unknown id" case — verify by checking the response body is Express's default HTML/text, not the controller's `{ error: 'Artisan profile not found' }` JSON, confirming the route truly doesn't exist yet.

- [x] **Step 3: Add `getArtisanById` to `backend/src/controllers/admin.controller.js`**

Add below `attachCrafts`, above `module.exports`:

```js
async function getArtisanById(req, res, next) {
  try {
    const { rows } = await pool.query(`SELECT ${PROFILE_FIELDS} FROM artisan_profiles WHERE id = $1`, [
      req.params.id,
    ]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    const [profile] = await attachCrafts(rows);
    res.json(profile);
  } catch (err) {
    next(err);
  }
}

module.exports = { listArtisans, getArtisanById };
```

(This replaces the file's existing `module.exports = { listArtisans };` line.)

- [x] **Step 4: Add the route in `backend/src/routes/admin.routes.js`**

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listArtisans, getArtisanById } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);

module.exports = router;
```

- [x] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- admin.test.js`
Expected: PASS (all 9 cases)

- [x] **Step 6: Commit**

```bash
git add backend/src/controllers/admin.controller.js backend/src/routes/admin.routes.js backend/tests/integration/admin.test.js
git commit -m "feat: add admin single artisan profile lookup"
```

---

### Task 5: Approve endpoint (`PATCH /api/admin/artisans/:id/approve`)

**Files:**
- Modify: `backend/src/controllers/admin.controller.js` — add `approveArtisan`
- Modify: `backend/src/routes/admin.routes.js` — add `PATCH /:id/approve`
- Modify: `backend/tests/integration/admin.test.js` — add approve tests

**Interfaces:**
- Produces: `PATCH /api/admin/artisans/:id/approve` (protected, no request body) → `200` with the updated profile row (same shape as Task 3/4). Sets `profile_status = 'live'` and `rejection_reason = NULL`. `404` if `:id` not found. Allowed from any current `profile_status` (pending, live, or rejected) — no transition restrictions.

- [x] **Step 1: Write the failing test — append to `backend/tests/integration/admin.test.js`**

```js
describe('PATCH /api/admin/artisans/:id/approve', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a non-admin token', async () => {
    const { profile } = await registerArtisan({ phone: '0241122222' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/approve`)
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/00000000-0000-0000-0000-000000000099/approve')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('sets a pending profile to live', async () => {
    const { profile } = await registerArtisan({ phone: '0241123333' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('live');
    expect(res.body.rejection_reason).toBeNull();
  });

  it('clears a prior rejection reason when re-approving', async () => {
    const { profile } = await registerArtisan({ phone: '0241124444' });
    await pool.query(
      "UPDATE artisan_profiles SET profile_status = 'rejected', rejection_reason = 'Missing photos' WHERE id = $1",
      [profile.id]
    );

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('live');
    expect(res.body.rejection_reason).toBeNull();
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- admin.test.js`
Expected: FAIL — `PATCH /api/admin/artisans/:id/approve` returns 404 (route does not exist).

- [x] **Step 3: Add `approveArtisan` to `backend/src/controllers/admin.controller.js`**

Add below `getArtisanById`, above `module.exports`:

```js
async function approveArtisan(req, res, next) {
  try {
    const { rows } = await pool.query(
      `UPDATE artisan_profiles
       SET profile_status = 'live', rejection_reason = NULL
       WHERE id = $1
       RETURNING ${PROFILE_FIELDS}`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    const [profile] = await attachCrafts(rows);
    res.json(profile);
  } catch (err) {
    next(err);
  }
}

module.exports = { listArtisans, getArtisanById, approveArtisan };
```

- [x] **Step 4: Add the route in `backend/src/routes/admin.routes.js`**

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listArtisans, getArtisanById, approveArtisan } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);
router.patch('/:id/approve', requireAuth, requireAdmin, approveArtisan);

module.exports = router;
```

- [x] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- admin.test.js`
Expected: PASS (all 13 cases)

- [x] **Step 6: Commit**

```bash
git add backend/src/controllers/admin.controller.js backend/src/routes/admin.routes.js backend/tests/integration/admin.test.js
git commit -m "feat: add admin approve-artisan endpoint"
```

---

### Task 6: Reject endpoint (`PATCH /api/admin/artisans/:id/reject`)

**Files:**
- Modify: `backend/src/controllers/admin.controller.js` — add `rejectArtisan`
- Modify: `backend/src/routes/admin.routes.js` — add `PATCH /:id/reject`
- Modify: `backend/tests/integration/admin.test.js` — add reject tests

**Interfaces:**
- Produces: `PATCH /api/admin/artisans/:id/reject` (protected) → `200` with the updated profile row on success. Request body `{ reason: string }`, required and non-empty — `400 { error: 'A rejection reason is required', details: [...] }` if missing or empty. Sets `profile_status = 'rejected'` and `rejection_reason = reason`. `404` if `:id` not found. Allowed from any current `profile_status` — no transition restrictions.

- [x] **Step 1: Write the failing test — append to `backend/tests/integration/admin.test.js`**

```js
describe('PATCH /api/admin/artisans/:id/reject', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a non-admin token', async () => {
    const { profile } = await registerArtisan({ phone: '0241125555' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ reason: 'Missing photos' });
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/00000000-0000-0000-0000-000000000099/reject')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Missing photos' });
    expect(res.status).toBe(404);
  });

  it('rejects with a 400 when reason is missing', async () => {
    const { profile } = await registerArtisan({ phone: '0241126666' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('rejects with a 400 when reason is an empty string', async () => {
    const { profile } = await registerArtisan({ phone: '0241127777' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: '' });
    expect(res.status).toBe(400);
  });

  it('rejects a pending profile with a reason', async () => {
    const { profile } = await registerArtisan({ phone: '0241128888' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Missing at least 2 portfolio photos' });
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('rejected');
    expect(res.body.rejection_reason).toBe('Missing at least 2 portfolio photos');
  });

  it('allows rejecting an already-live profile', async () => {
    const { profile } = await registerArtisan({ phone: '0241129999' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [profile.id]);

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Reported for misrepresentation' });
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('rejected');
    expect(res.body.rejection_reason).toBe('Reported for misrepresentation');
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- admin.test.js`
Expected: FAIL — `PATCH /api/admin/artisans/:id/reject` returns 404 (route does not exist).

- [x] **Step 3: Add `rejectArtisan` to `backend/src/controllers/admin.controller.js`**

`z` is already imported at the top of this file (from Task 3). Add below `approveArtisan`, above `module.exports`:

```js
const rejectSchema = z.object({
  reason: z.string().min(1, 'A rejection reason is required'),
});

async function rejectArtisan(req, res, next) {
  try {
    const { reason } = rejectSchema.parse(req.body);
    const { rows } = await pool.query(
      `UPDATE artisan_profiles
       SET profile_status = 'rejected', rejection_reason = $2
       WHERE id = $1
       RETURNING ${PROFILE_FIELDS}`,
      [req.params.id, reason]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    const [profile] = await attachCrafts(rows);
    res.json(profile);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'A rejection reason is required', details: err.errors });
    }
    next(err);
  }
}

module.exports = { listArtisans, getArtisanById, approveArtisan, rejectArtisan };
```

- [x] **Step 4: Add the route in `backend/src/routes/admin.routes.js`**

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  listArtisans,
  getArtisanById,
  approveArtisan,
  rejectArtisan,
} = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);
router.patch('/:id/approve', requireAuth, requireAdmin, approveArtisan);
router.patch('/:id/reject', requireAuth, requireAdmin, rejectArtisan);

module.exports = router;
```

- [x] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- admin.test.js`
Expected: PASS (all 19 cases)

- [x] **Step 6: Run the full suite to confirm no regressions**

Run: `cd backend && npm test`
Expected: PASS (all suites, including every pre-existing test file)

- [x] **Step 7: Commit**

```bash
git add backend/src/controllers/admin.controller.js backend/src/routes/admin.routes.js backend/tests/integration/admin.test.js
git commit -m "feat: add admin reject-artisan endpoint"
```

---

## Plan Coverage Notes

This plan implements, from the spec ([2026-08-03-admin-registration-moderation-design.md](../specs/2026-08-03-admin-registration-moderation-design.md)):
- §2 Admin Bootstrap — Task 1
- §3 Authorization — Task 2
- §4 Endpoints (list, detail, approve, reject) — Tasks 3–6
- §5 Data Flow & Error Handling — enforced throughout Tasks 3–6 via the existing Zod/404/`errorHandler` pattern
- §6 Testing — integration tests in each task, full-suite regression check in Task 6

Deliberately deferred to future plans (not in this plan's scope):
- Craft category CRUD, featured-slot management, platform analytics — separate subsystems per the design spec
- Admin edit/assist on artisan profile content (spec §6.4) — needs its own design pass on what an admin is allowed to change
- Any admin-facing frontend — this plan is API-only, same as `backend-foundation`
