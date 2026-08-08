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

describe('GET /api/admin/artisans', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/admin/artisans');
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .get('/api/admin/artisans')
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('defaults to listing pending profiles', async () => {
    const { profile: pendingProfile } = await registerArtisan({
      phone: '0241113333',
      categoryName: 'Metal Work 1',
    });
    const { profile: liveProfile } = await registerArtisan({
      phone: '0241114444',
      display_name: 'Ama Boateng',
      categoryName: 'Metal Work 2',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [
      liveProfile.id,
    ]);

    const res = await request(app)
      .get('/api/admin/artisans')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(pendingProfile.id);
    expect(res.body.data[0].crafts).toEqual([
      { category_id: expect.any(String), specializations: [] },
    ]);
    expect(res.body.total).toBe(1);
  });

  it('filters by an explicit status', async () => {
    const { profile: liveProfile } = await registerArtisan({
      phone: '0241115555',
      categoryName: 'Metal Work 3',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [
      liveProfile.id,
    ]);
    await registerArtisan({
      phone: '0241116666',
      display_name: 'Ama Boateng',
      categoryName: 'Metal Work 4',
    });

    const res = await request(app)
      .get('/api/admin/artisans?status=live')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(liveProfile.id);
  });

  it('returns every profile when status=all', async () => {
    await registerArtisan({ phone: '0241117777', categoryName: 'Metal Work 5' });
    await registerArtisan({
      phone: '0241118888',
      display_name: 'Ama Boateng',
      categoryName: 'Metal Work 6',
    });

    const res = await request(app)
      .get('/api/admin/artisans?status=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBe(2);
  });

  it('rejects an invalid status value', async () => {
    const res = await request(app)
      .get('/api/admin/artisans?status=bogus')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });

  it('rejects a limit of 0', async () => {
    const res = await request(app)
      .get('/api/admin/artisans?limit=0')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });

  it('rejects a limit above 100', async () => {
    const res = await request(app)
      .get('/api/admin/artisans?limit=101')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });

  it('rejects a non-numeric limit', async () => {
    const res = await request(app)
      .get('/api/admin/artisans?limit=abc')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });

  it('rejects a negative offset', async () => {
    const res = await request(app)
      .get('/api/admin/artisans?offset=-1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });

  it('paginates with limit and offset', async () => {
    await registerArtisan({
      phone: '0241119991',
      display_name: 'Artisan One',
      categoryName: 'Metal Work 7',
    });
    await registerArtisan({
      phone: '0241119992',
      display_name: 'Artisan Two',
      categoryName: 'Metal Work 8',
    });
    await registerArtisan({
      phone: '0241119993',
      display_name: 'Artisan Three',
      categoryName: 'Metal Work 9',
    });

    const res = await request(app)
      .get('/api/admin/artisans?status=all&limit=2&offset=1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.total).toBe(3);
  });
});

describe('GET /api/admin/artisans/:id', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/admin/artisans/00000000-0000-0000-0000-000000000099');
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .get('/api/admin/artisans/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .get('/api/admin/artisans/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for a malformed id', async () => {
    const res = await request(app)
      .get('/api/admin/artisans/not-a-uuid')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('returns the profile with its crafts', async () => {
    const { profile } = await registerArtisan({ phone: '0241121111' });

    const res = await request(app)
      .get(`/api/admin/artisans/${profile.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(profile.id);
    expect(res.body.profile_status).toBe('pending');
    expect(res.body.crafts).toHaveLength(1);
  });
});

describe('PATCH /api/admin/artisans/:id/approve', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const { profile } = await registerArtisan({ phone: '0241122221' });
    const res = await request(app).patch(`/api/admin/artisans/${profile.id}/approve`);
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const { profile } = await registerArtisan({ phone: '0241122222' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/approve`)
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/00000000-0000-0000-0000-000000000099/approve')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for a malformed id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/not-a-uuid/approve')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('sets a pending profile to live', async () => {
    const { profile } = await registerArtisan({ phone: '0241123333' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('live');
    expect(res.body.rejection_reason).toBeNull();
  });

  it('clears a prior rejection reason when re-approving', async () => {
    const { profile } = await registerArtisan({ phone: '0241124444' });
    await pool.query(
      "UPDATE artisan_profiles SET profile_status = 'rejected', rejection_reason = 'Missing photos' WHERE id = $1",
      [profile.id]
    );

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('live');
    expect(res.body.rejection_reason).toBeNull();
  });
});

describe('PATCH /api/admin/artisans/:id/reject', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('rejects a request with no token', async () => {
    const { profile } = await registerArtisan({ phone: '0241125554' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .send({ reason: 'Missing photos' });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const { profile } = await registerArtisan({ phone: '0241125555' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ reason: 'Missing photos' });
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/00000000-0000-0000-0000-000000000099/reject')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Missing photos' });
    expect(res.status).toBe(404);
  });

  it('returns 404 for a malformed id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/not-a-uuid/reject')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Missing photos' });
    expect(res.status).toBe(404);
  });

  it('rejects with a 400 when reason is missing', async () => {
    const { profile } = await registerArtisan({ phone: '0241126666' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('rejects with a 400 when reason is an empty string', async () => {
    const { profile } = await registerArtisan({ phone: '0241127777' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: '' });
    expect(res.status).toBe(400);
  });

  it('rejects with a 400 when reason is whitespace only', async () => {
    const { profile } = await registerArtisan({ phone: '0241127778' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: '   ' });
    expect(res.status).toBe(400);
  });

  it('rejects a pending profile with a reason', async () => {
    const { profile } = await registerArtisan({ phone: '0241128888' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Missing at least 2 portfolio photos' });
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('rejected');
    expect(res.body.rejection_reason).toBe('Missing at least 2 portfolio photos');
  });

  it('allows rejecting an already-live profile', async () => {
    const { profile } = await registerArtisan({ phone: '0241131111' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [profile.id]);

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Reported for misrepresentation' });
    expect(res.status).toBe(200);
    expect(res.body.profile_status).toBe('rejected');
    expect(res.body.rejection_reason).toBe('Reported for misrepresentation');
  });
});

describe('PATCH /api/admin/artisans/:id/featured', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('features a live profile', async () => {
    const { profile } = await registerArtisan({ phone: '0241141001' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [profile.id]);

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: true });
    expect(res.status).toBe(200);
    expect(res.body.featured).toBe(true);
  });

  it('rejects featuring a pending profile', async () => {
    const { profile } = await registerArtisan({ phone: '0241141002' });

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: true });
    expect(res.status).toBe(400);
  });

  it('allows un-featuring regardless of status', async () => {
    const { profile } = await registerArtisan({ phone: '0241141003' });
    await pool.query(
      "UPDATE artisan_profiles SET profile_status = 'rejected', featured = true WHERE id = $1",
      [profile.id]
    );

    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: false });
    expect(res.status).toBe(200);
    expect(res.body.featured).toBe(false);
  });

  it('returns 404 for a malformed id', async () => {
    const res = await request(app)
      .patch('/api/admin/artisans/not-a-uuid/featured')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ featured: true });
    expect(res.status).toBe(404);
  });

  it('rejects a request with no token', async () => {
    const { profile } = await registerArtisan({ phone: '0241141004' });
    const res = await request(app).patch(`/api/admin/artisans/${profile.id}/featured`).send({ featured: true });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const { profile } = await registerArtisan({ phone: '0241141005' });
    const res = await request(app)
      .patch(`/api/admin/artisans/${profile.id}/featured`)
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ featured: true });
    expect(res.status).toBe(403);
  });
});
