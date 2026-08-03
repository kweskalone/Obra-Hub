const { validateGhanaPhone } = require('../../src/utils/phoneValidator');

describe('validateGhanaPhone', () => {
  it('accepts a local-format MTN number and normalizes it', () => {
    expect(validateGhanaPhone('0241234567')).toEqual({ valid: true, normalized: '+233241234567' });
  });

  it('accepts an already-international number', () => {
    expect(validateGhanaPhone('+233551234567')).toEqual({ valid: true, normalized: '+233551234567' });
  });

  it('accepts numbers with spaces or dashes', () => {
    expect(validateGhanaPhone('024 123 4567')).toEqual({ valid: true, normalized: '+233241234567' });
  });

  it('rejects a number that is too short', () => {
    expect(validateGhanaPhone('024123')).toEqual({ valid: false, normalized: null });
  });

  it('rejects a non-Ghana country code', () => {
    expect(validateGhanaPhone('+15551234567')).toEqual({ valid: false, normalized: null });
  });
});
