import 'package:fitcognix/domain/branch_ops.dart';
import 'package:flutter_test/flutter_test.dart';

List<String> month(int p, {int a = 0, int l = 0, int h = 0, int o = 4}) => [...List.filled(p, 'P'), ...List.filled(a, 'A'), ...List.filled(l, 'L'), ...List.filled(h, 'H'), ...List.filled(o, 'O')];

void main() {
  group('multi-branch (Phase 5)', () {
    test('owner sees every branch, a manager only their own', () {
      const all = ['hbl-vid', 'hbl-gok', 'dwd-sap'];
      expect(visibleBranches(ScopeRole.owner, 'hbl-vid', all), all);
      expect(visibleBranches(ScopeRole.manager, 'hbl-gok', all, ['dwd-sap']), ['hbl-gok']);
      expect(visibleBranches(ScopeRole.admin, 'hbl-vid', all, ['dwd-sap']), ['hbl-vid', 'dwd-sap']);
    });

    test('payslip matches the web and server maths', () {
      final full = payslip(basic: 20000, allowances: 6000, ptRate: 300, marks: month(26), ptSessions: 10);
      expect(full.gross, 29000);
      expect(full.pf, 1800);
      expect(full.professionalTax, 200);
      expect(full.net, 27000);
      final lop = payslip(basic: 12000, allowances: 3000, marks: month(24, a: 2));
      expect(lop.lopDays, 2);
      expect(lop.gross, 14000);
      expect(lop.esi, 105);
    });

    test('transfer quote carries value between price tiers', () {
      final q = transferQuote(daysLeft: 60, fromMonthly: 1350, toMonthly: 1500);
      expect(q.ok, isTrue);
      expect(q.daysCarried, 54);
      expect(q.topUp, 300);
      expect(transferQuote(daysLeft: 60, fromMonthly: 1500, toMonthly: 1500, annual: true).fee, 0);
      expect(transferQuote(daysLeft: 60, fromMonthly: 1500, toMonthly: 1500, frozen: true).ok, isFalse);
    });

    test('GSTIN checksum', () {
      expect(gstinValid('27AAACR5055K1Z7'), isTrue);
      expect(gstinValid('29AAJFF4821K1Z4'), isTrue);
      expect(gstinValid('29AAJFF4821K1ZP'), isFalse);
    });

    test('network total adds branches up', () {
      final t = consolidate(demoBranchSummaries);
      expect(t.active, 286 + 151 + 79);
      expect(t.marginPct, greaterThan(15));
    });
  });
}
