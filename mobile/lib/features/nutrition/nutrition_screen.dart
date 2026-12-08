import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/catalog.dart';
import '../../data/models.dart';
import '../../domain/derived.dart';
import '../../domain/meal_plan.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/charts.dart';
import '../../widgets/ui.dart';
import 'food_photo_screen.dart';

String slotLabel(AppLocalizations l, MealSlot s) => switch (s) {
      MealSlot.breakfast => l.nutBreakfast,
      MealSlot.lunch => l.nutLunch,
      MealSlot.snack => l.nutSnack,
      MealSlot.dinner => l.nutDinner,
    };

Color dietColor(Diet d) => switch (d) { Diet.vegan => FcColors.ok, Diet.veg => FcColors.ok, Diet.egg => FcColors.warn, Diet.nonveg => FcColors.danger };

class NutritionScreen extends ConsumerStatefulWidget {
  const NutritionScreen({super.key});
  @override
  ConsumerState<NutritionScreen> createState() => _NutritionScreenState();
}

class _NutritionScreenState extends ConsumerState<NutritionScreen> {
  int _tab = 0;
  String _date = todayIso();
  Diet? _filter;
  String _q = '';
  String _cat = 'All';
  int _planDay = weekdayIdx();
  final Set<String> _bought = {};

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    return FcPage(
      title: l.navNutrition,
      eyebrow: fmtDate(_date, 'EEEE, d MMM'),
      slivers: [
        Pad(child: Seg<int>(value: _tab, scroll: true, options: [(0, l.nutDayLog), (1, l.nutFoods), (2, l.nutPlan), (3, l.nutGrocery)], onChanged: (v) => setState(() => _tab = v))),
        ...switch (_tab) { 0 => _dayLog(context), 1 => _foods(context), 2 => _plan(context), _ => _grocery(context) },
      ],
    );
  }

  List<Widget> _dayLog(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final cat = ref.watch(catalogProvider);
    final p = s.profile;
    final meals = s.meals.where((m) => m.date == _date).toList();
    final mac = totals(cat, meals);
    final now = DateTime.now();
    final days = [for (var i = 6; i >= 0; i--) isoDate(addDays(now, -i))];
    final water = s.water[_date] ?? 0;
    return [
      Pad(
        child: SizedBox(
          height: 64,
          child: ListView(scrollDirection: Axis.horizontal, physics: const BouncingScrollPhysics(), children: [
            for (final d in days)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: GestureDetector(
                  onTap: () => setState(() => _date = d),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    width: 50,
                    decoration: BoxDecoration(
                      color: d == _date ? FcColors.volt : fc.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: d == _date ? FcColors.volt : fc.line),
                    ),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Text(fmtDate(d, 'EEE').toUpperCase(), style: context.tt.labelSmall?.copyWith(color: d == _date ? FcColors.voltInk : fc.text3, fontSize: 10)),
                      Text(fmtDate(d, 'd'), style: AppTheme.display(size: 22, color: d == _date ? FcColors.voltInk : fc.text, height: 1.1)),
                    ]),
                  ),
                ),
              ),
          ]),
        ),
      ),
      Pad(
        child: FcCard(
          child: Row(children: [
            Ring(
              value: mac.kcal / p.targetKcal,
              size: 112,
              child: Column(mainAxisSize: MainAxisSize.min, children: [Num(fmtNum(mac.kcal.round()), size: 26), Text('/ ${fmtNum(p.targetKcal)}', style: context.tt.bodySmall?.copyWith(fontSize: 10))]),
            ),
            const Gap(18),
            Expanded(
              child: Column(children: [
                _macroBar(context, l.dashProtein, mac.p, p.targetProtein.toDouble(), FcColors.info),
                _macroBar(context, l.nutCarbs, mac.c, p.targetKcal * 0.45 / 4, FcColors.volt),
                _macroBar(context, l.nutFat, mac.f, p.targetKcal * 0.27 / 9, FcColors.warn),
              ]),
            ),
          ]),
        ),
      ),
      Pad(
        child: FcCard(
          key: const Key('photo-log-button'),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          onTap: () => startFoodPhoto(context, ref, slot: _slotForNow(), date: _date),
          child: Row(children: [
            Icon(Icons.photo_camera_outlined, color: context.fc.accentText),
            const Gap(12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.photoLog, style: context.tt.titleSmall),
                Text(l.photoEstimate, style: context.tt.bodySmall),
              ]),
            ),
            Icon(Icons.chevron_right, color: context.fc.text3),
          ]),
        ),
      ),
      for (final slot in MealSlot.values) Pad(child: _slotCard(context, slot, meals.where((m) => m.slot == slot).toList(), cat)),
      Pad(
        child: FcCard(
          child: Row(children: [
            const Icon(Icons.water_drop_outlined, color: FcColors.info),
            const Gap(10),
            Expanded(child: Text('${l.dashWater} · $water / ${p.waterGoal} ${l.dashGlasses}', style: context.tt.titleSmall)),
            IconButton.outlined(onPressed: () => ref.read(appProvider.notifier).setWater(water - 1, date: _date), icon: const Icon(Icons.remove)),
            const Gap(6),
            IconButton.filled(
              style: IconButton.styleFrom(backgroundColor: FcColors.info, foregroundColor: Colors.white),
              onPressed: () => ref.read(appProvider.notifier).setWater(water + 1, date: _date),
              icon: const Icon(Icons.add),
            ),
          ]),
        ),
      ),
      Pad(
        child: FcCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CardTitle(l.nutLast7, icon: Icons.bar_chart),
            Bars(
              values: [for (final d in days) totals(cat, s.meals.where((m) => m.date == d)).kcal],
              labels: [for (final d in days) fmtDate(d, 'E').substring(0, 2)],
              target: p.targetKcal.toDouble(),
            ),
          ]),
        ),
      ),
    ];
  }

  Widget _macroBar(BuildContext context, String label, double v, double target, Color color) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(label, style: context.tt.labelMedium, maxLines: 1, overflow: TextOverflow.ellipsis)),
            const Gap(6),
            Text('${v.round()} / ${target.round()} g', style: context.tt.bodySmall),
          ]),
          const Gap(4),
          Bar(value: target == 0 ? 0 : v / target, color: color),
        ]),
      );

  Widget _slotCard(BuildContext context, MealSlot slot, List<MealLog> items, Catalog cat) {
    final l = context.l;
    final mac = totals(cat, items);
    return FcCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(slotLabel(l, slot).toUpperCase(), style: AppTheme.display(size: 20, color: context.fc.text, height: 1))),
          Text('${mac.kcal.round()} kcal · ${mac.p.round()} g', style: context.tt.bodySmall),
          IconButton(onPressed: () => _pickFood(context, slot), icon: Icon(Icons.add_circle, color: context.fc.accentText)),
        ]),
        for (final m in items)
          Dismissible(
            key: ValueKey(m.id),
            direction: DismissDirection.endToStart,
            background: Container(alignment: Alignment.centerRight, padding: const EdgeInsets.only(right: 16), child: const Icon(Icons.delete_outline, color: FcColors.danger)),
            onDismissed: (_) => ref.read(appProvider.notifier).removeMeal(m.id),
            child: ListTile(
              dense: true,
              contentPadding: const EdgeInsets.only(right: 8),
              title: Row(children: [
                Flexible(child: Text(cat.foodById[m.foodId]?.name ?? m.name ?? m.foodId ?? '—', style: context.tt.bodyMedium, overflow: TextOverflow.ellipsis)),
                if (m.source == 'photo') ...[const Gap(6), Icon(Icons.photo_camera_outlined, size: 14, color: context.fc.text3)],
              ]),
              subtitle: Text(
                cat.foodById[m.foodId] != null ? '${_qty(m.qty)} × ${cat.foodById[m.foodId]!.serving}' : '${_qty(m.qty)} × ${l.photoEstimate.toLowerCase()}',
                style: context.tt.bodySmall,
              ),
              trailing: Text('${m.source == 'photo' ? '≈' : ''}${mealMacros(cat, m).kcal.round()} kcal', style: context.tt.labelMedium),
            ),
          ),
        if (items.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('—', style: context.tt.bodySmall)),
      ]),
    );
  }

  /// Meal slot that fits the time of day, used as the default for a photo.
  MealSlot _slotForNow() {
    final h = DateTime.now().hour;
    return h < 11 ? MealSlot.breakfast : h < 16 ? MealSlot.lunch : h < 19 ? MealSlot.snack : MealSlot.dinner;
  }

  String _qty(double q) => q % 1 == 0 ? q.toStringAsFixed(0) : q.toStringAsFixed(1);

  Future<void> _pickFood(BuildContext context, MealSlot slot) async {
    final food = await showModalBottomSheet<Food>(
      context: context,
      isScrollControlled: true,
      builder: (_) => FoodPicker(diet: ref.read(appProvider)!.profile.diet),
    );
    if (food != null && context.mounted) await _addSheet(context, food, slot);
  }

  Future<void> _addSheet(BuildContext context, Food f, MealSlot initial) async {
    var slot = initial;
    var qty = 1.0;
    await showModalBottomSheet<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, set) => Padding(
          padding: const EdgeInsets.fromLTRB(22, 0, 22, 28),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(f.name.toUpperCase(), style: context.tt.headlineMedium),
            Text(f.serving, style: context.tt.bodySmall),
            const Gap(14),
            Seg<MealSlot>(value: slot, scroll: true, options: [for (final s in MealSlot.values) (s, slotLabel(context.l, s))], onChanged: (v) => set(() => slot = v)),
            const Gap(14),
            Row(children: [
              IconButton.outlined(onPressed: () => set(() => qty = (qty - 0.5).clamp(0.5, 20)), icon: const Icon(Icons.remove)),
              Expanded(child: Center(child: Num(_qty(qty), unit: context.l.nutServings, size: 34))),
              IconButton.outlined(onPressed: () => set(() => qty = (qty + 0.5).clamp(0.5, 20)), icon: const Icon(Icons.add)),
            ]),
            const Gap(10),
            Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
              _macro(context, 'kcal', f.kcal * qty),
              _macro(context, 'P', f.p * qty),
              _macro(context, 'C', f.c * qty),
              _macro(context, 'F', f.f * qty),
            ]),
            const Gap(16),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () {
                  HapticFeedback.mediumImpact();
                  ref.read(appProvider.notifier).addMeal(slot, f.id, qty, date: _date);
                  Navigator.pop(context);
                },
                child: Text(context.l.commonAdd),
              ),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _macro(BuildContext context, String k, double v) => Column(children: [Num(v.round().toString(), size: 22), Text(k, style: context.tt.labelSmall)]);

  List<Widget> _foods(BuildContext context) {
    final l = context.l;
    final cat = ref.watch(catalogProvider);
    final cats = {for (final f in cat.foods) f.cat}.toList()..sort();
    final list = cat.foods
        .where((f) => f.matches(_filter) && (_cat == 'All' || f.cat == _cat) && (_q.isEmpty || f.name.toLowerCase().contains(_q.toLowerCase())))
        .toList();
    return [
      Pad(child: TextField(onChanged: (v) => setState(() => _q = v), decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: '${l.commonSearch} · ${cat.foods.length} Indian foods'))),
      Pad(
        child: Seg<Diet?>(
          value: _filter,
          scroll: true,
          options: [(null, l.commonAll), (Diet.veg, l.commonVeg), (Diet.egg, l.commonEgg), (Diet.nonveg, l.commonNonveg), (Diet.vegan, l.commonVegan)],
          onChanged: (v) => setState(() => _filter = v),
        ),
      ),
      Pad(child: Seg<String>(value: _cat, scroll: true, options: [('All', l.commonAll), for (final c in cats) (c, c)], onChanged: (v) => setState(() => _cat = v))),
      SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        sliver: SliverList.separated(
          itemCount: list.length,
          separatorBuilder: (_, _) => const Gap(8),
          itemBuilder: (context, i) => FoodRow(food: list[i], onTap: () => _addSheet(context, list[i], MealSlot.snack)),
        ),
      ),
    ];
  }

  List<Widget> _plan(BuildContext context) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final cat = ref.watch(catalogProvider);
    final plan = buildWeekPlan(cat, s.profile.diet, s.profile.targetKcal, s.profile.targetProtein);
    final d = plan[_planDay];
    return [
      Pad(child: Seg<int>(value: _planDay, scroll: true, options: [for (var i = 0; i < 7; i++) (i, weekDays[i].substring(0, 3))], onChanged: (v) => setState(() => _planDay = v))),
      Pad(
        child: FcCard(
          inverse: true,
          child: Row(children: [
            Expanded(child: Text(d.day.toUpperCase(), style: AppTheme.display(size: 32, color: FcColors.voltInk))),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Num(fmtNum(d.kcal), size: 26, color: FcColors.voltInk, unit: 'kcal'),
              Text('${d.p} g protein', style: const TextStyle(color: FcColors.voltInk)),
            ]),
          ]),
        ),
      ),
      for (final slot in MealSlot.values)
        Pad(
          child: FcCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(slotLabel(l, slot), trailing: TextButton(
                onPressed: () {
                  for (final pk in d.meals[slot]!) {
                    ref.read(appProvider.notifier).addMeal(slot, pk.foodId, pk.qty);
                  }
                  toast(context, '${slotLabel(l, slot)} → ${l.nutDayLog}');
                },
                child: Text('+ ${l.commonToday}'),
              )),
              for (final pk in d.meals[slot]!)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(children: [
                    Expanded(child: Text(cat.foodById[pk.foodId]?.name ?? pk.foodId, style: context.tt.bodyMedium)),
                    Text('${_qty(pk.qty)} × ${cat.foodById[pk.foodId]?.serving ?? ''}', style: context.tt.bodySmall),
                  ]),
                ),
            ]),
          ),
        ),
      Pad(child: Note('Built from the FitCognix food database for your diet and targets. Your trainer can adjust it.')),
    ];
  }

  List<Widget> _grocery(BuildContext context) {
    final s = ref.watch(appProvider)!;
    final cat = ref.watch(catalogProvider);
    final items = groceryList(cat, buildWeekPlan(cat, s.profile.diet, s.profile.targetKcal, s.profile.targetProtein));
    final groups = <String, List<GroceryItem>>{};
    for (final it in items) {
      groups.putIfAbsent(it.food.cat, () => []).add(it);
    }
    return [
      Pad(child: Text('${_bought.length}/${items.length} ✓ · ${context.l.nutPlan}', style: context.tt.bodySmall)),
      for (final g in groups.entries)
        Pad(
          child: FcCard(
            padding: const EdgeInsets.fromLTRB(16, 14, 8, 6),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(g.key),
              for (final it in g.value)
                CheckboxListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  activeColor: FcColors.volt,
                  checkColor: FcColors.voltInk,
                  value: _bought.contains(it.food.id),
                  onChanged: (v) => setState(() => v! ? _bought.add(it.food.id) : _bought.remove(it.food.id)),
                  title: Text(it.food.name,
                      style: context.tt.bodyMedium?.copyWith(decoration: _bought.contains(it.food.id) ? TextDecoration.lineThrough : null)),
                  subtitle: Text('${_qty(it.servings)} × ${it.food.serving}', style: context.tt.bodySmall),
                ),
            ]),
          ),
        ),
    ];
  }
}

