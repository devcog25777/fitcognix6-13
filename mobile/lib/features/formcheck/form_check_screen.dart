import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:google_mlkit_pose_detection/google_mlkit_pose_detection.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../domain/rep_counter.dart';
import '../../widgets/ui.dart';

/// Camera form check (preview): on-device ML Kit pose detection feeds the
/// joint-angle [RepCounter]. Frames never leave the phone.
class FormCheckScreen extends StatefulWidget {
  const FormCheckScreen({super.key});
  @override
  State<FormCheckScreen> createState() => _FormCheckScreenState();
}

class _FormCheckScreenState extends State<FormCheckScreen> with WidgetsBindingObserver {
  FormMode _mode = FormMode.squat;
  late RepCounter _counter = RepCounter(_mode);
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
      final side = bestSide(lm);
      final counted = side != null && _counter.update(side);
      if (counted) HapticFeedback.mediumImpact();
      setState(() => _seen = side != null);
    } catch (e) {
      debugPrint('form check frame: $e');
    } finally {
      _busy = false;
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
          child: Seg<FormMode>(
            value: _mode,
            options: [(FormMode.squat, l.formSquat), (FormMode.pushup, l.formPushup)],
            onChanged: (m) => setState(() {
              _mode = m;
              _counter = RepCounter(m);
            }),
          ),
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
                        Text(l.formReps.toUpperCase(), style: context.tt.labelSmall?.copyWith(color: FcColors.voltInk)),
                        Text('${_counter.reps}', key: const Key('rep-count'), style: AppTheme.display(size: 44, color: FcColors.voltInk, height: 1)),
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
        Pad(child: Note(l.formPrivacy, kind: NoteKind.ok)),
      ],
    );
  }
}
