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

module.exports = { getMe };
