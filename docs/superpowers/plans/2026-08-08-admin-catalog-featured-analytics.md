# Admin Catalog, Featured Slots & Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give admins the ability to manage craft categories (create/rename/delete), toggle which live artisan profiles are featured on the homepage, and view a summary analytics endpoint (signups, profile-status counts, featured count, and a 30-day signup series).

**Architecture:** Pure application-layer work on the existing Express/PostgreSQL backend — no new tables or migrations. Craft category writes extend the existing `craftCategory.controller.js`/`routes.js`, adding admin-only routes alongside the existing public `GET /`. The featured toggle extends the existing `admin.controller.js`/`routes.js`, reusing its `PROFILE_FIELDS`, `attachCrafts`, and UUID guard. Analytics is a new `analytics.controller.js`/`routes.js` pair mounted at `/api/admin/analytics`.

**Tech Stack:** Node.js, Express 4, PostgreSQL via `pg` (no ORM), `jsonwebtoken`, `zod`, `jest` + `supertest`, `dotenv-cli`.

## Global Constraints

- Admin panel access restricted to `role = 'admin'` only (spec §10 NFR) — every new route in this plan requires `requireAuth` + `requireAdmin`.
- `craft_categories.name` has a unique constraint (migration `002`) — creating or renaming into a duplicate name must return `409`, not a raw constraint error.
- `artisan_crafts.category_id` has a `references craft_categories ... onDelete: 'restrict'` foreign key (migration `002`) — deleting a category still referenced by any `artisan_crafts` row must return a friendly `409` with the in-use count, determined by a pre-check, not by catching the database's own constraint-violation error.
- `profile_status` is one of `pending`, `live`, `rejected` (migration `004`) — only a profile with `profile_status = 'live'` may be set `featured = true`. Setting `featured = false` is always allowed regardless of status.
- No new tables or migrations in this plan — everything builds on the existing schema.
- Contact-event analytics (the `contact_events` table) is explicitly out of scope — analytics in this plan covers only `users`/`artisan_profiles` counts and a signups-by-day series.

---

## File Structure

```
backend/
  src/
    controllers/
      craftCategory.controller.js   # Modify: add createCategory, updateCategory, deleteCategory
      admin.controller.js           # Modify: add setFeatured
      analytics.controller.js       # Create: getAnalytics
    routes/
      craftCategory.routes.js       # Modify: add POST/PATCH/DELETE admin routes
      admin.routes.js               # Modify: add PATCH /:id/featured
      analytics.routes.js           # Create: mounts GET / -> getAnalytics
    app.js                          # Modify: mount /api/admin/analytics
  tests/
    integration/
      craftCategory.test.js         # Modify: add admin/artisan tokens, admin CRUD test blocks
      admin.test.js                 # Modify: add featured-toggle test block
      analytics.test.js             # Create
```

---

### Task 1: Create craft category (POST /api/craft-categories)

**Files:**
- Modify: `backend/src/controllers/craftCategory.controller.js`
- Modify: `backend/src/routes/craftCategory.routes.js`
- Modify: `backend/tests/integration/craftCategory.test.js`

**Interfaces:**
- Consumes: `requireAuth`/`requireAdmin` (`backend/src/middleware/auth.js`), `pool` (`backend/src/config/db.js`).
- Produces: `POST /api/craft-categories` (admin-only) → `201 { id, name, icon_url }`. `createCategory` added to the controller's exports alongside the existing `listCraftCategories`. Consumed by no other task, but Tasks 2 and 3 add sibling functions to the same file and reuse the `z` import this task adds.

**Note on the existing test file:** `craftCategory.test.js` currently has one `describe` block whose `afterAll` calls `pool.end()`. This task adds a second `describe` block to the same file — per this codebase's established pattern (see `artisan.test.js`/`admin.test.js`), a per-describe-block `afterAll(pool.end())` closes the shared pool before a later describe block's tests run. Move `pool.end()` to file scope as part of this task.

