const { z } = require('zod');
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
