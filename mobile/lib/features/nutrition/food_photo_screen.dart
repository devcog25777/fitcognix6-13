import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../data/catalog.dart';
import '../../data/models.dart';
import '../../domain/derived.dart';
import '../../domain/food_photo.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';
import 'nutrition_screen.dart';

/// Entry point from the Nutrition day log: pick camera or gallery, then review the detected items.
Future<void> startFoodPhoto(BuildContext context, WidgetRef ref, {required MealSlot slot, required String date}) async {
  final l = context.l;
  // Photo logging runs through a vision model: it stops while AI-processing consent is withdrawn.
  if (!ref.read(appProvider)!.p6.aiAllowed) {
    toast(context, l.privAiOff);
    return;
  }
  final source = await showModalBottomSheet<ImageSource>(
    context: context,
    builder: (context) => Padding(
      padding: const EdgeInsets.fromLTRB(22, 0, 22, 28),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(l.photoLog.toUpperCase(), style: context.tt.headlineMedium),
        const Gap(10),
        Note(l.photoPrivacy),
        const Gap(14),
        FilledButton.icon(key: const Key('photo-camera'), onPressed: () => Navigator.pop(context, ImageSource.camera), icon: const Icon(Icons.photo_camera_outlined), label: Text(l.photoTake)),
        const Gap(8),
        OutlinedButton.icon(key: const Key('photo-gallery'), onPressed: () => Navigator.pop(context, ImageSource.gallery), icon: const Icon(Icons.photo_library_outlined), label: Text(l.photoPick)),
      ]),
    ),
  );
  if (source == null || !context.mounted) return;
  XFile? file;
  try {
    // ~1280 px JPEG keeps uploads well under the server's 5 MB limit and is plenty for dish recognition.
    file = await ImagePicker().pickImage(source: source, maxWidth: 1280, maxHeight: 1280, imageQuality: 80);
  } on PlatformException {
    if (context.mounted) toast(context, l.photoNoCamera);
    return;
  }
  if (file == null || !context.mounted) return;
  final bytes = await file.readAsBytes();
  final name = file.name.isEmpty ? 'meal.jpg' : file.name;
  if (!context.mounted) return;
  await Navigator.of(context).push(MaterialPageRoute<void>(
    builder: (_) => FoodPhotoScreen(
      image: bytes,
      slot: slot,
      date: date,
      load: () => ref.read(appProvider.notifier).analyzeFoodPhoto(bytes, filename: name),
    ),
  ));
}

/// Review and edit what the vision model found, then log it. Every number is shown as an estimate.
class FoodPhotoScreen extends ConsumerStatefulWidget {
  const FoodPhotoScreen({super.key, required this.load, required this.slot, required this.date, this.image});
  final Future<PhotoResult> Function() load;
  final MealSlot slot;
  final String date;
  final Uint8List? image;
  @override
  ConsumerState<FoodPhotoScreen> createState() => _FoodPhotoScreenState();
}