- [ ] **Step 1: Modify `backend/tests/integration/craftCategory.test.js` — add tokens, move `pool.end()` to file scope, add the failing test**

Replace the full file contents with:

```js
const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');
const { issueToken } = require('../../src/services/auth.service');

const adminToken = issueToken({ id: '00000000-0000-0000-0000-000000000001', role: 'admin' });
const artisanToken = issueToken({ id: '00000000-0000-0000-0000-000000000002', role: 'artisan' });

afterAll(async () => {
  await pool.end();
});

describe('GET /api/craft-categories', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  it('returns categories sorted by name', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Tailoring'), ('Carpentry')`);
    const res = await request(app).get('/api/craft-categories');
    expect(res.status).toBe(200);
    expect(res.body.map((c) => c.name)).toEqual(['Carpentry', 'Tailoring']);
  });
});

describe('POST /api/craft-categories', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  it('creates a category', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bead Work', icon_url: 'https://example.com/bead.png' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Bead Work');
    expect(res.body.icon_url).toBe('https://example.com/bead.png');
  });

  it('rejects a duplicate name', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Pottery')`);
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Pottery' });
    expect(res.status).toBe(409);
  });

  it('rejects an empty name', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '' });
    expect(res.status).toBe(400);
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).post('/api/craft-categories').send({ name: 'Weaving' });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ name: 'Weaving' });
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: FAIL — `POST /api/craft-categories` returns 404 (route doesn't exist yet). The existing `GET` test should still pass.

- [ ] **Step 3: Add `createCategory` to `backend/src/controllers/craftCategory.controller.js`**

Replace the full file contents with:

```js
const { z } = require('zod');
const { pool } = require('../config/db');

async function listCraftCategories(req, res, next) {
  try {
    const { rows } = await pool.query('SELECT id, name, icon_url FROM craft_categories ORDER BY name');
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'A category name is required'),
  icon_url: z.string().optional(),
});

async function createCategory(req, res, next) {
  try {
    const { name, icon_url } = createCategorySchema.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO craft_categories (name, icon_url) VALUES ($1, $2) RETURNING id, name, icon_url`,
      [name, icon_url || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid category data', details: err.errors });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A craft category with this name already exists' });
    }
    next(err);
  }
}

module.exports = { listCraftCategories, createCategory };
```

- [ ] **Step 4: Add the route in `backend/src/routes/craftCategory.routes.js`**

Replace the full file contents with:

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listCraftCategories, createCategory } = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);
router.post('/', requireAuth, requireAdmin, createCategory);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: PASS (all 6 cases across both describe blocks)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/craftCategory.controller.js backend/src/routes/craftCategory.routes.js backend/tests/integration/craftCategory.test.js
git commit -m "feat: add admin create-craft-category endpoint"
```

---

### Task 2: Update craft category (PATCH /api/craft-categories/:id)

**Files:**
- Modify: `backend/src/controllers/craftCategory.controller.js`
- Modify: `backend/src/routes/craftCategory.routes.js`
- Modify: `backend/tests/integration/craftCategory.test.js`

**Interfaces:**
- Consumes: `z` (already imported in Task 1), `adminToken`/`artisanToken` (already defined at file scope in `craftCategory.test.js` by Task 1).
- Produces: `PATCH /api/craft-categories/:id` (admin-only) → `200` with the updated `{ id, name, icon_url }`. `updateCategory` added to the controller's exports.

- [ ] **Step 1: Append the failing test to `backend/tests/integration/craftCategory.test.js`**

Add this new `describe` block after the existing `POST /api/craft-categories` block:

