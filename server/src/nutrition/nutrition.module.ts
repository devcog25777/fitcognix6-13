import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator'
import type { Diet, MealSlot, Prisma } from '@prisma/client'
import { memoryStorage } from 'multer'
import { PrismaService } from '../common/prisma.service'
import { CurrentUser, Public, requireMember, type AuthUser } from '../common/auth.decorators'
import { DAY, dateOnly, istToday, isoDay } from '../common/util'
import { assertCanAccessMember } from '../members/access'
import { AiModule } from '../ai/ai.module'
import { AiService } from '../ai/ai.service'
import { guardOutput, type Lang } from '../ai/safety'
import { buildWeekPlan, groceryList, type FoodLite } from './mealplan'
import { buildPhotoPrompt, IMAGE_MIME, MAX_IMAGE_BYTES, NO_FOOD, normaliseItems, parsePhotoReply, PHOTO_DISCLAIMER, sniffImage, sumItems } from './food-photo'

const SLOTS = ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER'] as const

export class MealDto {
  @IsDateString() date: string
  @IsIn(SLOTS) slot: MealSlot
  /** Food database id. Leave out for a custom item and send name + kcal/protein/carbs/fat (per 1 qty) instead. */
  @IsOptional() @IsString() foodId?: string
  @IsNumber() @Min(0.25) @Max(20) qty: number
  @ValidateIf((o: MealDto) => !o.foodId) @IsString() @Length(1, 80) name?: string
  @ValidateIf((o: MealDto) => !o.foodId) @IsNumber() @Min(0) @Max(2500) kcal?: number
  @ValidateIf((o: MealDto) => !o.foodId) @IsNumber() @Min(0) @Max(300) protein?: number
  @ValidateIf((o: MealDto) => !o.foodId) @IsNumber() @Min(0) @Max(400) carbs?: number
  @ValidateIf((o: MealDto) => !o.foodId) @IsNumber() @Min(0) @Max(200) fat?: number
  @IsOptional() @IsIn(['manual', 'plan', 'photo']) source?: 'manual' | 'plan' | 'photo'
  @IsOptional() @IsNumber() @Min(0) @Max(1) confidence?: number
  @IsOptional() @IsString() @Length(1, 64) clientRef?: string
}
export class FoodPhotoDto {
  /** Alternative to the multipart `image` file: a data URL or bare base64 JPEG/PNG/WebP. */
  @IsOptional() @IsString() imageBase64?: string
  @IsOptional() @IsIn(['en', 'hi', 'kn']) lang?: Lang
  /** Optional hint from the member, e.g. "two chapatis and dal". */
  @IsOptional() @IsString() @Length(0, 200) note?: string
}

/** Nutrition of one meal row: the food database values, or the custom values stored on the row. */
export function rowMacros(x: { foodId: string | null; qty: number; kcal?: number | null; protein?: number | null; carbs?: number | null; fat?: number | null }, food: Record<string, FoodLite>) {
  const f = x.foodId ? food[x.foodId] : undefined
  if (f) return { kcal: f.kcal * x.qty, protein: f.protein * x.qty, carbs: f.carbs * x.qty, fat: f.fat * x.qty }
  if (x.kcal == null) return null
  return { kcal: x.kcal * x.qty, protein: (x.protein ?? 0) * x.qty, carbs: (x.carbs ?? 0) * x.qty, fat: (x.fat ?? 0) * x.qty }
}
export class MealQtyDto {
  @IsNumber() @Min(0.25) @Max(20) qty: number
}
export class WaterDto {
  @IsDateString() date: string
  @IsInt() @Min(0) @Max(30) glasses: number
}

const dietIn = (diet?: string): Diet[] | undefined =>
  diet === 'VEGAN' ? ['VEGAN'] : diet === 'VEG' ? ['VEGAN', 'VEG'] : diet === 'EGG' ? ['VEGAN', 'VEG', 'EGG'] : undefined

@Injectable()
export class NutritionService {
  private foodCache?: { at: number; map: Record<string, FoodLite> }
  constructor(private readonly prisma: PrismaService) {}

  async foods() {
    if (this.foodCache && Date.now() - this.foodCache.at < 10 * 60_000) return this.foodCache.map
    const rows = await this.prisma.food.findMany()
    this.foodCache = { at: Date.now(), map: Object.fromEntries(rows.map((f) => [f.id, f])) }
    return this.foodCache.map
  }

