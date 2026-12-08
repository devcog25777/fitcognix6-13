import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { checkSession, FormSessionDto, FORM_EXERCISES, FORM_FAULTS } from '../../src/formcheck/formcheck.module'
import { FORM_EXERCISES as WEB_IDS, FAULT_CUES } from '../../../web/src/lib/formEngine'

const dto = (o: object) => plainToInstance(FormSessionDto, o)

describe('form-check sessions', () => {
  it('accepts a normal summary', () => {
    const d = dto({ exercise: 'squat', reps: 10, goodReps: 8, avgTempoS: 2.1, topFault: 'depth' })
    expect(validateSync(d)).toHaveLength(0)
    expect(checkSession(d)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('rejects unknown exercises and faults', () => {
    const props = validateSync(dto({ exercise: 'snatch', reps: 1, goodReps: 1, topFault: 'bad back' })).map((e) => e.property)
    expect(props).toEqual(expect.arrayContaining(['exercise', 'topFault']))
  })
  it('rejects impossible or empty sessions', () => {
    expect(() => checkSession(dto({ exercise: 'curl', reps: 3, goodReps: 5 }))).toThrow()
    expect(() => checkSession(dto({ exercise: 'curl', reps: 0, goodReps: 0 }))).toThrow()
    expect(() => checkSession(dto({ exercise: 'plank', reps: 0, goodReps: 0, holdS: 0 }))).toThrow()
    expect(checkSession(dto({ exercise: 'plank', reps: 0, goodReps: 0, holdS: 45 }))).toBeTruthy()
  })
  it('uses the same exercise ids and fault ids as the web engine', () => {
    expect([...FORM_EXERCISES].sort()).toEqual(WEB_IDS.map((e) => e.id).sort())
    expect([...FORM_FAULTS].sort()).toEqual(Object.keys(FAULT_CUES).sort())
  })
})