```js
describe('PATCH /api/craft-categories/:id', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  it('renames a category', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Leatherwork') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Leather Goods' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Leather Goods');
  });

  it('rejects a rename that collides with another category', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Hair Braiding')`);
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Kente Weaving') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Hair Braiding' });
    expect(res.status).toBe(409);
  });

  it('rejects an empty update body', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Pottery') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown category', async () => {
    const res = await request(app)
      .patch('/api/craft-categories/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Something' });
    expect(res.status).toBe(404);
  });

  it('rejects a request with no token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Metal Work') RETURNING id`);
    const res = await request(app).patch(`/api/craft-categories/${category.rows[0].id}`).send({ name: 'x' });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Tailoring') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ name: 'x' });
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: FAIL — `PATCH /api/craft-categories/:id` returns 404 for the rename case (route doesn't exist).

- [ ] **Step 3: Add `updateCategory` to `backend/src/controllers/craftCategory.controller.js`**

Add this below `createCategory`, and update the final `module.exports` line:

```js
const idParamSchema = z.string().uuid();

function isValidCategoryId(id) {
  return idParamSchema.safeParse(id).success;
}

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).optional(),
  icon_url: z.string().optional(),
});

async function updateCategory(req, res, next) {
  try {
    if (!isValidCategoryId(req.params.id)) {
      return res.status(404).json({ error: 'Craft category not found' });
    }
    const body = updateCategorySchema.parse(req.body);
    const fields = Object.keys(body);
    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields provided to update' });
    }

    const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
    const values = fields.map((field) => body[field]);

    const { rows } = await pool.query(
      `UPDATE craft_categories SET ${setClause} WHERE id = $1 RETURNING id, name, icon_url`,
      [req.params.id, ...values]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Craft category not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid category data', details: err.errors });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A craft category with this name already exists' });
    }
    next(err);
  }
}

module.exports = { listCraftCategories, createCategory, updateCategory, isValidCategoryId };
```

(`isValidCategoryId` is exported now because Task 3's `deleteCategory` — added to this same file in the next task — reuses it; re-declaring the same function twice in one file is not possible, so it's defined once here.)

- [ ] **Step 4: Add the route in `backend/src/routes/craftCategory.routes.js`**

Replace the full file contents with:

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { listCraftCategories, createCategory, updateCategory } = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);
router.post('/', requireAuth, requireAdmin, createCategory);
router.patch('/:id', requireAuth, requireAdmin, updateCategory);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: PASS (all 12 cases across three describe blocks)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/craftCategory.controller.js backend/src/routes/craftCategory.routes.js backend/tests/integration/craftCategory.test.js
git commit -m "feat: add admin update-craft-category endpoint"
```

---

### Task 3: Delete craft category (DELETE /api/craft-categories/:id)

**Files:**
- Modify: `backend/src/controllers/craftCategory.controller.js`
- Modify: `backend/src/routes/craftCategory.routes.js`
- Modify: `backend/tests/integration/craftCategory.test.js`

