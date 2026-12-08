import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/models.dart';
import '../../domain/derived.dart';
import '../../domain/overload.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';
import 'train_screen.dart';

class _LiveSet {
  _LiveSet(this.reps, this.kg);
  int reps;
  double kg;
  bool done = false;
}

/// Set-by-set logger: sets, reps and kg pre-filled from the last session, rest timer
/// with haptics and a chime, PR detection by estimated 1RM (Epley).
class SessionScreen extends ConsumerStatefulWidget {
  const SessionScreen({super.key, this.dayName});
  final String? dayName;
  @override
  ConsumerState<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends ConsumerState<SessionScreen> {
  late final PlanDay? _day;
  late final List<List<_LiveSet>> _sets;
  late final Map<String, Best> _best;
  late final List<OverloadHint?> _hints;
  final Set<int> _applied = {};
  final _started = DateTime.now();
  Timer? _tick;
  int _restLeft = 0;
  int _restTotal = 0;
  final Set<String> _prs = {};

  @override
  void initState() {
    super.initState();
    final cat = ref.read(catalogProvider);
    final s = ref.read(appProvider)!;
    final prog = cat.programmeById[s.profile.programmeId];
    _day = widget.dayName != null ? prog?.days.where((d) => d.name == widget.dayName).firstOrNull : (planDayFor(cat, s.profile.programmeId) ?? prog?.days.first);
    _best = bestLifts(s.workouts);
    _hints = [for (final it in _day?.items ?? const <PlanItem>[]) suggestOverload(item: it, workouts: s.workouts, exercise: cat.exerciseById[it.ex])];
    _sets = [
      for (final it in _day?.items ?? const <PlanItem>[])
        () {
          final last = lastSetsFor(s.workouts, it.ex);
          final reps = int.tryParse(RegExp(r'^\d+').stringMatch(it.reps) ?? '') ?? 10;
          return List.generate(it.sets, (k) => _LiveSet(last != null && k < last.length ? last[k].reps : reps, last != null && k < last.length ? last[k].kg : (last?.last.kg ?? 0)));
        }(),
    ];
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() {
        if (_restLeft > 0) {
          _restLeft--;
          if (_restLeft == 0) {
            HapticFeedback.heavyImpact();
            SystemSound.play(SystemSoundType.alert);
          } else if (_restLeft <= 3) {
            HapticFeedback.selectionClick();
          }
        }
      });
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  int get _doneCount => _sets.fold(0, (a, l) => a + l.where((x) => x.done).length);
  int get _total => _sets.fold(0, (a, l) => a + l.length);

  void _toggle(int ei, int si) {
    final it = _day!.items[ei];
    final st = _sets[ei][si];
    setState(() {
      st.done = !st.done;
      if (st.done) {
        HapticFeedback.mediumImpact();
        if (it.rest > 0) {
          _restLeft = it.rest;
          _restTotal = it.rest;
        }
        final b = _best[it.ex];
        if (st.kg > 0 && (b == null || e1rm(st.kg, st.reps) > b.e1rm + 0.01)) _prs.add(it.ex);
      }
    });
  }

  void _finish() {
    final l = context.l;
    final entries = <ExerciseEntry>[
      for (var i = 0; i < _sets.length; i++)
        if (_sets[i].any((x) => x.done))
          ExerciseEntry(ex: _day!.items[i].ex, sets: [for (final x in _sets[i].where((x) => x.done)) SetEntry(reps: x.reps, kg: x.kg)]),
    ];
    if (entries.isEmpty) {
      toast(context, 'Tick at least one set first.');
      return;
    }
    final s = ref.read(appProvider)!;
    ref.read(appProvider.notifier).logWorkout(WorkoutLog(
          id: newId('w'),
          date: todayIso(),
          programmeId: s.profile.programmeId,
          dayName: _day!.name,
          minutes: DateTime.now().difference(_started).inMinutes.clamp(1, 300),
          entries: entries,
        ));
    HapticFeedback.heavyImpact();
    toast(context, _prs.isEmpty ? l.trainSaved : '${l.trainSaved} · ${_prs.length} PR${_prs.length > 1 ? 's' : ''} 🏆');
    context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final cat = ref.watch(catalogProvider);
    final day = _day;
    final elapsed = DateTime.now().difference(_started);
    if (day == null) {
      return Scaffold(appBar: AppBar(), body: Center(child: Text(l.dashRestDay)));
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(day.name.toUpperCase()),
        actions: [
          Center(child: Text('${elapsed.inMinutes.toString().padLeft(2, '0')}:${(elapsed.inSeconds % 60).toString().padLeft(2, '0')}', style: AppTheme.display(size: 22, color: fc.text2))),
          const Gap(16),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(6),
          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Bar(value: _total == 0 ? 0 : _doneCount / _total, height: 4)),
        ),
      ),
      body: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 180),
        physics: const BouncingScrollPhysics(),
        itemCount: day.items.length,
        separatorBuilder: (_, _) => const Gap(12),
        itemBuilder: (context, ei) {
          final it = day.items[ei];
          final ex = cat.exerciseById[it.ex];
          final b = _best[it.ex];
          return Rise(
            index: ei,
            child: FcCard(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(
                    child: GestureDetector(
                      onTap: ex == null ? null : () => showExerciseSheet(context, ex),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(cat.exerciseName(it.ex), style: context.tt.titleMedium),
                        Text('${it.sets} × ${it.reps} · rest ${it.rest}s${b != null ? ' · best ${b.kg.toStringAsFixed(b.kg % 1 == 0 ? 0 : 1)}×${b.reps}' : ''}', style: context.tt.bodySmall),
                      ]),
                    ),
                  ),
                  if (_prs.contains(it.ex)) const Tag('PR', color: FcColors.volt, filled: true, icon: Icons.emoji_events),
                ]),
                if (_hints[ei] != null) _hintRow(ei, _hints[ei]!),
                const Gap(8),
                for (var si = 0; si < _sets[ei].length; si++) _setRow(ei, si),
              ]),
            ),
          );
        },
      ),
      bottomSheet: _RestBar(
        left: _restLeft,
        total: _restTotal,
        onSkip: () => setState(() => _restLeft = 0),
        onAdd: () => setState(() {
          _restLeft += 15;
          _restTotal += 15;
        }),
        finish: FilledButton.icon(onPressed: _finish, icon: const Icon(Icons.flag), label: Text('${l.trainFinish} · $_doneCount/$_total')),
      ),
    );
  }

  String _hintText(OverloadHint h) {
    final l = context.l;
    return switch (h.kind) {
      OverloadKind.increaseWeight => l.ovUp(h.kgLabel, h.reps),
      OverloadKind.addReps => l.ovReps(h.kgLabel, h.reps),
      OverloadKind.repeat => l.ovRepeat(h.kgLabel, h.reps),
      OverloadKind.deload => l.ovDeload(h.kgLabel, h.reps),
      OverloadKind.bodyweightReps => l.ovBodyweight(h.reps),
    };
  }

  /// Fills the sets not yet ticked with the suggested weight and reps.
  void _applyHint(int ei, OverloadHint h) {
    HapticFeedback.selectionClick();
    setState(() {
      for (final st in _sets[ei]) {
        if (st.done) continue;
        st.reps = h.reps;
        if (h.kind != OverloadKind.bodyweightReps) st.kg = h.kg;
      }
      _applied.add(ei);
    });
  }

  Widget _hintRow(int ei, OverloadHint h) {
    final fc = context.fc;
    final applied = _applied.contains(ei);
    final icon = switch (h.kind) {
      OverloadKind.increaseWeight || OverloadKind.addReps || OverloadKind.bodyweightReps => Icons.trending_up,
      OverloadKind.deload => Icons.trending_down,
      OverloadKind.repeat => Icons.replay,
    };
    return Container(
      key: Key('overload-$ei'),
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.fromLTRB(10, 6, 4, 6),
      decoration: BoxDecoration(color: fc.accentSoft, borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        Icon(icon, size: 18, color: fc.accentText),
        const Gap(8),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.l.ovTitle.toUpperCase(), style: context.tt.labelSmall),
            Text(_hintText(h), style: context.tt.bodySmall?.copyWith(color: fc.text)),
          ]),
        ),
        applied
            ? Padding(padding: const EdgeInsets.symmetric(horizontal: 8), child: Tag(context.l.ovApplied, icon: Icons.check))
            : TextButton(key: Key('overload-accept-$ei'), onPressed: () => _applyHint(ei, h), child: Text(context.l.ovAccept)),
      ]),
    );
  }

  Widget _setRow(int ei, int si) {
    final st = _sets[ei][si];
    final fc = context.fc;
    Widget stepper(String v, String unit, VoidCallback dec, VoidCallback inc) => Expanded(
          child: Row(children: [
            _MiniBtn(icon: Icons.remove, onTap: dec),
            Expanded(child: Center(child: Num(v, size: 22, unit: unit))),
            _MiniBtn(icon: Icons.add, onTap: inc),
          ]),
        );
    return AnimatedContainer(
      duration: const Duration(milliseconds: 220),
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: st.done ? fc.accentSoft : fc.surface2, borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        SizedBox(width: 22, child: Text('${si + 1}', style: AppTheme.display(size: 18, color: fc.text3))),
        stepper(st.kg.toStringAsFixed(st.kg % 1 == 0 ? 0 : 1), 'kg', () => setState(() => st.kg = (st.kg - 2.5).clamp(0, 500)), () => setState(() => st.kg += 2.5)),
        const Gap(6),
        stepper('${st.reps}', 'reps', () => setState(() => st.reps = (st.reps - 1).clamp(0, 100)), () => setState(() => st.reps += 1)),
        const Gap(6),
        GestureDetector(
          onTap: () => _toggle(ei, si),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: st.done ? FcColors.volt : Colors.transparent, shape: BoxShape.circle, border: Border.all(color: st.done ? FcColors.volt : fc.lineStrong, width: 1.5)),
            child: Icon(Icons.check, color: st.done ? FcColors.voltInk : fc.text3, size: 22),
          ),
        ),
      ]),
    );
  }
}

