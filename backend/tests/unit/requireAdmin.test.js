const { requireAdmin } = require('../../src/middleware/auth');

describe('requireAdmin', () => {
  it('calls next when the caller is an admin', () => {
    const req = { user: { id: 'user-1', role: 'admin' } };
    const res = { status: jest.fn(), json: jest.fn() };
    const next = jest.fn();

    requireAdmin(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects a non-admin caller with 403', () => {
    const req = { user: { id: 'user-1', role: 'artisan' } };
    const statusMock = jest.fn().mockReturnThis();
    const jsonMock = jest.fn();
    const res = { status: statusMock, json: jsonMock };
    const next = jest.fn();

    requireAdmin(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(statusMock).toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Admin access required' });
  });
});
