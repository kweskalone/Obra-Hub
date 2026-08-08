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
    `SELECT artisan_id, category_id, specializations FROM artisan_crafts WHERE artisan_id = ANY($1::uuid[]) ORDER BY category_id`,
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

const idParamSchema = z.string().uuid();

function isValidId(id) {
  return idParamSchema.safeParse(id).success;
}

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

async function getArtisanById(req, res, next) {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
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

async function approveArtisan(req, res, next) {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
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

const rejectSchema = z.object({
  reason: z.string().trim().min(1, 'A rejection reason is required'),
});

async function rejectArtisan(req, res, next) {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ error: 'Artisan profile not found' });
    }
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
