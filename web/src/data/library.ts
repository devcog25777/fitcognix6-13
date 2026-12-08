import type { Diet } from './foods'
import type { Goal, Level } from './programmes'

/** A reusable plan a FitCognix trainer wrote or approved. Assigning one gives the member an approved plan. */
export interface PlanTemplate {
  id: string
  kind: 'workout' | 'diet'
  title: string
  summary: string
  goals: Goal[]
  level: Level
  diet?: Diet
  kcal?: number
  daysPerWeek?: number
  content: string
  tags: string[]
  authorId: string
  source: 'trainer' | 'ai-approved'
  createdAt: string
  uses: number
  active: boolean
}

type Seed = Omit<PlanTemplate, 'createdAt' | 'uses' | 'active' | 'source'> & { uses?: number; source?: PlanTemplate['source'] }

const T: Seed[] = [
  {
    id: 'lib-w-home-fullbody', kind: 'workout', title: 'Home full-body · 3 days', level: 'beginner', goals: ['general', 'fat_loss'], daysPerWeek: 3, authorId: 't-santosh', uses: 41,
    summary: 'No equipment, 35 minutes. For members who travel or are just starting.', tags: ['home', 'no equipment', '35 min'],
    content: `Day 1 — Full body A
Bodyweight squat — 3×12–15 — 60s
Incline push-up (hands on a chair) — 3×8–12 — 60s
Glute bridge — 3×15 — 45s
Backpack row — 3×10–12 — 60s
Plank — 3×30 s — 30s

Day 2 — Full body B
Reverse lunge — 3×10/leg — 60s
Pike push-up — 3×6–10 — 60s
Single-leg hip hinge (reach) — 3×10/leg — 45s
Superman hold — 3×20 s — 30s
Brisk walk or skipping — 10 min easy

Day 3 — Full body A (add 1–2 reps a set over Day 1)

Progression
1. When every set reaches the top of the range, slow the lowering to 3 seconds or add a backpack load.
2. Keep 1–2 reps in reserve; no set should end in a grind.
3. Walk 8,000+ steps on the other days.`,
  },
  {
    id: 'lib-w-shred-4', kind: 'workout', title: 'Fat-loss upper/lower · 4 days', level: 'intermediate', goals: ['fat_loss', 'transformation'], daysPerWeek: 4, authorId: 't-kiran', uses: 63,
    summary: 'Keep strength while dieting: heavy compounds, short circuits, 10k steps.', tags: ['gym', '60 min', 'strength + conditioning'],
    content: `Day 1 — Upper A
Barbell bench press — 4×6–8 — 120s
Chest-supported row — 4×8–10 — 90s
Seated dumbbell press — 3×8–10 — 90s
Lat pulldown — 3×10–12 — 75s
Finisher: 8 min EMOM — 10 kettlebell swings + 6 push-ups

Day 2 — Lower A
Back squat — 4×6–8 — 150s
Romanian deadlift — 3×8–10 — 120s
Walking lunge — 3×10/leg — 90s
Standing calf raise — 3×12–15 — 60s
Finisher: 10 min incline walk

Day 3 — Upper B
Incline dumbbell press — 4×8–10 — 90s
One-arm dumbbell row — 4×10/arm — 75s
Cable face pull — 3×12–15 — 60s
Push-up — 2×max — 60s

Day 4 — Lower B
Trap-bar or conventional deadlift — 3×5 — 180s
Bulgarian split squat — 3×8/leg — 90s
Hip thrust — 3×10–12 — 90s
Hanging knee raise — 3×12 — 60s

Progression
1. Add 2.5–5 kg when every set hits the top of the range (the logger suggests it).
2. Deload every 6th week: same weights, one third fewer sets.
3. 8–10k steps daily; protein 1.8–2 g/kg.`,
  },
  {
    id: 'lib-w-ppl-6', kind: 'workout', title: 'Push / pull / legs · 6 days', level: 'advanced', goals: ['bodybuilding', 'strength'], daysPerWeek: 6, authorId: 't-kiran', uses: 22,
    summary: 'High-volume hypertrophy block for members with 2+ years of training.', tags: ['gym', '75 min', 'hypertrophy'],
    content: `Push — Bench press 4×6–8 · Incline DB press 3×8–10 · Seated DB press 3×8–10 · Cable lateral raise 4×12–15 · Rope pushdown 3×10–12
Pull — Weighted pull-up 4×6–8 · Barbell row 3×8–10 · Lat pulldown 3×10–12 · Face pull 3×15 · Incline DB curl 3×10–12
Legs — Back squat 4×6–8 · Romanian deadlift 3×8–10 · Leg press 3×10–12 · Leg curl 3×12 · Calf raise 4×12–15
Repeat the cycle (days 4–6) with 1–2 reps more than days 1–3.

Progression
1. Double progression on every lift; deload week 5.
2. 10–20 hard sets per muscle per week — check Insights → Weekly sets by muscle.
3. Sleep 7.5+ hours; readiness below 50 = take the day lighter.`,
  },
  {
    id: 'lib-w-women-strength', kind: 'workout', title: 'Strength foundations for women · 3 days', level: 'beginner', goals: ['transformation', 'general', 'strength'], daysPerWeek: 3, authorId: 't-pooja', uses: 37,
    summary: 'Machines and dumbbells, technique first. Builds confidence on the gym floor.', tags: ['gym', '50 min', 'technique'],
    content: `Day 1 — Goblet squat 3×10 · Dumbbell bench press 3×10 · Seated cable row 3×12 · Hip thrust 3×12 · Dead bug 3×8/side
Day 2 — Leg press 3×12 · Lat pulldown 3×10 · Dumbbell shoulder press 3×10 · Step-up 3×10/leg · Side plank 3×20 s/side
Day 3 — Romanian deadlift (dumbbells) 3×10 · Incline push-up 3×8–12 · One-arm row 3×10/arm · Walking lunge 2×10/leg · Farmer's carry 3×30 m

Progression
1. Week 1–2: learn the movements with your trainer, light weights.
2. Add weight when 3×top reps feels like 7/10 effort.
3. Pair with one Yoga or Zumba class a week.`,
  },
  {
    id: 'lib-w-hiit-20', kind: 'workout', title: 'HIIT express · 20 minutes', level: 'intermediate', goals: ['fat_loss', 'general'], daysPerWeek: 2, authorId: 't-santosh', uses: 29,
    summary: 'Two short conditioning sessions to add on top of strength training.', tags: ['conditioning', '20 min', 'add-on'],
    content: `Warm-up — 4 min easy bike or skipping + dynamic stretches
Block A (3 rounds, 40 s on / 20 s off) — Kettlebell swing · Jump squat or air squat · Mountain climbers · Rest 1 min
Block B (3 rounds, 30 s on / 30 s off) — Rower or air bike sprint · Burpee (step back for low impact) · Rest 1 min
Cool-down — 3 min walk, hip and calf stretch

Rules
1. Not on the day before heavy legs.
2. Skip if readiness is red or you are very sore.
3. Stop immediately and tell a trainer if you feel chest pain, faintness or unusual breathlessness.`,
  },
  {
    id: 'lib-w-yoga-mobility', kind: 'workout', title: 'Yoga & mobility reset · 2 days', level: 'beginner', goals: ['general', 'transformation'], daysPerWeek: 2, authorId: 't-pooja', uses: 18,
    summary: 'Recovery days that keep hips, spine and shoulders moving.', tags: ['yoga', 'recovery', '30 min'],
    content: `Session (30 min) — Surya namaskar ×4 slow rounds · Malasana (deep squat) 1 min · Low lunge 45 s/side · Trikonasana 30 s/side · Bhujangasana 3×20 s · Supta matsyendrasana 45 s/side · Viparita karani 3 min · Anulom vilom 3 min
Use on rest days or when readiness is amber.`,
  },
  {
    id: 'lib-d-south-veg-1800', kind: 'diet', title: 'South Indian veg fat loss · 1,800 kcal', level: 'beginner', goals: ['fat_loss', 'transformation'], diet: 'veg', kcal: 1800, authorId: 't-kiran', uses: 54,
    summary: 'Idli, ragi and jolada rotti based; ~110 g protein from dal, curd, paneer and sprouts.', tags: ['south indian', 'vegetarian', 'budget'],
    content: `Breakfast — 3 idli + 1 bowl sambar + 2 tbsp peanut chutney (≈380 kcal, 15 g protein)
Mid-morning — 1 cup thick curd + 1 guava (≈180 kcal, 10 g)
Lunch — 2 jolada rotti, 1 bowl dal, 1 cup palya (beans or cabbage), kosambari, buttermilk (≈520 kcal, 24 g)
Evening — sprouts chaat 1 cup + green tea (≈200 kcal, 13 g)
Dinner — ragi mudde (1 medium ball), 100 g paneer bhurji, 1 bowl saaru, cucumber salad (≈500 kcal, 32 g)

Swaps: idli ↔ pesarattu (2); jolada rotti ↔ chapati (2); paneer ↔ tofu 150 g; sprouts ↔ roasted chana 40 g
Protein add-on if short: 1 scoop whey in water (+24 g)
Grocery (7 days): idli batter 2 kg, toor/moong dal 1 kg, jowar flour 1 kg, ragi flour 1 kg, curd 3.5 kg, paneer 700 g, green gram 500 g, vegetables 5 kg, fruit 3 kg`,
  },
  {
    id: 'lib-d-north-nonveg-2400', kind: 'diet', title: 'North Indian non-veg recomposition · 2,400 kcal', level: 'intermediate', goals: ['transformation', 'strength'], diet: 'nonveg', kcal: 2400, authorId: 't-ananya', uses: 33,
    summary: 'Roti, chicken, eggs and rajma; ~160 g protein. For training 4–5 days a week.', tags: ['north indian', 'non-veg', 'high protein'],
    content: `Breakfast — 3-egg omelette + 2 multigrain toast + 1 banana (≈520 kcal, 28 g)
Mid-morning — 200 g Greek yoghurt or hung curd + 10 almonds (≈230 kcal, 20 g)
Lunch — 3 phulka, 150 g chicken curry, 1 bowl rajma, salad (≈700 kcal, 52 g)
Pre-workout — 1 cup poha with peanuts or 2 bananas (≈280 kcal, 6 g)
Dinner — 1 cup jeera rice, 150 g tandoori fish or chicken, 1 bowl dal, sautéed vegetables (≈650 kcal, 50 g)

Swaps: chicken ↔ paneer 120 g; rajma ↔ chole; rice ↔ 2 phulka
Grocery (7 days): eggs 21, chicken 1 kg, fish 500 g, atta 2 kg, rajma/chole 500 g each, curd 2 kg, rice 1 kg, vegetables 5 kg, bananas 14`,
  },
  {
    id: 'lib-d-veg-gain-2800', kind: 'diet', title: 'Vegetarian weight gain · 2,800 kcal', level: 'beginner', goals: ['weight_gain', 'bodybuilding'], diet: 'veg', kcal: 2800, authorId: 't-ananya', uses: 26,
    summary: 'Calorie-dense Indian meals for hard gainers; ~120 g protein, no supplements required.', tags: ['weight gain', 'vegetarian', 'shake'],
    content: `Breakfast — 2 paneer parathas with 1 tsp ghee + 1 cup curd (≈700 kcal, 30 g)
Mid-morning — banana-peanut butter milkshake (2 bananas, 2 tbsp PB, 300 ml milk) (≈620 kcal, 22 g)
Lunch — 1.5 cups rice, 1 bowl rajma, 1 bowl curd, 2 chapati, salad (≈780 kcal, 28 g)
Evening — 1 cup roasted chana + jaggery piece + chai (≈300 kcal, 14 g)
Dinner — 3 chapati, 1 bowl soya chunk curry, 1 bowl dal (≈620 kcal, 32 g)
Before bed — warm milk with haldi (≈150 kcal, 8 g)

If weight does not rise 0.25–0.5 kg in 2 weeks, add a second shake. Check Insights → Body trend.`,
  },
  {
    id: 'lib-d-vegan-2000', kind: 'diet', title: 'Vegan balanced · 2,000 kcal', level: 'beginner', goals: ['general', 'fat_loss'], diet: 'vegan', kcal: 2000, authorId: 't-pooja', uses: 12,
    summary: 'Plant protein from soya, tofu, dals and peanuts; ~105 g protein.', tags: ['vegan', 'plant protein'],
    content: `Breakfast — besan chilla (2) with tofu filling + mint chutney (≈420 kcal, 26 g)
Mid-morning — soya milk 300 ml + 1 apple (≈220 kcal, 10 g)
Lunch — 2 jowar rotti, chana masala, palya, salad (≈560 kcal, 22 g)
Evening — peanut sundal 1 cup (≈280 kcal, 14 g)
Dinner — brown rice 1 cup, soya chunk curry, stir-fried greens (≈520 kcal, 33 g)

Note: ask your trainer about vitamin B12 — a doctor can advise on testing and supplements.`,
  },
]

export const LIBRARY: PlanTemplate[] = T.map((t, i) => ({ ...t, uses: t.uses ?? 0, source: t.source ?? 'trainer', active: true, createdAt: `2026-${String(9 + (i % 3)).padStart(2, '0')}-${String(3 + i * 2).padStart(2, '0')}` }))
