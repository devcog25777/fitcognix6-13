import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/api/api.dart';
import '../../data/app_state.dart';
import '../../data/models.dart';
import '../../data/phase6.dart';
import '../../data/seed.dart';
import '../../domain/derived.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';

class LeaderRow {
  const LeaderRow(this.id, this.name, this.branch, this.points);
  final String id, name, branch;
  final int points;
}

/// Same scoring as the web demo; live mode uses GET /leaderboard instead.
List<LeaderRow> demoLeaderboard(AppState s, {required bool branchOnly}) {
  final st = streak(s);
  final t = todayIso();
  final list = makeRoster()
      .where((m) => !branchOnly || m.branchId == s.profile.branchId)
      .map((m) => LeaderRow(
            m.id,
            m.id == 'me' ? s.profile.name : m.name,
            m.branchId,
            m.id == 'me' ? s.workouts.where((w) => daysBetween(w.date, t) <= 30).length * 40 + st * 10 + 120 : m.visits30 * 38 + (m.id.codeUnitAt(4) % 9) * 11,
          ))
      .toList()
    ..sort((a, b) => b.points.compareTo(a.points));
  return list;
}

class CommunityScreen extends ConsumerStatefulWidget {
  const CommunityScreen({super.key});
  @override
  ConsumerState<CommunityScreen> createState() => _CommunityScreenState();
}

class _CommunityScreenState extends ConsumerState<CommunityScreen> {
  bool _branch = true;
  int _tab = 0; // 0 challenges · 1 activities · 2 stories
  List<LeaderRow>? _live;

