# Public Artisan Browse/Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a public, unauthenticated `GET /api/artisans` endpoint that lists `live` artisan profiles with pagination, featured-first/newest sort, and filters for craft category, city, neighbourhood, availability, price range, and keyword search.

**Architecture:** One new controller function (`browseArtisans`) in the existing `backend/src/controllers/artisan.controller.js`, mounted at `GET /` in `backend/src/routes/artisan.routes.js`. Built in two tasks: Task 1 ships the base list (live-only, paginated, sorted, correct public field shape) with the dynamic `WHERE`-clause scaffolding in place; Task 2 adds the query-parameter filters on top of that scaffolding.

**Tech Stack:** Express, raw `pg`, `zod`, Jest + Supertest against the real Neon test database (existing project conventions — no ORM, no mocking).

## Global Constraints

- Public routes must filter on `profile_status = 'live'` — pending/rejected profiles are never visible to unauthenticated callers (CLAUDE.md invariant, spec §1/§3).
- No new tables, columns, or migrations (spec §5 Non-Functional Notes).
- No auth middleware on this endpoint — no client account required to browse (parent spec §10 NFR).
- Response field set matches the existing public shape used by `getBySlug`: no `user_id`, no `rejection_reason`, no `profile_status` (spec §2).
- Sort order is `featured DESC, created_at DESC` — no rating-based sort (spec §1, out of scope until `reviews` exists).
- Malformed query parameters (bad UUID, non-numeric price, out-of-range limit) return `400` with `{ error, details }`, matching `admin.controller.js`'s `listArtisans` pattern (spec §2).
- Empty result set returns `200` with `{ data: [], total: 0 }`, never `404` (spec §2).

---

### Task 1: Base listing — pagination, sort, live-only gate, public shape

**Files:**
- Modify: `backend/src/controllers/artisan.controller.js`
- Modify: `backend/src/routes/artisan.routes.js`
- Test: `backend/tests/integration/artisan.test.js`

**Interfaces:**
- Consumes: existing `pool` from `../config/db`, existing `registerArtisan` test helper already defined at the top of `artisan.test.js`.
- Produces: `PUBLIC_PROFILE_FIELDS` (a module-level string constant in `artisan.controller.js` — Task 2 reuses it unchanged), `attachCraftsWithNames(profiles) -> Promise<profiles-with-crafts>` (module-level async function in the same file — Task 2 reuses it unchanged), `browseArtisans(req, res, next)` exported from `artisan.controller.js` and wired to `GET /` in `artisan.routes.js`.

This task also refactors `getBySlug` to use the new `PUBLIC_PROFILE_FIELDS` constant instead of its inline field list, so the two public endpoints can't silently drift apart.

- [ ] **Step 1: Write the failing tests**