class FoodRow extends StatelessWidget {
  const FoodRow({super.key, required this.food, required this.onTap});
  final Food food;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => FcCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        onTap: onTap,
        child: Row(children: [
          Container(width: 10, height: 10, decoration: BoxDecoration(color: dietColor(food.diet), borderRadius: BorderRadius.circular(2))),
          const Gap(12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(food.name, style: context.tt.titleSmall),
              Text('${food.serving} · P ${food.p.round()} · C ${food.c.round()} · F ${food.f.round()}', style: context.tt.bodySmall),
            ]),
          ),
          Num('${food.kcal.round()}', size: 20, unit: 'kcal'),
        ]),
      );
}

/// Bottom-sheet food search, returns the chosen food.
class FoodPicker extends ConsumerStatefulWidget {
  const FoodPicker({super.key, required this.diet});
  final Diet diet;
  @override
  ConsumerState<FoodPicker> createState() => _FoodPickerState();
}

class _FoodPickerState extends ConsumerState<FoodPicker> {
  String _q = '';
  @override
  Widget build(BuildContext context) {
    final cat = ref.watch(catalogProvider);
    final list = cat.foods.where((f) => f.matches(widget.diet) && (_q.isEmpty || f.name.toLowerCase().contains(_q.toLowerCase()))).toList();
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.8,
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
          child: TextField(autofocus: true, onChanged: (v) => setState(() => _q = v), decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: context.l.nutAddFood)),
        ),
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
            itemCount: list.length,
            separatorBuilder: (_, _) => const Gap(8),
            itemBuilder: (context, i) => FoodRow(food: list[i], onTap: () => Navigator.pop(context, list[i])),
          ),
        ),
      ]),
    );
  }
}