class _FoodPhotoScreenState extends ConsumerState<FoodPhotoScreen> {
  late MealSlot _slot = widget.slot;
  PhotoResult? _result;
  List<PhotoItem> _items = [];
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _run();
  }

  Future<void> _run() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await widget.load();
      if (!mounted) return;
      setState(() {
        _result = r;
        _items = [...r.items];
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  void _log() {
    final cat = ref.read(catalogProvider);
    final rows = photoItemsToMeals(cat, _items, slot: _slot, date: widget.date, newId: () => newId('ml'));
    if (rows.isEmpty) return;
    ref.read(appProvider.notifier).addMeals(rows);
    HapticFeedback.mediumImpact();
    toast(context, context.l.photoLogged(rows.length, slotLabel(context.l, _slot)));
    Navigator.pop(context);
  }

  Future<void> _change(PhotoItem it) async {
    final food = await showModalBottomSheet<Food>(context: context, isScrollControlled: true, builder: (_) => FoodPicker(diet: ref.read(appProvider)!.profile.diet));
    if (food != null) setState(() => it.matchTo(food));
  }

  Future<void> _addMissed() async {
    final food = await showModalBottomSheet<Food>(context: context, isScrollControlled: true, builder: (_) => FoodPicker(diet: ref.read(appProvider)!.profile.diet));
    if (food == null) return;
    setState(() => _items.add(PhotoItem(name: food.name, foodId: food.id, servings: 1, serving: food.serving, portion: food.serving, kcal: 0, p: 0, c: 0, f: 0, confidence: 1)));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final cat = ref.watch(catalogProvider);
    final r = _result;
    final sum = _items.fold(Macros.zero, (a, it) => a + it.macros(cat));
    return Scaffold(
      appBar: AppBar(title: Text(l.photoReview.toUpperCase())),
      body: _loading
          ? Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                const CircularProgressIndicator(color: FcColors.volt),
                const Gap(16),
                Text(l.photoAnalyzing, key: const Key('photo-analyzing'), style: context.tt.bodyMedium),
              ]),
            )
          : _error != null
              ? ListView(padding: const EdgeInsets.all(16), children: [
                  Note(l.photoFailed, kind: NoteKind.warn),
                  const Gap(12),
                  FilledButton.icon(onPressed: _run, icon: const Icon(Icons.refresh), label: Text(l.commonRetry)),
                ])
              : ListView(
                  key: const Key('photo-review'),
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 120),
                  children: [
                    if (widget.image != null)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(16),
                        child: AspectRatio(aspectRatio: 16 / 9, child: Image.memory(widget.image!, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox())),
                      ),
                    const Gap(12),
                    Note(l.photoDisclaimer, kind: NoteKind.warn, title: l.photoEstimate),
                    if (r?.demo ?? false) ...[const Gap(8), Note(l.photoDemo)],
                    if (r?.safetyNote != null) ...[const Gap(8), Note(r!.safetyNote!, kind: NoteKind.danger)],
                    if (r?.provider != null && !(r?.demo ?? false)) Padding(padding: const EdgeInsets.only(top: 8), child: Text(l.photoVia(r!.provider!), style: context.tt.bodySmall)),
                    const Gap(14),
                    Seg<MealSlot>(value: _slot, scroll: true, options: [for (final s in MealSlot.values) (s, slotLabel(l, s))], onChanged: (v) => setState(() => _slot = v)),
                    const Gap(12),
                    if (_items.isEmpty) Note(r?.message ?? l.photoNothing),
                    for (var i = 0; i < _items.length; i++) ...[_itemCard(context, cat, _items[i], i), const Gap(10)],
                    OutlinedButton.icon(key: const Key('photo-add'), onPressed: _addMissed, icon: const Icon(Icons.add), label: Text(l.photoAddFood)),
                    const Gap(14),
                    FcCard(
                      child: Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
                        _macro(context, 'kcal', sum.kcal),
                        _macro(context, 'P', sum.p),
                        _macro(context, 'C', sum.c),
                        _macro(context, 'F', sum.f),
                      ]),
                    ),
                  ],
                ),
      bottomNavigationBar: _loading || _error != null
          ? null
          : SafeArea(
              minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
              child: FilledButton.icon(
                key: const Key('photo-log'),
                onPressed: _items.isEmpty ? null : _log,
                icon: const Icon(Icons.check),
                label: Text(l.photoLogItems(_items.length)),
              ),
            ),
    );
  }

  Widget _macro(BuildContext context, String k, double v) => Column(children: [Num('≈${v.round()}', size: 22), Text(k, style: context.tt.labelSmall)]);

  Widget _itemCard(BuildContext context, Catalog cat, PhotoItem it, int i) {
    final l = context.l;
    final food = it.foodId == null ? null : cat.foodById[it.foodId];
    final m = it.macros(cat);
    final (confText, confColor) = switch (it.level) {
      PhotoConfidence.high => (l.photoConfHigh, FcColors.ok),
      PhotoConfidence.medium => (l.photoConfMedium, FcColors.warn),
      PhotoConfidence.low => (l.photoConfLow, FcColors.danger),
    };
    final q = it.servings % 1 == 0 ? it.servings.toStringAsFixed(0) : it.servings.toStringAsFixed(2).replaceAll(RegExp(r'0$'), '');
    return FcCard(
      key: Key('photo-item-$i'),
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(food?.name ?? it.name, style: context.tt.titleMedium),
              if (it.portion.isNotEmpty) Text(it.portion, style: context.tt.bodySmall),
            ]),
          ),
          PopupMenuButton<String>(
            onSelected: (v) => v == 'change' ? _change(it) : setState(() => _items.removeAt(i)),
            itemBuilder: (_) => [
              PopupMenuItem(value: 'change', child: Text(l.photoChangeFood)),
              PopupMenuItem(value: 'remove', child: Text(l.photoRemove)),
            ],
          ),
        ]),
        const Gap(6),
        Wrap(spacing: 6, runSpacing: 6, children: [
          Tag(confText, color: confColor),
          Tag(food != null ? l.photoMatched : l.photoCustom, icon: food != null ? Icons.check : Icons.auto_awesome),
          Tag(l.photoEstimate, color: FcColors.info),
        ]),
        const Gap(8),
        Row(children: [
          IconButton.outlined(onPressed: () => setState(() => it.servings = (it.servings - 0.25).clamp(0.25, 20)), icon: const Icon(Icons.remove, size: 18)),
          Expanded(
            child: Column(children: [
              Num(q, size: 24, unit: food != null ? '× ${food.serving}' : '×'),
            ]),
          ),
          IconButton.outlined(onPressed: () => setState(() => it.servings = (it.servings + 0.25).clamp(0.25, 20)), icon: const Icon(Icons.add, size: 18)),
          const Gap(8),
        ]),
        const Gap(6),
        Text('≈ ${m.kcal.round()} kcal · P ${m.p.round()} g · C ${m.c.round()} g · F ${m.f.round()} g', style: context.tt.labelMedium),
      ]),
    );
  }
}
