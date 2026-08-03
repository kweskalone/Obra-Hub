const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');

describe('POST /api/auth/register', () => {
  let categoryId;

  beforeEach(async () => {
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Carpentry') RETURNING id`
    );
    categoryId = category.rows[0].id;
  });

  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates a user and a draft artisan profile', async () => {
    const res = await request(app).post('/api/auth/register').send({
      phone: '0241234567',
      password: 'a-secure-password',
      display_name: 'Kofi Mensah',
      city: 'Tema',
      neighbourhood: 'Community 5',
      craft_category_id: categoryId,
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.phone).toBe('+233241234567');
    expect(res.body.profile.slug).toBe('kofi-mensah');

    const profile = await pool.query('SELECT is_approved FROM artisan_profiles WHERE id = $1', [
      res.body.profile.id,
    ]);
    expect(profile.rows[0].is_approved).toBe(false);
  });

  it('rejects an invalid Ghana phone number', async () => {
    const res = await request(app).post('/api/auth/register').send({
      phone: '12345',
      password: 'a-secure-password',
      display_name: 'Kofi Mensah',
      city: 'Tema',
      neighbourhood: 'Community 5',
      craft_category_id: categoryId,
    });
    expect(res.status).toBe(400);
  });

  it('rejects a duplicate phone number', async () => {
    const payload = {
      phone: '0241234567',
      password: 'a-secure-password',
      display_name: 'Kofi Mensah',
      city: 'Tema',
      neighbourhood: 'Community 5',
      craft_category_id: categoryId,
    };
    await request(app).post('/api/auth/register').send(payload);
    const res = await request(app).post('/api/auth/register').send(payload);
    expect(res.status).toBe(409);
  });
});
