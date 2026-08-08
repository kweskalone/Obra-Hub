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
  return { ...res.body, categoryId: category.rows[0].id };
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

describe('GET /api/artisans query filters', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('filters by category', async () => {
    const potter = await registerArtisan({ phone: '0241122001', categoryName: 'Pottery' });
    const weaver = await registerArtisan({ phone: '0241122002', categoryName: 'Weaving' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [potter.profile.id, weaver.profile.id],
    ]);

    const res = await request(app).get('/api/artisans').query({ category: potter.categoryId });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([potter.profile.id]);
  });

  it('filters by city and neighbourhood case-insensitively', async () => {
    const inTema = await registerArtisan({ phone: '0241122003', categoryName: 'Carving' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [inTema.profile.id]);

    const res = await request(app).get('/api/artisans').query({ city: 'TEMA', neighbourhood: 'community 2' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([inTema.profile.id]);
  });

  it('filters by availability status', async () => {
    const open = await registerArtisan({ phone: '0241122004', categoryName: 'Tailoring' });
    const busy = await registerArtisan({ phone: '0241122005', categoryName: 'Leatherwork' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [open.profile.id, busy.profile.id],
    ]);
    await pool.query("UPDATE artisan_profiles SET availability_status = 'busy' WHERE id = $1", [busy.profile.id]);

    const res = await request(app).get('/api/artisans').query({ availability: 'busy' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([busy.profile.id]);
  });

  it('filters by price range overlap, including a range that straddles the boundary', async () => {
    const cheap = await registerArtisan({ phone: '0241122006', categoryName: 'Basketry' });
    const straddling = await registerArtisan({ phone: '0241122013', categoryName: 'Woodcarving' });
    const pricey = await registerArtisan({ phone: '0241122007', categoryName: 'Jewellery' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [cheap.profile.id, straddling.profile.id, pricey.profile.id],
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 50, pricing_max = 150 WHERE id = $1', [
      cheap.profile.id,
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 180, pricing_max = 250 WHERE id = $1', [
      straddling.profile.id,
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 500, pricing_max = 1000 WHERE id = $1', [
      pricey.profile.id,
    ]);

    const res = await request(app).get('/api/artisans').query({ price_max: 200 });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id).sort()).toEqual([cheap.profile.id, straddling.profile.id].sort());
  });

  it('excludes profiles with no pricing set when a price filter is applied', async () => {
    const unpriced = await registerArtisan({ phone: '0241122008', categoryName: 'Blacksmithing' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [unpriced.profile.id]);

    const res = await request(app).get('/api/artisans').query({ price_min: 0 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('filters by price_min, excluding artisans whose pricing_max is below the threshold', async () => {
    const tooExpensive = await registerArtisan({ phone: '0241122017', categoryName: 'Leathercraft' });
    const affordable = await registerArtisan({ phone: '0241122018', categoryName: 'Metalwork' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [tooExpensive.profile.id, affordable.profile.id],
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 100, pricing_max = 150 WHERE id = $1', [
      tooExpensive.profile.id,
    ]);
    await pool.query('UPDATE artisan_profiles SET pricing_min = 200, pricing_max = 300 WHERE id = $1', [
      affordable.profile.id,
    ]);

    const res = await request(app).get('/api/artisans').query({ price_min: 200 });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([affordable.profile.id]);
  });

  it('searches by keyword match on craft category name', async () => {
    const named = await registerArtisan({
      phone: '0241122009',
      display_name: 'Kojo Mensah',
      categoryName: 'Kente Weaving',
    });
    const other = await registerArtisan({ phone: '0241122010', display_name: 'Someone Else', categoryName: 'Pottery' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [named.profile.id, other.profile.id],
    ]);

    const res = await request(app).get('/api/artisans').query({ q: 'kente' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([named.profile.id]);
  });

  it('searches by keyword match on display name or bio', async () => {
    const byName = await registerArtisan({
      phone: '0241122014',
      display_name: 'Kente Master Kojo',
      categoryName: 'Blacksmithing2',
    });
    const byBio = await registerArtisan({ phone: '0241122015', display_name: 'Yaw Owusu', categoryName: 'Basketry2' });
    const other = await registerArtisan({ phone: '0241122016', display_name: 'Someone Else', categoryName: 'Pottery2' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [byName.profile.id, byBio.profile.id, other.profile.id],
    ]);
    await pool.query("UPDATE artisan_profiles SET bio = 'Specialist in kente cloth weaving' WHERE id = $1", [
      byBio.profile.id,
    ]);

    const res = await request(app).get('/api/artisans').query({ q: 'kente' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id).sort()).toEqual([byName.profile.id, byBio.profile.id].sort());
  });

  it('combines filters as an intersection, not a union', async () => {
    const match = await registerArtisan({ phone: '0241122011', categoryName: 'Sculpture', display_name: 'Efo Kobla' });
    const wrongCity = await registerArtisan({
      phone: '0241122012',
      categoryName: 'Stonework',
      display_name: 'Kobla Sculptor',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = ANY($1::uuid[])", [
      [match.profile.id, wrongCity.profile.id],
    ]);
    await pool.query("UPDATE artisan_profiles SET city = 'Accra' WHERE id = $1", [wrongCity.profile.id]);

    const res = await request(app).get('/api/artisans').query({ city: 'Tema', category: match.categoryId });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.id)).toEqual([match.profile.id]);
  });

  it('rejects a malformed category id', async () => {
    const res = await request(app).get('/api/artisans').query({ category: 'not-a-uuid' });
    expect(res.status).toBe(400);
  });

  it('rejects a non-numeric price_min', async () => {
    const res = await request(app).get('/api/artisans').query({ price_min: 'free' });
    expect(res.status).toBe(400);
  });

  it('treats empty-string query params as omitted rather than 400ing', async () => {
    const artisan = await registerArtisan({ phone: '0241122019', categoryName: 'Glasswork' });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [artisan.profile.id]);

    const withoutFilters = await request(app).get('/api/artisans');
    const withEmptyFilters = await request(app)
      .get('/api/artisans')
      .query({ city: '', q: '', availability: '', limit: '', offset: '' });

    expect(withEmptyFilters.status).toBe(200);
    expect(withEmptyFilters.body).toEqual(withoutFilters.body);
  });

  it('escapes LIKE metacharacters in q so "_" and "%" are not treated as wildcards', async () => {
    const weaver = await registerArtisan({
      phone: '0241122020',
      display_name: 'Kofi Adjei',
      categoryName: 'Textilework',
    });
    await pool.query("UPDATE artisan_profiles SET profile_status = 'live' WHERE id = $1", [weaver.profile.id]);
    await pool.query("UPDATE artisan_profiles SET bio = 'Specialist weaver in Tema' WHERE id = $1", [
      weaver.profile.id,
    ]);

    const underscoreRes = await request(app).get('/api/artisans').query({ q: 'weav_r' });
    expect(underscoreRes.status).toBe(200);
    expect(underscoreRes.body.data).toHaveLength(0);

    const percentRes = await request(app).get('/api/artisans').query({ q: '%' });
    expect(percentRes.status).toBe(200);
    expect(percentRes.body.data).toHaveLength(0);
  });
});

afterAll(async () => {
  await pool.end();
});
