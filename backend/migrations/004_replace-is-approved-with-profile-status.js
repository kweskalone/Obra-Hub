exports.up = (pgm) => {
  pgm.createType('profile_status', ['pending', 'live', 'rejected']);

  pgm.addColumn('artisan_profiles', {
    profile_status: { type: 'profile_status', notNull: true, default: 'pending' },
    rejection_reason: { type: 'text' },
  });

  pgm.sql(`UPDATE artisan_profiles SET profile_status = 'live' WHERE is_approved = true`);

  pgm.dropColumn('artisan_profiles', 'is_approved');
};

exports.down = (pgm) => {
  pgm.addColumn('artisan_profiles', {
    is_approved: { type: 'boolean', notNull: true, default: false },
  });

  pgm.sql(`UPDATE artisan_profiles SET is_approved = true WHERE profile_status = 'live'`);

  pgm.dropColumn('artisan_profiles', 'rejection_reason');
  pgm.dropColumn('artisan_profiles', 'profile_status');
  pgm.dropType('profile_status');
};
