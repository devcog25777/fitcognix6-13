import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../data/models.dart';
import '../../domain/community.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

const parqKeys = ['heart', 'chest', 'dizzy', 'joint', 'bp', 'diabetes', 'pregnant', 'other'];

String parqText(AppLocalizations l, String k) => switch (k) {
      'heart' => l.parqHeart,
      'chest' => l.parqChest,
      'dizzy' => l.parqDizzy,
      'joint' => l.parqJoint,
      'bp' => l.parqBp,
      'diabetes' => l.parqDiabetes,
      'pregnant' => l.parqPregnant,
      _ => l.parqOther,
    };

const _goalIcons = {
  'fat_loss': Icons.local_fire_department_outlined,
  'weight_gain': Icons.monitor_weight_outlined,
  'strength': Icons.fitness_center,
  'bodybuilding': Icons.sports_gymnastics,
  'transformation': Icons.trending_up,
  'general': Icons.favorite_border,
};

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});
  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _pages = PageController();
  int _step = 0;
  final _name = TextEditingController();
  int _age = 28;
  String _gender = 'male';
  double _height = 170;
  double _weight = 70;
  Diet _diet = Diet.veg;
  String _level = 'beginner';
  String _goal = 'general';
  final Map<String, bool> _parq = {};
  // Under-18s: a parent or guardian's name, phone and consent (Phase 6).
  final _gName = TextEditingController();
  final _gPhone = TextEditingController();
  bool _gConsent = false;

  @override
  void initState() {
    super.initState();
    final p = ref.read(appProvider)?.profile;
    if (p != null && p.name != 'New member') _name.text = p.name;
  }

  @override
  void dispose() {
    _pages.dispose();
    _name.dispose();
    _gName.dispose();
    _gPhone.dispose();
    super.dispose();
  }

  bool get _flagged => _parq.values.any((v) => v);
  bool get _guardianOk => guardianValid(_age, name: _gName.text, phone: _gPhone.text, consent: _gConsent);
  bool get _canNext => switch (_step) { 0 => _name.text.trim().length >= 2 && _guardianOk, 2 => _parq.length == parqKeys.length, _ => true };

  void _go(int to) {
    HapticFeedback.selectionClick();
    setState(() => _step = to);
    _pages.animateToPage(to, duration: const Duration(milliseconds: 420), curve: Curves.easeOutCubic);
  }

  void _finish() {
    HapticFeedback.heavyImpact();
    final s = ref.read(appProvider)!;
    if (_age < 18) ref.read(appProvider.notifier).setGuardian(name: _gName.text, phone: _gPhone.text, consent: _gConsent);
    ref.read(appProvider.notifier).completeOnboarding(
          name: _name.text,
          phone: s.profile.phone,
          age: _age,
          gender: _gender,
          heightCm: _height,
          weightKg: _weight,
          diet: _diet,
          level: _level,
          goal: _goal,
          parq: Map.of(_parq),
        );
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final steps = [l.onbStep1, l.onbStep2, l.onbStep3, l.onbStep4];
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 6),
            child: Row(children: [
              if (_step > 0) IconButton(onPressed: () => _go(_step - 1), icon: const Icon(Icons.arrow_back)) else const BrandMark(),
              const Gap(12),
              Expanded(
                child: Row(children: [
                  for (var i = 0; i < 4; i++)
                    Expanded(
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 300),
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        height: 4,
                        decoration: BoxDecoration(color: i <= _step ? FcColors.volt : fc.surface2, borderRadius: BorderRadius.circular(9)),
                      ),
                    ),
                ]),
              ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 8, 24, 0),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text('${_step + 1}/4 · ${steps[_step]}'.toUpperCase(), style: context.tt.labelSmall),
            ),
          ),
          Expanded(
            child: PageView(
              controller: _pages,
              physics: const NeverScrollableScrollPhysics(),
              children: [_about(l), _goals(l), _health(l), _language(l)],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
            child: SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: !_canNext ? null : (_step == 3 ? _finish : () => _go(_step + 1)),
                child: Text(_step == 3 ? l.onbFinish : l.commonContinue),
              ),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _scroll(List<Widget> children) => ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 20), physics: const BouncingScrollPhysics(), children: children);

  Widget _stepper(String label, String value, VoidCallback dec, VoidCallback inc) => FcCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(children: [
          Expanded(child: Text(label, style: context.tt.bodyMedium?.copyWith(color: context.fc.text2))),
          IconButton.outlined(onPressed: dec, icon: const Icon(Icons.remove, size: 18)),
          SizedBox(width: 70, child: Center(child: Num(value, size: 26))),
          IconButton.outlined(onPressed: inc, icon: const Icon(Icons.add, size: 18)),
        ]),
      );

  Widget _about(AppLocalizations l) => _scroll([
        Text(l.onbStep1.toUpperCase(), style: context.tt.displaySmall),
        const Gap(20),
        TextField(controller: _name, onChanged: (_) => setState(() {}), textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: l.onbName)),
        const Gap(16),
        Text(l.onbGender, style: context.tt.labelMedium),
        const Gap(8),
        Seg<String>(value: _gender, options: [('male', l.onbMale), ('female', l.onbFemale), ('other', l.onbOther)], onChanged: (v) => setState(() => _gender = v)),
        const Gap(16),
        _stepper(l.onbAge, '$_age', () => setState(() => _age = (_age - 1).clamp(14, 90)), () => setState(() => _age = (_age + 1).clamp(14, 90))),
        const Gap(8),
        _stepper(l.onbHeight, _height.round().toString(), () => setState(() => _height = (_height - 1).clamp(120, 220)), () => setState(() => _height = (_height + 1).clamp(120, 220))),
        const Gap(8),
        _stepper(l.onbWeight, _weight.toStringAsFixed(1), () => setState(() => _weight = (_weight - 0.5).clamp(30, 250)), () => setState(() => _weight = (_weight + 0.5).clamp(30, 250))),
        if (_age < 18) ...[
          const Gap(12),
          Note('Members under 18 train only with a parent’s consent and a trainer present. ${l.privMinorDiet}', kind: NoteKind.warn),
          const Gap(10),
          Text(l.privGuardian, style: context.tt.labelMedium),
          const Gap(6),
          TextField(key: const Key('onb-guardian-name'), controller: _gName, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: l.privGuardianName)),
          const Gap(8),
          TextField(key: const Key('onb-guardian-phone'), controller: _gPhone, keyboardType: TextInputType.phone, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: l.privGuardianPhone)),
          CheckboxListTile(
            key: const Key('onb-guardian-consent'),
            contentPadding: EdgeInsets.zero,
            value: _gConsent,
            onChanged: (v) => setState(() => _gConsent = v ?? false),
            title: Text(l.privGuardianConsent, style: context.tt.bodyMedium),
          ),
        ],
        const Gap(16),
        Text(l.onbDiet, style: context.tt.labelMedium),
        const Gap(8),
        Seg<Diet>(
          value: _diet,
          options: [(Diet.veg, l.commonVeg), (Diet.egg, l.commonEgg), (Diet.nonveg, l.commonNonveg), (Diet.vegan, l.commonVegan)],
          onChanged: (v) => setState(() => _diet = v),
        ),
        const Gap(16),
        Text(l.onbLevel, style: context.tt.labelMedium),
        const Gap(8),
        Seg<String>(
          value: _level,
          options: [('beginner', l.onbBeginner), ('intermediate', l.onbIntermediate), ('advanced', l.onbAdvanced)],
          onChanged: (v) => setState(() => _level = v),
        ),
      ]);

  Widget _goals(AppLocalizations l) => _scroll([
        Text(l.onbGoalQ.toUpperCase(), style: context.tt.displaySmall),
        const Gap(20),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 12,
          crossAxisSpacing: 12,
          childAspectRatio: 1.25,
          children: [
            for (final (i, g) in _goalIcons.keys.indexed)
              Rise(
                index: i,
                child: FcCard(
                  inverse: _goal == g,
                  onTap: () => setState(() => _goal = g),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(_goalIcons[g], size: 28, color: _goal == g ? FcColors.voltInk : FcColors.volt),
                    const Spacer(),
                    Text(goalLabel(l, g).toUpperCase(), style: AppTheme.display(size: 22, color: _goal == g ? FcColors.voltInk : context.fc.text, height: 1)),
                  ]),
                ),
              ),
          ],
        ),
      ]);

  Widget _health(AppLocalizations l) => _scroll([
        Text(l.onbStep3.toUpperCase(), style: context.tt.displaySmall),
        const Gap(6),
        Text(l.onbHealthQ, style: context.tt.bodyMedium?.copyWith(color: context.fc.text2)),
        const Gap(16),
        for (final k in parqKeys)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: FcCard(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(parqText(l, k), style: context.tt.bodyMedium),
                const Gap(10),
                Seg<bool?>(value: _parq[k], options: [(false, l.onbNo), (true, l.onbYes)], onChanged: (v) => setState(() => _parq[k] = v!)),
              ]),
            ),
          ),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 250),
          child: _flagged ? Note(l.onbDoctor, kind: NoteKind.warn, key: const ValueKey('doc')) : const SizedBox.shrink(),
        ),
      ]);

  Widget _language(AppLocalizations l) {
    final lang = ref.watch(appProvider.select((s) => s?.lang ?? 'en'));
    return _scroll([
      Text(l.commonLanguage.toUpperCase(), style: context.tt.displaySmall),
      const Gap(20),
      for (final code in ['en', 'hi', 'kn'])
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: FcCard(
            inverse: lang == code,
            onTap: () => ref.read(appProvider.notifier).setLang(code),
            child: Row(children: [
              Text(langLabel[code]!, style: AppTheme.display(size: 28, color: lang == code ? FcColors.voltInk : context.fc.text, height: 1)),
              const Spacer(),
              if (lang == code) const Icon(Icons.check_circle, color: FcColors.voltInk),
            ]),
          ),
        ),
    ]);
  }
}
