import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { readFileSync } from 'fs'
import { join } from 'path'
import { MIN_KCAL, screenTemplate, TemplateDto } from '../../src/library/library.module'

const ok = { kind: 'diet', title: 'South Indian veg', goals: ['FAT_LOSS'], level: 'beginner', diet: 'VEG', kcal: 1800, content: 'Breakfast — 3 idli + sambar + chutney. Lunch — 2 jolada rotti, dal, palya.' }
const errors = (o: object) => validateSync(plainToInstance(TemplateDto, o)).map((e) => e.property)

describe('plan library', () => {
  it('accepts a well-formed template', () => {
    expect(errors(ok)).toEqual([])
  })

  it(`refuses diet templates under ${MIN_KCAL} kcal`, () => {
    expect(errors({ ...ok, kcal: 1000 })).toContain('kcal')
  })

  it('needs at least one valid goal and a real plan body', () => {
    expect(errors({ ...ok, goals: [] })).toContain('goals')
    expect(errors({ ...ok, goals: ['SIX_PACK'] })).toContain('goals')
    expect(errors({ ...ok, content: 'short' })).toContain('content')
  })

  it('blocks medicine names and doses in library content', () => {
    expect(() => screenTemplate('Take metformin 500 mg with lunch')).toThrow(/medicines/)
    expect(() => screenTemplate(ok.content)).not.toThrow()
  })

  it('ships a seeded library with safe, complete templates', () => {
    const lib = JSON.parse(readFileSync(join(__dirname, '../../prisma/data/library.json'), 'utf8')) as { id: string; kind: string; content: string; kcal?: number; goals: string[] }[]
    expect(lib.length).toBeGreaterThanOrEqual(8)
    expect(new Set(lib.map((t) => t.id)).size).toBe(lib.length)
    for (const t of lib) {
      expect(() => screenTemplate(t.content)).not.toThrow()
      expect(t.goals.length).toBeGreaterThan(0)
      if (t.kind === 'diet') expect(t.kcal).toBeGreaterThanOrEqual(MIN_KCAL)
    }
  })
})
