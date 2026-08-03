const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');

afterAll(async () => {
  await pool.end();
});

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

    const profile = await pool.query('SELECT profile_status FROM artisan_profiles WHERE id = $1', [
      res.body.profile.id,
    ]);
    expect(profile.rows[0].profile_status).toBe('pending');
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

describe('POST /api/auth/login', () => {
  let categoryId;

  beforeEach(async () => {
    const category = await pool.query(
      `INSERT INTO craft_categories (name) VALUES ('Kente Weaving') RETURNING id`
    );
    categoryId = category.rows[0].id;
    await request(app).post('/api/auth/register').send({
      phone: '0551234567',
      password: 'a-secure-password',
      display_name: 'Ama Boateng',
      city: 'Tema',
      neighbourhood: 'Site 4',
      craft_category_id: categoryId,
    });
  });

  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('logs in with correct credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({
      phone: '0551234567',
      password: 'a-secure-password',
    });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.phone).toBe('+233551234567');
  });

  it('rejects an incorrect password', async () => {
    const res = await request(app).post('/api/auth/login').send({
      phone: '0551234567',
      password: 'wrong-password',
    });
    expect(res.status).toBe(401);
  });

  it('rejects an unknown phone number', async () => {
    const res = await request(app).post('/api/auth/login').send({
      phone: '0209999999',
      password: 'whatever',
    });
    expect(res.status).toBe(401);
  });
});
