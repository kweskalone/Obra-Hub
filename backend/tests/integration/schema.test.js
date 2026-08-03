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
       VALUES ($1, 'Kofi Mensah', 'kofi-mensah', 'Tema', 'Community 5') RETURNING id, profile_status, availability_status`,
      [user.rows[0].id]
    );
    expect(profile.rows[0].profile_status).toBe('pending');
    expect(profile.rows[0].availability_status).toBe('open');

    const craft = await pool.query(
      `INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2) RETURNING specializations`,
      [profile.rows[0].id, category.rows[0].id]
    );
    expect(craft.rows[0].specializations).toEqual([]);
  });

  it('supports transitioning a profile to rejected with a reason', async () => {
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, 'artisan') RETURNING id`,
      ['+233247654322', 'hash']
    );
    const profile = await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Ama Boateng', 'ama-boateng', 'Tema', 'Community 5') RETURNING id`,
      [user.rows[0].id]
    );

    const rejected = await pool.query(
      `UPDATE artisan_profiles SET profile_status = 'rejected', rejection_reason = $2
       WHERE id = $1 RETURNING profile_status, rejection_reason`,
      [profile.rows[0].id, 'Missing portfolio photos']
    );
    expect(rejected.rows[0].profile_status).toBe('rejected');
    expect(rejected.rows[0].rejection_reason).toBe('Missing portfolio photos');
  });

  it('rejects a duplicate (artisan_id, category_id) pair in artisan_crafts', async () => {
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ($1, $2, 'artisan') RETURNING id`,
      ['+233247654323', 'hash']
    );
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Kente Weaving') RETURNING id`
    );
    const profile = await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Yaw Owusu', 'yaw-owusu', 'Tema', 'Community 5') RETURNING id`,
      [user.rows[0].id]
    );

    await pool.query('INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2)', [
      profile.rows[0].id,
      category.rows[0].id,
    ]);

    await expect(
      pool.query('INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2)', [
        profile.rows[0].id,
        category.rows[0].id,
      ])
    ).rejects.toThrow();
  });
});