class _MiniBtn extends StatelessWidget {
  const _MiniBtn({required this.icon, required this.onTap});
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkResponse(
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        radius: 20,
        child: Padding(padding: const EdgeInsets.all(6), child: Icon(icon, size: 16, color: context.fc.text2)),
      );
}

class _RestBar extends StatelessWidget {
  const _RestBar({required this.left, required this.total, required this.onSkip, required this.onAdd, required this.finish});
  final int left, total;
  final VoidCallback onSkip, onAdd;
  final Widget finish;

  @override
  Widget build(BuildContext context) {
    final fc = context.fc;
    return Container(
      decoration: BoxDecoration(color: fc.bgRaise, border: Border(top: BorderSide(color: fc.line))),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 12 + MediaQuery.paddingOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        AnimatedSize(
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOutCubic,
          child: left <= 0
              ? const SizedBox(width: double.infinity)
              : Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Row(children: [
                    Ring(
                      value: total == 0 ? 0 : left / total,
                      size: 58,
                      stroke: 6,
                      child: Text('$left', style: AppTheme.display(size: 22, color: fc.text, height: 1)),
                    ),
                    const Gap(14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(context.l.trainRest.toUpperCase(), style: context.tt.labelSmall),
                        Text('${left ~/ 60}:${(left % 60).toString().padLeft(2, '0')}', style: AppTheme.display(size: 30, color: fc.text, height: 1)),
                      ]),
                    ),
                    TextButton(onPressed: onAdd, child: const Text('+15s')),
                    TextButton(onPressed: onSkip, child: Text(context.l.trainSkip)),
                  ]),
                ),
        ),
        finish,
      ]),
    );
  }
}