  async day(memberId: string, date: string) {
    const d = dateOnly(date)
    const [meals, water, m, food] = await Promise.all([
      this.prisma.mealLog.findMany({ where: { memberId, date: d }, orderBy: { id: 'asc' } }),
      this.prisma.waterLog.findUnique({ where: { memberId_date: { memberId, date: d } } }),
      this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId }, select: { targetKcal: true, targetProtein: true, waterGoal: true } }),
      this.foods(),
    ])
    const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    const rows = meals.map((x) => {
      const m = rowMacros(x, food)
      if (m) {
        totals.kcal += m.kcal
        totals.protein += m.protein
        totals.carbs += m.carbs
        totals.fat += m.fat
      }
      return { ...x, food: (x.foodId && food[x.foodId]) || null }
    })
    const r = (n: number) => Math.round(n * 10) / 10
    return { date: isoDay(d), meals: rows, totals: { kcal: Math.round(totals.kcal), protein: r(totals.protein), carbs: r(totals.carbs), fat: r(totals.fat) }, water: water?.glasses ?? 0, targets: m }
  }

  async history(memberId: string, days: number) {
    const since = dateOnly(isoDay(new Date(Date.now() - (days - 1) * DAY)))
    const [meals, water, food] = await Promise.all([
      this.prisma.mealLog.findMany({ where: { memberId, date: { gte: since } } }),
      this.prisma.waterLog.findMany({ where: { memberId, date: { gte: since } } }),
      this.foods(),
    ])
    const out: Record<string, { date: string; kcal: number; protein: number; water: number }> = {}
    for (let i = 0; i < days; i++) {
      const k = isoDay(new Date(since.getTime() + i * DAY))
      out[k] = { date: k, kcal: 0, protein: 0, water: 0 }
    }
    for (const m of meals) {
      const k = isoDay(m.date)
      const x = rowMacros(m, food)
      if (out[k] && x) {
        out[k].kcal += Math.round(x.kcal)
        out[k].protein += Math.round(x.protein)
      }
    }
    for (const w of water) if (out[isoDay(w.date)]) out[isoDay(w.date)].water = w.glasses
    return Object.values(out)
  }

  async weekPlan(memberId: string) {
    const m = await this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId } })
    const food = await this.foods()
    const plan = buildWeekPlan(food, m.diet, m.targetKcal ?? 2000, m.targetProtein ?? 100)
    return { diet: m.diet, targetKcal: m.targetKcal, targetProtein: m.targetProtein, days: plan, grocery: groceryList(food, plan) }
  }
}

@ApiTags('nutrition')
@Controller()
export class NutritionController {
  constructor(private readonly prisma: PrismaService, private readonly svc: NutritionService, private readonly ai: AiService) {}

