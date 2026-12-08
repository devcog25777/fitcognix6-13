import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/api/api.dart';
import '../../domain/community.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

/// Privacy centre (Phase 6, DPDP Act 2023): dated consents, guardian consent for under-18s,
/// download my data and delete my account. Withdrawing AI consent pauses every AI feature.
class PrivacyScreen extends ConsumerWidget {
  const PrivacyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final c = ref.read(appProvider.notifier);
    final rows = [
      ('health', l.privHealth, Icons.favorite_border),
      ('photos', l.privPhotos, Icons.photo_camera_outlined),
      ('ai', l.privAi, Icons.auto_awesome),
      ('marketing', l.privMarketing, Icons.campaign_outlined),
    ];
    final g = s.p6.guardian;
    return FcPage(
      title: l.navPrivacy,
      slivers: [
        Pad(child: Text(l.privIntro, style: context.tt.bodyMedium)),
        Pad(
          child: FcCard(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(children: [
              for (final (k, label, icon) in rows)
                SwitchListTile(
                  key: Key('consent-$k'),
                  secondary: Icon(icon),
                  title: Text(label),
                  subtitle: Text(l.privSince(s.p6.consents[k]?.at.isNotEmpty == true ? fmtDate(s.p6.consents[k]!.at, 'd MMM yyyy') : '—')),
                  value: s.p6.consent(k),
                  onChanged: (v) async {
                    try {
                      await c.setConsent(k, v);
                    } on ApiException catch (e) {
                      if (context.mounted) toast(context, e.message);
                    }
                  },
                ),
            ]),
          ),
        ),
        if (!s.p6.aiAllowed) Pad(child: Note(l.privAiOff, kind: NoteKind.warn)),
        if (c.isMinor) ...[
          Pad(child: Note(l.privMinorDiet, kind: NoteKind.info)),
          Pad(
            child: FcCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(l.privGuardian, icon: Icons.family_restroom),
                if (g != null && g.consent)
                  Text('${g.name} · ${g.phone} · ${fmtDate(g.at, 'd MMM yyyy')}', style: context.tt.bodyMedium)
                else ...[
                  Text(l.privGuardianNeeded, style: context.tt.bodyMedium),
                  const Gap(8),
                  OutlinedButton(onPressed: () => showGuardianSheet(context, ref), child: Text(l.privGuardian)),
                ],
              ]),
            ),
          ),
        ],
        Pad(
          child: OutlinedButton.icon(
            key: const Key('privacy-export'),
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            onPressed: () async {
              try {
                final data = await c.exportData();
                final text = const JsonEncoder.withIndent('  ').convert(data);
                await Clipboard.setData(ClipboardData(text: text));
                if (context.mounted) toast(context, l.privExported((utf8.encode(text).length / 1024).toStringAsFixed(1)));
              } on ApiException catch (e) {
                if (context.mounted) toast(context, e.message);
              }
            },
            icon: const Icon(Icons.download_outlined),
            label: Text(l.privExport),
          ),
        ),
        Pad(
          child: FilledButton.tonalIcon(
            key: const Key('privacy-delete'),
            style: FilledButton.styleFrom(backgroundColor: FcColors.danger.withValues(alpha: 0.14), foregroundColor: FcColors.danger, minimumSize: const Size.fromHeight(48)),
            onPressed: () => _confirmDelete(context, ref),
            icon: const Icon(Icons.delete_forever_outlined),
            label: Text(l.privDelete),
          ),
        ),
      ],
    );
  }

  Future<void> _confirmDelete(BuildContext context, WidgetRef ref) async {
    final l = context.l;
    final typed = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, set) => AlertDialog(
          title: Text(l.privDelete),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(l.privDeleteBody),
            const Gap(12),
            TextField(key: const Key('delete-confirm'), controller: typed, autofocus: true, onChanged: (_) => set(() {}), decoration: const InputDecoration(hintText: 'DELETE')),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l.commonCancel)),
            FilledButton(
              key: const Key('delete-go'),
              style: FilledButton.styleFrom(backgroundColor: FcColors.danger),
              onPressed: typed.text.trim() == 'DELETE' ? () => Navigator.pop(ctx, true) : null,
              child: Text(l.privDelete),
            ),
          ],
        ),
      ),
    );
    if (ok != true || !context.mounted) return;
    try {
      Navigator.of(context).popUntil((r) => r.isFirst);
      await ref.read(appProvider.notifier).deleteAccount();
    } on ApiException catch (e) {
      if (context.mounted) toast(context, e.message);
    }
  }
}

/// Guardian name, phone and consent for a member under 18. Returns true when saved.
Future<bool> showGuardianSheet(BuildContext context, WidgetRef ref) async {
  final l = context.l;
  final name = TextEditingController();
  final phone = TextEditingController();
  var consent = false;
  final saved = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, set) {
        final ok = guardianValid(ref.read(appProvider)!.profile.age, name: name.text, phone: phone.text, consent: consent);
        return Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.viewInsetsOf(ctx).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(l.privGuardian, style: ctx.tt.titleLarge),
            const Gap(6),
            Text(l.privGuardianNeeded, style: ctx.tt.bodySmall),
            const Gap(12),
            TextField(key: const Key('guardian-name'), controller: name, onChanged: (_) => set(() {}), decoration: InputDecoration(labelText: l.privGuardianName)),
            const Gap(8),
            TextField(key: const Key('guardian-phone'), controller: phone, keyboardType: TextInputType.phone, onChanged: (_) => set(() {}), decoration: InputDecoration(labelText: l.privGuardianPhone, hintText: '+91 98450 00000')),
            CheckboxListTile(key: const Key('guardian-consent'), contentPadding: EdgeInsets.zero, value: consent, onChanged: (v) => set(() => consent = v ?? false), title: Text(l.privGuardianConsent)),
            FilledButton(
              key: const Key('guardian-save'),
              onPressed: !ok
                  ? null
                  : () async {
                      await ref.read(appProvider.notifier).setGuardian(name: name.text, phone: phone.text, consent: consent);
                      if (ctx.mounted) Navigator.pop(ctx, true);
                    },
              child: Text(l.commonSave),
            ),
          ]),
        );
      },
    ),
  );
  return saved == true;
}
