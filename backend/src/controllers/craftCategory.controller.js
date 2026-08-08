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
  name: z.string().trim().min(1, 'A category name is required').max(100),
  icon_url: z.string().max(500).optional(),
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

const idParamSchema = z.string().uuid();

function isValidCategoryId(id) {
  return idParamSchema.safeParse(id).success;
}

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  icon_url: z.string().max(500).optional(),
});

async function updateCategory(req, res, next) {
  try {
    if (!isValidCategoryId(req.params.id)) {
      return res.status(404).json({ error: 'Craft category not found' });
    }
    const body = updateCategorySchema.parse(req.body);
    const fields = Object.keys(body);
    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields provided to update' });
    }

    const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
    const values = fields.map((field) => body[field]);

    const { rows } = await pool.query(
      `UPDATE craft_categories SET ${setClause} WHERE id = $1 RETURNING id, name, icon_url`,
      [req.params.id, ...values]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Craft category not found' });
    }
    res.json(rows[0]);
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

async function deleteCategory(req, res, next) {
  try {
    if (!isValidCategoryId(req.params.id)) {
      return res.status(404).json({ error: 'Craft category not found' });
    }

    const usageResult = await pool.query(
      `SELECT COUNT(*)::int AS count FROM artisan_crafts WHERE category_id = $1`,
      [req.params.id]
    );
    const inUseCount = usageResult.rows[0].count;
    if (inUseCount > 0) {
      return res.status(409).json({
        error: `This category is used by ${inUseCount} artisan(s) and cannot be deleted`,
      });
    }

    const { rows } = await pool.query(`DELETE FROM craft_categories WHERE id = $1 RETURNING id`, [
      req.params.id,
    ]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Craft category not found' });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

module.exports = { listCraftCategories, createCategory, updateCategory, deleteCategory };
