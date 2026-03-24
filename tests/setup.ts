

process.env.NODE_ENV            = 'test';
process.env.DATABASE_URL        = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/velozity';
process.env.REDIS_HOST          = process.env.REDIS_HOST ?? 'localhost';
process.env.REDIS_PORT          = process.env.REDIS_PORT ?? '6379';
process.env.INTERNAL_API_KEY    = 'test_internal_key';

process.env.SMTP_USER           = 'test@ethereal.email';
process.env.SMTP_PASS           = 'testpassword';
process.env.SMTP_HOST           = 'smtp.ethereal.email';
process.env.SMTP_PORT           = '587';

process.env.RATE_LIMIT_GLOBAL   = '1000';
process.env.RATE_LIMIT_BURST    = '50';
