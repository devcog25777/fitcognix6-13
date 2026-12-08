import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/models.dart';
import '../../domain/community.dart';
import '../../state/app_controller.dart';
import '../../widgets/charts.dart';
import '../../widgets/ui.dart';

class ProgressScreen extends ConsumerStatefulWidget {
  const ProgressScreen({super.key});
  @override
  ConsumerState<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends ConsumerState<ProgressScreen> {
  String _metric = 'weight';

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final p = s.profile;
    final body = s.body;
    final latest = body.isNotEmpty ? body.last : BodyEntry(date: todayIso(), weightKg: p.weightKg);
    final first = body.isNotEmpty ? body.first : latest;
    final b = bmi(latest.weightKg, p.heightCm);
    double bf(BodyEntry e) => e.waistCm != null && e.neckCm != null ? navyBodyFat(p.gender, p.heightCm, e.waistCm!, e.neckCm!, e.hipCm) : double.nan;
    final fat = bf(latest);
    final lean = fat.isNaN ? double.nan : latest.weightKg * (1 - fat / 100);
    final series = <double>[];
    final labels = <String>[];
    for (final e in body) {
      final v = switch (_metric) { 'waist' => e.waistCm, 'bf' => bf(e), 'bmi' => bmi(e.weightKg, p.heightCm), _ => e.weightKg };
      if (v == null || v.isNaN) continue;
      series.add(double.parse(v.toStringAsFixed(1)));
      labels.add(fmtDate(e.date, 'd/M'));
    }
    final delta = latest.weightKg - first.weightKg;
    // Body-composition scans (Phase 6): only the check-ins that have scanner values.
    final scans = body.where((e) => e.muscleKg != null || e.visceralFat != null).toList();
    final lastScan = scans.isEmpty ? null : scans.last;
    final firstScan = scans.isEmpty ? null : scans.first;
    final muscleChange = scans.length > 1 && firstScan!.muscleKg != null && lastScan!.muscleKg != null ? lastScan.muscleKg! - firstScan.muscleKg! : null;
    final band = lastScan?.visceralFat == null ? null : visceralBand(lastScan!.visceralFat!);

    return FcPage(
      title: l.navProgress,
      eyebrow: '${body.length} check-ins',
      fab: FloatingActionButton.extended(
        backgroundColor: FcColors.volt,
        foregroundColor: FcColors.voltInk,
        onPressed: () => _addEntry(context, latest),
        icon: const Icon(Icons.add),
        label: Text(l.progAddEntry),
      ),
      slivers: [
        Pad(
          child: Rise(
            child: Row(children: [
              Expanded(child: _tile(context, l.dashWeight, latest.weightKg.toStringAsFixed(1), 'kg', '${delta <= 0 ? '' : '+'}${delta.toStringAsFixed(1)} kg', delta <= 0 ? FcColors.ok : FcColors.warn)),
              const Gap(10),
              Expanded(child: _tile(context, l.progBmi, b.toStringAsFixed(1), '', bmiBand(b), b < 23 && b >= 18.5 ? FcColors.ok : FcColors.warn)),
            ]),
          ),
        ),
        Pad(
          child: Rise(
            index: 1,
            child: Row(children: [
              Expanded(child: _tile(context, l.progBodyFat, fat.isNaN ? '—' : fat.toStringAsFixed(1), '%', 'US Navy', fc.text3)),
              const Gap(10),
              Expanded(child: _tile(context, l.progLean, lean.isNaN ? '—' : lean.toStringAsFixed(1), 'kg', 'est.', fc.text3)),
            ]),
          ),
        ),
        Pad(
          child: Rise(
            index: 2,
            child: FcCard(
              key: const Key('body-comp'),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(l.progBodyComp, icon: Icons.monitor_weight_outlined, trailing: lastScan == null ? null : Text(fmtDate(lastScan.date), style: context.tt.bodySmall)),
                if (lastScan == null)
                  Text(l.progNoScan, style: context.tt.bodySmall)
                else ...[
                  Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(l.progMuscle.toUpperCase(), style: context.tt.labelSmall),
                        Num(lastScan.muscleKg?.toStringAsFixed(1) ?? '—', unit: 'kg', size: 28),
                        if (muscleChange != null)
                          Text(l.progSinceFirst('${muscleChange >= 0 ? '+' : ''}${muscleChange.toStringAsFixed(1)} kg'),
                              style: context.tt.labelMedium?.copyWith(color: muscleChange >= 0 ? FcColors.ok : FcColors.warn)),
                      ]),
                    ),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(l.progVisceral.toUpperCase(), style: context.tt.labelSmall),
                        Num(lastScan.visceralFat?.toStringAsFixed(0) ?? '—', size: 28),
                        if (band != null)
                          Text(
                            switch (band) { 'healthy' => l.progBandHealthy, 'upper' => l.progBandUpper, _ => l.progBandHigh },
                            style: context.tt.labelMedium?.copyWith(color: band == 'healthy' ? FcColors.ok : band == 'upper' ? FcColors.warn : FcColors.danger),
                          ),
                      ]),
                    ),
                  ]),
                  if (scans.where((e) => e.visceralFat != null).length > 1) ...[
                    const Gap(12),
                    // Visceral fat on each scan that exists; the healthy band is 1–9.
                    Wrap(spacing: 6, runSpacing: 6, children: [
                      for (final e in scans.where((e) => e.visceralFat != null))
                        Tag('${fmtDate(e.date, 'd/M')} · ${e.visceralFat!.toStringAsFixed(0)}',
                            color: e.visceralFat! <= 9 ? FcColors.ok : e.visceralFat! <= 12 ? FcColors.warn : FcColors.danger),
                    ]),
                  ],
                ],
              ]),
            ),
          ),
        ),
        Pad(
          child: Rise(
            index: 2,
            child: FcCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Seg<String>(
                  value: _metric,
                  scroll: true,
                  options: [('weight', l.dashWeight), ('waist', 'Waist'), ('bf', l.progBodyFat), ('bmi', l.progBmi)],
                  onChanged: (v) => setState(() => _metric = v),
                ),
                const Gap(16),
                series.length < 2
                    ? SizedBox(height: 160, child: Center(child: Text(l.progAddEntry, style: context.tt.bodySmall)))
                    : TrendLine(values: series, labels: labels, height: 190, showDots: true, color: _metric == 'bf' ? FcColors.warn : FcColors.volt),
              ]),
            ),
          ),
        ),
        Pad(
          child: Rise(
            index: 3,
            child: FcCard(
              child: Column(children: [
                CardTitle(l.progMeasurements, icon: Icons.straighten, trailing: Text('${fmtDate(first.date)} → ${fmtDate(latest.date)}', style: context.tt.bodySmall)),
                for (final (name, a, z) in [
                  ('Chest', first.chestCm, latest.chestCm),
                  ('Waist', first.waistCm, latest.waistCm),
                  ('Hip', first.hipCm, latest.hipCm),
                  ('Arm', first.armCm, latest.armCm),
                  ('Thigh', first.thighCm, latest.thighCm),
                  ('Neck', first.neckCm, latest.neckCm),
                ])
                  if (z != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 7),
                      child: Row(children: [
                        Expanded(child: Text(name, style: context.tt.bodyMedium)),
                        Text('${a?.toStringAsFixed(1) ?? '—'} → ', style: context.tt.bodySmall),
                        Num(z.toStringAsFixed(1), size: 20, unit: 'cm'),
                        const Gap(10),
                        SizedBox(
                          width: 56,
                          child: Text(
                            a == null ? '' : '${z - a > 0 ? '+' : ''}${(z - a).toStringAsFixed(1)}',
                            textAlign: TextAlign.right,
                            style: context.tt.labelMedium?.copyWith(color: a == null ? fc.text3 : ((z - a) <= 0) == (name != 'Arm') ? FcColors.ok : FcColors.warn),
                          ),
                        ),
                      ]),
                    ),
              ]),
            ),
          ),
        ),
        Pad(child: SectionLabel(l.progPhotos, trailing: TextButton.icon(onPressed: () => _addPhoto(context), icon: const Icon(Icons.add_a_photo_outlined, size: 18), label: Text(l.progAddPhoto)))),
        Pad(child: Note(l.progPhotosNote, kind: NoteKind.ok)),
        if (s.photos.isNotEmpty)
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver: SliverGrid.count(
              crossAxisCount: 3,
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 0.75,
              children: [
                for (final ph in s.photos)
                  GestureDetector(
                    onLongPress: () => _deletePhoto(context, ph),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(14),
                      child: Stack(fit: StackFit.expand, children: [
                        Image.file(File(ph.path), fit: BoxFit.cover, errorBuilder: (_, _, _) => Container(color: fc.surface2, child: const Icon(Icons.broken_image_outlined))),
                        Positioned(
                          left: 6,
                          bottom: 6,
                          child: Tag(fmtDate(ph.date), color: Colors.white),
                        ),
                      ]),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _tile(BuildContext context, String label, String v, String unit, String sub, Color subColor) => FcCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label.toUpperCase(), style: context.tt.labelSmall),
          const Gap(6),
          Num(v, unit: unit, size: 34),
          const Gap(2),
          Text(sub, style: context.tt.labelMedium?.copyWith(color: subColor)),
        ]),
      );

  Future<void> _addEntry(BuildContext context, BodyEntry last) async {
    final ctrl = {
      'weight': TextEditingController(text: last.weightKg.toStringAsFixed(1)),
      'waist': TextEditingController(text: last.waistCm?.toStringAsFixed(1) ?? ''),
      'neck': TextEditingController(text: last.neckCm?.toStringAsFixed(1) ?? ''),
      'hip': TextEditingController(text: last.hipCm?.toStringAsFixed(1) ?? ''),
      'chest': TextEditingController(text: last.chestCm?.toStringAsFixed(1) ?? ''),
      'arm': TextEditingController(text: last.armCm?.toStringAsFixed(1) ?? ''),
      'thigh': TextEditingController(text: last.thighCm?.toStringAsFixed(1) ?? ''),
      'muscle': TextEditingController(),
      'visceral': TextEditingController(),
    };
    String? error;
    double? n(String k) => double.tryParse(ctrl[k]!.text.replaceAll(',', '.'));
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(builder: (context, set) => Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(context.l.progAddEntry.toUpperCase(), style: context.tt.headlineMedium),
          const Gap(14),
          TextField(controller: ctrl['weight'], keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: context.l.onbWeight)),
          const Gap(10),
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 2.1,
            physics: const NeverScrollableScrollPhysics(),
            children: [
              for (final k in ['waist', 'neck', 'hip', 'chest', 'arm', 'thigh'])
                TextField(controller: ctrl[k], keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: '$k cm', isDense: true)),
            ],
          ),
          const Gap(10),
          Text(context.l.progBodyComp.toUpperCase(), style: context.tt.labelSmall),
          const Gap(6),
          Row(children: [
            Expanded(
                child: TextField(
                    key: const Key('entry-muscle'),
                    controller: ctrl['muscle'],
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: InputDecoration(labelText: '${context.l.progMuscle} kg', isDense: true))),
            const Gap(8),
            Expanded(
                child: TextField(
                    key: const Key('entry-visceral'),
                    controller: ctrl['visceral'],
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: '${context.l.progVisceral} (1–59)', isDense: true))),
          ]),
          if (error != null) ...[const Gap(8), Note(error!, kind: NoteKind.danger)],
          const Gap(16),
          FilledButton(
            key: const Key('entry-save'),
            onPressed: () {
              final w = n('weight');
              if (w == null || w < 25 || w > 300) return;
              try {
                ref.read(appProvider.notifier).addBody(BodyEntry(
                      date: todayIso(), weightKg: w, waistCm: n('waist'), neckCm: n('neck'), hipCm: n('hip'), chestCm: n('chest'), armCm: n('arm'), thighCm: n('thigh'),
                      muscleKg: n('muscle'), visceralFat: n('visceral'),
                    ));
              } on ArgumentError catch (e) {
                set(() => error = '${e.message}');
                return;
              }
              HapticFeedback.mediumImpact();
              Navigator.pop(context);
            },
            child: Text(context.l.commonSave),
          ),
        ])),
      )),
    );
  }

  Future<void> _addPhoto(BuildContext context) async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Camera'), onTap: () => Navigator.pop(context, ImageSource.camera)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Gallery'), onTap: () => Navigator.pop(context, ImageSource.gallery)),
        ]),
      ),
    );
    if (source == null) return;
    try {
      // Compressed to ~720 px JPEG like the web app; stored in the app's private documents folder.
      final x = await ImagePicker().pickImage(source: source, maxWidth: 720, maxHeight: 720, imageQuality: 78);
      if (x == null) return;
      final dir = await getApplicationDocumentsDirectory();
      final id = newId('ph');
      final dest = File('${dir.path}/progress_$id.jpg');
      await File(x.path).copy(dest.path);
      ref.read(appProvider.notifier).addPhoto(ProgressPhoto(id: id, date: todayIso(), label: '', path: dest.path));
    } catch (e) {
      if (context.mounted) toast(context, 'Could not add photo: $e');
    }
  }

  Future<void> _deletePhoto(BuildContext context, ProgressPhoto ph) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(context.l.commonDelete),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(context.l.commonCancel)), TextButton(onPressed: () => Navigator.pop(c, true), child: Text(context.l.commonDelete))],
      ),
    );
    if (ok != true) return;
    ref.read(appProvider.notifier).removePhoto(ph.id);
    try {
      await File(ph.path).delete();
    } catch (_) {}
  }
}
