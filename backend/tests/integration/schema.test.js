const { pool } = require('../../src/config/db');

describe('users table schema', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM users');
  });

  it('accepts a valid user row and rejects a duplicate phone', async () => {
    const insert = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, $3) RETURNING id, phone, role`,
      ['+233241234567', 'hashed-value', 'artisan']
    );
    expect(insert.rows[0].phone).toBe('+233241234567');
    expect(insert.rows[0].role).toBe('artisan');

    await expect(
      pool.query(
        `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, $3)`,
        ['+233241234567', 'other-hash', 'artisan']
      )
    ).rejects.toThrow();
  });
});

describe('artisan_profiles / artisan_crafts schema', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
    await pool.end();
  });

  it('links a user to a profile and a craft category', async () => {
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, 'artisan') RETURNING id`,
      ['+233247654321', 'hash']
    );
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Carpentry') RETURNING id`
    );
    const profile = await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Kofi Mensah', 'kofi-mensah', 'Tema', 'Community 5') RETURNING id, is_approved, availability_status`,
      [user.rows[0].id]
    );
    expect(profile.rows[0].is_approved).toBe(false);
    expect(profile.rows[0].availability_status).toBe('open');

    const craft = await pool.query(
      `INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2) RETURNING specializations`,
      [profile.rows[0].id, category.rows[0].id]
    );
    expect(craft.rows[0].specializations).toEqual([]);
  });
});
