const { pool } = require('../../src/config/db');
const { seedAdmin } = require('../../scripts/seed-admin');

describe('seedAdmin', () => {
  afterEach(async () => {
    await pool.query("DELETE FROM users WHERE phone = '+233241119999'");
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates an admin user with a hashed password and normalized phone', async () => {
    const userId = await seedAdmin(pool, {
      phone: '0241119999',
      password: 'a-secure-admin-password',
      email: 'admin@example.com',
    });
    expect(userId).toEqual(expect.any(String));

    const { rows } = await pool.query('SELECT phone, role, password_hash FROM users WHERE id = $1', [
      userId,
    ]);
    expect(rows[0].phone).toBe('+233241119999');
    expect(rows[0].role).toBe('admin');
    expect(rows[0].password_hash).not.toBe('a-secure-admin-password');
  });

  it('is idempotent -- re-running with the same phone makes no changes', async () => {
    await seedAdmin(pool, {
      phone: '0241119999',
      password: 'a-secure-admin-password',
    });
    const secondRun = await seedAdmin(pool, {
      phone: '0241119999',
      password: 'a-different-password',
    });
    expect(secondRun).toBeNull();

    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users WHERE phone = $1', [
      '+233241119999',
    ]);
    expect(rows[0].count).toBe(1);
  });

  it('rejects an invalid Ghana phone number', async () => {
    await expect(
      seedAdmin(pool, { phone: '12345', password: 'a-secure-admin-password' })
    ).rejects.toThrow('Invalid Ghana phone number');
  });
});
