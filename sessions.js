const crypto = require('crypto');

const TOKEN_TTL = 8 * 60 * 60 * 1000;

const tokenHash = token =>
  crypto.createHash('sha256').update(token).digest('hex');

module.exports = (db) => {
  async function create(userId) {
    const token = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const expiresAt = now + TOKEN_TTL;

    await db.query(
      `INSERT INTO public.app_sessions
        (token_hash, user_id, expires_at, created_at)
       VALUES ($1, $2, $3, $4)`,
      [tokenHash(token), userId, expiresAt, now]
    );

    return token;
  }

  async function find(token) {
    if (!token || typeof token !== 'string') return null;

    const result = await db.query(
      `SELECT u.*
       FROM public.app_sessions s
       JOIN public.users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.expires_at > $2
         AND u.status = 'active'`,
      [tokenHash(token), Date.now()]
    );

    return result.rows[0] || null;
  }

  async function revoke(token) {
    if (!token || typeof token !== 'string') return;

    await db.query(
      'DELETE FROM public.app_sessions WHERE token_hash = $1',
      [tokenHash(token)]
    );
  }

  async function revokeUser(userId, exceptToken = null) {
    if (exceptToken) {
      await db.query(
        `DELETE FROM public.app_sessions
         WHERE user_id = $1 AND token_hash <> $2`,
        [userId, tokenHash(exceptToken)]
      );
    } else {
      await db.query(
        'DELETE FROM public.app_sessions WHERE user_id = $1',
        [userId]
      );
    }
  }

  async function cleanup() {
    await db.query(
      'DELETE FROM public.app_sessions WHERE expires_at <= $1',
      [Date.now()]
    );
  }

  return { create, find, revoke, revokeUser, cleanup };
};
