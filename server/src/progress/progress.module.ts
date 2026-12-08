import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseFilePipeBuilder, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger'
import { IsDateString, IsNumber, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator'
import { PrismaService } from '../common/prisma.service'
import { StorageService } from '../common/storage.service'
import { AuditService } from '../common/audit.service'
import { CurrentUser, requireMember, type AuthUser } from '../common/auth.decorators'
import { bmi, bmiBand, dateOnly, istToday, navyBodyFat } from '../common/util'
import { assertCanAccessMember } from '../members/access'

export { navyBodyFat }

export class MetricDto {
  @IsDateString() date: string
  @IsNumber() @Min(25) @Max(300) weightKg: number
  @IsOptional() @IsNumber() @Min(40) @Max(200) waistCm?: number
  @IsOptional() @IsNumber() @Min(20) @Max(70) neckCm?: number
  @IsOptional() @IsNumber() @Min(50) @Max(200) hipCm?: number
  @IsOptional() @IsNumber() @Min(50) @Max(200) chestCm?: number
  @IsOptional() @IsNumber() @Min(15) @Max(70) armCm?: number
  @IsOptional() @IsNumber() @Min(30) @Max(100) thighCm?: number
  /** Phase 6: from a body-composition scan, only when measured */
  @IsOptional() @IsNumber() @Min(10) @Max(90) muscleKg?: number
  @IsOptional() @IsNumber() @Min(1) @Max(59) visceralFat?: number
}

export class PhotoMetaDto {
  @IsOptional() @IsDateString() takenOn?: string
  @IsOptional() @IsString() @Length(1, 40) label?: string
}

export class PhotoBase64Dto extends PhotoMetaDto {
  /** data:image/jpeg;base64,... (max ~5 MB) */
  @IsString() @Matches(/^data:image\/(jpeg|png|webp);base64,/) dataUrl: string
}

const MAX_BYTES = Number(process.env.PHOTO_MAX_BYTES ?? 5 * 1024 * 1024)
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly audit: AuditService) {}

  async addMetric(memberId: string, dto: MetricDto) {
    const m = await this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId } })
    const bf = dto.waistCm && dto.neckCm ? navyBodyFat(m.gender, m.heightCm, dto.waistCm, dto.neckCm, dto.hipCm) : null
    if (dto.muscleKg != null && dto.muscleKg >= dto.weightKg) throw new BadRequestException('Muscle mass must be below body weight')
    const date = dateOnly(dto.date)
    const data = { ...dto, date, bmi: bmi(dto.weightKg, m.heightCm), bodyFatPct: bf && bf > 2 && bf < 70 ? Math.round(bf * 10) / 10 : null }
    return this.prisma.bodyMetric.upsert({ where: { memberId_date: { memberId, date } }, create: { ...data, memberId }, update: data })
  }

  async summary(memberId: string) {
    const [m, rows] = await Promise.all([
      this.prisma.memberProfile.findUniqueOrThrow({ where: { id: memberId } }),
      this.prisma.bodyMetric.findMany({ where: { memberId }, orderBy: { date: 'asc' } }),
    ])
    const first = rows[0]
    const last = rows[rows.length - 1]
    if (!last) return { entries: 0 }
    const b = bmi(last.weightKg, m.heightCm)
    const lastBf = [...rows].reverse().find((r) => r.bodyFatPct != null)?.bodyFatPct ?? null
    // Phase 6: body-composition scans are optional — report them only when measured
    const scans = rows.filter((r) => r.muscleKg != null || r.visceralFat != null)
    const lastScan = scans[scans.length - 1]
    return {
      entries: rows.length, startWeightKg: first.weightKg, currentWeightKg: last.weightKg, changeKg: Math.round((last.weightKg - first.weightKg) * 10) / 10,
      bmi: b, bmiBand: bmiBand(b), bodyFatPct: lastBf, leanMassKg: lastBf != null ? Math.round(last.weightKg * (1 - lastBf / 100) * 10) / 10 : null, since: first.date,
      scans: scans.length, muscleKg: lastScan?.muscleKg ?? null, visceralFat: lastScan?.visceralFat ?? null, scannedOn: lastScan?.date ?? null,
      muscleChangeKg: scans.length > 1 && scans[0].muscleKg != null && lastScan?.muscleKg != null ? Math.round((lastScan.muscleKg - scans[0].muscleKg) * 10) / 10 : null,
    }
  }

  async savePhoto(u: AuthUser, buf: Buffer, mime: string, meta: PhotoMetaDto) {
    const memberId = requireMember(u)
    if (!EXT[mime]) throw new BadRequestException('Use a JPEG, PNG or WebP image')
    if (buf.length > MAX_BYTES) throw new BadRequestException(`Image is larger than ${Math.round(MAX_BYTES / 1048576)} MB`)
    const consent = await this.prisma.consentRecord.findFirst({ where: { userId: u.sub, kind: 'PHOTOS' }, orderBy: { createdAt: 'desc' } })
    if (consent && !consent.granted) throw new ForbiddenException('You turned off progress photos in your consents')
    const key = this.storage.newKey(`progress/${memberId}`, EXT[mime])
    await this.storage.put(key, buf, mime)
    const row = await this.prisma.progressPhoto.create({
      data: { memberId, takenOn: dateOnly(meta.takenOn ?? istToday()), label: meta.label ?? 'Progress', storageKey: key, mime, bytes: buf.length },
    })
    await this.audit.record(u, 'photo.upload', 'ProgressPhoto', row.id, { bytes: buf.length })
    return this.withUrl(row)
  }

  withUrl<T extends { storageKey: string }>(p: T) {
    const { storageKey, ...rest } = p
    return { ...rest, url: this.storage.signedUrl(storageKey), urlExpiresIn: this.storage.ttl }
  }
}

