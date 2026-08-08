const request = require('supertest');
const { app } = require('../../src/app');
const { pool } = require('../../src/config/db');
const { issueToken } = require('../../src/services/auth.service');

const adminToken = issueToken({ id: '00000000-0000-0000-0000-000000000001', role: 'admin' });
const artisanToken = issueToken({ id: '00000000-0000-0000-0000-000000000002', role: 'artisan' });

afterAll(async () => {
  await pool.end();
});

describe('GET /api/craft-categories', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  it('returns categories sorted by name', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Tailoring'), ('Carpentry')`);
    const res = await request(app).get('/api/craft-categories');
    expect(res.status).toBe(200);
    expect(res.body.map((c) => c.name)).toEqual(['Carpentry', 'Tailoring']);
  });
});

describe('POST /api/craft-categories', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  it('creates a category', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bead Work', icon_url: 'https://example.com/bead.png' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Bead Work');
    expect(res.body.icon_url).toBe('https://example.com/bead.png');
  });

  it('rejects a duplicate name', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Pottery')`);
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Pottery' });
    expect(res.status).toBe(409);
  });

  it('rejects an empty name', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '' });
    expect(res.status).toBe(400);
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).post('/api/craft-categories').send({ name: 'Weaving' });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ name: 'Weaving' });
    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/craft-categories/:id', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM craft_categories');
  });

  it('renames a category', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Leatherwork') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Leather Goods' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Leather Goods');
  });

  it('rejects a rename that collides with another category', async () => {
    await pool.query(`INSERT INTO craft_categories (name) VALUES ('Hair Braiding')`);
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Kente Weaving') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Hair Braiding' });
    expect(res.status).toBe(409);
  });

  it('rejects an empty update body', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Pottery') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown category', async () => {
    const res = await request(app)
      .patch('/api/craft-categories/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Something' });
    expect(res.status).toBe(404);
  });

  it('rejects a request with no token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Metal Work') RETURNING id`);
    const res = await request(app).patch(`/api/craft-categories/${category.rows[0].id}`).send({ name: 'x' });
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Tailoring') RETURNING id`);
    const res = await request(app)
      .patch(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${artisanToken}`)
      .send({ name: 'x' });
    expect(res.status).toBe(403);
  });
});
