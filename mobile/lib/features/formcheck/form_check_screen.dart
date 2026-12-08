import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_mlkit_pose_detection/google_mlkit_pose_detection.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../domain/form_engine.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

/// Camera form check: on-device ML Kit pose detection feeds the [FormTracker]
/// (9 exercises, per-rep faults, plank hold timer). Frames never leave the phone;
/// only the session summary is saved.
class FormCheckScreen extends ConsumerStatefulWidget {
  const FormCheckScreen({super.key});
  @override
  ConsumerState<FormCheckScreen> createState() => _FormCheckScreenState();
}

class _FormCheckScreenState extends ConsumerState<FormCheckScreen> with WidgetsBindingObserver {
  String _mode = 'squat';
  late FormTracker _counter = FormTracker(_mode);
  CameraController? _camera;
  PoseDetector? _detector;
  bool _busy = false;
  bool _seen = false;
  String? _error;

  bool get _supported => !kIsWeb && (Platform.isAndroid || Platform.isIOS);
  bool get _running => _camera?.value.isStreamingImages ?? false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive || state == AppLifecycleState.paused) unawaited(_stop());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_stop());
    super.dispose();
  }

  Future<void> _start() async {
    setState(() => _error = null);
    try {
      final cams = await availableCameras();
      if (cams.isEmpty) throw CameraException('none', 'No camera found');
      final cam = cams.firstWhere((c) => c.lensDirection == CameraLensDirection.front, orElse: () => cams.first);
      final ctl = CameraController(
        cam,
        ResolutionPreset.medium,
        enableAudio: false,
        imageFormatGroup: Platform.isAndroid ? ImageFormatGroup.nv21 : ImageFormatGroup.bgra8888,
      );
      await ctl.initialize();
      _detector ??= PoseDetector(options: PoseDetectorOptions(mode: PoseDetectionMode.stream));
      await ctl.startImageStream((img) => _onFrame(img, cam));
      if (!mounted) {
        await ctl.dispose();
        return;
      }
      setState(() => _camera = ctl);
    } on CameraException catch (e) {
      setState(() => _error = e.description ?? e.code);
    }
  }

  Future<void> _stop() async {
    final c = _camera;
    _camera = null;
    if (c != null) {
      if (c.value.isStreamingImages) await c.stopImageStream();
      await c.dispose();
    }
    await _detector?.close();
    _detector = null;
    if (mounted) setState(() {});
  }

  InputImage? _toInputImage(CameraImage img, CameraDescription cam) {
    final rotation = InputImageRotationValue.fromRawValue(cam.sensorOrientation);
    final format = InputImageFormatValue.fromRawValue(img.format.raw as int);
    if (rotation == null || format == null || img.planes.isEmpty) return null;
    if (Platform.isAndroid && format != InputImageFormat.nv21) return null;
    if (Platform.isIOS && format != InputImageFormat.bgra8888) return null;
    final plane = img.planes.first;
    return InputImage.fromBytes(
      bytes: plane.bytes,
      metadata: InputImageMetadata(size: Size(img.width.toDouble(), img.height.toDouble()), rotation: rotation, format: format, bytesPerRow: plane.bytesPerRow),
    );
  }

  Future<void> _onFrame(CameraImage img, CameraDescription cam) async {
    final det = _detector;
    if (_busy || det == null) return;
    _busy = true;
    try {
      final input = _toInputImage(img, cam);
      if (input == null) return;
      final poses = await det.processImage(input);
      if (!mounted) return;
      final lm = poses.isEmpty
          ? const <String, Pt>{}
          : {for (final e in poses.first.landmarks.entries) e.key.name: Pt(e.value.x, e.value.y, e.value.likelihood)};
      final counted = _counter.update(bodyFromLandmarks(lm), DateTime.now().millisecondsSinceEpoch.toDouble());
      if (counted) unawaited(HapticFeedback.mediumImpact());
      setState(() => _seen = _counter.seen);
    } catch (e) {
      debugPrint('form check frame: $e');
    } finally {
      _busy = false;
    }
  }

  Future<void> _save() async {
    final sum = _counter.summary();
    if (sum.reps == 0 && sum.holdS < 5) {
      toast(context, 'Nothing to save yet.');
      return;
    }
    try {
      final saved = await ref.read(appProvider.notifier).saveFormSession(sum.toJson());
      if (!mounted) return;
      toast(context, saved ? 'Session saved — your trainer can see it.' : 'Sign in to share sessions with your trainer.');
      if (saved) setState(_counter.reset);
    } catch (e) {
      if (mounted) toast(context, 'Could not save: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    return FcPage(
      title: l.navFormcheck,
      eyebrow: 'Preview',
      slivers: [
        Pad(
          child: Wrap(spacing: 6, runSpacing: 6, children: [
            for (final e in formExercises)
              ChoiceChip(
                label: Text(e.label),
                selected: e.id == _mode,
                onSelected: (_) => setState(() {
                  _mode = e.id;
                  _counter = FormTracker(e.id);
                }),
              ),
          ]),
        ),
        Pad(
          child: FcCard(
            padding: EdgeInsets.zero,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(20),
              child: AspectRatio(
                aspectRatio: 3 / 4,
                child: Stack(fit: StackFit.expand, children: [
                  if (_camera != null && _camera!.value.isInitialized)
                    CameraPreview(_camera!)
                  else
                    ColoredBox(
                      color: fc.surface2,
                      child: Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(mainAxisSize: MainAxisSize.min, children: [
                            Icon(Icons.accessibility_new, size: 64, color: fc.accentText),
                            const Gap(12),
                            Text(_supported ? _counter.cue : l.formNeedsDevice, textAlign: TextAlign.center, style: context.tt.bodyMedium),
                          ]),
                        ),
                      ),
                    ),
                  Positioned(
                    left: 16,
                    top: 16,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                      decoration: BoxDecoration(color: FcColors.volt, borderRadius: BorderRadius.circular(14)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(_mode == 'plank' ? 'HOLD' : l.formReps.toUpperCase(), style: context.tt.labelSmall?.copyWith(color: FcColors.voltInk)),
                        Text(_mode == 'plank' ? '${_counter.holdS.floor()}s' : '${_counter.reps}', key: const Key('rep-count'), style: AppTheme.display(size: 44, color: FcColors.voltInk, height: 1)),
                      ]),
                    ),
                  ),
                  if (_running)
                    Positioned(
                      left: 12,
                      right: 12,
                      bottom: 12,
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(12)),
                        child: Text(_seen ? _counter.cue : l.formNoPose, style: const TextStyle(color: Colors.white)),
                      ),
                    ),
                ]),
              ),
            ),
          ),
        ),
        if (_error != null) Pad(child: Note(_error!, kind: NoteKind.danger)),
        Pad(
          child: Row(children: [
            Expanded(
              child: FilledButton.icon(
                onPressed: !_supported ? null : (_running ? _stop : _start),
                icon: Icon(_running ? Icons.stop : Icons.videocam_outlined),
                label: Text(_running ? l.formStop : l.formStart),
              ),
            ),
            const Gap(10),
            OutlinedButton(onPressed: () => setState(_counter.reset), child: const Icon(Icons.restart_alt)),
          ]),
        ),
        Pad(child: _SummaryCard(tracker: _counter, onSave: _save)),
        Pad(child: Note(l.formPrivacy, kind: NoteKind.ok)),
      ],
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.tracker, required this.onSave});
  final FormTracker tracker;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    final sum = tracker.summary();
    final hold = tracker.spec.id == 'plank';
    final recent = tracker.records.reversed.take(5).toList();
    return FcCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tracker.spec.label, icon: Icons.insights_outlined),
        Text(
          hold
              ? '${sum.holdS}s in good form'
              : '${sum.goodReps} of ${sum.reps} reps clean${sum.avgTempoS != null ? ' · ${sum.avgTempoS}s per rep' : ''}',
          style: context.tt.titleMedium,
        ),
        if (sum.topFault != null) ...[
          const Gap(4),
          Text('Focus: ${faultCues[sum.topFault] ?? sum.topFault}', style: context.tt.bodySmall),
        ],
        for (final r in recent)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text('Rep ${r.n} · ${r.durationS}s · ${r.deepest}° · ${r.fault ?? 'clean'}', style: context.tt.bodySmall),
          ),
        const Gap(10),
        OutlinedButton.icon(onPressed: onSave, icon: const Icon(Icons.save_outlined), label: const Text('Save session')),
        const Gap(6),
        Text(tracker.spec.setup, style: context.tt.bodySmall),
      ]),
    );
  }
}