Open `backend/tests/integration/artisan.test.js`. Add this new `describe` block after the existing `GET /api/artisans/:slug` block (before the file's closing `afterAll`):

```javascript
describe('GET /api/artisans', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('returns only live profiles, featured first then newest, with public fields and crafts', async () => {
    const a = await registerArtisan({ phone: '0241120001', display_name: 'Ama Mensah', categoryName: 'Pottery' });
    const b = await registerArtisan({ phone: '0241120002', display_name: 'Kwame Boateng', categoryName: 'Weaving' });
    const c = await registerArtisan({ phone: '0241120003', display_name: 'Efua Owusu', categoryName: 'Beadwork' });

    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [a.profile.id]);
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live', featured = true WHERE id = $1", [
      b.profile.id,
    ]);
    // c stays pending and must not appear

    const res = await request(app).get('/api/artisans');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.data.map((p) => p.id)).toEqual([b.profile.id, a.profile.id]);
    expect(res.body.data[0]).not.toHaveProperty('user_id');
    expect(res.body.data[0]).not.toHaveProperty('rejection_reason');
    expect(res.body.data[0]).not.toHaveProperty('profile_status');
    expect(res.body.data[0].crafts[0].category_name).toBe('Weaving');
  });

  it('respects limit and offset while total reflects the full count', async () => {
    for (let i = 0; i < 3; i += 1) {
      const artisan = await registerArtisan({ phone: `024112101${i}`, categoryName: `Craft ${i}` });
      await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [artisan.profile.id]);
    }

    const res = await request(app).get('/api/artisans').query({ limit: 2, offset: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBe(3);
  });

  it('returns an empty list when nothing is live', async () => {
    const res = await request(app).get('/api/artisans');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], total: 0 });
  });

  it('rejects an out-of-range limit', async () => {
    const res = await request(app).get('/api/artisans').query({ limit: 101 });
    expect(res.status).toBe(400);
  });

  it('rejects a negative offset', async () => {
    const res = await request(app).get('/api/artisans').query({ offset: -1 });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- artisan.test.js`
Expected: FAIL — `GET /api/artisans` currently 404s (no route registered), so the new assertions fail.

- [ ] **Step 3: Implement `PUBLIC_PROFILE_FIELDS`, `attachCraftsWithNames`, and `browseArtisans`**

In `backend/src/controllers/artisan.controller.js`, add this near the top of the file (after the `require` lines):

```javascript
const PUBLIC_PROFILE_FIELDS = `id, display_name, slug, bio, craft_origin, availability_status,
       pricing_min, pricing_max, cover_image_url, intro_video_url,
       city, neighbourhood, featured`;

async function attachCraftsWithNames(profiles) {
  if (profiles.length === 0) {
    return profiles;
  }
  const ids = profiles.map((profile) => profile.id);
  const { rows: crafts } = await pool.query(
    `SELECT ac.artisan_id, ac.category_id, cc.name AS category_name, ac.specializations
     FROM artisan_crafts ac
     JOIN craft_categories cc ON cc.id = ac.category_id
     WHERE ac.artisan_id = ANY($1::uuid[])
     ORDER BY cc.name`,
    [ids]
  );
  const craftsByArtisan = new Map();
  for (const craft of crafts) {
    const existing = craftsByArtisan.get(craft.artisan_id) || [];
    existing.push({
      category_id: craft.category_id,
      category_name: craft.category_name,
      specializations: craft.specializations,
    });
    craftsByArtisan.set(craft.artisan_id, existing);
  }
  return profiles.map((profile) => ({
    ...profile,
    crafts: craftsByArtisan.get(profile.id) || [],
  }));
}
```

Change `getBySlug`'s query to use the new constant instead of its inline field list:

```javascript
async function getBySlug(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT ${PUBLIC_PROFILE_FIELDS}
       FROM artisan_profiles
       WHERE slug = $1 AND profile_status = 'live'`,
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
```

Add the browse query schema and controller function (this task's schema has only `limit`/`offset` — Task 2 extends it with the filter fields):

```javascript
const browseQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

async function browseArtisans(req, res, next) {
  try {
    const query = browseQuerySchema.parse(req.query);
    const { limit, offset } = query;

    const conditions = [`profile_status = 'live'`];
    const params = [];

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const totalResult = await pool.query(
      `SELECT COUNT(*)::int AS count FROM artisan_profiles ${whereClause}`,
      params
    );

    const dataResult = await pool.query(
      `SELECT ${PUBLIC_PROFILE_FIELDS} FROM artisan_profiles ${whereClause}
       ORDER BY featured DESC, created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    const data = await attachCraftsWithNames(dataResult.rows);

    res.json({ data, total: totalResult.rows[0].count });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid query parameters', details: err.errors });
    }
    next(err);
  }
}
```

Update the file's `module.exports` to:

```javascript
module.exports = { getMe, updateMe, getBySlug, browseArtisans };
```

In `backend/src/routes/artisan.routes.js`, update the imports and add the route:

```javascript
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getMe, updateMe, getBySlug, browseArtisans } = require('../controllers/artisan.controller');

const router = express.Router();

router.get('/', browseArtisans);
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, updateMe);
router.get('/:slug', getBySlug);

module.exports = router;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- artisan.test.js`
Expected: PASS — all tests in the file, including the new `GET /api/artisans` block.

- [ ] **Step 5: Run the full suite to confirm no regressions**

Run: `npm test`
Expected: PASS, all suites.

- [ ] **Step 6: Commit**

```bash
git add backend/src/controllers/artisan.controller.js backend/src/routes/artisan.routes.js backend/tests/integration/artisan.test.js
git commit -m "feat: add public artisan browse endpoint with pagination and sort"
```

---

### Task 2: Query filters — category, city, neighbourhood, availability, price range, keyword search

**Files:**
- Modify: `backend/src/controllers/artisan.controller.js`
- Test: `backend/tests/integration/artisan.test.js`

**Interfaces:**
- Consumes: `PUBLIC_PROFILE_FIELDS`, `attachCraftsWithNames`, and the `conditions`/`params` scaffolding inside `browseArtisans` from Task 1.
- Produces: nothing new for later tasks — this is the final task in this plan.

This task also extends the `registerArtisan` test helper (defined at the top of `artisan.test.js`) to additionally return `categoryId`, so filter tests can reference the category they created without a second query.

- [ ] **Step 1: Extend the `registerArtisan` test helper**

In `backend/tests/integration/artisan.test.js`, change the helper's return statement from `return res.body;` to:

```javascript
  return { ...res.body, categoryId: category.rows[0].id };
```

- [ ] **Step 2: Write the failing tests**

Add this new `describe` block after the `GET /api/artisans` block from Task 1 (before the file's closing `afterAll`):

```javascript
describe('GET /api/artisans query filters', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('filters by category', async () => {
    const potter = await registerArtisan({ phone: '0241122001', categoryName: 'Pottery' });
    const weaver = await registerArtisan({ phone: '0241122002', categoryName: 'Weaving' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [potter.profile.id, weaver.profile.id],
    ]);

    const res = await request(app).get('/api/artisans').query({ category: potter.categoryId });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([potter.profile.id]);
  });

  it('filters by city and neighbourhood case-insensitively', async () => {
    const inTema = await registerArtisan({ phone: '0241122003', categoryName: 'Carving' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [inTema.profile.id]);

    const res = await request(app).get('/api/artisans').query({ city: 'TEMA', neighbourhood: 'community 2' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([inTema.profile.id]);
  });

  it('filters by availability status', async () => {
    const open = await registerArtisan({ phone: '0241122004', categoryName: 'Tailoring' });
    const busy = await registerArtisan({ phone: '0241122005', categoryName: 'Leatherwork' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [open.profile.id, busy.profile.id],
    ]);
    await pool.query("UPDATE artisan_profiles SET availability_status = 'busy' WHERE id = $1", [busy.profile.id]);

    const res = await request(app).get('/api/artisans').query({ availability: 'busy' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([busy.profile.id]);
  });

  it('filters by price range overlap, including a range that straddles the boundary', async () => {
    const cheap = await registerArtisan({ phone: '0241122006', categoryName: 'Basketry' });
    const straddling = await registerArtisan({ phone: '0241122013', categoryName: 'Woodcarving' });
    const pricey = await registerArtisan({ phone: '0241122007', categoryName: 'Jewellery' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [cheap.profile.id, straddling.profile.id, pricey.profile.id],
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 50, pricing_max = 150 WHERE id = $1', [
      cheap.profile.id,
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 180, pricing_max = 250 WHERE id = $1', [
      straddling.profile.id,
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 500, pricing_max = 1000 WHERE id = $1', [
      pricey.profile.id,
    ]);

    const res = await request(app).get('/api/artisans').query({ price_max: 200 });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id).sort()).toEqual([cheap.profile.id, straddling.profile.id].sort());
  });

  it('excludes profiles with no pricing set when a price filter is applied', async () => {
    const unpriced = await registerArtisan({ phone: '0241122008', categoryName: 'Blacksmithing' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [unpriced.profile.id]);

    const res = await request(app).get('/api/artisans').query({ price_min: 0 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('searches by keyword match on craft category name', async () => {
    const named = await registerArtisan({
      phone: '0241122009',
      display_name: 'Kojo Mensah',
      categoryName: 'Kente Weaving',
    });
    const other = await registerArtisan({ phone: '0241122010', display_name: 'Someone Else', categoryName: 'Pottery' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [named.profile.id, other.profile.id],
    ]);

    const res = await request(app).get('/api/artisans').query({ q: 'kente' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([named.profile.id]);
  });

  it('searches by keyword match on display name or bio', async () => {
    const byName = await registerArtisan({
      phone: '0241122014',
      display_name: 'Kente Master Kojo',
      categoryName: 'Blacksmithing2',
    });
    const byBio = await registerArtisan({ phone: '0241122015', display_name: 'Yaw Owusu', categoryName: 'Basketry2' });
    const other = await registerArtisan({ phone: '0241122016', display_name: 'Someone Else', categoryName: 'Pottery2' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [byName.profile.id, byBio.profile.id, other.profile.id],
    ]);
    await pool.query("UPDATE artisan_profiles SET bio = 'Specialist in kente cloth weaving' WHERE id = $1", [
      byBio.profile.id,
    ]);

    const res = await request(app).get('/api/artisans').query({ q: 'kente' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id).sort()).toEqual([byName.profile.id, byBio.profile.id].sort());
  });

  it('combines filters as an intersection, not a union', async () => {
    const match = await registerArtisan({ phone: '0241122011', categoryName: 'Sculpture', display_name: 'Efo Kobla' });
    const wrongCity = await registerArtisan({
      phone: '0241122012',
      categoryName: 'Sculpture',
      display_name: 'Kobla Sculptor',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [match.profile.id, wrongCity.profile.id],
    ]);
    await pool.query("UPDATE artisan_profiles SET city = 'Accra' WHERE id = $1", [wrongCity.profile.id]);

    const res = await request(app).get('/api/artisans').query({ city: 'Tema', category: match.categoryId });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([match.profile.id]);
  });

  it('rejects a malformed category id', async () => {
    const res = await request(app).get('/api/artisans').query({ category: 'not-a-uuid' });
    expect(res.status).toBe(400);
  });

  it('rejects a non-numeric price_min', async () => {
    const res = await request(app).get('/api/artisans').query({ price_min: 'free' });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npm test -- artisan.test.js`
Expected: FAIL — the new filter-based assertions fail because `browseArtisans` doesn't read these query parameters yet (all profiles are returned regardless of filters, or zod strips unknown params silently since they're not yet in the schema — either way the new expectations don't hold).

- [ ] **Step 4: Extend the schema and filter logic**

In `backend/src/controllers/artisan.controller.js`, replace the `browseQuerySchema` from Task 1 with:

```javascript
const browseQuerySchema = z.object({
  category: z.string().uuid().optional(),
  city: z.string().trim().min(1).optional(),
  neighbourhood: z.string().trim().min(1).optional(),
  availability: z.enum(['open', 'busy']).optional(),
  price_min: z.coerce.number().int().nonnegative().optional(),
  price_max: z.coerce.number().int().nonnegative().optional(),
  q: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
```

Replace the body of `browseArtisans` between `const params = [];` and `const whereClause = ...` with:

```javascript
    if (query.category) {
      params.push(query.category);
      conditions.push(
        `EXISTS (SELECT 1 FROM artisan_crafts ac WHERE ac.artisan_id = artisan_profiles.id AND ac.category_id = $${params.length})`
      );
    }
    if (query.city) {
      params.push(query.city);
      conditions.push(`LOWER(city) = LOWER($${params.length})`);
    }
    if (query.neighbourhood) {
      params.push(query.neighbourhood);
      conditions.push(`LOWER(neighbourhood) = LOWER($${params.length})`);
    }
    if (query.availability) {
      params.push(query.availability);
      conditions.push(`availability_status = $${params.length}`);
    }
    if (query.price_min !== undefined) {
      params.push(query.price_min);
      conditions.push(`pricing_max IS NOT NULL AND pricing_max >= $${params.length}`);
    }
    if (query.price_max !== undefined) {
      params.push(query.price_max);
      conditions.push(`pricing_min IS NOT NULL AND pricing_min <= $${params.length}`);
    }
    if (query.q) {
      params.push(`%${query.q}%`);
      const idx = params.length;
      conditions.push(
        `(display_name ILIKE $${idx} OR bio ILIKE $${idx} OR EXISTS (
           SELECT 1 FROM artisan_crafts ac2
           JOIN craft_categories cc2 ON cc2.id = ac2.category_id
           WHERE ac2.artisan_id = artisan_profiles.id AND cc2.name ILIKE $${idx}
         ))`
      );
    }
```

(This sits between the existing `const conditions = ...` / `const params = [];` lines and the existing `const whereClause = ...` line — the rest of `browseArtisans` from Task 1, including the `totalResult`/`dataResult` queries and the `LIMIT`/`OFFSET` placeholders computed from `params.length`, is unchanged and automatically picks up however many filter params got pushed.)

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- artisan.test.js`
Expected: PASS — all tests in the file.

- [ ] **Step 6: Run the full suite to confirm no regressions**

Run: `npm test`
Expected: PASS, all suites.

- [ ] **Step 7: Commit**

```bash
git add backend/src/controllers/artisan.controller.js backend/tests/integration/artisan.test.js
git commit -m "feat: add category, location, availability, price, and keyword filters to artisan browse"
```

---

## Final Notes for the Implementer

- Follow the existing file's style: no comments unless explaining a non-obvious workaround, explicit column lists (never `SELECT *`), zod for all input validation, `next(err)` for anything not explicitly handled.
- `artisan.test.js`'s `registerArtisan` helper creates a new `craft_categories` row per call (via `overrides.categoryName`) — always pass a distinct `categoryName` per artisan created within the same `it()` block, since `craft_categories.name` has a unique constraint and there's no cleanup between calls inside one test.
- Ghana phone numbers in tests must be distinct 10-digit strings starting `024` (or another valid Ghana prefix) per artisan created within the same test run — reuse the incrementing-suffix pattern already used in this file and in `admin.test.js`.
