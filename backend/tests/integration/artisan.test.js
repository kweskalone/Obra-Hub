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

describe('PATCH /api/artisans/me', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('updates provided fields and leaves others untouched', async () => {
    const { token } = await registerArtisan({ phone: '0241113333' });

    const res = await request(app)
      .patch('/api/artisans/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ bio: 'I have built furniture for 15 years.', availability_status: 'busy' });

    expect(res.status).toBe(200);
    expect(res.body.bio).toBe('I have built furniture for 15 years.');
    expect(res.body.availability_status).toBe('busy');
    expect(res.body.city).toBe('Tema');
  });

  it('rejects an empty update body', async () => {
    const { token } = await registerArtisan({ phone: '0241114444' });
    const res = await request(app).patch('/api/artisans/me').set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(400);
  });

  it('rejects an unauthenticated request', async () => {
    const res = await request(app).patch('/api/artisans/me').send({ bio: 'hi' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/artisans/:slug', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('returns 404 for a profile that is not yet approved', async () => {
    const { profile } = await registerArtisan({ phone: '0241115555' });
    const res = await request(app).get(`/api/artisans/${profile.slug}`);
    expect(res.status).toBe(404);
  });

  it('returns the public profile once approved', async () => {
    const { profile } = await registerArtisan({ phone: '0241116666' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [profile.id]);

    const res = await request(app).get(`/api/artisans/${profile.slug}`);
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe(profile.slug);
    expect(res.body).not.toHaveProperty('user_id');
  });

  it('returns 404 for a profile that was rejected', async () => {
    const { profile } = await registerArtisan({ phone: '0241117777' });
    await pool.query(
      "UPDATE artisan_profiles SET profile_status = 'rejected', rejection_reason = 'Missing photos' WHERE id = $1",
      [profile.id]
    );

    const res = await request(app).get(`/api/artisans/${profile.slug}`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for an unknown slug', async () => {
    const res = await request(app).get('/api/artisans/does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/artisans', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('returns only live profiles, featured first then newest, with public fields and crafts', async () => {
    const a = await registerArtisan({ phone: '0241120001', display_name: 'Ama Mensah', categoryName: 'Pottery' });
    const b = await registerArtisan({ phone: '0241120002', display_name: 'Kwame Boateng', categoryName: 'Weaving' });
    const c = await registerArtisan({ phone: '0241120003', display_name: 'Efua Owusu', categoryName: 'Beadwork' });

    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [a.profile.id]);
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live', featured = true WHERE id = $1", [
      b.profile.id,
    ]);
    // c stays pending and must not appear

    const res = await request(app).get('/api/artisans');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.data.map((p) => p.id)).toEqual([b.profile.id, a.profile.id]);
    expect(res.body.data[0]).not.toHaveProperty('user_id');
    expect(res.body.data[0]).not.toHaveProperty('rejection_reason');
    expect(res.body.data[0]).not.toHaveProperty('profile_status');
    expect(res.body.data[0].crafts[0].category_name).toBe('Weaving');
  });

  it('respects limit and offset while total reflects the full count', async () => {
    for (let i = 0; i < 3; i += 1) {
      const artisan = await registerArtisan({ phone: `024112101${i}`, categoryName: `Craft ${i}` });
      await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [artisan.profile.id]);
    }

    const res = await request(app).get('/api/artisans').query({ limit: 2, offset: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBe(3);
  });

  it('returns an empty list when nothing is live', async () => {
    const res = await request(app).get('/api/artisans');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], total: 0 });
  });

  it('rejects an out-of-range limit', async () => {
    const res = await request(app).get('/api/artisans').query({ limit: 101 });
    expect(res.status).toBe(400);
  });

  it('rejects a negative offset', async () => {
    const res = await request(app).get('/api/artisans').query({ offset: -1 });
    expect(res.status).toBe(400);
  });
});

afterAll(async () => {
  await pool.end();
});
