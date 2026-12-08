import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/api/api.dart';
import '../../data/app_state.dart';
import '../../data/models.dart';
import '../../data/seed.dart';
import '../../services/razorpay_service.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';

/// Member card QR payload, matching the front-desk scanner and POST /attendance/checkin.
String memberQr(String memberCode, String validTill) => 'FCX:$memberCode:$validTill';

class MembershipScreen extends ConsumerStatefulWidget {
  const MembershipScreen({super.key});
  @override
  ConsumerState<MembershipScreen> createState() => _MembershipScreenState();
}

class _MembershipScreenState extends ConsumerState<MembershipScreen> {
  String _kind = 'membership';
  List<MembershipPlan>? _serverPlans;

  @override
  void initState() {
    super.initState();
    if (ref.read(appProvider)!.source == DataSource.live) {
      ref.read(apiProvider).plans().then((p) {
        if (mounted && p.isNotEmpty) setState(() => _serverPlans = p);
      }).catchError((_) {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final m = s.membership;
    final allPlans = _serverPlans ?? plans;
    final plan = allPlans.where((p) => p.id == m.planId).firstOrNull ?? planById[m.planId];
    final shown = allPlans.where((p) => p.kind == _kind).toList();
    final daysLeft = daysBetween(todayIso(), m.end);

    return FcPage(
      title: l.navMembership,
      eyebrow: plan?.name,
      slivers: [
        Pad(child: Rise(child: _MemberCard(state: s, planName: plan?.name ?? '—', daysLeft: daysLeft))),
        Pad(
          child: Row(children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: m.status == 'active' ? () => _freeze(context) : null,
                icon: const Icon(Icons.ac_unit, size: 18),
                label: Text(l.memFreeze),
              ),
            ),
          ]),
        ),
        Pad(top: 8, child: SectionLabel(l.memPlans)),
        Pad(child: Seg<String>(value: _kind, options: [('membership', l.navMembership), ('pt', 'Personal training')], onChanged: (v) => setState(() => _kind = v))),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.separated(
            itemCount: shown.length,
            separatorBuilder: (_, _) => const Gap(10),
            itemBuilder: (context, i) {
              final p = shown[i];
              final popular = p.id == 'm3' || p.id == 'pt12';
              return Rise(
                index: i,
                child: FcCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text(p.name.toUpperCase(), style: AppTheme.display(size: 24, color: context.fc.text, height: 1))),
                      if (popular) const Tag('Popular', color: FcColors.volt, filled: true),
                    ]),
                    const Gap(8),
                    Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Num(rupees(p.price), size: 34),
                      const Gap(8),
                      Flexible(child: Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(p.kind == 'pt' ? '${p.sessions} sessions' : '${rupees(p.price / p.months)}/mo', style: context.tt.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis))),
                    ]),
                    Text(l.memGst, style: context.tt.bodySmall?.copyWith(color: context.fc.text3)),
                    const Gap(10),
                    for (final perk in p.perks)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(children: [Icon(Icons.check, size: 16, color: context.fc.accentText), const Gap(8), Expanded(child: Text(perk, style: context.tt.bodyMedium))]),
                      ),
                    const Gap(10),
                    SizedBox(width: double.infinity, child: FilledButton(onPressed: () => _buy(context, p), child: Text(l.memPay(rupees(p.price))))),
                  ]),
                ),
              );
            },
          ),
        ),
        Pad(top: 12, child: SectionLabel(l.memInvoices)),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.separated(
            itemCount: s.payments.length,
            separatorBuilder: (_, _) => const Gap(8),
            itemBuilder: (context, i) {
              final pay = s.payments[i];
              return FcCard(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                onTap: () => _invoice(context, s, pay),
                child: Row(children: [
                  const Icon(Icons.receipt_long_outlined),
                  const Gap(12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(planById[pay.planId]?.name ?? pay.planId, style: context.tt.titleSmall),
                      Text('${pay.invoiceNo} · ${fmtDate(pay.date, 'd MMM y')}', style: context.tt.bodySmall),
                    ]),
                  ),
                  Num(rupees(pay.amount), size: 20),
                ]),
              );
            },
          ),
        ),
      ],
    );
  }

  Future<void> _buy(BuildContext context, MembershipPlan p) async {
    final l = context.l;
    final s = ref.read(appProvider)!;
    final g = gstSplit(p.price);
    final go = await showModalBottomSheet<String>(
      context: context,
      builder: (context) {
        var method = 'UPI';
        return StatefulBuilder(
          builder: (context, set) => Padding(
            padding: const EdgeInsets.fromLTRB(22, 0, 22, 26),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(p.name.toUpperCase(), style: context.tt.headlineMedium),
              const Gap(12),
              _line(context, 'Taxable value', rupees(g.taxable)),
              _line(context, 'CGST 9%', rupees(g.cgst)),
              _line(context, 'SGST 9%', rupees(g.sgst)),
              const Divider(height: 22),
              _line(context, 'Total', rupees(p.price), bold: true),
              const Gap(14),
              if (s.source == DataSource.demo) ...[
                Seg<String>(value: method, options: const [('UPI', 'UPI'), ('Card', 'Card'), ('Netbanking', 'Netbanking')], onChanged: (v) => set(() => method = v)),
                const Gap(8),
                const Note('Demo mode: a simulated Razorpay test checkout. No money moves.'),
                const Gap(12),
              ],
              FilledButton.icon(onPressed: () => Navigator.pop(context, method), icon: const Icon(Icons.lock_outline, size: 18), label: Text(l.memPay(rupees(p.price)))),
            ]),
          ),
        );
      },
    );
    if (go == null || !context.mounted) return;
    HapticFeedback.mediumImpact();
    if (s.source == DataSource.demo) {
      await showDialog<void>(context: context, barrierDismissible: false, builder: (_) => const _Processing());
      ref.read(appProvider.notifier).recordPayment(p, ref: 'pay_test_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}', method: '$go · test');
      if (context.mounted) _success(context, p);
      return;
    }
    try {
      final r = await RazorpayService().pay(api: ref.read(apiProvider), plan: p, name: s.profile.name, phone: s.profile.phone);
      if (!context.mounted) return;
      if (r.ok) {
        await ref.read(appProvider.notifier).refreshFromServer();
        if (context.mounted) _success(context, p);
      } else {
        toast(context, '${l.memPayFailed}${r.message != null ? ': ${r.message}' : ''}');
      }
    } on ApiException catch (e) {
      if (context.mounted) toast(context, '${l.memPayFailed}: ${e.message}');
    }
  }

  void _success(BuildContext context, MembershipPlan p) {
    HapticFeedback.heavyImpact();
    showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        icon: const Icon(Icons.verified, color: FcColors.ok, size: 48),
        title: Text(c.l.memPaid),
        content: Text('${p.name} · ${rupees(p.price)}', textAlign: TextAlign.center),
        actions: [FilledButton(onPressed: () => Navigator.pop(c), child: Text(c.l.commonDone))],
      ),
    );
  }

  Widget _line(BuildContext context, String k, String v, {bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(k, style: bold ? context.tt.titleMedium : context.tt.bodyMedium?.copyWith(color: context.fc.text2))),
          bold ? Num(v, size: 26) : Text(v, style: context.tt.bodyMedium),
        ]),
      );

  Future<void> _freeze(BuildContext context) async {
    final days = await showModalBottomSheet<int>(
      context: context,
      builder: (c) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(22, 0, 22, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(c.l.memFreeze.toUpperCase(), style: c.tt.headlineMedium),
            const Gap(6),
            Text('Travel, exams or illness? Pause and your end date moves out by the same days.', style: c.tt.bodyMedium?.copyWith(color: c.fc.text2)),
            const Gap(14),
            for (final d in [7, 15, 30]) Padding(padding: const EdgeInsets.only(bottom: 8), child: OutlinedButton(onPressed: () => Navigator.pop(c, d), child: Text('$d days'))),
          ]),
        ),
      ),
    );
    if (days == null) return;
    ref.read(appProvider.notifier).freeze(days);
    if (context.mounted) toast(context, '${context.l.memFreeze} · $days days ✓');
  }

  void _invoice(BuildContext context, AppState s, Payment pay) {
    final g = gstSplit(pay.amount);
    final branch = branchById[s.profile.branchId];
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (c) => Padding(
        padding: const EdgeInsets.fromLTRB(22, 0, 22, 28),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [const BrandMark(), const Gap(10), Text('TAX INVOICE', style: c.tt.headlineSmall)]),
          const Gap(14),
          Text('FitCognix Fitness LLP · ${branch?.name ?? ''}, ${branch?.city ?? ''}, Karnataka', style: c.tt.bodySmall),
          Text('Invoice ${pay.invoiceNo} · ${fmtDate(pay.date, 'd MMM y')}', style: c.tt.bodySmall),
          Text('Billed to ${s.profile.name} (${s.profile.memberCode})', style: c.tt.bodySmall),
          const Divider(height: 26),
          _line(c, '${planById[pay.planId]?.name ?? pay.planId} · SAC 999723', rupees(g.taxable)),
          _line(c, 'CGST 9%', rupees(g.cgst)),
          _line(c, 'SGST 9%', rupees(g.sgst)),
          _line(c, 'Place of supply', 'Karnataka (29)'),
          const Divider(height: 22),
          _line(c, 'Total', rupees(pay.amount), bold: true),
          const Gap(8),
          Text('${pay.method} · ${pay.ref}', style: c.tt.bodySmall?.copyWith(color: c.fc.text3)),
        ]),
      ),
    );
  }
}

