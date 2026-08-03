const { pool } = require('../../src/config/db');

describe('users table schema', () => {
  afterAll(async () => {
    await pool.query('DELETE FROM users');
    await pool.end();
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
