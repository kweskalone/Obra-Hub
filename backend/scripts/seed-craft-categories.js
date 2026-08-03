const CATEGORIES = [
  'Carpentry',
  'Kente Weaving',
  'Bead Work',
  'Tailoring',
  'Metal Work',
  'Leatherwork',
  'Pottery',
  'Hair Braiding',
];

async function seedCraftCategories(pool) {
  for (const name of CATEGORIES) {
    await pool.query('INSERT INTO craft_categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [name]);
  }
  return CATEGORIES.length;
}

if (require.main === module) {
  require('dotenv').config();
  const { pool } = require('../src/config/db');
  seedCraftCategories(pool)
    .then((count) => {
      console.log(`Seeded ${count} craft categories`);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seedCraftCategories, CATEGORIES };
