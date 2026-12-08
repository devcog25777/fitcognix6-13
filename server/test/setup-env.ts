/**
 * Runs before every test file (jest `setupFiles`). Makes the API hermetic: no database, no Redis,
 * no real AI keys, no cron jobs, OTP codes echoed, and rate limits high enough for repeated calls.
 * Values are set to '' rather than deleted so a local server/.env cannot fill them back in.
 */
process.env.NODE_ENV = 'test'
process.env.TZ = 'Asia/Kolkata'
process.env.JWT_SECRET = 'test-secret-not-for-production'
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/fitcognix_test'
process.env.REDIS_URL = ''
process.env.JOBS_ENABLED = 'false'
process.env.OTP_DEV_ECHO = 'true'
process.env.SMS_PROVIDER = ''
process.env.EMAIL_PROVIDER = ''
process.env.NOTIFY_CHANNELS = 'console'
process.env.STORAGE_DRIVER = 'local'
process.env.AI_GATEWAY_PUBLIC = 'false'
process.env.AI_TIMEOUT_MS = '2000'
process.env.RATE_LIMIT_PER_MIN = '10000'
process.env.OTP_RATE_PER_MIN = '1000'
process.env.AI_RATE_PER_MIN = '1000'
process.env.FOOD_PHOTO_RATE_PER_MIN = '1000'

for (const k of [
  'AI_PROVIDER_ORDER', 'AI_VISION_ORDER', 'POLLINATIONS_TOKEN', 'POLLINATIONS_MODEL', 'POLLINATIONS_VISION_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL',
  'GROQ_API_KEY', 'GROQ_MODEL', 'GROQ_VISION_MODEL', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'OPENROUTER_VISION_MODEL', 'CEREBRAS_API_KEY',
  'MISTRAL_API_KEY', 'MISTRAL_VISION_MODEL', 'HF_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'GITHUB_MODELS_TOKEN', 'OLLAMA_BASE_URL',
  'OLLAMA_VISION_MODEL', 'CUSTOM_OPENAI_BASE_URL', 'CUSTOM_OPENAI_API_KEY', 'CUSTOM_OPENAI_MODEL', 'CUSTOM_OPENAI_VISION_MODEL', 'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET',
]) process.env[k] = ''

// Keep test output readable: Nest's own warnings (expected provider failures, missing DB) are not errors here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('@nestjs/common').Logger.overrideLogger(false)
