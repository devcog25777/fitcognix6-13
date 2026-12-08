import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../core/theme.dart';

/// Page shell: large condensed display title that collapses on scroll, like the web topbar.
class FcPage extends StatelessWidget {
  const FcPage({super.key, required this.title, this.eyebrow, this.actions, required this.slivers, this.onRefresh, this.leading, this.fab});
  final String title;
  final String? eyebrow;
  final List<Widget>? actions;
  final List<Widget> slivers;
  final Future<void> Function()? onRefresh;
  final Widget? leading;
  final Widget? fab;

  @override
  Widget build(BuildContext context) {
    final fc = context.fc;
    final scroll = CustomScrollView(
      physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
      slivers: [
        SliverAppBar(
          pinned: true,
          expandedHeight: eyebrow == null ? 104 : 120,
          backgroundColor: fc.bg,
          surfaceTintColor: Colors.transparent,
          leading: leading,
          automaticallyImplyLeading: leading == null,
          actions: [...?actions, const SizedBox(width: 8)],
          flexibleSpace: LayoutBuilder(builder: (context, c) {
            final top = MediaQuery.paddingOf(context).top;
            final t = ((c.maxHeight - top - kToolbarHeight) / ((eyebrow == null ? 104 : 120) - kToolbarHeight)).clamp(0.0, 1.0);
            return Stack(fit: StackFit.expand, children: [
              Positioned(
                left: 20 + (1 - t) * (Navigator.of(context).canPop() || leading != null ? 36 : 0),
                right: 72,
                bottom: 12 + t * 4,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  if (eyebrow != null)
                    Opacity(opacity: t, child: Text(eyebrow!.toUpperCase(), style: context.tt.labelSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
                  Text(title.toUpperCase(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTheme.display(size: 22 + 14 * t, color: fc.text, height: 1.05)),
                ]),
              ),
            ]);
          }),
        ),
        ...slivers,
        const SliverToBoxAdapter(child: SizedBox(height: 110)),
      ],
    );
    return Scaffold(
      floatingActionButton: fab,
      body: onRefresh == null ? scroll : RefreshIndicator(onRefresh: onRefresh!, color: FcColors.voltInk, backgroundColor: FcColors.volt, child: scroll),
    );
  }
}

/// Horizontal page padding wrapper for sliver content.
class Pad extends StatelessWidget {
  const Pad({super.key, required this.child, this.top = 0, this.bottom = 12});
  final Widget child;
  final double top, bottom;
  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: EdgeInsets.fromLTRB(16, top, 16, bottom),
        sliver: SliverToBoxAdapter(child: child),
      );
}

class FcCard extends StatelessWidget {
  const FcCard({super.key, required this.child, this.padding = const EdgeInsets.all(18), this.onTap, this.inverse = false, this.color, this.gradient});
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final bool inverse;
  final Color? color;
  final Gradient? gradient;

  @override
  Widget build(BuildContext context) {
    final fc = context.fc;
    final bg = inverse ? FcColors.volt : color ?? fc.surface;
    return Material(
      color: Colors.transparent,
      child: Ink(
        decoration: BoxDecoration(
          color: gradient == null ? bg : null,
          gradient: gradient,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: inverse ? FcColors.volt : fc.line),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap == null
              ? null
              : () {
                  HapticFeedback.selectionClick();
                  onTap!();
                },
          child: Padding(padding: padding, child: inverse ? DefaultTextStyle.merge(style: const TextStyle(color: FcColors.voltInk), child: child) : child),
        ),
      ),
    );
  }
}

class CardTitle extends StatelessWidget {
  const CardTitle(this.text, {super.key, this.icon, this.trailing, this.color});
  final String text;
  final IconData? icon;
  final Widget? trailing;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final c = color ?? context.fc.text2;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(children: [
        if (icon != null) ...[Icon(icon, size: 16, color: c), const SizedBox(width: 8)],
        Expanded(child: Text(text.toUpperCase(), style: context.tt.labelSmall?.copyWith(color: c, letterSpacing: 1.3))),
        ?trailing,
      ]),
    );
  }
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 8, 4, 10),
        child: Row(children: [
          Expanded(child: Text(text.toUpperCase(), style: AppTheme.display(size: 18, color: context.fc.text, height: 1))),
          ?trailing,
        ]),
      );
}

/// Big tabular number in the display face.
class Num extends StatelessWidget {
  const Num(this.text, {super.key, this.size = 34, this.color, this.unit});
  final String text;
  final double size;
  final Color? color;
  final String? unit;
  @override
  Widget build(BuildContext context) {
    final c = color ?? context.fc.text;
    return Text.rich(
      TextSpan(children: [
        TextSpan(text: text, style: AppTheme.display(size: size, color: c, height: 1).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
        if (unit != null) TextSpan(text: ' $unit', style: context.tt.bodySmall?.copyWith(color: context.fc.text3)),
      ]),
    );
  }
}

/// Animated progress ring (calories, protein, rep counts).
class Ring extends StatelessWidget {
  const Ring({super.key, required this.value, this.size = 120, this.stroke = 11, this.color = FcColors.volt, this.child, this.track});
  final double value; // 0..1 (can exceed 1)
  final double size, stroke;
  final Color color;
  final Color? track;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: value.isFinite ? value : 0),
      duration: const Duration(milliseconds: 1100),
      curve: Curves.easeOutCubic,
      builder: (context, v, _) => SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _RingPainter(v, stroke, color, track ?? context.fc.surface2),
          child: Center(child: child),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter(this.v, this.stroke, this.color, this.track);
  final double v, stroke;
  final Color color, track;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final r = rect.deflate(stroke / 2);
    canvas.drawArc(r, 0, math.pi * 2, false, Paint()
      ..color = track
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke);
    final sweep = math.pi * 2 * v.clamp(0.0, 1.0);
    if (sweep <= 0) return;
    final over = v > 1;
    canvas.drawArc(
      r,
      -math.pi / 2,
      sweep,
      false,
      Paint()
        ..shader = SweepGradient(
          startAngle: -math.pi / 2,
          endAngle: math.pi * 1.5,
          colors: [color.withValues(alpha: 0.55), over ? FcColors.warn : color],
          transform: const GradientRotation(-math.pi / 2),
        ).createShader(r)
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeWidth = stroke,
    );
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.v != v || old.color != color || old.track != track;
}