  @override
  void initState() {
    super.initState();
    if (ref.read(appProvider)!.source == DataSource.live) {
      ref.read(apiProvider).leaderboard().then((rows) {
        if (!mounted) return;
        setState(() => _live = [for (final r in rows) LeaderRow(r['me'] == true ? 'me' : '${r['memberId']}', '${r['name']}', '', (r['points'] as num).toInt())]);
      }).catchError((_) {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final st = streak(s);
    final leaders = _live ?? demoLeaderboard(s, branchOnly: _branch);
    final myRank = leaders.indexWhere((x) => x.id == 'me');
    final shown = leaders.take(10).toList();
    if (myRank >= 10) shown.add(leaders[myRank]);
    final lost = s.body.length > 1 ? s.body.first.weightKg - s.body.last.weightKg : 0;
    final hydrated = s.water.values.where((g) => g >= s.profile.waterGoal).length;
    final badges = [
      (Icons.fitness_center, 'First session', s.workouts.isNotEmpty),
      (Icons.track_changes, '25 sessions', s.workouts.length >= 25),
      (Icons.workspace_premium, '50 sessions', s.workouts.length >= 50),
      (Icons.local_fire_department, '7-day streak', st >= 7),
      (Icons.military_tech, '5 kg down', lost >= 5),
      (Icons.water_drop, 'Hydration hero', hydrated >= 3),
      (Icons.wb_twilight, 'Early bird', false),
      (Icons.groups, 'Class regular', s.classes.where((c) => c.booked.contains('me')).length >= 3),
    ];

    final tabs = Pad(
      child: Seg<int>(
        value: _tab,
        options: [(0, l.commTabChallenges), (1, l.commTabActivities), (2, l.commTabStories)],
        onChanged: (v) => setState(() => _tab = v),
      ),
    );
    if (_tab != 0) {
      return FcPage(
        title: l.navCommunity,
        eyebrow: '$st-${l.dashDays} ${l.dashStreak.toLowerCase()}',
        slivers: [tabs, ...(_tab == 1 ? _activities(context, s) : _stories(context, s))],
      );
    }
    return FcPage(
      title: l.navCommunity,
      eyebrow: '$st-${l.dashDays} ${l.dashStreak.toLowerCase()}',
      slivers: [
        tabs,
        Pad(child: SectionLabel(l.commChallenges)),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.separated(
            itemCount: s.challenges.length,
            separatorBuilder: (_, _) => const Gap(10),
            itemBuilder: (context, i) {
              final c = s.challenges[i];
              final joined = c.joinedOn != null;
              final doneToday = c.lastCheck == todayIso();
              final tpl = templateById[c.template ?? c.id];
              final behind = daysBehind(c);
              return Rise(
                index: i,
                child: FcCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Container(
                        width: 52,
                        height: 52,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: joined ? FcColors.volt : fc.surface2, borderRadius: BorderRadius.circular(14)),
                        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Text('${c.days}', style: AppTheme.display(size: 22, color: joined ? FcColors.voltInk : fc.text, height: 1)),
                          Text('DAYS', style: TextStyle(fontSize: 8.5, fontWeight: FontWeight.w700, letterSpacing: 1, color: joined ? FcColors.voltInk : fc.text3)),
                        ]),
                      ),
                      const Gap(12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(c.title, style: context.tt.titleMedium),
                          Text(c.metric, style: context.tt.bodySmall),
                          if (tpl != null) Text(l.commMembers(tpl.members + (joined ? 1 : 0)), style: context.tt.bodySmall?.copyWith(color: fc.text3)),
                        ]),
                      ),
                    ]),
                    if (!joined && tpl != null) ...[const Gap(8), Text(tpl.blurb, style: context.tt.bodySmall)],
                    if (joined) ...[
                      const Gap(12),
                      Row(children: [
                        Expanded(child: Bar(value: c.doneDays / c.days, height: 8)),
                        const Gap(10),
                        Text('${c.doneDays}/${c.days}', style: context.tt.labelMedium),
                      ]),
                      if (c.days <= 30) ...[const Gap(10), _ProgressGrid(days: c.days, done: c.doneDays)],
                      if (behind > 0 && c.doneDays < c.days) ...[const Gap(10), Note(l.commDaysBehind(behind), kind: NoteKind.warn)],
                      if (c.doneDays >= c.days) ...[const Gap(10), Tag(l.commCompleted, color: FcColors.ok, icon: Icons.emoji_events)],
                    ],
                    const Gap(12),
                    Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 4, children: [
                      if (joined)
                        TextButton.icon(
                          key: Key('board-${c.id}'),
                          onPressed: () => _board(context, s, c),
                          icon: const Icon(Icons.leaderboard_outlined, size: 18),
                          label: Text(l.commLeaderboard),
                        ),
                      !joined
                          ? OutlinedButton(onPressed: () => _act(() => ref.read(appProvider.notifier).joinChallenge(c.id)), child: Text(l.commJoin))
                          : FilledButton.icon(
                              onPressed: doneToday || c.doneDays >= c.days ? null : () => _act(() => ref.read(appProvider.notifier).markChallenge(c.id)),
                              icon: Icon(doneToday ? Icons.check : Icons.check_circle_outline, size: 18),
                              label: Text(doneToday ? l.commonDone : l.commMarkToday),
                            ),
                    ]),
                  ]),
                ),
              );
            },
          ),
        ),
        Pad(top: 16, child: SectionLabel(l.commLeaderboard, trailing: _live != null ? null : Seg<bool>(value: _branch, options: [(true, branchById[s.profile.branchId]?.name ?? 'Branch'), (false, l.commonAll)], onChanged: (v) => setState(() => _branch = v)))),
        Pad(
          child: FcCard(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(children: [
              for (final (i, r) in shown.indexed)
                Container(
                  color: r.id == 'me' ? fc.accentSoft : null,
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  child: Row(children: [
                    SizedBox(
                      width: 34,
                      child: Text('${r.id == 'me' ? myRank + 1 : i + 1}', style: AppTheme.display(size: 20, color: i < 3 ? fc.accentText : fc.text3)),
                    ),
                    Avatar(initials(r.name), size: 34, highlight: r.id == 'me'),
                    const Gap(10),
                    Expanded(child: Text(r.name, style: context.tt.titleSmall?.copyWith(fontWeight: r.id == 'me' ? FontWeight.w800 : null))),
                    if (r.branch.isNotEmpty && !_branch) Padding(padding: const EdgeInsets.only(right: 8), child: Text(branchById[r.branch]?.name ?? '', style: context.tt.bodySmall)),
                    Num(fmtNum(r.points), size: 18, unit: 'pts'),
                  ]),
                ),
            ]),
          ),
        ),
        Pad(top: 8, child: SectionLabel(l.commBadges, trailing: Text('${badges.where((b) => b.$3).length}/${badges.length}', style: context.tt.labelMedium))),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverGrid.count(
            crossAxisCount: 4,
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 0.78,
            children: [
              for (final (icon, name, got) in badges)
                Opacity(
                  opacity: got ? 1 : 0.38,
                  child: Column(children: [
                    Container(
                      width: 58,
                      height: 58,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: got ? FcColors.volt : fc.surface2,
                        border: Border.all(color: got ? FcColors.volt : fc.line),
                        boxShadow: got ? [BoxShadow(color: FcColors.volt.withValues(alpha: 0.3), blurRadius: 14)] : null,
                      ),
                      child: Icon(icon, color: got ? FcColors.voltInk : fc.text3),
                    ),
                    const Gap(6),
                    Text(name, textAlign: TextAlign.center, maxLines: 2, style: context.tt.bodySmall?.copyWith(fontSize: 10.5)),
                  ]),
                ),
            ],
          ),
        ),
      ],
    );
  }

  /// Per-challenge leaderboard in the member's branch: most days done first.
  Future<void> _board(BuildContext context, AppState s, Challenge c) async {
    final l = context.l;
    List<FieldRow> rows;
    if (s.source == DataSource.live) {
      try {
        final r = await ref.read(apiProvider).challengeBoard(c.id);
        rows = [for (final x in r) FieldRow(x['me'] == true ? 'me' : '${x['memberId']}', '${x['name']}', (x['doneDays'] as num?)?.toInt() ?? 0)];
      } on ApiException catch (e) {
        if (context.mounted) toast(context, e.message);
        return;
      }
    } else {
      rows = [...challengeField(c.template ?? c.id, c.days, makeRoster(), s.profile.branchId), FieldRow('me', s.profile.name, c.doneDays)];
    }
    rows.sort((a, b) => b.doneDays.compareTo(a.doneDays));
    if (!context.mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        builder: (ctx, scroll) => ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
          Text(l.commChallengeBoard.toUpperCase(), style: ctx.tt.labelSmall),
          Text(c.title, style: ctx.tt.titleLarge),
          const Gap(10),
          for (final (i, r) in rows.indexed)
            Container(
              key: Key('board-row-${r.id}'),
              color: r.id == 'me' ? ctx.fc.accentSoft : null,
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              child: Row(children: [
                SizedBox(width: 30, child: Text('${i + 1}', style: AppTheme.display(size: 18, color: i < 3 ? ctx.fc.accentText : ctx.fc.text3))),
                Avatar(initials(r.name), size: 30, highlight: r.id == 'me'),
                const Gap(10),
                Expanded(child: Text(r.name, overflow: TextOverflow.ellipsis)),
                Text('${r.doneDays}/${c.days}', style: ctx.tt.labelMedium),
              ]),
            ),
        ]),
      ),
    );
  }

  // ---------------------------------------------------------------- activities
  List<Widget> _activities(BuildContext context, AppState s) {
    final l = context.l;
    final events = [...s.p6.events]..sort((a, b) => '${a.date}${a.time}'.compareTo('${b.date}${b.time}'));
    if (events.isEmpty) return [Pad(child: Note(l.inboxEmpty))];
    return [
      SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        sliver: SliverList.separated(
          itemCount: events.length,
          separatorBuilder: (_, _) => const Gap(10),
          itemBuilder: (context, i) {
            final e = events[i];
            final going = e.isGoing('me');
            final pos = e.waitPosition('me');
            return Rise(
              index: i,
              child: FcCard(
                key: Key('event-${e.id}'),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Icon(_eventIcon(e.kind), color: context.fc.accentText),
                    const Gap(10),
                    Expanded(child: Text(e.title, style: context.tt.titleMedium)),
                  ]),
                  const Gap(6),
                  Text('${fmtDate(e.date, 'EEE d MMM')} · ${e.time} · ${e.level}', style: context.tt.bodySmall),
                  Text(e.place, style: context.tt.bodySmall),
                  if (e.host.isNotEmpty) Text('${l.commHost}: ${e.host}', style: context.tt.bodySmall),
                  const Gap(8),
                  Text(e.notes, style: context.tt.bodyMedium),
                  const Gap(10),
                  Row(children: [
                    Expanded(child: Bar(value: e.capacity == 0 ? 1 : e.goingN / e.capacity, height: 6)),
                    const Gap(10),
                    Text(e.placesLeft > 0 ? l.commPlacesLeft(e.placesLeft) : l.commonFull, style: context.tt.labelMedium),
                  ]),
                  const Gap(10),
                  Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    if (going) Tag(l.commGoing, color: FcColors.ok, icon: Icons.check),
                    if (pos > 0) Tag(l.commWaitlisted(pos), color: FcColors.warn),
                    TextButton.icon(
                      onPressed: () => launchUrl(Uri.parse('https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(e.mapQuery)}'), mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.map_outlined, size: 18),
                      label: Text(l.commMap),
                    ),
                    if (going || pos > 0)
                      OutlinedButton(key: Key('leave-${e.id}'), onPressed: () => _act(() => ref.read(appProvider.notifier).cancelRsvp(e.id)), child: Text(l.commLeave))
                    else
                      FilledButton(
                        key: Key('rsvp-${e.id}'),
                        onPressed: () => _act(() async {
                          final r = await ref.read(appProvider.notifier).rsvpEvent(e.id);
                          if (mounted) toast(this.context, r == 'going' ? l.commGoing : r == 'waitlist' ? l.commonJoinWaitlist : l.commonDone);
                        }),
                        child: Text(e.placesLeft > 0 ? l.commRsvp : l.commonJoinWaitlist),
                      ),
                  ]),
                ]),
              ),
            );
          },
        ),
      ),
    ];
  }

  IconData _eventIcon(String kind) => switch (kind) {
        'run' => Icons.directions_run,
        'yoga' => Icons.self_improvement,
        'trek' => Icons.terrain,
        'cycle' => Icons.directions_bike,
        _ => Icons.groups,
      };

  // ---------------------------------------------------------------- stories
  List<Widget> _stories(BuildContext context, AppState s) {
    final l = context.l;
    final staff = s.role != AppRole.member;
    final mine = s.p6.stories.where((x) => x.memberId == 'me').toList();
    final pending = staff ? s.p6.stories.where((x) => x.status == 'pending').toList() : <Story>[];
    final public = s.p6.stories.where((x) => x.public && x.memberId != 'me').toList();
    Widget card(Story st, {bool own = false, bool review = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: FcCard(
            key: Key('story-${st.id}'),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Avatar(initials(st.name), size: 38),
                const Gap(10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(st.name, style: context.tt.titleMedium),
                    Text('${st.goal} · ${st.weeks} wk', style: context.tt.bodySmall),
                  ]),
                ),
                Num('${st.changeKg > 0 ? '+' : ''}${st.changeKg}', size: 22, unit: 'kg'),
              ]),
              const Gap(10),
              if (st.photosPublic || (own && st.consentPhotos))
                Row(children: [
                  for (final (label, kg) in [('Before', st.beforeKg), ('After', st.afterKg)])
                    Expanded(
                      child: Container(
                        height: 74,
                        margin: const EdgeInsets.only(right: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(color: context.fc.surface2, borderRadius: BorderRadius.circular(12)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(label.toUpperCase(), style: context.tt.labelSmall),
                          const Spacer(),
                          Text('$kg kg', style: AppTheme.display(size: 20, color: context.fc.text)),
                        ]),
                      ),
                    ),
                ]),
              const Gap(8),
              Text('“${st.quote}”', style: context.tt.bodyMedium?.copyWith(fontStyle: FontStyle.italic)),
              const Gap(8),
              Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if (st.reviewer != null) Tag('✓ ${st.reviewer}', color: FcColors.ok),
                if (own && st.status == 'pending') Tag(l.commStoryPending, color: FcColors.warn),
                if (own && st.consentPhotos) TextButton(onPressed: () => ref.read(appProvider.notifier).withdrawStoryPhotos(st.id), child: Text(l.commWithdrawPhotos)),
                if (!own && !review)
                  TextButton.icon(
                    key: Key('cheer-${st.id}'),
                    onPressed: st.cheered ? null : () => _act(() => ref.read(appProvider.notifier).cheerStory(st.id)),
                    icon: Icon(st.cheered ? Icons.favorite : Icons.favorite_border, size: 18),
                    label: Text('${l.commCheer} · ${st.cheers}'),
                  ),
                if (review) ...[
                  FilledButton(key: Key('approve-${st.id}'), onPressed: () => ref.read(appProvider.notifier).reviewStory(st.id, approve: true, reviewer: s.profile.name), child: Text(l.commApprove)),
                  OutlinedButton(onPressed: () => ref.read(appProvider.notifier).reviewStory(st.id, approve: false, reviewer: s.profile.name), child: Text(l.commSendBack)),
                ],
              ]),
            ]),
          ),
        );
    return [
      if (!staff)
        Pad(
          child: FilledButton.icon(
            key: const Key('share-story'),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            onPressed: () => _storySheet(context, s),
            icon: const Icon(Icons.auto_stories_outlined),
            label: Text(l.commShareStory),
          ),
        ),
      if (pending.isNotEmpty) ...[Pad(child: SectionLabel(l.commStoryPending)), Pad(child: Column(children: [for (final st in pending) card(st, review: true)]))],
      if (mine.isNotEmpty) Pad(child: Column(children: [for (final st in mine) card(st, own: true)])),
      Pad(child: Column(children: [for (final st in public) card(st)])),
    ];
  }

  Future<void> _storySheet(BuildContext context, AppState s) async {
    final l = context.l;
    final first = s.body.isNotEmpty ? s.body.first.weightKg : s.profile.weightKg;
    final now = s.body.isNotEmpty ? s.body.last.weightKg : s.profile.weightKg;
    final weeks = TextEditingController(text: '${(daysBetween(s.profile.joined.isEmpty ? todayIso() : s.profile.joined, todayIso()) / 7).ceil().clamp(1, 260)}');
    final before = TextEditingController(text: first.toStringAsFixed(1));
    final after = TextEditingController(text: now.toStringAsFixed(1));
    final quote = TextEditingController();
    var consentQuote = false, consentPhotos = false;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, set) {
          final w = int.tryParse(weeks.text) ?? 0;
          final b = double.tryParse(before.text) ?? 0;
          final a = double.tryParse(after.text) ?? 0;
          final ok = consentQuote && quote.text.trim().length >= 20 && w >= 1 && b >= 25 && a >= 25;
          return Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.viewInsetsOf(ctx).bottom),
            child: SingleChildScrollView(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
                Text(l.commShareStory, style: ctx.tt.titleLarge),
                const Gap(12),
                Row(children: [
                  Expanded(child: TextField(controller: weeks, keyboardType: TextInputType.number, onChanged: (_) => set(() {}), decoration: InputDecoration(labelText: l.commStoryWeeks))),
                  const Gap(8),
                  Expanded(child: TextField(controller: before, keyboardType: const TextInputType.numberWithOptions(decimal: true), onChanged: (_) => set(() {}), decoration: InputDecoration(labelText: l.commStoryBefore))),
                  const Gap(8),
                  Expanded(child: TextField(controller: after, keyboardType: const TextInputType.numberWithOptions(decimal: true), onChanged: (_) => set(() {}), decoration: InputDecoration(labelText: l.commStoryAfter))),
                ]),
                const Gap(10),
                TextField(key: const Key('story-quote'), controller: quote, maxLines: 3, maxLength: 600, onChanged: (_) => set(() {}), decoration: InputDecoration(labelText: l.commStoryQuote)),
                CheckboxListTile(key: const Key('consent-quote'), contentPadding: EdgeInsets.zero, value: consentQuote, onChanged: (v) => set(() => consentQuote = v ?? false), title: Text(l.commConsentQuote, style: ctx.tt.bodyMedium)),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: consentPhotos,
                  onChanged: s.p6.consent('photos') ? (v) => set(() => consentPhotos = v ?? false) : null,
                  title: Text(l.commConsentPhotos, style: ctx.tt.bodyMedium),
                ),
                const Gap(8),
                FilledButton(
                  key: const Key('story-submit'),
                  onPressed: !ok
                      ? null
                      : () async {
                          Navigator.pop(ctx);
                          await _act(() => ref.read(appProvider.notifier).submitStory(weeks: w, beforeKg: b, afterKg: a, quote: quote.text, consentPhotos: consentPhotos));
                          if (mounted) toast(this.context, l.commStorySent);
                        },
                  child: Text(l.commonSend),
                ),
              ]),
            ),
          );
        },
      ),
    );
  }

  Future<void> _act(Future<void> Function() f) async {
    HapticFeedback.mediumImpact();
    try {
      await f();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    }
  }
}

/// One square per day of a challenge: done days filled, the rest outlined.
class _ProgressGrid extends StatelessWidget {
  const _ProgressGrid({required this.days, required this.done});
  final int days, done;
  @override
  Widget build(BuildContext context) => Wrap(spacing: 4, runSpacing: 4, children: [
        for (var i = 0; i < days; i++)
          Container(
            width: 14,
            height: 14,
            decoration: BoxDecoration(
              color: i < done ? FcColors.volt : null,
              borderRadius: BorderRadius.circular(3),
              border: Border.all(color: i < done ? FcColors.volt : context.fc.line),
            ),
          ),
      ]);
}
