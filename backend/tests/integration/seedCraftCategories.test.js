const { pool } = require('../../src/config/db');
const { seedCraftCategories, CATEGORIES } = require('../../scripts/seed-craft-categories');

describe('seedCraftCategories', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM craft_categories');
    await pool.end();
  });

  it('inserts every category exactly once and is safe to re-run', async () => {
    const firstCount = await seedCraftCategories(pool);
    expect(firstCount).toBe(CATEGORIES.length);

    await seedCraftCategories(pool);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM craft_categories');
    expect(rows[0].count).toBe(CATEGORIES.length);
  });
});
