const { pool } = require('../config/db');

async function getAnalytics(req, res, next) {
  try {
    const totalsResult = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role = 'artisan') AS total_signups,
        COUNT(*) FILTER (WHERE profile_status = 'pending')::int AS pending,
        COUNT(*) FILTER (WHERE profile_status = 'live')::int AS live,
        COUNT(*) FILTER (WHERE profile_status = 'rejected')::int AS rejected,
        COUNT(*) FILTER (WHERE featured = true)::int AS featured
      FROM artisan_profiles
    `);

    const seriesResult = await pool.query(`
      SELECT gs::date AS date, COALESCE(COUNT(u.id), 0)::int AS count
      FROM generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, INTERVAL '1 day') AS gs
      LEFT JOIN users u ON date_trunc('day', u.created_at) = gs AND u.role = 'artisan'
      GROUP BY gs
      ORDER BY gs
    `);

    res.json({
      totals: totalsResult.rows[0],
      signups_by_day: seriesResult.rows.map((row) => ({
        date: row.date.toISOString().slice(0, 10),
        count: row.count,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getAnalytics };
