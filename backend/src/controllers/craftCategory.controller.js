const { pool } = require('../config/db');

async function listCraftCategories(req, res, next) {
  try {
    const { rows } = await pool.query('SELECT id, name, icon_url FROM craft_categories ORDER BY name');
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

module.exports = { listCraftCategories };