  /**
   * Food photo → identified dishes with estimated portion, kcal, protein, carbs and fat.
   * Multipart field `image` (JPEG/PNG/WebP, max 5 MB) or JSON `imageBase64`. Runs through the vision
   * provider chain (AI_VISION_ORDER / admin `ai.visionOrder`). Nothing is logged and the photo is not
   * stored: the member reviews the items and logs them with POST /meals (source "photo").
   */
  @ApiBearerAuth() @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ schema: { type: 'object', properties: { image: { type: 'string', format: 'binary' }, imageBase64: { type: 'string' }, lang: { type: 'string', enum: ['en', 'hi', 'kn'] }, note: { type: 'string' } } } })
  @Throttle({ default: { limit: Number(process.env.FOOD_PHOTO_RATE_PER_MIN ?? 6), ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('image', { storage: memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  @Post('nutrition/photo')
  async photo(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File | undefined, @Body() dto: FoodPhotoDto) {
    let buf: Buffer | undefined = file?.buffer
    if (!buf && dto.imageBase64) {
      buf = Buffer.from(dto.imageBase64.replace(/^data:[^;]+;base64,/, ''), 'base64')
      if (buf.length > MAX_IMAGE_BYTES) throw new BadRequestException('Photo is larger than 5 MB')
    }
    if (!buf?.length) throw new BadRequestException('Attach a photo as the "image" field or send imageBase64')
    const mime = sniffImage(buf)
    if (!mime || !IMAGE_MIME.includes(mime)) throw new BadRequestException('Use a JPEG, PNG or WebP photo')
    const lang: Lang = dto.lang ?? 'en'
    const foods = Object.values(await this.svc.foods())
    const r = await this.ai.complete('vision', [
      { role: 'user', content: [
        { type: 'text', text: buildPhotoPrompt(foods, dto.note) },
        { type: 'image_url', image_url: { url: `data:${mime};base64,${buf.toString('base64')}` } },
      ] },
    ], { maxTokens: 1500, temperature: 0.2, userId: u.sub, branchId: u.branchId, lang })
    let raw
    try {
      raw = parsePhotoReply(r.text)
    } catch {
      throw new BadRequestException({ message: 'The photo could not be read. Try again or add items by hand.', provider: r.provider, attempts: r.attempts })
    }
    const items = normaliseItems(raw, foods, lang)
    return {
      items, totals: sumItems(items), estimate: true, disclaimer: PHOTO_DISCLAIMER[lang], message: items.length ? null : NO_FOOD[lang],
      provider: r.provider, providerName: r.providerName, model: r.model, attempts: r.attempts,
      // The member's note is screened like any coach message; the photo itself is never stored.
      flags: r.flags, safetyNote: r.safetyNote, redacted: r.redacted || guardOutput(dto.note ?? '').redacted, stored: false,
    }
  }

  /** Indian food database (134 items). diet=VEG returns vegan+veg, EGG adds egg, NONVEG returns everything. */
  @Public() @Get('foods')
  foods(@Query('diet') diet?: string, @Query('q') q?: string, @Query('category') category?: string) {
    const d = dietIn(diet)
    return this.prisma.food.findMany({
      where: {
        ...(d ? { diet: { in: d } } : {}),
        ...(category ? { category } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { nameHi: { contains: q } }, { nameKn: { contains: q } }] } : {}),
      },
      orderBy: { name: 'asc' },
    })
  }

  @Public() @Get('foods/:id')
  async food(@Param('id') id: string) {
    const f = await this.prisma.food.findUnique({ where: { id } })
    if (!f) throw new NotFoundException()
    return f
  }

  /** Raw meal rows for a day (YYYY-MM-DD, IST). */
  @ApiBearerAuth() @Get('meals')
  meals(@CurrentUser() u: AuthUser, @Query('date') date = istToday()) {
    return this.prisma.mealLog.findMany({ where: { memberId: requireMember(u), date: dateOnly(date) } })
  }

  @ApiBearerAuth() @Post('meals')
  async add(@CurrentUser() u: AuthUser, @Body() dto: MealDto) {
    const memberId = requireMember(u)
    if (dto.foodId && !(await this.svc.foods())[dto.foodId]) throw new NotFoundException('Unknown food')
    if (dto.clientRef) {
      const dup = await this.prisma.mealLog.findUnique({ where: { memberId_clientRef: { memberId, clientRef: dto.clientRef } } })
      if (dup) return dup
    }
    const custom = dto.foodId ? {} : { name: dto.name, kcal: dto.kcal, protein: dto.protein, carbs: dto.carbs, fat: dto.fat }
    return this.prisma.mealLog.create({
      data: { date: dateOnly(dto.date), slot: dto.slot, foodId: dto.foodId ?? null, qty: dto.qty, source: dto.source ?? 'manual', confidence: dto.confidence, clientRef: dto.clientRef, memberId, ...custom },
    })
  }

  @ApiBearerAuth() @Patch('meals/:id')
  qty(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: MealQtyDto) {
    return this.prisma.mealLog.updateMany({ where: { id, memberId: requireMember(u) }, data: { qty: dto.qty } })
  }

  /** Accepts the server id or the clientRef used when it was logged. */
  @ApiBearerAuth() @Delete('meals/:id')
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.prisma.mealLog.deleteMany({ where: { memberId: requireMember(u), OR: [{ id }, { clientRef: id }] } })
  }

  @ApiBearerAuth() @Put('water')
  water(@CurrentUser() u: AuthUser, @Body() dto: WaterDto) {
    const key = { memberId: requireMember(u), date: dateOnly(dto.date) }
    return this.prisma.waterLog.upsert({ where: { memberId_date: key }, create: { ...key, glasses: dto.glasses }, update: { glasses: dto.glasses } })
  }

  /** Day summary: meals with food values, totals, water and targets. Staff may pass memberId. */
  @ApiBearerAuth() @Get('nutrition/day')
  async day(@CurrentUser() u: AuthUser, @Query('date') date = istToday(), @Query('memberId') memberId?: string) {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    return this.svc.day(id, date)
  }

  @ApiBearerAuth() @Get('nutrition/history')
  async history(@CurrentUser() u: AuthUser, @Query('days') days = '7', @Query('memberId') memberId?: string) {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    return this.svc.history(id, Math.min(90, Math.max(1, Number(days) || 7)))
  }

  /** 7-day plan built from the food database for your diet and targets, with a grocery list. */
  @ApiBearerAuth() @Get('nutrition/week-plan')
  weekPlan(@CurrentUser() u: AuthUser) {
    return this.svc.weekPlan(requireMember(u))
  }

  /** Meal plans assigned by your trainer (or approved AI plans). */
  @ApiBearerAuth() @Get('meal-plans')
  async plans(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    return this.prisma.mealPlan.findMany({ where: { memberId: id, active: true } as Prisma.MealPlanWhereInput, orderBy: { createdAt: 'desc' } })
  }
}

@Module({ imports: [AiModule], controllers: [NutritionController], providers: [NutritionService], exports: [NutritionService] })
export class NutritionModule {}
