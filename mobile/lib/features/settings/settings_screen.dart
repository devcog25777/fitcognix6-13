import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/server_config.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/app_state.dart';
import '../../services/health_service.dart';
import '../../services/push.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';
import 'server_dialog.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final c = ref.read(appProvider.notifier);
    final pending = ref.watch(pendingSyncProvider);
    final server = ref.watch(apiBaseUrlProvider);
    return FcPage(
      title: l.navSettings,
      slivers: [
        Pad(
          child: FcCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(l.commonLanguage, icon: Icons.translate),
              Seg<String>(value: s.lang, options: [for (final e in langLabel.entries) (e.key, e.value)], onChanged: c.setLang),
              const Gap(20),
              CardTitle(l.commonTheme, icon: Icons.contrast),
              Seg<String>(value: s.theme, options: [('dark', l.setThemeDark), ('light', l.setThemeLight), ('system', l.setThemeSystem)], onChanged: c.setTheme),
            ]),
          ),
        ),
        Pad(
          child: FcCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(l.setDataSource, icon: Icons.cloud_outlined),
              Row(children: [
                Icon(s.source == DataSource.demo ? Icons.offline_bolt_outlined : Icons.cloud_done_outlined, color: context.fc.accentText),
                const Gap(10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.source == DataSource.demo ? l.setDemo : l.setLive, style: context.tt.titleSmall),
                    Text(
                      s.source == DataSource.demo ? l.loginDemoNote : '$server${pending > 0 ? ' · $pending to sync' : ''}',
                      style: context.tt.bodySmall,
                    ),
                  ]),
                ),
              ]),
              const Gap(10),
              OutlinedButton.icon(
                onPressed: () => showServerDialog(context, ref),
                icon: const Icon(Icons.dns_outlined),
                label: Text(server.isEmpty ? 'Connect a server' : 'Server: ${server.replaceFirst(RegExp(r'^https?://'), '')}', overflow: TextOverflow.ellipsis),
              ),
              if (s.source == DataSource.demo) ...[
                const Gap(16),
                CardTitle(l.setRole, icon: Icons.switch_account_outlined),
                Seg<AppRole>(
                  value: s.role,
                  options: [(AppRole.member, l.roleMember), (AppRole.trainer, l.roleTrainer), (AppRole.admin, l.roleAdmin)],
                  onChanged: c.setRole,
                ),
                const Gap(16),
                OutlinedButton.icon(onPressed: c.resetDemo, icon: const Icon(Icons.restart_alt), label: Text(l.setReset)),
              ] else if (pending > 0) ...[
                const Gap(12),
                OutlinedButton.icon(onPressed: c.flush, icon: const Icon(Icons.sync), label: Text(l.commonRetry)),
              ],
            ]),
          ),
        ),
        Pad(
          child: FcCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(l.commonSteps, icon: Icons.directions_walk),
              Text(l.setHealth, style: context.tt.bodyMedium),
              const Gap(10),
              OutlinedButton.icon(
                onPressed: () async {
                  final steps = await HealthService().todaySteps();
                  if (!context.mounted) return;
                  if (steps == null) {
                    toast(context, 'Health data not available on this device.');
                  } else {
                    c.setSteps(todayIso(), steps);
                    toast(context, '${fmtNum(steps)} ${l.commonSteps.toLowerCase()} · ${l.commonToday}');
                  }
                },
                icon: const Icon(Icons.favorite_border),
                label: const Text('Google Fit / Apple Health'),
              ),
              const Gap(12),
              Row(children: [
                Icon(PushService.instance.enabled ? Icons.notifications_active_outlined : Icons.notifications_off_outlined, size: 18, color: context.fc.text2),
                const Gap(8),
                Expanded(child: Text(PushService.instance.enabled ? 'Push notifications on' : 'Push notifications need Firebase config in this build', style: context.tt.bodySmall)),
              ]),
            ]),
          ),
        ),
        Pad(
          child: FcCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle('Privacy', icon: Icons.lock_outline),
              Text('Progress photos stay on this phone. The AI coach talks only to the FitCognix server — no AI keys live in the app. Coaching guidance only, not medical advice.', style: context.tt.bodyMedium),
            ]),
          ),
        ),
        Pad(
          child: FilledButton.tonalIcon(
            style: FilledButton.styleFrom(backgroundColor: FcColors.danger.withValues(alpha: 0.14), foregroundColor: FcColors.danger, minimumSize: const Size.fromHeight(50)),
            onPressed: () async {
              Navigator.of(context).popUntil((r) => r.isFirst);
              await c.signOut();
            },
            icon: const Icon(Icons.logout),
            label: Text(l.setSignOut),
          ),
        ),
        Pad(child: Center(child: Text('FitCognix 1.0.0 · Hubballi–Dharwad', style: context.tt.bodySmall?.copyWith(color: context.fc.text3)))),
      ],
    );
  }
}
