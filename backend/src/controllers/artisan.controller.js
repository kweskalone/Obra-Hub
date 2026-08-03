const { z } = require('zod');
const { pool } = require('../config/db');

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
      `SELECT id, display_name, slug, bio, craft_origin, availability_status,
              pricing_min, pricing_max, cover_image_url, intro_video_url,
              city, neighbourhood, featured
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

module.exports = { getMe, updateMe, getBySlug };
