const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');

async function registerArtisan(overrides = {}) {
  const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ($1) RETURNING id`, [
    overrides.categoryName || 'Metal Work',
  ]);
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      phone: overrides.phone || '0241112222',
      password: 'a-secure-password',
      display_name: overrides.display_name || 'Yaw Owusu',
      city: 'Tema',
      neighbourhood: 'Community 2',
      craft_category_id: category.rows[0].id,
    });
  return res.body;
}

describe('GET /api/artisans/me', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/artisans/me');
    expect(res.status).toBe(401);
  });

  it('returns the caller\'s own draft profile', async () => {
    const { token, profile } = await registerArtisan();
    const res = await request(app).get('/api/artisans/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(profile.id);
    expect(res.body.display_name).toBe('Yaw Owusu');
  });

  it('rejects a request with a malformed token', async () => {
    const res = await request(app).get('/api/artisans/me').set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});
