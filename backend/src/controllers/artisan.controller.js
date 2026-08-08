const { z } = require('zod');
const { pool } = require('../config/db');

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

async function getMe(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT id, user_id, display_name, slug, bio, craft_origin, availability_status,
              pricing_min, pricing_max, cover_image_url, intro_video_url,
              city, neighbourhood, profile_status, rejection_reason, featured, created_at
       FROM artisan_profiles
       WHERE user_id = $1`,
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
    const profile = rows[0];

    const crafts = await pool.query(
      `SELECT category_id, specializations FROM artisan_crafts WHERE artisan_id = $1`,
      [profile.id]
    );

    res.json({ ...profile, crafts: crafts.rows });
  } catch (err) {
    next(err);
  }
}

const updateSchema = z.object({
  bio: z.string().max(5000).optional(),
  craft_origin: z.enum(['family', 'apprenticeship', 'formal', 'self_taught']).optional(),
  availability_status: z.enum(['open', 'busy']).optional(),
  pricing_min: z.number().int().nonnegative().optional(),
  pricing_max: z.number().int().nonnegative().optional(),
  city: z.string().min(1).max(100).optional(),
  neighbourhood: z.string().min(1).max(100).optional(),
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

const emptyToUndefined = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema);

const browseQuerySchema = z.object({
  category: emptyToUndefined(z.string().uuid().optional()),
  city: emptyToUndefined(z.string().trim().min(1).optional()),
  neighbourhood: emptyToUndefined(z.string().trim().min(1).optional()),
  availability: emptyToUndefined(z.enum(['open', 'busy']).optional()),
  price_min: emptyToUndefined(z.coerce.number().int().nonnegative().optional()),
  price_max: emptyToUndefined(z.coerce.number().int().nonnegative().optional()),
  q: emptyToUndefined(z.string().trim().min(1).optional()),
  limit: emptyToUndefined(z.coerce.number().int().min(1).max(100).default(20)),
  offset: emptyToUndefined(z.coerce.number().int().min(0).default(0)),
});

async function browseArtisans(req, res, next) {
  try {
    const query = browseQuerySchema.parse(req.query);
    const { limit, offset } = query;

    const conditions = [`profile_status = 'live'`];
    const params = [];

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
      const escapedQ = query.q.replace(/[\\%_]/g, '\\$&');
      params.push(`%${escapedQ}%`);
      const idx = params.length;
      conditions.push(
        `(display_name ILIKE $${idx} OR bio ILIKE $${idx} OR EXISTS (
           SELECT 1 FROM artisan_crafts ac2
           JOIN craft_categories cc2 ON cc2.id = ac2.category_id
           WHERE ac2.artisan_id = artisan_profiles.id AND cc2.name ILIKE $${idx}
         ))`
      );
    }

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

module.exports = { getMe, updateMe, getBySlug, browseArtisans };
