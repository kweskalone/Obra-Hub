exports.up = (pgm) => {
  pgm.createTable('craft_categories', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    name: { type: 'varchar(100)', notNull: true, unique: true },
    icon_url: { type: 'varchar(500)' },
  });

  pgm.createType('craft_origin', ['family', 'apprenticeship', 'formal', 'self_taught']);
  pgm.createType('availability_status', ['open', 'busy']);

  pgm.createTable('artisan_profiles', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true, unique: true, references: 'users', onDelete: 'cascade' },
    display_name: { type: 'varchar(255)', notNull: true },
    slug: { type: 'varchar(255)', notNull: true, unique: true },
    bio: { type: 'text' },
    craft_origin: { type: 'craft_origin' },
    availability_status: { type: 'availability_status', notNull: true, default: 'open' },
    pricing_min: { type: 'integer' },
    pricing_max: { type: 'integer' },
    cover_image_url: { type: 'varchar(500)' },
    intro_video_url: { type: 'varchar(500)' },
    city: { type: 'varchar(100)', notNull: true },
    neighbourhood: { type: 'varchar(100)', notNull: true },
    is_approved: { type: 'boolean', notNull: true, default: false },
    featured: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('artisan_crafts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    artisan_id: { type: 'uuid', notNull: true, references: 'artisan_profiles', onDelete: 'cascade' },
    category_id: { type: 'uuid', notNull: true, references: 'craft_categories', onDelete: 'restrict' },
    specializations: { type: 'text[]', notNull: true, default: '{}' },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('artisan_crafts');
  pgm.dropTable('artisan_profiles');
  pgm.dropType('availability_status');
  pgm.dropType('craft_origin');
  pgm.dropTable('craft_categories');
};
