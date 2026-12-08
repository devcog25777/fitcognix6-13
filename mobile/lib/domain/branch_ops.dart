// Phase 5 — multi-branch maths (mirror of web/src/lib/branchOps.ts and server/src/franchise/engine.ts).
// Rupees throughout; the API stores paise.
import 'dart:math' as math;

enum ScopeRole { owner, manager, admin, staff, member }

/// The owner sees every branch; a branch manager (and other staff) only their own; admins also get extra branches.
List<String> visibleBranches(ScopeRole role, String own, List<String> all, [List<String> extra = const []]) => switch (role) {
      ScopeRole.owner => [...all],
      ScopeRole.admin => all.where((b) => b == own || extra.contains(b)).toList(),
      _ => all.where((b) => b == own).toList(),
    };

double _r2(num n) => (n * 100).round() / 100;

/// Karnataka professional tax: ₹200 a month from ₹25,000 gross.
int karnatakaPT(double gross) => gross >= 25000 ? 200 : 0;

class Payslip {
  const Payslip({required this.payableDays, required this.lopDays, required this.gross, required this.pf, required this.esi, required this.professionalTax, required this.net, required this.employerCost});
  final double payableDays, lopDays, gross, net, employerCost;
  final int pf, esi, professionalTax;
}

/// marks: one of P (present), A (absent), L (paid leave), H (half day), O (weekly off) per calendar day.
Payslip payslip({required double basic, required double allowances, double ptRate = 0, bool pf = true, required List<String> marks, int ptSessions = 0}) {
  final days = marks.isEmpty ? 30 : marks.length;
  final payable = marks.fold<double>(0, (a, m) => a + (m == 'P' || m == 'L' || m == 'O' ? 1 : m == 'H' ? 0.5 : 0));
  final ratio = payable / days;
  final earnedBasic = _r2(basic * ratio);
  final gross = _r2(_r2((basic + allowances) * ratio) + _r2(math.max(0, ptSessions) * ptRate));
  final pfAmt = pf ? (math.min(earnedBasic, 15000) * 0.12).round() : 0;
  final esiApplies = gross > 0 && gross <= 21000;
  final esi = esiApplies ? (gross * 0.0075).ceil() : 0;
  final ptax = karnatakaPT(gross);
  return Payslip(
    payableDays: payable, lopDays: _r2(days - payable), gross: gross, pf: pfAmt, esi: esi, professionalTax: ptax,
    net: _r2(gross - pfAmt - esi - ptax), employerCost: _r2(gross + pfAmt + (esiApplies ? (gross * 0.0325).ceil() : 0)),
  );
}

class TransferQuote {
  const TransferQuote({required this.ok, this.reason, required this.credit, required this.daysCarried, required this.topUp, required this.fee});
  final bool ok;
  final String? reason;
  final int credit, daysCarried, topUp;
  final double fee;
}

/// Unused value moves with the member; a dearer branch means fewer days or a top-up.
TransferQuote transferQuote({required int daysLeft, required double fromMonthly, required double toMonthly, bool frozen = false, double dues = 0, bool sameBranch = false, double fee = 500, bool annual = false}) {
  final f = annual ? 0.0 : fee;
  TransferQuote no(String r) => TransferQuote(ok: false, reason: r, credit: 0, daysCarried: 0, topUp: 0, fee: f);
  if (sameBranch) return no('Already at this branch');
  if (frozen) return no('Resume the frozen membership first');
  if (dues > 0) return no('Clear pending dues first');
  if (daysLeft <= 0) return no('Membership has expired — renew at the new branch');
  final fromDaily = fromMonthly / 30, toDaily = toMonthly / 30;
  final credit = (daysLeft * fromDaily).round();
  final carried = toDaily > 0 ? (credit / toDaily).floor() : daysLeft;
  final topUp = toDaily > fromDaily ? (daysLeft * (toDaily - fromDaily)).round() : 0;
  return TransferQuote(ok: true, credit: credit, daysCarried: math.max(0, carried), topUp: topUp, fee: f);
}

/// 15-character GSTIN with checksum (state code, PAN, entity, Z, check digit).
bool gstinValid(String g) {
  if (!RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$').hasMatch(g)) return false;
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var sum = 0;
  for (var n = 0; n < 14; n++) {
    final v = chars.indexOf(g[n]) * (n.isOdd ? 2 : 1);
    sum += v ~/ 36 + v % 36;
  }
  return chars[(36 - sum % 36) % 36] == g[14];
}

/// One branch's month at a glance (from GET /api/analytics/branches, or the demo seed).
class BranchSummary {
  const BranchSummary({required this.id, required this.name, required this.city, required this.franchise, this.royaltyPct = 0, required this.active, required this.members, required this.netRevenue, required this.ebitda, this.staffPresent = 0, this.staffTotal = 0, this.pendingTransfers = 0});
  final String id, name, city;
  final bool franchise;
  final double royaltyPct;
  final int active, members, staffPresent, staffTotal, pendingTransfers;
  final double netRevenue, ebitda;
  double get marginPct => netRevenue == 0 ? 0 : (ebitda / netRevenue * 1000).round() / 10;

  factory BranchSummary.fromApi(Map<String, dynamic> j) => BranchSummary(
        id: '${j['branchId']}', name: '${j['name'] ?? j['branchId']}', city: '${j['city'] ?? ''}', franchise: j['model'] == 'FRANCHISE',
        royaltyPct: (j['royaltyPct'] as num?)?.toDouble() ?? 0, active: (j['active'] as num?)?.toInt() ?? 0, members: (j['members'] as num?)?.toInt() ?? 0,
        netRevenue: (j['netRevenue'] as num?)?.toDouble() ?? 0, ebitda: (j['ebitda'] as num?)?.toDouble() ?? 0,
      );
}

/// Sums several branches into one network row (owner, "All branches").
BranchSummary consolidate(List<BranchSummary> rows) => BranchSummary(
      id: 'all', name: 'All branches', city: '', franchise: false,
      active: rows.fold(0, (a, r) => a + r.active), members: rows.fold(0, (a, r) => a + r.members),
      netRevenue: rows.fold(0.0, (a, r) => a + r.netRevenue), ebitda: rows.fold(0.0, (a, r) => a + r.ebitda),
      staffPresent: rows.fold(0, (a, r) => a + r.staffPresent), staffTotal: rows.fold(0, (a, r) => a + r.staffTotal), pendingTransfers: rows.fold(0, (a, r) => a + r.pendingTransfers),
    );

/// Offline demo: last month's numbers for the three studios (same model as the web demo).
const demoBranchSummaries = [
  BranchSummary(id: 'hbl-vid', name: 'Vidyanagar', city: 'Hubballi', franchise: false, active: 286, members: 486, netRevenue: 691923, ebitda: 183500, staffPresent: 6, staffTotal: 7, pendingTransfers: 1),
  BranchSummary(id: 'hbl-gok', name: 'Gokul Road', city: 'Hubballi', franchise: false, active: 151, members: 231, netRevenue: 319034, ebitda: 46863, staffPresent: 3, staffTotal: 5, pendingTransfers: 1),
  BranchSummary(id: 'dwd-sap', name: 'Saptapur', city: 'Dharwad', franchise: true, royaltyPct: 8, active: 79, members: 143, netRevenue: 213703, ebitda: 21021, staffPresent: 3, staffTotal: 4, pendingTransfers: 1),
];

/// The demo branch manager runs Gokul Road.
const demoManagerBranch = 'hbl-gok';
