const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://secops_user:SecOps_StrongPass_2026!@127.0.0.1:5432/secops_db',
  jwtSecret:
    process.env.JWT_SECRET ||
    'dev_only_jwt_access_secret_change_in_production_min_32_chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ||
    'dev_only_jwt_refresh_secret_change_in_production_min_32_chars',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '30m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    'http://217.71.129.139:6113,https://217.71.129.139:6223,http://localhost:3000,http://localhost:5000'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  authRateLimitMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '15', 10),
  authRateLimitWindowMs: parseInt(
    process.env.AUTH_RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000),
    10
  ),
  logDir: path.resolve(__dirname, '..', process.env.LOG_DIR || 'logs'),
};

module.exports = config;