**Interfaces:**
- Consumes: `isValidCategoryId` (exported by Task 2, defined in the same file — no import needed, it's already in scope).
- Produces: `DELETE /api/craft-categories/:id` (admin-only) → `204` on success. `deleteCategory` added to the controller's exports.

- [ ] **Step 1: Append the failing test to `backend/tests/integration/craftCategory.test.js`**

Add this new `describe` block after the `PATCH /api/craft-categories/:id` block:

```js
describe('DELETE /api/craft-categories/:id', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('deletes an unused category', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Woodturning') RETURNING id`);
    const res = await request(app)
      .delete(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(204);

    const check = await pool.query('SELECT COUNT(*)::int AS count FROM craft_categories WHERE id = $1', [
      category.rows[0].id,
    ]);
    expect(check.rows[0].count).toBe(0);
  });

  it('rejects deleting a category still in use, with the in-use count', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Metal Work') RETURNING id`);
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ('+233241199001', 'hash', 'artisan') RETURNING id`
    );
    const profile = await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Test Artisan', 'test-artisan-delete-cat', 'Tema', 'Community 1') RETURNING id`,
      [user.rows[0].id]
    );
    await pool.query(`INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2)`, [
      profile.rows[0].id,
      category.rows[0].id,
    ]);

    const res = await request(app)
      .delete(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This category is used by 1 artisan(s) and cannot be deleted');
  });

  it('returns 404 for an unknown category', async () => {
    const res = await request(app)
      .delete('/api/craft-categories/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('rejects a request with no token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Bead Work') RETURNING id`);
    const res = await request(app).delete(`/api/craft-categories/${category.rows[0].id}`);
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Carpentry') RETURNING id`);
    const res = await request(app)
      .delete(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: FAIL — `DELETE /api/craft-categories/:id` returns 404 for the "deletes an unused category" case (route doesn't exist).

- [ ] **Step 3: Add `deleteCategory` to `backend/src/controllers/craftCategory.controller.js`**

Add this below `updateCategory`, and update the final `module.exports` line:

```js
async function deleteCategory(req, res, next) {
  try {
    if (!isValidCategoryId(req.params.id)) {
      return res.status(404).json({ error: 'Craft category not found' });
    }

    const usageResult = await pool.query(
      `SELECT COUNT(*)::int AS count FROM artisan_crafts WHERE category_id = $1`,
      [req.params.id]
    );
    const inUseCount = usageResult.rows[0].count;
    if (inUseCount > 0) {
      return res.status(409).json({
        error: `This category is used by ${inUseCount} artisan(s) and cannot be deleted`,
      });
    }

    const { rows } = await pool.query(`DELETE FROM craft_categories WHERE id = $1 RETURNING id`, [
      req.params.id,
    ]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Craft category not found' });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { listCraftCategories, createCategory, updateCategory, deleteCategory, isValidCategoryId };
```

- [ ] **Step 4: Add the route in `backend/src/routes/craftCategory.routes.js`**

Replace the full file contents with:

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  listCraftCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} = require('../controllers/craftCategory.controller');

const router = express.Router();

router.get('/', listCraftCategories);
router.post('/', requireAuth, requireAdmin, createCategory);
router.patch('/:id', requireAuth, requireAdmin, updateCategory);
router.delete('/:id', requireAuth, requireAdmin, deleteCategory);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- craftCategory.test.js`
Expected: PASS (all 17 cases across four describe blocks)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/craftCategory.controller.js backend/src/routes/craftCategory.routes.js backend/tests/integration/craftCategory.test.js
git commit -m "feat: add admin delete-craft-category endpoint"
```

---

### Task 4: Featured toggle (PATCH /api/admin/artisans/:id/featured)

**Files:**
- Modify: `backend/src/controllers/admin.controller.js`
- Modify: `backend/src/routes/admin.routes.js`
- Modify: `backend/tests/integration/admin.test.js`

**Interfaces:**
- Consumes: `PROFILE_FIELDS`, `attachCrafts`, `isValidId` (all already defined in `admin.controller.js` from the prior admin-registration-moderation plan — no changes to their signatures).
- Produces: `PATCH /api/admin/artisans/:id/featured` (admin-only) → `200` with the updated profile (same shape as `approveArtisan`/`rejectArtisan`). `setFeatured` added to the controller's exports.

- [ ] **Step 1: Append the failing test to `backend/tests/integration/admin.test.js`**

Add this new `describe` block at the end of the file (after the existing `PATCH /api/admin/artisans/:id/reject` block):

```js
describe('PATCH /api/admin/artisans/:id/featured', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('features a live profile', async () => {
    const { profile } = await registerArtisan({ phone: '0241141001' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [profile.id]);

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: true });
    expect(res.status).toBe(200);
    expect(res.body.featured).toBe(true);
  });

  it('rejects featuring a pending profile', async () => {
    const { profile } = await registerArtisan({ phone: '0241141002' });

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: true });
    expect(res.status).toBe(400);
  });

  it('allows un-featuring regardless of status', async () => {
    const { profile } = await registerArtisan({ phone: '0241141003' });
    await pool.query(
      "UPDATE artisan_profiles SET profile_status = 'rejected', featured = true WHERE id = $1",
      [profile.id]
    );

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: false });
    expect(res.status).toBe(200);
    expect(res.body.featured).toBe(false);
  });

  it('returns 404 for a malformed id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/not-a-uuid/featured')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: true });
    expect(res.status).toBe(404);
  });

  it('rejects a request with no token', async () => {
    const { profile } = await registerArtisan({ phone: '0241141004' });
    const res = await request(app).patch(`/api/admin/artisans/${profile.id}/featured`).send({ featured: true });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const { profile } = await registerArtisan({ phone: '0241141005' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ featured: true });
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- admin.test.js`
Expected: FAIL — `PATCH /api/admin/artisans/:id/featured` returns 404 for the "features a live profile" case (route doesn't exist).

- [ ] **Step 3: Add `setFeatured` to `backend/src/controllers/admin.controller.js`**

Add this below `rejectArtisan`, and update the final `module.exports` line:

```js
const featuredSchema = z.object({
  featured: z.boolean(),
});

async function setFeatured(req, res, next) {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    const { featured } = featuredSchema.parse(req.body);

    if (featured) {
      const statusCheck = await pool.query(`SELECT profile_status FROM artisan_profiles WHERE id = $1`, [
        req.params.id,
      ]);
      if (statusCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Artisan profile not found' });
      }
      if (statusCheck.rows[0].profile_status !== 'live') {
        return res.status(400).json({ error: 'Only live profiles can be featured' });
      }
    }

    const { rows } = await pool.query(
      `UPDATE artisan_profiles SET featured = $2 WHERE id = $1 RETURNING ${PROFILE_FIELDS}`,
      [req.params.id, featured]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    const [profile] = await attachCrafts(rows);
    res.json(profile);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid request body', details: err.errors });
    }
    next(err);
  }
}

module.exports = { listArtisans, getArtisanById, approveArtisan, rejectArtisan, setFeatured };
```

- [ ] **Step 4: Add the route in `backend/src/routes/admin.routes.js`**

Replace the full file contents with:

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  listArtisans,
  getArtisanById,
  approveArtisan,
  rejectArtisan,
  setFeatured,
} = require('../controllers/admin.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, listArtisans);
router.get('/:id', requireAuth, requireAdmin, getArtisanById);
router.patch('/:id/approve', requireAuth, requireAdmin, approveArtisan);
router.patch('/:id/reject', requireAuth, requireAdmin, rejectArtisan);
router.patch('/:id/featured', requireAuth, requireAdmin, setFeatured);

module.exports = router;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- admin.test.js`
Expected: PASS (all cases, including the 6 new featured-toggle cases)

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/admin.controller.js backend/src/routes/admin.routes.js backend/tests/integration/admin.test.js
git commit -m "feat: add admin featured-toggle endpoint"
```

---

### Task 5: Analytics endpoint (GET /api/admin/analytics)

**Files:**
- Create: `backend/src/controllers/analytics.controller.js`
- Create: `backend/src/routes/analytics.routes.js`
- Modify: `backend/src/app.js`
- Test: `backend/tests/integration/analytics.test.js`

**Interfaces:**
- Consumes: `requireAuth`/`requireAdmin` (`backend/src/middleware/auth.js`), `pool` (`backend/src/config/db.js`).
- Produces: `GET /api/admin/analytics` (admin-only) → `200 { totals: { total_signups, pending, live, rejected, featured }, signups_by_day: [{ date, count }, ...] }`. Mounted at `/api/admin/analytics` in `app.js`. Not consumed by any other task in this plan.

- [ ] **Step 1: Write the failing test — `backend/tests/integration/analytics.test.js`**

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

describe('GET /api/admin/analytics', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/admin/analytics');
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('returns totals and a 30-day zero-filled signup series', async () => {
    const { profile: liveProfile } = await registerArtisan({ phone: '0241123001' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live', featured = true WHERE id = $1", [
      liveProfile.id,
    ]);
    const { profile: rejectedProfile } = await registerArtisan({
      phone: '0241123002',
      display_name: 'Ama Boateng',
      categoryName: 'Kente Weaving',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'rejected' WHERE id = $1", [
      rejectedProfile.id,
    ]);
    await registerArtisan({ phone: '0241123003', display_name: 'Kojo Mensah', categoryName: 'Bead Work' });

    const res = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      total_signups: 3,
      pending: 1,
      live: 1,
      rejected: 1,
      featured: 1,
    });
    expect(res.body.signups_by_day).toHaveLength(30);

    const today = new Date().toISOString().slice(0, 10);
    const todayBucket = res.body.signups_by_day.find((day) => day.date === today);
    expect(todayBucket.count).toBe(3);

    const otherDays = res.body.signups_by_day.filter((day) => day.date !== today);
    expect(otherDays.every((day) => day.count === 0)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- analytics.test.js`
Expected: FAIL — `GET /api/admin/analytics` returns 404 (route doesn't exist).

- [ ] **Step 3: Write the controller — `backend/src/controllers/analytics.controller.js`**

```js
const { pool } = require('../config/db');

async function getAnalytics(req, res, next) {
  try {
    const totalsResult = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role = 'artisan') AS total_signups,
        COUNT(*) FILTER (WHERE profile_status = 'pending')::int AS pending,
        COUNT(*) FILTER (WHERE profile_status = 'live')::int AS live,
        COUNT(*) FILTER (WHERE profile_status = 'rejected')::int AS rejected,
        COUNT(*) FILTER (WHERE featured = true)::int AS featured
      FROM artisan_profiles
    `);

    const seriesResult = await pool.query(`
      SELECT gs::date AS date, COALESCE(COUNT(u.id), 0)::int AS count
      FROM generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, INTERVAL '1 day') AS gs
      LEFT JOIN users u ON date_trunc('day', u.created_at) = gs AND u.role = 'artisan'
      GROUP BY gs
      ORDER BY gs
    `);

    res.json({
      totals: totalsResult.rows[0],
      signups_by_day: seriesResult.rows.map((row) => ({
        date: row.date.toISOString().slice(0, 10),
        count: row.count,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getAnalytics };
```

- [ ] **Step 4: Write the router — `backend/src/routes/analytics.routes.js`**

```js
const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getAnalytics } = require('../controllers/analytics.controller');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, getAnalytics);

module.exports = router;
```

- [ ] **Step 5: Mount the router in `backend/src/app.js`**

Add near the top with the other route requires:

```js
const analyticsRoutes = require('./routes/analytics.routes');
```

Add after `app.use('/api/admin/artisans', adminRoutes);`:

```js
app.use('/api/admin/analytics', analyticsRoutes);
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd backend && npm test -- analytics.test.js`
Expected: PASS (all 3 cases)

- [ ] **Step 7: Run the full suite to confirm no regressions**

Run: `cd backend && npm test`
Expected: PASS (every suite, including all four files touched/created across this plan's five tasks)

- [ ] **Step 8: Commit**

```bash
git add backend/src/controllers/analytics.controller.js backend/src/routes/analytics.routes.js backend/src/app.js backend/tests/integration/analytics.test.js
git commit -m "feat: add admin analytics endpoint"
```

---

## Plan Coverage Notes

This plan implements, from the spec:
- §2 Craft category create/rename/delete with friendly 409s (unique-name collision, in-use delete) — Tasks 1–3
- §3 Featured-slot toggle, gated on `profile_status = 'live'` for `featured: true`, always allowed for `featured: false` — Task 4
- §4 Analytics: totals (signups, profile-status counts, featured count) and a 30-day zero-filled signups-by-day series — Task 5

Deliberately deferred (not in this plan's scope, per the spec):
- Contact-event analytics — blocked on the still-nonexistent `contact_events` table.
- Any featured-slot cap/ordering — plain boolean toggle only, per the spec's decision.
- Admin edit/assist on artisan profile content — unrelated to this spec, still deferred from the parent admin-panel spec.
