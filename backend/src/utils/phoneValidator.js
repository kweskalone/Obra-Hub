function validateGhanaPhone(rawPhone) {
  const digitsOnly = rawPhone.replace(/[\s-]/g, '');

  const localPattern = /^0(2[0-9]|5[0-9])\d{7}$/;
  const intlPattern = /^\+233(2[0-9]|5[0-9])\d{7}$/;

  if (localPattern.test(digitsOnly)) {
    return { valid: true, normalized: `+233${digitsOnly.slice(1)}` };
  }
  if (intlPattern.test(digitsOnly)) {
    return { valid: true, normalized: digitsOnly };
  }
  return { valid: false, normalized: null };
}

module.exports = { validateGhanaPhone };
