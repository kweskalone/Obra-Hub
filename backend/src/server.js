require('dotenv').config();
const { app } = require('./app');

const PORT = process.env.PORT || 4000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error(
    'Fatal: JWT_SECRET is not set or is too short (must be at least 16 characters). Refusing to start.'
  );
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error('Fatal: DATABASE_URL is not set. Refusing to start.');
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
