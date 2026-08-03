# Admin Registration Moderation — Design Spec

**Date:** 2026-08-03
**Status:** Approved for implementation
**Parent spec:** [2026-07-26-temacraft-artisan-hub-design.md](2026-07-26-temacraft-artisan-hub-design.md) (§6.4 Admin Panel Capabilities)

---

## 1. Overview

Obra Hub's admin panel (parent spec §6.4) covers registration moderation, craft category management, featured-slot management, and platform analytics. These are independent subsystems. This spec scopes only the first and highest-value slice: **admin authentication and artisan registration moderation** — an admin can list pending/live/rejected artisan profiles, approve them, or reject them with a required reason.

This slice is directly unblocked by the `profile_status`/`rejection_reason` columns added to `artisan_profiles` in a prior follow-up (replacing the original `is_approved` boolean). No new tables or columns are introduced by this spec.

**Explicitly out of scope** (separate future specs):
- Craft category CRUD (currently read-only via `GET /api/craft-categories`)
- Featured-slot management (`artisan_profiles.featured` exists but has no write path yet)
- Platform analytics (signups, live profiles, contact events) — blocked on the still-deferred `contact_events` table
- Admin edit/assist on artisan profile content (parent spec §6.4 "Edit / assist on any artisan profile")
- Assisted-onboarding admin notifications (parent spec §6.2) — blocked on the still-deferred `onboarding_requests` table

---

## 2. Admin Bootstrap

There is currently no way to create a `role = 'admin'` user — registration always creates `role = 'artisan'`, and admin login requires an existing admin row.

A one-off seed script, `backend/scripts/seed-admin.js`, mirrors the existing `seed-craft-categories.js` pattern:
- Reads `ADMIN_PHONE`, `ADMIN_PASSWORD`, and optionally `ADMIN_EMAIL` from the environment.
- Validates the phone via the existing `validateGhanaPhone` and hashes the password via the existing `hashPassword` service — no new crypto/validation code.
- Inserts a `users` row with `role = 'admin'`, `ON CONFLICT (phone) DO NOTHING` (idempotent, safe to re-run).
- Run manually per environment (`node scripts/seed-admin.js`, same as the craft-category seed), not part of any automated deploy step (none exists yet).

Admin login reuses the existing `POST /api/auth/login` endpoint unchanged — it already looks up by phone and returns whatever `role` the row has. No new login path.

---

## 3. Authorization

A new `requireAdmin` middleware composes after the existing `requireAuth`:
- `requireAuth` already sets `req.user = { id, role }` from the JWT payload.
- `requireAdmin` checks `req.user.role === 'admin'`; responds `403 { error: 'Admin access required' }` otherwise.
- Applied as `router.get('/...', requireAuth, requireAdmin, handler)` — no change to `requireAuth` itself.

This distinguishes "not authenticated" (401, existing behavior) from "authenticated but not authorized" (403, new).

---

## 4. Endpoints

All four routes are mounted at `/api/admin/artisans` and require `requireAuth` + `requireAdmin`.

### `GET /api/admin/artisans`

Query params (Zod-validated):
- `status`: enum `pending | live | rejected | all`, default `pending`
- `limit`: integer 1–100, default 20
- `offset`: integer ≥ 0, default 0

Returns `200 { data: [...], total: N }`. Each row in `data` is shaped like the existing `GET /api/artisans/me` response — the full profile fields (including `profile_status`, `rejection_reason`) plus a `crafts: [{ category_id, specializations }, ...]` array — sorted by `created_at` ascending (oldest-pending-first, matching a moderation queue). `total` is the count of rows matching the status filter, independent of `limit`/`offset`, so a client can compute pagination.

### `GET /api/admin/artisans/:id`

Returns a single profile in the same shape as one row of the list endpoint. `404 { error: 'Artisan profile not found' }` if `:id` doesn't match any `artisan_profiles.id`.

### `PATCH /api/admin/artisans/:id/approve`

No request body required. Sets `profile_status = 'live'`, `rejection_reason = NULL`. Returns the updated row (list-row shape) with `200`. `404` if `:id` not found. Allowed from any current status (pending, live, or rejected) — approving an already-live profile is a harmless no-op that still clears any stale `rejection_reason`.

### `PATCH /api/admin/artisans/:id/reject`

Body: `{ reason: string }`, required and non-empty (Zod `.min(1)`) — `400 { error: 'A rejection reason is required' }` if missing or empty, per parent spec §6.3: "rejections include specific, actionable steps to fix — never just 'rejected'." Sets `profile_status = 'rejected'`, `rejection_reason = reason`. Returns the updated row with `200`. `404` if `:id` not found. Allowed from any current status, same as approve.

No restriction on transition order (e.g. `live → rejected` or `rejected → live` are both allowed) — the spec describes no workflow state machine beyond the three named states, and admins fixing their own prior mistake shouldn't need a separate "reset" step.

---

## 5. Data Flow & Error Handling

Follows the pattern already established by every other controller in this codebase: Zod validates request input → 400 on validation failure → parameterized SQL query → 404 if the target row doesn't exist → JSON response on success. No new error-handling primitives; reuses the existing `errorHandler` middleware for anything unexpected.

---

## 6. Testing

Integration tests against the real Neon test database, in a new `backend/tests/integration/admin.test.js`, following the existing suite's conventions:

- An admin test fixture created via direct DB insert + the existing `hashPassword`/`issueToken` functions (bypassing the login HTTP round-trip, which Task 9's tests already cover), or a small `loginAsAdmin` test helper if that reads cleaner.
- Reuse the existing `registerArtisan` helper (from `artisan.test.js`) to create artisan profiles in known states.
- Cover: listing defaults to `pending`; listing with each explicit `status` value and `all`; pagination (`limit`/`offset` behavior and `total` count); the full transition matrix (pending→live, pending→rejected, rejected→live, live→rejected); reject with missing/empty reason → 400; approve/reject on an unknown `:id` → 404; every route without a token → 401; every route with a non-admin (artisan) token → 403.

---

## 7. Non-Functional Notes

- No new tables, columns, or migrations — this spec is pure application-layer work on top of the existing schema.
- Admin panel access restricted to `role = 'admin'` only, per parent spec §10 NFR.
- No pagination-breaking response shape changes anticipated for future growth — `{ data, total }` already supports adding cursor-based pagination later without a breaking change to callers that only read `data`.
