function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

if (process.env.NODE_ENV === 'production' && (process.env.JWT_SECRET ?? '').length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

export const config = {
  jwtSecret: required('JWT_SECRET'),
  port: Number(process.env.PORT ?? 4000),
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  /** Time zone used for "today" and day grouping. The client is in India. */
  timeZone: process.env.APP_TIME_ZONE ?? 'Asia/Kolkata',
  loginRateLimit: Number(process.env.LOGIN_RATE_LIMIT ?? 20),
  /** A device that sent a heartbeat within this window is shown as online. */
  onlineWindowMs: 2 * 60 * 1000,
  /** Folder with the built dashboard (dashboard/dist). Unset in development (Vite serves it). */
  dashboardDir: process.env.DASHBOARD_DIR ?? null,
};
