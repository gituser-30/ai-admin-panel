export const DEFAULT_SEED_PASSWORD = 'ChangeMe123!';

/** Throws when a seed script would create an account with a well-known password in production. */
export function assertSeedAllowed(env, { password = env.SEED_ADMIN_PASSWORD } = {}) {
  if (env.NODE_ENV === 'production' && (password === DEFAULT_SEED_PASSWORD || password === 'EditorTest123!')) {
    throw new Error('Refusing to seed in production with the default password. Set SEED_ADMIN_PASSWORD.');
  }
}
