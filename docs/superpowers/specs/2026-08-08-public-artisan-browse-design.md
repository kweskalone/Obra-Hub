# Public Artisan Browse/Search — Design Spec

**Date:** 2026-08-08
**Status:** Approved for implementation
**Parent spec:** [2026-07-26-temacraft-artisan-hub-design.md](2026-07-26-temacraft-artisan-hub-design.md) (§5.2 Browse/Explore Page, §5.3 Search)

---

## 1. Overview

The public artisan-facing API currently only exposes a single-profile lookup (`GET /api/artisans/:slug`). This spec adds the list endpoint behind the Browse/Explore page and the search bar described in the parent spec — one endpoint, since both experiences resolve to the same shape: a filtered, ranked list of artisan cards.

No client account is required to browse or search (parent spec §10 NFR) — this endpoint has no auth middleware, same as `getBySlug`.

**Explicitly out of scope:**
- Rating-based sorting — `reviews` doesn't exist yet. Sorting falls back to featured-first, then newest, until reviews land in a future plan.
- Postgres full-text search (`tsvector`/GIN index) — deferred; `ILIKE` matching is sufficient at Tema launch scale and adds no migration.
- Homepage-specific endpoints (featured carousel, category tiles) — the featured carousel can reuse this endpoint with a `featured=true`-style filter if needed later; not built here unless it turns out to be needed.

---

## 2. Endpoint

### `GET /api/artisans`

Public, unauthenticated. Lists `profile_status = 'live'` artisan profiles only — the same visibility gate as `getBySlug` and every other public-facing query in the codebase.

**Query parameters (all optional):**

| Param | Type | Behavior |
|---|---|---|
| `category` | UUID | Only artisans with an `artisan_crafts` row for this `craft_categories.id` |
| `city` | string | Case-insensitive exact match on `city` |
| `neighbourhood` | string | Case-insensitive exact match on `neighbourhood` |
| `availability` | `open` \| `busy` | Exact match on `availability_status` |
| `price_min` | non-negative int | Artisan's pricing range overlaps `[price_min, ∞)` |
| `price_max` | non-negative int | Artisan's pricing range overlaps `(-∞, price_max]` |
| `q` | string | Case-insensitive substring match against `display_name`, `bio`, or any of the artisan's craft category names |
| `limit` | int, 1-100 | Default 20 |
| `offset` | int, ≥0 | Default 0 |

All params validated with zod; a malformed value (bad UUID, non-numeric price, out-of-range limit) returns `400` with `{ error, details }`, matching the pattern in `admin.controller.js`'s `listArtisans`.

**Price overlap semantics:** an artisan matches `price_min`/`price_max` if their `[pricing_min, pricing_max]` range overlaps the requested range at all (standard range-overlap check: `pricing_max >= price_min AND pricing_min <= price_max`, each side skipped if not provided). This lets a client search "under 200 cedis" and still find an artisan whose range starts below and ends above that line.

**Sort:** `featured DESC, created_at DESC` — featured profiles first, then newest.

**Response `200`:**
```json
{
  "data": [
    {
      "id": "...",
      "display_name": "...",
      "slug": "...",
      "bio": "...",
      "craft_origin": "...",
      "availability_status": "open",
      "pricing_min": 100,
      "pricing_max": 300,
      "cover_image_url": "...",
      "intro_video_url": null,
      "city": "Tema",
      "neighbourhood": "Community 5",
      "featured": true,
      "crafts": [
        { "category_id": "...", "category_name": "Carpentry", "specializations": ["furniture"] }
      ]
    }
  ],
  "total": 42
}
```

Same public field set as `getBySlug` today (no `user_id`, no `rejection_reason`) plus a `crafts` array. Unlike the existing `attachCrafts` helper in `admin.controller.js` (which only returns `category_id`), this endpoint's craft attachment also joins in `category_name` — browse cards need to display the craft name, and a second round-trip per card is wasteful. This is a distinct query, not a reuse of the admin helper's exact SQL, though it follows the same batch-by-`ANY($1::uuid[])` shape.

**No 404 case** — an empty result set is `{ data: [], total: 0 }`, `200`.

---

## 3. Data Flow & Error Handling

Follows the established pattern: zod validates query params → 400 on failure → parameterized SQL with a dynamically built `WHERE` clause (conditionally appending each filter, same technique as `listArtisans`'s optional status filter) → a second query batches craft categories for the page of results → JSON response. No new tables, columns, or migrations.

The `category` filter requires a `WHERE EXISTS (SELECT 1 FROM artisan_crafts WHERE artisan_id = artisan_profiles.id AND category_id = $n)` clause (or a `JOIN` + `DISTINCT`) — using `EXISTS` avoids duplicate rows when an artisan has multiple crafts in future, even though today's constraint allows only one row per `(artisan_id, category_id)` pair per craft, but an artisan could still have rows in multiple categories.

---

## 4. Testing

Integration tests against the real Neon test database, following existing suite conventions (`craftCategory.test.js`, `admin.test.js`):

- No filters → returns all `live` profiles, `pending`/`rejected` excluded
- `category` filter → only matching artisans returned
- `city`/`neighbourhood` filter → case-insensitive exact match
- `availability` filter → only matching status
- `price_min`/`price_max` → overlap semantics verified with a profile whose range straddles the boundary
- `q` → matches on name, bio, and craft category name
- Combined filters (e.g. `city` + `category` + `q`) → intersection, not union
- Pagination → `limit`/`offset` respected, `total` reflects the full filtered count, not the page size
- Sort → featured profiles appear before non-featured regardless of creation order
- Malformed `category` (non-UUID), non-numeric `price_min`, `limit` out of 1-100 range → 400
- Empty result set → `200` with `{ data: [], total: 0 }`, not 404

---

## 5. Non-Functional Notes

- No new tables, columns, or migrations.
- No auth — matches parent spec §10 NFR ("no client account required for browse or contact").
- SSR of this data on the actual browse page (parent spec §10 NFR) is a frontend concern for whenever the Next.js app is built; this endpoint just needs to return fast, filterable JSON for either an SSR fetch or a client-side call.
