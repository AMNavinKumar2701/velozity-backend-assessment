

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

export const config = Object.freeze({
  NODE_ENV: optionalEnv('NODE_ENV', 'development'),
  PORT: parseInt(optionalEnv('PORT', '3000'), 10), 
  DATABASE_URL: requireEnv('DATABASE_URL'),
  REDIS_HOST: optionalEnv('REDIS_HOST', 'localhost'),
  REDIS_PORT: parseInt(optionalEnv('REDIS_PORT', '6379'), 10),
  REDIS_PASSWORD: optionalEnv('REDIS_PASSWORD', ''), 
  INTERNAL_API_KEY: requireEnv('INTERNAL_API_KEY'),
  SMTP_HOST: optionalEnv('SMTP_HOST', 'smtp.ethereal.email'),
  SMTP_PORT: parseInt(optionalEnv('SMTP_PORT', '587'), 10),
  SMTP_USER: requireEnv('SMTP_USER'),
  SMTP_PASS: requireEnv('SMTP_PASS'),
  EMAIL_FROM: optionalEnv('EMAIL_FROM', 'Velozity Platform <noreply@velozity.io>'),
  RATE_LIMIT_GLOBAL: parseInt(optionalEnv('RATE_LIMIT_GLOBAL', '1000'), 10),

  RATE_LIMIT_BURST: parseInt(optionalEnv('RATE_LIMIT_BURST', '50'), 10),

  RATE_LIMIT_WARNING_THRESHOLD: parseFloat(optionalEnv('RATE_LIMIT_WARNING_THRESHOLD', '0.8')),
  isDevelopment: optionalEnv('NODE_ENV', 'development') === 'development',
  isProduction: optionalEnv('NODE_ENV', 'development') === 'production',
});
