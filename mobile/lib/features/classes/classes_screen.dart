import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/api/api.dart';
import '../../data/models.dart';
import '../../data/seed.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

const classColors = {
  'Yoga': Color(0xFF9AD0C2),
  'Zumba': Color(0xFFFF8FB1),
  'Dance': Color(0xFFFFB86B),
  'Karate': Color(0xFFFF6B6B),
  'Kickboxing': Color(0xFFFF5A36),
  'CrossFit': Color(0xFF7CC4FF),
  'HIIT': FcColors.volt,
  'Cardio': Color(0xFFB79CFF),
  'PT': Color(0xFFF2F1EC),
};

class ClassesScreen extends ConsumerStatefulWidget {
  const ClassesScreen({super.key});
  @override
  ConsumerState<ClassesScreen> createState() => _ClassesScreenState();
}

class _ClassesScreenState extends ConsumerState<ClassesScreen> {
  int _offset = 0; // days from today
  String _type = 'All';
  String? _busy;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final now = DateTime.now();
    final date = addDays(now, _offset);
    final wd = weekdayIdx(date);
    final types = {for (final c in s.classes) c.type}.toList()..sort();
    bool sameDay(ClassSession c) => c.startsAt != null ? isoDate(c.startsAt!) == isoDate(date) : c.weekday == wd;
    final list = s.classes.where((c) => sameDay(c) && (_type == 'All' || c.type == _type)).toList()..sort((a, b) => a.time.compareTo(b.time));
    final mine = s.classes.where((c) => c.booked.contains('me') || c.waitlist.contains('me')).length;

    return FcPage(
      title: l.navClasses,
      eyebrow: '$mine ${l.classesBooked.toLowerCase()}',
      onRefresh: ref.read(appProvider.notifier).refreshFromServer,
      slivers: [
        Pad(
          child: Row(children: [
            Expanded(
              child: FcCard(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  Icon(Icons.person_pin_outlined, color: fc.accentText),
                  const Gap(10),
                  Expanded(child: Text(l.classesPtCredits, style: context.tt.bodyMedium)),
                  Num('${s.membership.ptLeft}', size: 26),
                ]),
              ),
            ),
          ]),
        ),
        Pad(
          child: SizedBox(
            height: 70,
            child: ListView(scrollDirection: Axis.horizontal, physics: const BouncingScrollPhysics(), children: [
              for (var i = 0; i < 7; i++)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: GestureDetector(
                    onTap: () {
                      HapticFeedback.selectionClick();
                      setState(() => _offset = i);
                    },
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      width: 54,
                      decoration: BoxDecoration(
                        color: i == _offset ? FcColors.volt : fc.surface,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: i == _offset ? FcColors.volt : fc.line),
                      ),
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Text(i == 0 ? l.commonToday.toUpperCase() : fmtDate(isoDate(addDays(now, i)), 'EEE').toUpperCase(),
                            maxLines: 1, overflow: TextOverflow.fade, style: context.tt.labelSmall?.copyWith(fontSize: 9.5, color: i == _offset ? FcColors.voltInk : fc.text3)),
                        Text(fmtDate(isoDate(addDays(now, i)), 'd'), style: AppTheme.display(size: 24, color: i == _offset ? FcColors.voltInk : fc.text, height: 1.1)),
                      ]),
                    ),
                  ),
                ),
            ]),
          ),
        ),
        Pad(child: Seg<String>(value: _type, scroll: true, options: [('All', l.commonAll), for (final t in types) (t, t)], onChanged: (v) => setState(() => _type = v))),
        if (list.isEmpty) Pad(child: Note('No classes on this day.')),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.separated(
            itemCount: list.length,
            separatorBuilder: (_, _) => const Gap(10),
            itemBuilder: (context, i) => Rise(index: i, child: _classCard(context, list[i], date)),
          ),
        ),
      ],
    );
  }

  Widget _classCard(BuildContext context, ClassSession c, DateTime date) {
    final l = context.l;
    final fc = context.fc;
    final booked = c.booked.contains('me');
    final waiting = c.waitlist.contains('me');
    final color = classColors[c.type] ?? FcColors.volt;
    final trainer = c.trainerName ?? trainerById[c.trainerId]?.name ?? '';
    final started = _offset == 0 && c.time.compareTo('${DateTime.now().hour.toString().padLeft(2, '0')}:${DateTime.now().minute.toString().padLeft(2, '0')}') < 0;
    return FcCard(
      padding: EdgeInsets.zero,
      child: IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(width: 5, decoration: BoxDecoration(color: color, borderRadius: const BorderRadius.horizontal(left: Radius.circular(18)))),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Text(c.time, style: AppTheme.display(size: 26, color: fc.text, height: 1)),
                  const Gap(8),
                  Expanded(child: Text('${c.minutes} min', style: context.tt.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
                  Tag(c.type, color: color),
                ]),
                const Gap(6),
                Text(c.title, style: context.tt.titleMedium),
                Text('$trainer · ${c.room}', style: context.tt.bodySmall),
                const Gap(10),
                Row(children: [
                  Expanded(child: Bar(value: c.capacity == 0 ? 0 : c.booked.length / c.capacity, color: c.full ? FcColors.danger : color)),
                  const Gap(10),
                  Text(c.full ? '${l.commonFull}${c.waitlist.isNotEmpty ? ' · ${c.waitlist.length} waiting' : ''}' : '${c.seatsLeft} ${l.commonSeatsLeft}', style: context.tt.labelMedium),
                ]),
                const Gap(12),
                Row(children: [
                  Expanded(
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: booked
                            ? Tag(l.classesBooked, color: FcColors.ok, icon: Icons.check)
                            : waiting
                                ? Tag('${l.classesWaitlisted} #${c.waitlist.indexOf('me') + 1}', color: FcColors.warn)
                                : const SizedBox.shrink(),
                      ),
                    ),
                  ),
                  const Gap(8),
                  if (!started)
                    _busy == c.id
                        ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                        : booked || waiting
                            ? OutlinedButton(onPressed: () => _toggle(c), child: Text(l.commonCancelBooking))
                            : FilledButton(
                                style: c.full ? FilledButton.styleFrom(backgroundColor: fc.surface2, foregroundColor: fc.text) : null,
                                onPressed: c.type == 'PT' && ref.read(appProvider)!.membership.ptLeft <= 0 ? null : () => _toggle(c),
                                child: Text(c.full ? l.commonJoinWaitlist : l.commonBook),
                              ),
                ]),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  Future<void> _toggle(ClassSession c) async {
    final l = context.l;
    setState(() => _busy = c.id);
    HapticFeedback.mediumImpact();
    try {
      final r = await ref.read(appProvider.notifier).toggleBooking(c);
      if (mounted) {
        toast(context, switch (r) { 'booked' => '${l.classesBooked} · ${c.title}', 'waitlisted' => '${l.classesWaitlisted} · ${c.title}', _ => '${l.commonCancelBooking} ✓' });
      }
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }
}
