import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/app_state.dart';
import '../../data/models.dart';
import '../../data/seed.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';
import 'trainer_repository.dart';

enum _Desk { members, reviews, checkin, sessions }

/// Trainer mode: assigned members, AI plans awaiting sign-off, safety flags,
/// QR check-in at the floor and the PT session log. Shown as the "Desk" tab
/// for trainer / admin / owner roles (and in demo mode via Settings → Role).
class TrainerScreen extends ConsumerStatefulWidget {
  const TrainerScreen({super.key});
  @override
  ConsumerState<TrainerScreen> createState() => _TrainerScreenState();
}

class _TrainerScreenState extends ConsumerState<TrainerScreen> {
  _Desk _tab = _Desk.members;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final trainerName = s.source == DataSource.demo ? trainerById[demoTrainerId]!.name : s.profile.name;
    final pending = s.aiPlans.where((p) => p.review == 'pending').length;
    return FcPage(
      title: l.navTrainer,
      eyebrow: trainerName,
      onRefresh: () async {
        ref.invalidate(assignedMembersProvider);
        ref.invalidate(trainerFlagsProvider);
        await ref.read(appProvider.notifier).refreshFromServer();
      },
      slivers: [
        Pad(
          child: Seg<_Desk>(
            scroll: true,
            value: _tab,
            onChanged: (v) => setState(() => _tab = v),
            options: [
              (_Desk.members, l.trainerMembers),
              (_Desk.reviews, pending > 0 ? '${l.trainerReviews} · $pending' : l.trainerReviews),
              (_Desk.checkin, l.trainerScan),
              (_Desk.sessions, l.trainerSessions),
            ],
          ),
        ),
        ...switch (_tab) {
          _Desk.members => _members(context),
          _Desk.reviews => _reviews(context, s, trainerName),
          _Desk.checkin => [const Pad(child: _CheckinPanel())],
          _Desk.sessions => _sessions(context, s),
        },
      ],
    );
  }

  // ---- members ---------------------------------------------------------------
  List<Widget> _members(BuildContext context) {
    final l = context.l;
    final async = ref.watch(assignedMembersProvider);
    return async.when(
      loading: () => [const Pad(child: Center(child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator())))],
      error: (e, _) => [Pad(child: Note(apiError(e), kind: NoteKind.danger))],
      data: (rows) {
        if (rows.isEmpty) return [Pad(child: Note(l.trainerNoMembers))];
        final inactive = rows.where((m) => m.inactive()).length;
        final expiring = rows.where((m) => (m.daysToExpiry() ?? 999) <= 7).length;
        return [
          Pad(
            child: Row(children: [
              Expanded(child: _Stat(label: l.trainerMembers, value: '${rows.length}')),
              const Gap(10),
              Expanded(child: _Stat(label: l.trainerInactive, value: '$inactive', color: inactive > 0 ? FcColors.warn : null)),
              const Gap(10),
              Expanded(child: _Stat(label: '${l.trainerExpiresIn} ≤7d', value: '$expiring', color: expiring > 0 ? FcColors.danger : null)),
            ]),
          ),
          const Pad(child: _FlagsCard()),
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver: SliverList.separated(
              itemCount: rows.length,
              separatorBuilder: (_, _) => const Gap(10),
              itemBuilder: (context, i) => Rise(index: i.clamp(0, 8), child: _MemberTile(m: rows[i], onTap: () => _memberSheet(context, rows[i]))),
            ),
          ),
        ];
      },
    );
  }

  Future<void> _memberSheet(BuildContext context, AssignedMember m) async {
    final l = context.l;
    final cat = ref.read(catalogProvider);
    final s = ref.read(appProvider)!;
    final notes = s.sessions.where((n) => n.memberId == m.id).toList();
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        maxChildSize: 0.95,
        builder: (ctx, scroll) => ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(20, 0, 20, 32), children: [
          Row(children: [
            Avatar(initials(m.name), size: 52, highlight: true),
            const Gap(14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(m.name, style: ctx.tt.titleLarge),
                Text(m.phone, style: ctx.tt.bodySmall),
                const Gap(6),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  Tag(goalLabel(l, m.goal), color: ctx.fc.accentText),
                  if (m.doctorFlag) const Tag('Doctor clearance', color: FcColors.warn),
                  if (m.inactive()) Tag(l.trainerInactive, color: FcColors.warn),
                ]),
              ]),
            ),
          ]),
          const Gap(18),
          Row(children: [
            Expanded(child: _Stat(label: l.trainerLastVisit, value: m.lastVisit == null ? '—' : fmtDate(m.lastVisit!))),
            const Gap(10),
            Expanded(child: _Stat(label: l.trainerExpiresIn, value: m.expires == null ? '—' : fmtDate(m.expires!))),
            const Gap(10),
            Expanded(
              child: _Stat(
                label: l.dashWeight,
                value: m.currentWeight == null ? '—' : '${m.currentWeight!.toStringAsFixed(1)} kg',
                sub: m.weightDelta == null ? null : '${m.weightDelta! > 0 ? '+' : ''}${m.weightDelta!.toStringAsFixed(1)} kg',
              ),
            ),
          ]),
          const Gap(18),
          SectionLabel(l.trainerAssign),
          DropdownButtonFormField<String>(
            initialValue: cat.programmeById.containsKey(m.programmeId) ? m.programmeId : null,
            isExpanded: true,
            items: [for (final p in cat.programmes) DropdownMenuItem(value: p.id, child: Text('${p.name} · ${p.perWeek}×/wk', overflow: TextOverflow.ellipsis))],
            onChanged: (id) async {
              if (id == null) return;
              final live = ref.read(appProvider)?.source == DataSource.live;
              try {
                if (live) await ref.read(apiProvider).assignProgramme(m.id, id);
                if (ctx.mounted) toast(ctx, '${cat.programmeById[id]?.name} → ${m.name.split(' ').first}');
                ref.invalidate(assignedMembersProvider);
              } catch (e) {
                if (ctx.mounted) toast(ctx, apiError(e));
              }
            },
          ),
          const Gap(18),
          FilledButton.icon(
            onPressed: () async {
              Navigator.pop(ctx);
              await _logSessionSheet(context, member: m);
            },
            icon: const Icon(Icons.edit_note),
            label: Text(l.trainerLogSession),
          ),
          if (notes.isNotEmpty) ...[
            const Gap(18),
            SectionLabel(l.trainerSessions),
            for (final n in notes) _SessionTile(n: n, name: m.name),
          ],
        ]),
      ),
    );
  }

  Future<void> _logSessionSheet(BuildContext context, {AssignedMember? member}) async {
    final l = context.l;
    final rows = ref.read(assignedMembersProvider).value ?? const <AssignedMember>[];
    var memberId = member?.id ?? (rows.isNotEmpty ? rows.first.id : null);
    var kind = 'PT';
    final notes = TextEditingController();
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 24 + MediaQuery.viewInsetsOf(ctx).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(l.trainerLogSession, style: ctx.tt.titleLarge),
            const Gap(14),
            if (member == null)
              DropdownButtonFormField<String>(
                initialValue: memberId,
                isExpanded: true,
                items: [for (final m in rows) DropdownMenuItem(value: m.id, child: Text(m.name))],
                onChanged: (v) => setState(() => memberId = v),
              )
            else
              Text(member.name, style: ctx.tt.titleMedium),
            const Gap(12),
            Seg<String>(value: kind, options: const [('PT', 'PT'), ('Assessment', 'Assessment'), ('Check-in', 'Check-in')], onChanged: (v) => setState(() => kind = v)),
            const Gap(12),
            TextField(controller: notes, minLines: 3, maxLines: 6, decoration: InputDecoration(labelText: l.trainerNotes)),
            const Gap(16),
            FilledButton(
              onPressed: memberId == null ? null : () => Navigator.pop(ctx, true),
              child: Text(l.commonSave),
            ),
          ]),
        ),
      ),
    );
    if (saved != true || memberId == null || notes.text.trim().isEmpty) return;
    final s = ref.read(appProvider)!;
    try {
      await ref.read(appProvider.notifier).addSessionNote(SessionNote(
            id: newId('s'),
            trainerId: s.source == DataSource.demo ? demoTrainerId : s.profile.id,
            memberId: memberId!,
            date: todayIso(),
            kind: kind,
            notes: notes.text.trim(),
          ));
      if (context.mounted) toast(context, l.trainerSessions);
    } catch (e) {
      if (context.mounted) toast(context, apiError(e));
    }
  }

  // ---- reviews ---------------------------------------------------------------
  List<Widget> _reviews(BuildContext context, AppState s, String reviewer) {
    final l = context.l;
    final plans = [...s.aiPlans]..sort((a, b) => (a.review == 'pending' ? 0 : 1) - (b.review == 'pending' ? 0 : 1));
    if (!plans.any((p) => p.review == 'pending')) {
      return [
        Pad(child: Note(l.trainerNothingPending, kind: NoteKind.ok)),
        for (final p in plans) Pad(child: _PlanCard(plan: p)),
      ];
    }
    return [
      for (final p in plans)
        Pad(
          child: _PlanCard(
            plan: p,
            onReview: p.review != 'pending'
                ? null
                : (approve) async {
                    String? note;
                    if (!approve) {
                      note = await _askNote(context);
                      if (note == null) return;
                    }
                    try {
                      await ref.read(appProvider.notifier).reviewPlan(p.id, approve: approve, note: note, reviewer: reviewer);
                      HapticFeedback.mediumImpact();
                    } catch (e) {
                      if (context.mounted) toast(context, apiError(e));
                    }
                  },
          ),
        ),
    ];
  }

  Future<String?> _askNote(BuildContext context) {
    final c = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(context.l.trainerSendBack),
        content: TextField(controller: c, autofocus: true, minLines: 2, maxLines: 4, decoration: InputDecoration(labelText: context.l.trainerNotes)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(context.l.commonCancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: Text(context.l.trainerSendBack)),
        ],
      ),
    );
  }

  // ---- sessions ----------------------------------------------------------------
  List<Widget> _sessions(BuildContext context, AppState s) {
    final l = context.l;
    final names = {for (final m in ref.watch(assignedMembersProvider).value ?? const <AssignedMember>[]) m.id: m.name};
    return [
      Pad(
        child: FilledButton.icon(onPressed: () => _logSessionSheet(context), icon: const Icon(Icons.add), label: Text(l.trainerLogSession)),
      ),
      if (s.sessions.isEmpty) Pad(child: Note(l.trainerSessions)),
      for (final n in s.sessions) Pad(bottom: 8, child: _SessionTile(n: n, name: names[n.memberId] ?? (n.memberId == 'me' ? s.profile.name : n.memberId))),
    ];
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value, this.color, this.sub});
  final String label, value;
  final String? sub;
  final Color? color;
  @override
  Widget build(BuildContext context) => FcCard(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label.toUpperCase(), style: context.tt.labelSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
          const Gap(6),
          Text(value, style: AppTheme.display(size: 24, color: color ?? context.fc.text, height: 1)),
          if (sub != null) Text(sub!, style: context.tt.bodySmall),
        ]),
      );
}

