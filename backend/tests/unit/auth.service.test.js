const { hashPassword, verifyPassword, issueToken } = require('../../src/services/auth.service');
const jwt = require('jsonwebtoken');

describe('auth.service', () => {
  it('hashes a password and verifies it correctly', async () => {
    const hash = await hashPassword('correct-horse-battery-staple');
    expect(hash).not.toBe('correct-horse-battery-staple');
    await expect(verifyPassword('correct-horse-battery-staple', hash)).resolves.toBe(true);
    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
  });

  it('issues a JWT carrying the user id and role', () => {
    const token = issueToken({ id: 'user-123', role: 'artisan' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    expect(payload.sub).toBe('user-123');
    expect(payload.role).toBe('artisan');
  });
});
