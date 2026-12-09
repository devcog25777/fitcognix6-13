import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { IS_PUBLIC, type AuthUser } from './auth.decorators'
import { RedisService } from './redis.service'

/** Redis key that marks every token of a user as revoked (account deleted or deactivated). */
export const revokedKey = (userId: string) => `auth:revoked:${userId}`
/** How long a revocation must outlive the longest token (JWT_TTL, default 30 days). */
export function tokenTtlSeconds(ttl = process.env.JWT_TTL ?? '30d'): number {
  const m = /^(\d+)\s*([smhd]?)$/.exec(ttl.trim())
  if (!m) return 30 * 86400
  return Number(m[1]) * ({ '': 1, s: 1, m: 60, h: 3600, d: 86400 } as Record<string, number>)[m[2]]
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector, private readonly redis: RedisService) {}

  async canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])
    if (isPublic) return true
    const req = ctx.switchToHttp().getRequest()
    const [kind, token] = String(req.headers.authorization ?? '').split(' ')
    if (kind !== 'Bearer' || !token) throw new UnauthorizedException()
    let user: AuthUser
    try {
      user = await this.jwt.verifyAsync<AuthUser>(token)
    } catch {
      throw new UnauthorizedException()
    }
    // A deleted account's tokens stop working at once, not when they expire.
    if (await this.redis.get(revokedKey(user.sub))) throw new UnauthorizedException('This account has been deleted')
    req.user = user
    return true
  }
}