class _Processing extends StatefulWidget {
  const _Processing();
  @override
  State<_Processing> createState() => _ProcessingState();
}

class _ProcessingState extends State<_Processing> {
  @override
  void initState() {
    super.initState();
    Future.delayed(const Duration(milliseconds: 1400), () {
      if (mounted) Navigator.pop(context);
    });
  }

  @override
  Widget build(BuildContext context) => const AlertDialog(
        content: Row(children: [SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2.4)), Gap(16), Text('Processing with Razorpay…')]),
      );
}

class _MemberCard extends StatelessWidget {
  const _MemberCard({required this.state, required this.planName, required this.daysLeft});
  final AppState state;
  final String planName;
  final int daysLeft;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final p = state.profile;
    final m = state.membership;
    final qr = memberQr(p.memberCode, m.end);
    final statusColor = switch (m.status) { 'active' => FcColors.ok, 'frozen' => FcColors.info, _ => FcColors.danger };
    return GestureDetector(
      onTap: () => showDialog<void>(
        context: context,
        builder: (c) => Dialog(
          backgroundColor: Colors.white,
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              QrImageView(data: qr, size: 260, backgroundColor: Colors.white),
              const Gap(8),
              Text(p.memberCode, style: AppTheme.display(size: 26, color: Colors.black)),
              Text(l.memShowQr, textAlign: TextAlign.center, style: const TextStyle(color: Colors.black54)),
            ]),
          ),
        ),
      ),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(22),
          gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF1B1D12), Color(0xFF0B0B0C), Color(0xFF14160A)]),
          border: Border.all(color: FcColors.volt.withValues(alpha: 0.35)),
          boxShadow: [BoxShadow(color: FcColors.volt.withValues(alpha: 0.12), blurRadius: 30, offset: const Offset(0, 12))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const BrandMark(size: 26),
            const Gap(8),
            Text('FITCOGNIX', style: AppTheme.display(size: 20, color: const Color(0xFFF2F1EC), height: 1)),
            const Spacer(),
            Tag(m.status.toUpperCase(), color: statusColor),
          ]),
          const Gap(18),
          Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(p.name.toUpperCase(), style: AppTheme.display(size: 30, color: const Color(0xFFF2F1EC), height: 1)),
                const Gap(4),
                Text(p.memberCode, style: const TextStyle(color: FcColors.volt, fontWeight: FontWeight.w600, letterSpacing: 1.5)),
                const Gap(14),
                Text(l.memValidTill.toUpperCase(), style: const TextStyle(color: Color(0xFF6F6E69), fontSize: 10, letterSpacing: 1.4, fontWeight: FontWeight.w600)),
                Text(fmtDate(m.end, 'd MMM y'), style: AppTheme.display(size: 22, color: const Color(0xFFF2F1EC), height: 1.1)),
                Text('$planName · ${daysLeft < 0 ? 0 : daysLeft} ${l.dashDays}', style: const TextStyle(color: Color(0xFFA9A8A1), fontSize: 12)),
              ]),
            ),
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
              child: QrImageView(data: qr, size: 104, padding: EdgeInsets.zero, backgroundColor: Colors.white),
            ),
          ]),
        ]),
      ),
    );
  }
}
