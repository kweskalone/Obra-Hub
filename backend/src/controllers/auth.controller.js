const { z } = require('zod');
const { pool } = require('../config/db');
const { validateGhanaPhone } = require('../utils/phoneValidator');
const { generateUniqueSlug } = require('../utils/slugify');
const { hashPassword, verifyPassword, issueToken } = require('../services/auth.service');

const registerSchema = z.object({
  phone: z.string(),
  password: z.string().min(8),
  display_name: z.string().min(2).max(255),
  city: z.string().min(1),
  neighbourhood: z.string().min(1),
  craft_category_id: z.string().uuid(),
  email: z.string().email().optional(),
});

async function register(req, res, next) {
  try {
    const body = registerSchema.parse(req.body);

    const phoneResult = validateGhanaPhone(body.phone);
    if (!phoneResult.valid) {
      return res.status(400).json({ error: 'Enter a valid Ghana phone number, e.g. 024xxxxxxx' });
    }

    const client = await pool.connect();
    const maxAttempts = 2;
    try {
      let lastErr;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          await client.query('BEGIN');

          const existing = await client.query('SELECT 1 FROM users WHERE phone = $1', [
            phoneResult.normalized,
          ]);
          if (existing.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'An account with this phone number already exists' });
          }

          const passwordHash = await hashPassword(body.password);
          const userResult = await client.query(
            `INSERT INTO users (phone, email, password_hash, role)
             VALUES ($1, $2, $3, 'artisan')
             RETURNING id, phone, email, role`,
            [phoneResult.normalized, body.email || null, passwordHash]
          );
          const user = userResult.rows[0];

          const slug = await generateUniqueSlug(body.display_name, client);
          const profileResult = await client.query(
            `INSERT INTO artisan_profiles (user_id, display_name, slug, city, neighbourhood)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, slug`,
            [user.id, body.display_name, slug, body.city, body.neighbourhood]
          );
          const profile = profileResult.rows[0];

          try {
            await client.query(
              `INSERT INTO artisan_crafts (artisan_id, category_id, specializations)
               VALUES ($1, $2, '{}')`,
              [profile.id, body.craft_category_id]
            );
          } catch (craftErr) {
            if (craftErr.code === '23503') {
              await client.query('ROLLBACK');
              return res.status(400).json({ error: 'Craft category not found' });
            }
            throw craftErr;
          }

          await client.query('COMMIT');

          const token = issueToken(user);
          return res.status(201).json({
            token,
            user: { id: user.id, phone: user.phone, role: user.role },
            profile: { id: profile.id, slug: profile.slug },
          });
        } catch (err) {
          await client.query('ROLLBACK');
          if (err.code === '23505') {
            if (err.constraint === 'users_phone_key') {
              return res.status(409).json({ error: 'An account with this phone number already exists' });
            }
            if (err.constraint === 'users_email_key') {
              return res.status(409).json({ error: 'An account with this email already exists' });
            }
            if (err.constraint === 'artisan_profiles_slug_key' && attempt < maxAttempts) {
              // Slug collision is a system-internal race (concurrent registrations
              // picking the same display-name-derived slug), not the caller's fault.
              // Retry once with a fresh transaction so generateUniqueSlug re-checks
              // against the now-committed row and picks the next available suffix.
              lastErr = err;
              continue;
            }
            if (err.constraint === 'artisan_profiles_slug_key') {
              return res
                .status(409)
                .json({ error: 'Could not generate a unique profile URL, please try again' });
            }
          }
          throw err;
        }
      }
      throw lastErr;
    } finally {
      client.release();
    }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid registration data', details: err.errors });
    }
    next(err);
  }
}

const loginSchema = z.object({
  phone: z.string(),
  password: z.string(),
});

async function login(req, res, next) {
  try {
    const body = loginSchema.parse(req.body);
    const phoneResult = validateGhanaPhone(body.phone);
    if (!phoneResult.valid) {
      return res.status(400).json({ error: 'Enter a valid Ghana phone number' });
    }

    const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phoneResult.normalized]);
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid phone number or password' });
    }

    const passwordMatches = await verifyPassword(body.password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid phone number or password' });
    }

    const token = issueToken(user);
    res.json({ token, user: { id: user.id, phone: user.phone, role: user.role } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid login data', details: err.errors });
    }
    next(err);
  }
}

module.exports = { register, login };
