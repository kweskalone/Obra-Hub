const { pool } = require('../../src/config/db');

describe('database connection', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('connects and runs a trivial query', async () => {
    const { rows } = await pool.query('SELECT 1 AS value');
    expect(rows[0].value).toBe(1);
  });
});
