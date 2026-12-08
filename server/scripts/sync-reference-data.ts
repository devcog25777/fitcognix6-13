/**
 * Copies the reference content the web prototype ships with (foods, exercises, programmes,
 * plans, trainers, class timetable) into prisma/data/*.json so the seed does not depend on web/.
 * Run from server/: `npm run sync:data` (needs ../web with its node_modules, for esbuild).
 */
import { writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { FOODS } from '../../web/src/data/foods'
import { EXERCISES } from '../../web/src/data/exercises'
import { PROGRAMMES } from '../../web/src/data/programmes'
import { PLANS, TRAINERS, BRANCHES, createSeed } from '../../web/src/data/seed'
import { LIBRARY } from '../../web/src/data/library'

const out = join(process.cwd(), 'prisma', 'data')
mkdirSync(out, { recursive: true })
const w = (name: string, data: unknown) => writeFileSync(join(out, name), JSON.stringify(data, null, 1) + '\n')

w('foods.json', FOODS)
w('exercises.json', EXERCISES)
w('programmes.json', PROGRAMMES)
w('plans.json', PLANS)
w('trainers.json', TRAINERS)
w('branches.json', BRANCHES)
const seed = createSeed()
w('timetable.json', seed.classes.map(({ booked, waitlist, ...c }) => c))
w('library.json', LIBRARY.map(({ uses, active, source, createdAt, ...t }) => ({ ...t, uses })))
w('challenges.json', seed.challenges.map(({ joinedOn, doneDays, lastCheck, ...c }) => c))
console.log(`foods ${FOODS.length}, exercises ${EXERCISES.length}, programmes ${PROGRAMMES.length}, plans ${PLANS.length}, classes ${seed.classes.length}`)
