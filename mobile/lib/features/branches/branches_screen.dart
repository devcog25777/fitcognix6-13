import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/app_state.dart';
import '../../domain/branch_ops.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';
import '../trainer/trainer_repository.dart' show apiError;

/// Phase 5 branch summary. The owner switches between every branch and the network total;
/// a branch manager sees only their own branch. Live mode reads GET /api/analytics/branches
/// (the server applies the same scope); the offline demo uses seeded numbers.
final branchSummariesProvider = FutureProvider.autoDispose<List<BranchSummary>>((ref) async {
  final s = ref.watch(appProvider);
  if (s == null) return const [];
  if (s.source == DataSource.live) {
    final rows = await ref.read(apiProvider).branchAnalytics();
    return rows.map(BranchSummary.fromApi).toList();
  }
  final ids = visibleBranches(_scopeRole(s.role), s.role == AppRole.manager ? demoManagerBranch : s.profile.branchId, demoBranchSummaries.map((b) => b.id).toList());
  return demoBranchSummaries.where((b) => ids.contains(b.id)).toList();
});

ScopeRole _scopeRole(AppRole r) => switch (r) {
      AppRole.owner => ScopeRole.owner,
      // In the offline demo "Admin" plays the owner, as on the web.
      AppRole.admin => ScopeRole.owner,
      AppRole.manager => ScopeRole.manager,
      AppRole.trainer => ScopeRole.staff,
      AppRole.member => ScopeRole.member,
    };

String lakh(num n) => n.abs() >= 100000 ? '${n < 0 ? '−' : ''}₹${(n.abs() / 100000).toStringAsFixed(2)} L' : rupees(n);

class BranchesScreen extends ConsumerStatefulWidget {
  const BranchesScreen({super.key});
  @override
  ConsumerState<BranchesScreen> createState() => _BranchesScreenState();
}

class _BranchesScreenState extends ConsumerState<BranchesScreen> {
  String _sel = 'all';

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final async = ref.watch(branchSummariesProvider);
    final pinned = s.role == AppRole.manager || s.role == AppRole.trainer;
    return FcPage(
      title: l.navBranches,
      eyebrow: pinned ? l.roleManager : l.brAll,
      onRefresh: () async => ref.invalidate(branchSummariesProvider),
      slivers: async.when(
        loading: () => [const Pad(child: Center(child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator())))],
        error: (e, _) => [Pad(child: Note(apiError(e), kind: NoteKind.danger))],
        data: (rows) {
          if (rows.isEmpty) return [Pad(child: Note(l.brScopeNote))];
          final many = rows.length > 1;
          final sel = many && _sel != 'all' && rows.any((r) => r.id == _sel) ? _sel : (many ? 'all' : rows.first.id);
          final shown = sel == 'all' ? consolidate(rows) : rows.firstWhere((r) => r.id == sel);
          return [
            if (pinned) Pad(child: Note(l.brScopeNote)),
            if (many)
              Pad(
                child: Seg<String>(
                  scroll: true,
                  value: sel,
                  onChanged: (v) => setState(() => _sel = v),
                  options: [('all', l.brAll), for (final r in rows) (r.id, r.name)],
                ),
              ),
            Pad(child: Rise(child: _Summary(b: shown))),
            if (many)
              for (final (i, r) in rows.indexed)
                Pad(
                  child: Rise(
                    index: i + 1,
                    child: FcCard(
                      onTap: () => setState(() => _sel = r.id),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${r.name}, ${r.city}', style: context.tt.titleMedium),
                            const Gap(4),
                            Wrap(spacing: 6, children: [
                              Tag(r.franchise ? '${l.brFranchise} · ${r.royaltyPct.toStringAsFixed(0)}%' : l.brCompany, color: r.franchise ? FcColors.warn : FcColors.ok),
                              Tag('${r.active} ${l.brActive.toLowerCase()}'),
                            ]),
                          ]),
                        ),
                        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                          Num(lakh(r.netRevenue), size: 20),
                          Text('${r.marginPct}%', style: context.tt.bodySmall?.copyWith(color: r.ebitda >= 0 ? FcColors.ok : FcColors.danger)),
                        ]),
                      ]),
                    ),
                  ),
                ),
          ];
        },
      ),
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.b});
  final BranchSummary b;
  @override
  Widget build(BuildContext context) {
    final l = context.l;
    Widget kpi(String label, String value, {Color? color}) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: context.tt.bodySmall),
            const Gap(4),
            Num(value, size: 24, color: color),
          ]),
        );
    return FcCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle('${b.id == 'all' ? l.brAll : '${b.name}, ${b.city}'} · ${l.brLastMonth}', icon: Icons.storefront_outlined),
        Row(children: [kpi(l.brNetRevenue, lakh(b.netRevenue)), kpi(l.brMargin, '${b.marginPct}%', color: b.ebitda >= 0 ? FcColors.ok : FcColors.danger)]),
        const Gap(16),
        Row(children: [kpi(l.brActive, '${b.active}'), kpi(l.brStaffToday, b.staffTotal == 0 ? '—' : '${b.staffPresent}/${b.staffTotal}')]),
        const Gap(16),
        Row(children: [kpi(l.brPendingTransfers, '${b.pendingTransfers}'), kpi('EBITDA', lakh(b.ebitda))]),
        const Gap(12),
        Bar(value: b.members == 0 ? 0.0 : b.active / b.members),
      ]),
    );
  }
}