class _MemberTile extends StatelessWidget {
  const _MemberTile({required this.m, required this.onTap});
  final AssignedMember m;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final since = m.daysSinceVisit();
    final left = m.daysToExpiry();
    final d = m.weightDelta;
    return FcCard(
      onTap: onTap,
      padding: const EdgeInsets.all(14),
      child: Row(children: [
        Avatar(initials(m.name), size: 44),
        const Gap(12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(m.name, style: context.tt.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
            const Gap(2),
            Text(
              [
                goalLabel(l, m.goal),
                if (since != null) '${l.trainerLastVisit}: ${since == 0 ? l.commonToday : '${since}d'}',
                if (d != null) '${d > 0 ? '+' : ''}${d.toStringAsFixed(1)} kg',
              ].join(' · '),
              style: context.tt.bodySmall,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ]),
        ),
        const Gap(8),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          if (m.inactive()) const Tag('7d+', color: FcColors.warn),
          if (left != null && left <= 7) Padding(padding: const EdgeInsets.only(top: 4), child: Tag(left < 0 ? 'Expired' : '${left}d left', color: FcColors.danger)),
          if (m.pendingPlans > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Tag('${m.pendingPlans} plan', color: FcColors.violet)),
        ]),
      ]),
    );
  }
}

class _FlagsCard extends ConsumerWidget {
  const _FlagsCard();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final flags = ref.watch(trainerFlagsProvider).value ?? const [];
    if (flags.isEmpty) return const SizedBox.shrink();
    return FcCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(context.l.trainerFlags, icon: Icons.health_and_safety_outlined, color: FcColors.warn),
        for (final f in flags.take(5))
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(children: [
              Expanded(child: Text('${f['name'] ?? f['memberId']}', style: context.tt.bodyMedium)),
              Text('${(f['flags'] as List? ?? const []).join(', ')} · ${'${f['at']}'.split('T').first}', style: context.tt.bodySmall),
            ]),
          ),
      ]),
    );
  }
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({required this.plan, this.onReview});
  final AiPlan plan;
  final Future<void> Function(bool approve)? onReview;
  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final (label, color) = switch (plan.review) {
      'approved' => ('Approved', FcColors.ok),
      'changes' => ('Changes requested', FcColors.warn),
      _ => ('Pending review', FcColors.violet),
    };
    return FcCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(plan.title, style: context.tt.titleSmall)),
          Tag(label, color: color),
        ]),
        const Gap(4),
        Text('${plan.kind} · ${plan.provider} · ${plan.createdAt}', style: context.tt.bodySmall),
        const Gap(10),
        Text(plan.content, style: context.tt.bodyMedium?.copyWith(height: 1.45)),
        if (plan.note != null && plan.note!.isNotEmpty) ...[
          const Gap(10),
          Note(plan.note!, title: plan.reviewer, kind: plan.review == 'approved' ? NoteKind.ok : NoteKind.warn),
        ],
        if (onReview != null) ...[
          const Gap(14),
          Row(children: [
            Expanded(child: OutlinedButton(onPressed: () => onReview!(false), child: Text(l.trainerSendBack))),
            const Gap(10),
            Expanded(child: FilledButton(onPressed: () => onReview!(true), child: Text(l.trainerApprove))),
          ]),
        ],
      ]),
    );
  }
}

