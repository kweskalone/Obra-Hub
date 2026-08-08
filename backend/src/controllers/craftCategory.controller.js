const { z } = require('zod');
const { pool } = require('../config/db');

async function listCraftCategories(req, res, next) {
  try {
    const { rows } = await pool.query('SELECT id, name, icon_url FROM craft_categories ORDER BY name');
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'A category name is required'),
  icon_url: z.string().optional(),
});

async function createCategory(req, res, next) {
  try {
    const { name, icon_url } = createCategorySchema.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO craft_categories (name, icon_url) VALUES ($1, $2) RETURNING id, name, icon_url`,
      [name, icon_url || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid category data', details: err.errors });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A craft category with this name already exists' });
    }
    next(err);
  }
}

module.exports = { listCraftCategories, createCategory };
