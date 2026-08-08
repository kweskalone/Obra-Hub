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

  it('rejects a name longer than 100 characters', async () => {
    const res = await request(app)
      .post('/api/craft-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'a'.repeat(101) });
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

describe('DELETE /api/craft-categories/:id', () => {
  afterEach(async () => {
    await pool.query('DELETE FROM artisan_crafts');
    await pool.query('DELETE FROM artisan_profiles');
    await pool.query('DELETE FROM craft_categories');
    await pool.query('DELETE FROM users');
  });

  it('deletes an unused category', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Woodturning') RETURNING id`);
    const res = await request(app)
      .delete(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(204);

    const check = await pool.query('SELECT COUNT(*)::int AS count FROM craft_categories WHERE id = $1', [
      category.rows[0].id,
    ]);
    expect(check.rows[0].count).toBe(0);
  });

  it('rejects deleting a category still in use, with the in-use count', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Metal Work') RETURNING id`);
    const user = await pool.query(
      `INSERT INTO users (phone, password_hash, role) VALUES ('+233241199001', 'hash', 'artisan') RETURNING id`
    );
    const profile = await pool.query(
      `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
       VALUES ($1, 'Test Artisan', 'test-artisan-delete-cat', 'Tema', 'Community 1') RETURNING id`,
      [user.rows[0].id]
    );
    await pool.query(`INSERT INTO artisan_crafts (artisan_id, category_id) VALUES ($1, $2)`, [
      profile.rows[0].id,
      category.rows[0].id,
    ]);

    const res = await request(app)
      .delete(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This category is used by 1 artisan(s) and cannot be deleted');
  });

  it('returns 404 for an unknown category', async () => {
    const res = await request(app)
      .delete('/api/craft-categories/00000000-0000-0000-0000-000000000099')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('rejects a request with no token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Bead Work') RETURNING id`);
    const res = await request(app).delete(`/api/craft-categories/${category.rows[0].id}`);
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin token', async () => {
    const category = await pool.query(`INSERT INTO craft_categories (name) VALUES ('Carpentry') RETURNING id`);
    const res = await request(app)
      .delete(`/api/craft-categories/${category.rows[0].id}`)
      .set('Authorization', `Bearer ${artisanToken}`);
    expect(res.status).toBe(403);
  });
});
