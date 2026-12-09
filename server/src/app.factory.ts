import { ValidationPipe, type INestApplication } from '@nestjs/common'
import { API_VERSION } from './common/version'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger'
import helmet from 'helmet'
import { AppModule } from './app.module'

export function corsOrigins() {
  return (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:4173,https://devcog777.github.io').split(',').map((s) => s.trim()).filter(Boolean)
}

/** Builds the configured Nest app (used by main.ts, tests and the OpenAPI export). */
export async function createApp(opts: { logger?: false | ('log' | 'error' | 'warn' | 'debug')[] } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, logger: opts.logger ?? ['log', 'error', 'warn'] })
  app.setGlobalPrefix('api')
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1))
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }))
  const origins = corsOrigins()
  app.enableCors({
    origin: (origin: string | undefined, cb: (e: Error | null, ok?: boolean) => void) => cb(null, !origin || origins.includes('*') || origins.includes(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  })
  app.useBodyParser('json', { limit: process.env.BODY_LIMIT ?? '8mb' })
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  app.enableShutdownHooks()
  return app
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('FitCognix API')
    .setDescription(
      'Members, trainers and front office for FitCognix studios (Hubballi–Dharwad). ' +
        'Auth: POST /api/auth/otp/request then /api/auth/otp/verify → Bearer token. Money is in paise; dates are IST calendar days (YYYY-MM-DD).',
    )
    .setVersion(API_VERSION)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addServer('http://localhost:3000', 'Local')
    .build()
  return SwaggerModule.createDocument(app, config, { operationIdFactory: (controller, method) => `${controller.replace(/Controller$/, '')}_${method}` })
}

export function mountDocs(app: INestApplication) {
  const doc = buildOpenApi(app)
  SwaggerModule.setup('api/docs', app, doc, { jsonDocumentUrl: 'api/openapi.json', customSiteTitle: 'FitCognix API' })
  return doc
}
