const { pool } = require('../../src/config/db');
const { generateUniqueSlug } = require('../../src/utils/slugify');

describe('generateUniqueSlug', () => {
  let userId;

  afterAll(async () => {
    await pool.end();
  });

  afterEach(async () => {
    await pool.query('DELETE FROM artisan_profiles WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
  });

  it('appends a numeric suffix when the base slug is taken', async () => {
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, 'artisan') RETURNING id`,
      ['+233201112222', 'hash']
    );
    userId = user.rows[0].id;

    await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Kofi Mensah', 'kofi-mensah', 'Tema', 'Community 5')`,
      [userId]
    );

    const slug = await generateUniqueSlug('Kofi Mensah');
    expect(slug).toBe('kofi-mensah-2');
  });
});
