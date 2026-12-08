import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/app_state.dart';
import '../../data/seed.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final p = s.profile;
    final branch = branchById[p.branchId];
    final c = ref.read(appProvider.notifier);
    final unreadMsg = c.unreadMessages;
    final unreadInbox = c.unreadInbox;
    final items = [
      (Icons.event_available, l.navClasses, '/classes', 'Book, cancel, waitlist'),
      (Icons.badge_outlined, l.navMembership, '/membership', 'Card, plans, invoices'),
      (Icons.auto_awesome, l.navCoach, '/coach', 'Chat · voice · plans'),
      (Icons.emoji_events_outlined, l.navCommunity, '/community', 'Challenges, activities, stories'),
      (Icons.chat_bubble_outline, l.navMessages, '/messages', unreadMsg > 0 ? '$unreadMsg unread' : 'Trainer & dietitian'),
      (Icons.notifications_none, l.navInbox, '/inbox', unreadInbox > 0 ? '$unreadInbox unread' : 'All caught up'),
      (Icons.accessibility_new, l.navFormcheck, '/form-check', 'Squat & push-up reps'),
      if (s.role == AppRole.manager || s.role == AppRole.admin || s.role == AppRole.owner) (Icons.storefront_outlined, l.navBranches, '/branches', s.role == AppRole.manager ? 'Your branch at a glance' : 'Switch · P&L · staff'),
      (Icons.lock_outline, l.navPrivacy, '/privacy', 'Consents, export, delete'),
      (Icons.tune, l.navSettings, '/settings', 'Language, theme, data'),
    ];
    return FcPage(
      title: l.navMore,
      eyebrow: l.appName,
      slivers: [
        Pad(
          child: Rise(
            child: FcCard(
              onTap: () => context.push('/membership'),
              child: Row(children: [
                Avatar(initials(p.name), size: 54, highlight: true),
                const Gap(14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(p.name, style: context.tt.titleMedium),
                    Text('${p.memberCode} · ${branch?.name ?? ''}${branch != null ? ', ${branch.city}' : ''}', style: context.tt.bodySmall),
                    const Gap(6),
                    Wrap(spacing: 6, children: [
                      Tag(goalLabel(l, p.goal), color: context.fc.accentText),
                      Tag(s.source == DataSource.demo ? l.setDemo : l.setLive),
                      if (p.doctorFlag) const Tag('Doctor clearance', color: FcColors.warn),
                    ]),
                  ]),
                ),
                const Icon(Icons.chevron_right),
              ]),
            ),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverGrid.count(
            crossAxisCount: 2,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.08,
            children: [
              for (final (i, (icon, label, path, sub)) in items.indexed)
                Rise(
                  index: i + 1,
                  child: FcCard(
                    key: Key('more-$path'),
                    onTap: () => context.push(path),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Container(
                        padding: const EdgeInsets.all(9),
                        decoration: BoxDecoration(color: context.fc.accentSoft, borderRadius: BorderRadius.circular(12)),
                        child: Icon(icon, color: context.fc.accentText, size: 22),
                      ),
                      const Spacer(),
                      Text(label.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: AppTheme.display(size: 20, color: context.fc.text, height: 1.1)),
                      const Gap(2),
                      Text(sub, style: context.tt.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                    ]),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
