import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/app_state.dart';
import '../../data/seed.dart';
import '../../domain/derived.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/charts.dart';
import '../../widgets/ui.dart';
import '../inbox/inbox_screen.dart';

class TodayScreen extends ConsumerWidget {
  const TodayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final cat = ref.watch(catalogProvider);
    final c = ref.read(appProvider.notifier);
    final p = s.profile;
    final t = todayIso();
    final hour = DateTime.now().hour;
    final greet = hour < 12 ? l.dashGreetingMorning : hour < 17 ? l.dashGreetingAfternoon : l.dashGreetingEvening;
    final day = planDayFor(cat, p.programmeId);
    final doneToday = s.workouts.any((w) => w.date == t);
    final mac = totals(cat, s.meals.where((m) => m.date == t));
    final water = s.water[t] ?? 0;
    final st = streak(s);
    final next = nextBookedClass(s.classes);
    final weights = s.body.map((b) => b.weightKg).toList();
    final daysLeft = daysBetween(t, s.membership.end);
    final approved = s.aiPlans.where((a) => a.review == 'approved' && a.note != null).firstOrNull;

    return FcPage(
      title: '$greet, ${p.firstName}',
      eyebrow: fmtDate(t, 'EEEE, d MMMM'),
      onRefresh: c.refreshFromServer,
      actions: [
        const InboxBell(),
        Padding(
          padding: const EdgeInsets.only(right: 4),
          child: Tag('$st ${l.dashDays}', icon: Icons.local_fire_department, color: st > 0 ? FcColors.warn : fc.text3),
        ),
      ],
      slivers: [
        if (p.doctorFlag) Pad(child: Note(l.onbDoctor, kind: NoteKind.warn)),
        // Session hero.
        Pad(
          child: Rise(
            child: FcCard(
              inverse: day != null && !doneToday,
              onTap: day != null ? () => context.push('/session') : null,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(day == null ? l.dashRestDay : l.dashTodaysWorkout,
                    icon: day == null ? Icons.self_improvement : Icons.bolt, color: day != null && !doneToday ? FcColors.voltInk.withValues(alpha: 0.7) : null),
                if (day == null) ...[
                  Text(l.dashRestDay.toUpperCase(), style: AppTheme.display(size: 40, color: fc.text)),
                  const Gap(6),
                  Text(l.dashRestDayText, style: context.tt.bodyMedium?.copyWith(color: fc.text2)),
                ] else ...[
                  Text(day.name.toUpperCase(), style: AppTheme.display(size: 48, color: doneToday ? fc.text : FcColors.voltInk)),
                  const Gap(4),
                  Text('${day.focus} · ${day.items.length} ${l.dashExercises} · ~${day.items.fold<int>(0, (a, i) => a + i.sets) * 3} ${l.dashMinutes}',
                      style: context.tt.bodyMedium?.copyWith(color: doneToday ? fc.text2 : FcColors.voltInk.withValues(alpha: 0.75))),
                  const Gap(14),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final it in day.items.take(5))
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: doneToday ? fc.surface2 : FcColors.voltInk.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text('${cat.exerciseName(it.ex)} · ${it.sets}×${it.reps}',
                            style: context.tt.labelMedium?.copyWith(fontSize: 11, color: doneToday ? fc.text2 : FcColors.voltInk)),
                      ),
                  ]),
                  const Gap(16),
                  doneToday
                      ? Row(children: [const Icon(Icons.check_circle, color: FcColors.ok), const Gap(8), Text(l.trainSaved, style: context.tt.titleSmall)])
                      : FilledButton.icon(
                          style: FilledButton.styleFrom(backgroundColor: FcColors.voltInk, foregroundColor: FcColors.volt),
                          onPressed: () => context.push('/session'),
                          icon: const Icon(Icons.play_arrow_rounded),
                          label: Text(l.dashStart),
                        ),
                ],
              ]),
            ),
          ),
        ),
        // Rings.
        Pad(
          child: Rise(
            index: 1,
            child: FcCard(
              onTap: () => StatefulNavigationShell.maybeOf(context)?.goBranch(2),
              child: Row(children: [
                Expanded(
                  child: _RingStat(
                    label: l.dashCalories,
                    value: mac.kcal,
                    target: p.targetKcal.toDouble(),
                    unit: 'kcal',
                    color: FcColors.volt,
                    left: l.dashLeft,
                  ),
                ),
                Container(width: 1, height: 120, color: fc.line),
                Expanded(
                  child: _RingStat(label: l.dashProtein, value: mac.p, target: p.targetProtein.toDouble(), unit: 'g', color: FcColors.info, left: l.dashLeft),
                ),
              ]),
            ),
          ),
        ),
        // Water + streak/steps.
        Pad(
          child: Rise(
            index: 2,
            child: FcCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(l.dashWater, icon: Icons.water_drop_outlined, trailing: Text('$water / ${p.waterGoal} ${l.dashGlasses}', style: context.tt.labelMedium)),
                Row(children: [
                  Expanded(
                    child: Wrap(spacing: 6, runSpacing: 6, children: [
                      for (var i = 0; i < p.waterGoal; i++)
                        GestureDetector(
                          onTap: () {
                            HapticFeedback.lightImpact();
                            c.setWater(i < water ? i : i + 1);
                          },
                          child: AnimatedContainer(
                            duration: Duration(milliseconds: 200 + i * 30),
                            width: 22,
                            height: 30,
                            decoration: BoxDecoration(
                              color: i < water ? FcColors.info : fc.surface2,
                              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(8), top: Radius.circular(3)),
                              border: Border.all(color: i < water ? FcColors.info : fc.line),
                            ),
                          ),
                        ),
                    ]),
                  ),
                  IconButton.filled(
                    style: IconButton.styleFrom(backgroundColor: FcColors.info, foregroundColor: Colors.white),
                    onPressed: () {
                      HapticFeedback.lightImpact();
                      c.setWater(water + 1);
                    },
                    icon: const Icon(Icons.add),
                  ),
                ]),
              ]),
            ),
          ),
        ),
        Pad(
          child: Rise(
            index: 3,
            child: Row(children: [
              Expanded(
                child: FcCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    CardTitle(l.dashStreak, icon: Icons.local_fire_department_outlined),
                    Num('$st', unit: l.dashDays, size: 40),
                  ]),
                ),
              ),
              const Gap(12),
              Expanded(
                child: FcCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    CardTitle(l.commonSteps, icon: Icons.directions_walk),
                    Num(fmtNum(s.steps[t] ?? 0), size: 40),
                  ]),
                ),
              ),
            ]),
          ),
        ),
        // Next class.
        Pad(
          child: Rise(
            index: 4,
            child: FcCard(
              onTap: () => context.push('/classes'),
              child: Row(children: [
                Container(
                  width: 56,
                  height: 56,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: fc.accentSoft, borderRadius: BorderRadius.circular(14)),
                  child: next == null
                      ? Icon(Icons.event_busy, color: fc.accentText)
                      : Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Text(fmtDate(next.date, 'EEE').toUpperCase(), style: context.tt.labelSmall?.copyWith(color: fc.accentText)),
                          Text(fmtDate(next.date, 'd'), style: AppTheme.display(size: 24, color: fc.accentText, height: 1)),
                        ]),
                ),
                const Gap(14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(l.dashNextClass.toUpperCase(), style: context.tt.labelSmall),
                    Text(next?.cls.title ?? l.dashNoClass, style: context.tt.titleMedium),
                    Text(
                      next == null
                          ? l.dashBookOne
                          : '${next.cls.time} · ${next.cls.room} · ${next.cls.trainerName ?? trainerById[next.cls.trainerId]?.name ?? ''}',
                      style: context.tt.bodySmall,
                    ),
                  ]),
                ),
                const Icon(Icons.chevron_right),
              ]),
            ),
          ),
        ),
        if (weights.length > 1)
          Pad(
            child: Rise(
              index: 5,
              child: FcCard(
                onTap: () => StatefulNavigationShell.maybeOf(context)?.goBranch(3),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  CardTitle(l.dashWeight, icon: Icons.monitor_weight_outlined, trailing: Text('${(weights.last - weights.first).toStringAsFixed(1)} kg', style: context.tt.labelMedium?.copyWith(color: weights.last <= weights.first ? FcColors.ok : FcColors.warn))),
                  Num(weights.last.toStringAsFixed(1), unit: 'kg'),
                  const Gap(10),
                  TrendLine(values: weights, height: 90),
                ]),
              ),
            ),
          ),
        Pad(
          child: Rise(
            index: 6,
            child: FcCard(
              onTap: () => context.push('/membership'),
              child: Row(children: [
                Icon(Icons.badge_outlined, color: daysLeft <= 7 ? FcColors.warn : fc.text2),
                const Gap(12),
                Expanded(child: Text(l.dashMembershipEnds, style: context.tt.bodyMedium)),
                Num('${daysLeft < 0 ? 0 : daysLeft}', unit: l.dashDays, size: 26, color: daysLeft <= 7 ? FcColors.warn : null),
              ]),
            ),
          ),
        ),
        if (approved != null)
          Pad(
            child: Rise(
              index: 7,
              child: FcCard(
                onTap: () => context.push('/coach'),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  CardTitle(l.dashCoachSays, icon: Icons.auto_awesome),
                  Text('“${approved.note}”', style: context.tt.bodyLarge?.copyWith(fontStyle: FontStyle.italic)),
                  const Gap(6),
                  Text('— ${approved.reviewer}', style: context.tt.bodySmall),
                ]),
              ),
            ),
          ),
        if (s.source == DataSource.demo && s.role != AppRole.member)
          Pad(child: FilledButton.icon(onPressed: () => context.push('/trainer'), icon: const Icon(Icons.assignment_ind_outlined), label: Text(l.navTrainer))),
      ],
    );
  }
}

class _RingStat extends StatelessWidget {
  const _RingStat({required this.label, required this.value, required this.target, required this.unit, required this.color, required this.left});
  final String label, unit, left;
  final double value, target;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final remaining = (target - value).round();
    return Column(children: [
      Ring(
        value: target == 0 ? 0 : value / target,
        size: 118,
        color: color,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Num(fmtNum(value.round()), size: 28),
          Text('/ ${fmtNum(target.round())} $unit', style: context.tt.bodySmall?.copyWith(fontSize: 10.5)),
        ]),
      ),
      const Gap(10),
      Text(label.toUpperCase(), style: context.tt.labelSmall),
      Text(remaining >= 0 ? '${fmtNum(remaining)} $unit $left' : '+${fmtNum(-remaining)} $unit', style: context.tt.bodySmall),
    ]);
  }
}
