import { ValidationPipe, type INestApplication } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import { readFileSync } from 'fs'
import { join } from 'path'
import { AppModule } from '../src/app.module'
import type { AuthUser } from '../src/common/auth.decorators'
import { PrismaService } from '../src/common/prisma.service'

type Fn = jest.Mock<Promise<unknown>, unknown[]>
export type PrismaMock = Record<string, Record<string, Fn>> & { $queryRaw: Fn; $transaction: Fn }

const NOT_MODELS = new Set(['then', 'constructor', 'onModuleInit', 'onModuleDestroy', 'onApplicationBootstrap', 'beforeApplicationShutdown', 'onApplicationShutdown', 'toJSON', 'asymmetricMatch', 'nodeType', 'inspect'])

/**
 * A Prisma stand-in: every `prisma.<model>.<method>` is an auto-created jest.fn resolving to null
 * unless a test sets it. No database is touched.
 */
export function prismaMock(): PrismaMock {
  const models: Record<string, Record<string, Fn>> = {}
  const base: Record<string, unknown> = {
    $connect: jest.fn(async () => undefined),
    $disconnect: jest.fn(async () => undefined),
    $queryRaw: jest.fn(async () => [{ ok: 1 }]),
    $transaction: jest.fn(async (arg: unknown) => (typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(proxy) : Promise.all(arg as Promise<unknown>[]))),
  }
  const proxy: PrismaMock = new Proxy(base, {
    get(target, key) {
      if (typeof key !== 'string') return undefined
      if (key in target) return target[key]
      if (NOT_MODELS.has(key) || key.startsWith('$') || key.startsWith('_')) return undefined
      models[key] ??= new Proxy({} as Record<string, Fn>, {
        get(m, method) {
          if (typeof method !== 'string' || method === 'then') return undefined
          m[method] ??= jest.fn(async () => null)
          return m[method]
        },
      })
      return models[key]
    },
  }) as PrismaMock
  return proxy
}

/** The real AppModule (all guards, pipes and routes) with Prisma swapped for a mock. */
export async function createTestApp(prisma: PrismaMock): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PrismaService).useValue(prisma).compile()
  const app = moduleRef.createNestApplication({ logger: false })
  app.setGlobalPrefix('api')
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  await app.init()
  return app
}

export function tokenFor(app: INestApplication, user: Partial<AuthUser> = {}) {
  const payload: AuthUser = { sub: 'u-member', role: 'MEMBER', branchId: 'b-hbl', memberId: 'm-rahul', ...user } as AuthUser
  return app.get(JwtService).sign(payload)
}

/** The seeded 134-item food database in the shape Prisma returns. */
export function seedFoods() {
  const raw = JSON.parse(readFileSync(join(__dirname, '..', 'prisma', 'data', 'foods.json'), 'utf8')) as { id: string; name: string; serving: string; kcal: number; p: number; c: number; f: number; diet: string; cat: string }[]
  return raw.map((f) => ({ id: f.id, name: f.name, nameHi: null, nameKn: null, serving: f.serving, kcal: f.kcal, protein: f.p, carbs: f.c, fat: f.f, diet: f.diet.toUpperCase(), category: f.cat }))
}

/** Answers like an OpenAI-compatible chat completion. */
export function chatReply(text: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(status === 200 ? JSON.stringify({ choices: [{ message: { content: text } }] }) : text, { status, headers })
}

/** Smallest valid JPEG header + padding (enough for the server's type sniffing). */
export const TINY_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]), Buffer.alloc(64, 0), Buffer.from([0xff, 0xd9])])