class _SessionTile extends StatelessWidget {
  const _SessionTile({required this.n, required this.name});
  final SessionNote n;
  final String name;
  @override
  Widget build(BuildContext context) => FcCard(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(name, style: context.tt.titleSmall)),
            Tag(n.kind),
          ]),
          Text(fmtDate(n.date, 'EEE d MMM'), style: context.tt.bodySmall),
          const Gap(6),
          Text(n.notes, style: context.tt.bodyMedium),
        ]),
      );
}

/// QR check-in at the floor: scans the member card (`FCX:<code>:<validTill>`).
/// Live: POST /attendance/checkin. Demo: validated on the device.
class _CheckinPanel extends ConsumerStatefulWidget {
  const _CheckinPanel();
  @override
  ConsumerState<_CheckinPanel> createState() => _CheckinPanelState();
}

class _CheckinPanelState extends ConsumerState<_CheckinPanel> {
  bool _scanning = false;
  bool _busy = false;
  ({bool ok, String message})? _result;
  final _manual = TextEditingController();

  @override
  void dispose() {
    _manual.dispose();
    super.dispose();
  }

  Future<void> _handle(String raw) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _scanning = false;
    });
    final s = ref.read(appProvider)!;
    ({bool ok, String message}) r;
    if (s.source == DataSource.live) {
      try {
        final j = await ref.read(apiProvider).checkin(raw);
        r = (ok: true, message: '${j['name']} · ${j['memberCode']}${j['duplicate'] == true ? ' · already in' : ''}${j['doctorFlag'] == true ? ' · doctor clearance' : ''}');
      } catch (e) {
        r = (ok: false, message: apiError(e));
      }
    } else {
      r = demoCheckin(raw);
    }
    HapticFeedback.heavyImpact();
    if (mounted) {
      setState(() {
        _busy = false;
        _result = r;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      FcCard(
        padding: EdgeInsets.zero,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: AspectRatio(
            aspectRatio: 1,
            child: _scanning
                ? MobileScanner(
                    onDetect: (cap) {
                      final v = cap.barcodes.map((b) => b.rawValue).whereType<String>().firstOrNull;
                      if (v != null) _handle(v);
                    },
                    errorBuilder: (context, e) => Center(child: Padding(padding: const EdgeInsets.all(20), child: Text('Camera unavailable: ${e.errorCode.name}', textAlign: TextAlign.center))),
                  )
                : InkWell(
                    onTap: () => setState(() => _scanning = true),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Icon(Icons.qr_code_scanner, size: 72, color: context.fc.accentText),
                      const Gap(12),
                      Text(l.trainerScan.toUpperCase(), style: AppTheme.display(size: 26, color: context.fc.text)),
                      const Gap(4),
                      Padding(padding: const EdgeInsets.symmetric(horizontal: 24), child: Text(l.trainerPointCamera, textAlign: TextAlign.center, style: context.tt.bodySmall)),
                    ]),
                  ),
          ),
        ),
      ),
      const Gap(12),
      if (_busy) const LinearProgressIndicator(),
      if (_result != null) Note(_result!.message, title: _result!.ok ? l.trainerCheckedIn : null, kind: _result!.ok ? NoteKind.ok : NoteKind.danger),
      const Gap(12),
      TextField(
        controller: _manual,
        decoration: InputDecoration(
          labelText: 'FCX:<code>:<yyyy-mm-dd>',
          suffixIcon: IconButton(icon: const Icon(Icons.login), onPressed: () => _manual.text.trim().isEmpty ? null : _handle(_manual.text.trim())),
        ),
        onSubmitted: (v) => v.trim().isEmpty ? null : _handle(v.trim()),
      ),
    ]);
  }
}