@ApiTags('progress')
@ApiBearerAuth()
@Controller('progress')
export class ProgressController {
  constructor(private readonly prisma: PrismaService, private readonly svc: ProgressService, private readonly storage: StorageService, private readonly audit: AuditService) {}

  @Get()
  async list(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    return this.prisma.bodyMetric.findMany({ where: { memberId: id }, orderBy: { date: 'asc' } })
  }

  /** Weight + girths; computes BMI and US Navy body fat on save. One row per day (upsert). */
  @Post()
  add(@CurrentUser() u: AuthUser, @Body() dto: MetricDto) {
    return this.svc.addMetric(requireMember(u), dto)
  }

  @Get('summary')
  async summary(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    return this.svc.summary(id)
  }

  /** Private progress photos with short-lived signed URLs. Visible to the member and their trainer. */
  @Get('photos')
  async photos(@CurrentUser() u: AuthUser, @Query('memberId') memberId?: string) {
    const id = memberId ? (await assertCanAccessMember(this.prisma, u, memberId)).id : requireMember(u)
    if (memberId && u.role !== 'MEMBER') await this.audit.record(u, 'photo.view', 'MemberProfile', id)
    const rows = await this.prisma.progressPhoto.findMany({ where: { memberId: id }, orderBy: { takenOn: 'desc' } })
    return rows.map((r) => this.svc.withUrl(r))
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' }, takenOn: { type: 'string', format: 'date' }, label: { type: 'string' } }, required: ['file'] } })
  @Post('photos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  upload(
    @CurrentUser() u: AuthUser,
    @UploadedFile(new ParseFilePipeBuilder().build({ fileIsRequired: true })) file: Express.Multer.File,
    @Body() meta: PhotoMetaDto,
  ) {
    return this.svc.savePhoto(u, file.buffer, file.mimetype, meta)
  }

  /** Same as multipart upload, for clients that hold a data URL (the web app). */
  @Post('photos/base64')
  uploadBase64(@CurrentUser() u: AuthUser, @Body() dto: PhotoBase64Dto) {
    const [head, data] = dto.dataUrl.split(',', 2)
    const mime = head.slice(5, head.indexOf(';'))
    return this.svc.savePhoto(u, Buffer.from(data, 'base64'), mime, dto)
  }

  @Delete('photos/:id')
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const p = await this.prisma.progressPhoto.findUnique({ where: { id } })
    if (!p || p.memberId !== requireMember(u)) throw new NotFoundException()
    await this.storage.remove(p.storageKey)
    await this.prisma.progressPhoto.delete({ where: { id } })
    await this.audit.record(u, 'photo.delete', 'ProgressPhoto', id)
    return { deleted: true }
  }
}

@Module({ controllers: [ProgressController], providers: [ProgressService] })
export class ProgressModule {}
