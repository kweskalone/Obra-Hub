const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');
const { issueToken } = require('../../src/services/auth.service');

const adminToken = issueToken({ id: '00000000-0000-0000-0000-000000000001', role: 'admin' });
const artisanToken = issueToken({ id: '00000000-0000-0000-0000-000000000002', role: 'artisan' });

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

afterAll(async () => {
  await pool.end();
});

describe('GET /api/admin/analytics', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/admin/analytics');
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('returns totals and a 30-day zero-filled signup series', async () => {
    const { profile: liveProfile } = await registerArtisan({ phone: '0241123001' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live', featured = true WHERE id = $1", [
      liveProfile.id,
    ]);
    const { profile: rejectedProfile } = await registerArtisan({
      phone: '0241123002',
      display_name: 'Ama Boateng',
      categoryName: 'Kente Weaving',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'rejected' WHERE id = $1", [
      rejectedProfile.id,
    ]);
    await registerArtisan({ phone: '0241123003', display_name: 'Kojo Mensah', categoryName: 'Bead Work' });

    const res = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({
      total_signups: 3,
      pending: 1,
      live: 1,
      rejected: 1,
      featured: 1,
    });
    expect(res.body.signups_by_day).toHaveLength(30);

    const today = new Date().toISOString().slice(0, 10);
    const todayBucket = res.body.signups_by_day.find((day) => day.date === today);
    expect(todayBucket.count).toBe(3);

    const otherDays = res.body.signups_by_day.filter((day) => day.date !== today);
    expect(otherDays.every((day) => day.count === 0)).toBe(true);
  });
});
