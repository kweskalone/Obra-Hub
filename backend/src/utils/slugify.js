const { pool } = require('../config/db');

function slugifyBase(displayName) {
  return displayName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

async function generateUniqueSlug(displayName, queryable = pool) {
  const base = slugifyBase(displayName);
  let candidate = base;
  let suffix = 1;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { rows } = await queryable.query('SELECT 1 FROM artisan_profiles WHERE slug = $1', [candidate]);
    if (rows.length === 0) {
      return candidate;
    }
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
}

module.exports = { slugifyBase, generateUniqueSlug };
