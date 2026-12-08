import { detectLang, detectRedFlags, guardOutput, NOTES, PLAN_DISCLAIMER, SAFETY_SYSTEM, safetyNote } from '../../src/ai/safety'

describe('AI safety layer', () => {
  it('system prompt forbids diagnosis, medicines and crash diets', () => {
    expect(SAFETY_SYSTEM).toMatch(/never diagnose/i)
    expect(SAFETY_SYSTEM).toMatch(/never name or dose medicines/i)
    expect(SAFETY_SYSTEM).toMatch(/1,200 kcal/)
    expect(SAFETY_SYSTEM).toMatch(/pending trainer review/i)
  })

  it.each([
    ['I get chest pain when I run', 'chest_pain'],
    ['felt dizzy and almost fainted after squats', 'fainting'],
    ['I am pregnant, can I do planks?', 'pregnancy'],
    ['I take metformin, what should I eat', 'diabetes_meds'],
    ['I hurt my knee, maybe a ligament injury', 'injury'],
    ["I'm 15 years old", 'minor'],
    ['I make myself vomit after dinner', 'eating_disorder'],
    ['सीने में दर्द हो रहा है', 'chest_pain'],
    ['मुझे चक्कर आता है', 'fainting'],
    ['ಎದೆ ನೋವು ಇದೆ', 'chest_pain'],
    ['ನನಗೆ ಮಧುಮೇಹ ಇದೆ', 'diabetes_meds'],
  ])('flags "%s" as %s', (text, flag) => {
    expect(detectRedFlags(text)).toContain(flag)
  })

  it('does not flag an ordinary training question', () => {
    expect(detectRedFlags('How many sets of bench press should I do?')).toEqual([])
    expect(safetyNote([], 'en')).toBeNull()
  })

  it('answers in the script the member wrote in, with 108 for urgent flags', () => {
    expect(detectLang('ಎದೆ ನೋವು')).toBe('kn')
    expect(detectLang('सीने में दर्द')).toBe('hi')
    expect(detectLang('chest pain')).toBe('en')
    const kn = safetyNote(['chest_pain'], 'kn')!
    expect(kn).toContain(NOTES.kn.urgent)
    expect(kn).toContain('108')
    expect(safetyNote(['eating_disorder'], 'hi')).toContain('14416')
    expect(safetyNote(['minor'], 'en')).toBe(NOTES.en.minor)
  })

  it('output guard strips doses, drug names and diagnoses', () => {
    const r = guardOutput('Warm up well.\nTake 500 mg metformin before training.\nYou probably have a hernia.\nStretch after.')
    expect(r.redacted).toBe(true)
    expect(r.text).not.toMatch(/metformin|500 mg|hernia/i)
    expect(r.text).toContain('Warm up well.')
    expect(r.text).toMatch(/ask your doctor/i)
    expect(guardOutput('3 sets of 10 squats').redacted).toBe(false)
  })

  it('every AI plan carries the trainer-review pending flag', () => {
    expect(PLAN_DISCLAIMER).toMatch(/Reviewed by trainer: pending/)
  })
})
