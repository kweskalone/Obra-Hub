const { validateGhanaPhone } = require('../src/utils/phoneValidator');
const { hashPassword } = require('../src/services/auth.service');

async function seedAdmin(pool, { phone, password, email }) {
  const phoneResult = validateGhanaPhone(phone);
  if (!phoneResult.valid) {
    throw new Error(`Invalid Ghana phone number: ${phone}`);
  }

  if (!password) {
    throw new Error('ADMIN_PASSWORD is required');
  }

  const passwordHash = await hashPassword(password);
  const { rows } = await pool.query(
    `INSERT INTO users (phone, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (phone) DO NOTHING
     RETURNING id`,
    [phoneResult.normalized, email || null, passwordHash]
  );

  return rows[0]?.id ?? null;
}

if (require.main === module) {
  require('dotenv').config();
  const { pool } = require('../src/config/db');
  seedAdmin(pool, {
    phone: process.env.ADMIN_PHONE,
    password: process.env.ADMIN_PASSWORD,
    email: process.env.ADMIN_EMAIL,
  })
    .then((userId) => {
      if (userId) {
        console.log(`Created admin user ${userId}`);
      } else {
        console.log('Admin user already exists, no changes made');
      }
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seedAdmin };
