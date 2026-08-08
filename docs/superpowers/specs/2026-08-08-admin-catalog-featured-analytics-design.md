# Admin Catalog, Featured Slots & Analytics — Design Spec

**Date:** 2026-08-08
**Status:** Approved for implementation
**Parent spec:** [2026-07-26-temacraft-artisan-hub-design.md](2026-07-26-temacraft-artisan-hub-design.md) (§6.4 Admin Panel Capabilities)

---

## 1. Overview

This spec covers three of the four remaining slices of the admin panel (parent spec §6.4), grouped together because each is small and none depends on the others:

1. **Craft category management** — create, rename, and delete craft categories (currently read-only via `GET /api/craft-categories`).
2. **Featured-slot management** — toggle `artisan_profiles.featured`, which already exists in the schema but has no write path.
3. **Analytics** — a summary endpoint covering signups and profile-status counts.

All three build on the admin auth foundation (`requireAuth` + `requireAdmin`) added in the prior admin-registration-moderation plan. No new tables or migrations.

**Explicitly out of scope:**
- Contact-event analytics (signups/live/rejected/featured only) — `contact_events` still doesn't exist; this is a future follow-up once that table and its instrumentation land.
- Admin edit/assist on artisan profile content (parent spec §6.4) — still deferred, unrelated to this spec.
- Any ordering/rotation logic for featured artisans beyond a plain boolean — the homepage carousel (not yet built) decides how to display whichever profiles are marked `featured`.

---

## 2. Craft Category Management

Extends the existing `backend/src/controllers/craftCategory.controller.js` and `backend/src/routes/craftCategory.routes.js` — the public `GET /` stays exactly as-is; three admin-only routes are added alongside it, each gated by `requireAuth` + `requireAdmin`.

### `POST /api/admin/craft-categories`

Body: `{ name: string, icon_url?: string }`. `name` required, non-empty. Returns `201 { id, name, icon_url }`. `409 { error: 'A craft category with this name already exists' }` if `name` collides with the existing unique constraint on `craft_categories.name`.

### `PATCH /api/admin/craft-categories/:id`

Body: partial `{ name?: string, icon_url?: string }`, at least one field required (400 on an empty body, matching the existing `updateMe` pattern). Returns `200` with the updated row. `404` if `:id` doesn't exist. `409` on a rename that collides with another category's name.

### `DELETE /api/admin/craft-categories/:id`

Returns `204` on success. `404` if `:id` doesn't exist. `409 { error: 'This category is used by N artisan(s) and cannot be deleted' }` if any `artisan_crafts` row still references it — determined by a pre-check `COUNT(*)` query, not by catching the database's foreign-key-restrict error, so the message can report how many artisans are affected.

---

## 3. Featured-Slot Management

Extends the existing `backend/src/controllers/admin.controller.js` and `backend/src/routes/admin.routes.js` from the admin-registration-moderation plan, reusing the existing `PROFILE_FIELDS`, `attachCrafts`, and UUID-format guard already defined there.

### `PATCH /api/admin/artisans/:id/featured`

Body: `{ featured: boolean }`. Returns `200` with the updated profile (same shape as the approve/reject endpoints). `404` if `:id` is malformed or doesn't exist (reusing the existing guard). `400 { error: 'Only live profiles can be featured' }` if `featured: true` is requested on a profile whose `profile_status` isn't `live`. Setting `featured: false` is always allowed regardless of current status — a profile that was featured and later rejected must still be un-featurable.

No cap on the number of simultaneously featured profiles — this is a plain toggle; if the homepage ever needs a maximum, that's a display-layer decision for whichever plan builds the homepage carousel.

---

## 4. Analytics

A new `backend/src/controllers/analytics.controller.js` / `backend/src/routes/analytics.routes.js` pair, mounted at `/api/admin/analytics`, gated by `requireAuth` + `requireAdmin`.

### `GET /api/admin/analytics`

Returns `200`:
```json
{
  "totals": {
    "total_signups": 42,
    "pending": 5,
    "live": 30,
    "rejected": 7,
    "featured": 4
  },
  "signups_by_day": [
    { "date": "2026-07-10", "count": 0 },
    { "date": "2026-07-11", "count": 2 },
    ...
  ]
}
```

- `totals.total_signups` counts all `users` rows with `role = 'artisan'`.
- `totals.pending` / `live` / `rejected` count `artisan_profiles` rows by `profile_status`.
- `totals.featured` counts `artisan_profiles` rows where `featured = true`.
- `signups_by_day` is a fixed 30-day window (today and the 29 days before it, oldest first), zero-filled for days with no signups via `generate_series` — the response is chart-ready with no gaps, no query parameters in this version.

All four `totals` fields come from a single query using `COUNT(*) FILTER (WHERE ...)` rather than four round-trips; `signups_by_day` is a second query joining `generate_series` against `users`.

---

## 5. Data Flow & Error Handling

Follows the pattern already established across every controller in this codebase: Zod validates input → 400 on failure → parameterized SQL → 404/409 as appropriate → JSON response. No new error-handling primitives. The category-delete 409 and the featured-toggle 400 are both pre-checks (a `COUNT` query, a `profile_status` check) rather than relying on catching a database constraint error — consistent with how this codebase has favored explicit, friendly error paths over generic constraint-violation handling wherever the check is cheap.

---

## 6. Testing

Integration tests against the real Neon test database, following the existing suites' conventions:

- **Craft categories:** create succeeds and returns the new row; create with a duplicate name → 409; rename succeeds; rename to a colliding name → 409; empty PATCH body → 400; delete an unused category → 204; delete a category still referenced by `artisan_crafts` → 409 with the correct in-use count; delete/update an unknown `:id` → 404; every write route without a token → 401; every write route with a non-admin token → 403. (The existing public `GET /` tests are untouched.)
- **Featured toggle:** featuring a `live` profile succeeds; featuring a `pending`/`rejected` profile → 400; un-featuring succeeds regardless of status; malformed/unknown `:id` → 404; no token → 401; non-admin token → 403.
- **Analytics:** seed a known mix of artisan profiles across all three `profile_status` values and `featured` states, assert `totals` matches exactly; seed signups across several distinct days within the 30-day window and assert `signups_by_day` buckets them correctly with zero-fill on days with no signups; no token → 401; non-admin token → 403.

---

## 7. Non-Functional Notes

- No new tables, columns, or migrations — pure application-layer work on the existing schema, same as the prior admin-registration-moderation plan.
- Admin panel access restricted to `role = 'admin'` only, per parent spec §10 NFR — unchanged, reuses `requireAuth`/`requireAdmin`.
- The three subsystems in this spec are independent of one another and could in principle ship as separate plans, but are small enough (an estimated 5 implementation tasks total) to build and review as one plan.
