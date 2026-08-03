exports.up = (pgm) => {
  pgm.addConstraint('artisan_crafts', 'artisan_crafts_artisan_category_unique', {
    unique: ['artisan_id', 'category_id'],
  });
};

exports.down = (pgm) => {
  pgm.dropConstraint('artisan_crafts', 'artisan_crafts_artisan_category_unique');
};