class Bar extends StatelessWidget {
  const Bar({super.key, required this.value, this.color = FcColors.volt, this.height = 6});
  final double value;
  final Color color;
  final double height;
  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(99),
        child: Stack(children: [
          Container(height: height, color: context.fc.surface2),
          TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: value.clamp(0, 1)),
            duration: const Duration(milliseconds: 900),
            curve: Curves.easeOutCubic,
            builder: (_, v, _) => FractionallySizedBox(widthFactor: v, child: Container(height: height, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(99)))),
          ),
        ]),
      );
}

class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color, this.filled = false, this.icon});
  final String text;
  final Color? color;
  final bool filled;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final c = color ?? context.fc.text2;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: filled ? c : c.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: filled ? c : c.withValues(alpha: 0.28)),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: 12, color: filled ? FcColors.voltInk : c), const SizedBox(width: 4)],
        Flexible(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.labelMedium?.copyWith(fontSize: 11, color: filled ? FcColors.voltInk : c, letterSpacing: 0.2))),
      ]),
    );
  }
}

enum NoteKind { info, warn, danger, ok }

class Note extends StatelessWidget {
  const Note(this.text, {super.key, this.kind = NoteKind.info, this.title});
  final String text;
  final String? title;
  final NoteKind kind;
  @override
  Widget build(BuildContext context) {
    final (color, icon) = switch (kind) {
      NoteKind.warn => (FcColors.warn, Icons.shield_outlined),
      NoteKind.danger => (FcColors.danger, Icons.health_and_safety_outlined),
      NoteKind.ok => (FcColors.ok, Icons.check_circle_outline),
      NoteKind.info => (context.fc.text2, Icons.info_outline),
    };
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.09),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 18, color: color),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) Text(title!, style: context.tt.titleSmall?.copyWith(color: color)),
            Text(text, style: context.tt.bodyMedium?.copyWith(color: context.fc.text, height: 1.45)),
          ]),
        ),
      ]),
    );
  }
}

/// Segmented pill selector used for tabs inside cards (diet filters, modes, ranges).
class Seg<T> extends StatelessWidget {
  const Seg({super.key, required this.value, required this.options, required this.onChanged, this.scroll = false});
  final T value;
  final List<(T, String)> options;
  final ValueChanged<T> onChanged;
  final bool scroll;

  @override
  Widget build(BuildContext context) {
    final fc = context.fc;
    final items = [
        for (final (v, label) in options)
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: GestureDetector(
              onTap: () {
                HapticFeedback.selectionClick();
                onChanged(v);
              },
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOut,
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                decoration: BoxDecoration(
                  color: v == value ? FcColors.volt : fc.surface2,
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: v == value ? FcColors.volt : fc.line),
                ),
                child: Text(label, style: context.tt.labelMedium?.copyWith(color: v == value ? FcColors.voltInk : fc.text2, fontSize: 12.5)),
              ),
            ),
          ),
    ];
    return scroll
        ? SingleChildScrollView(scrollDirection: Axis.horizontal, physics: const BouncingScrollPhysics(), child: Row(mainAxisSize: MainAxisSize.min, children: items))
        : Wrap(runSpacing: 6, children: items);
  }
}

/// Fades and lifts its child in, staggered by [index]. Used for list entrances.
class Rise extends StatelessWidget {
  const Rise({super.key, required this.child, this.index = 0});
  final Widget child;
  final int index;
  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 420 + math.min(index, 8) * 70),
      curve: Curves.easeOutCubic,
      builder: (context, t, child) => Opacity(opacity: t, child: Transform.translate(offset: Offset(0, (1 - t) * 18), child: child)),
      child: child,
    );
  }
}

class Avatar extends StatelessWidget {
  const Avatar(this.initials, {super.key, this.size = 40, this.highlight = false});
  final String initials;
  final double size;
  final bool highlight;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: highlight ? FcColors.volt : context.fc.surface2,
          shape: BoxShape.circle,
          border: Border.all(color: highlight ? FcColors.volt : context.fc.line),
        ),
        child: Text(initials, style: AppTheme.display(size: size * 0.42, color: highlight ? FcColors.voltInk : context.fc.text, height: 1)),
      );
}

class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 28});
  final double size;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: FcColors.volt, borderRadius: BorderRadius.circular(size * 0.18)),
        child: Text('F', style: AppTheme.display(size: size * 0.7, color: FcColors.voltInk, weight: FontWeight.w800, height: 1)),
      );
}

void toast(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), duration: const Duration(seconds: 3)));
}

class Gap extends StatelessWidget {
  const Gap(this.size, {super.key});
  final double size;
  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: size);
}
