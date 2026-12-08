import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

/// Member notification inbox (Phase 6): in-app copies of push / WhatsApp messages, unread first-class.
class InboxScreen extends ConsumerWidget {
  const InboxScreen({super.key});

  static IconData icon(String kind) => switch (kind) {
        'message' => Icons.chat_bubble_outline,
        'plan' => Icons.restaurant_menu,
        'event' => Icons.groups_outlined,
        'renewal' => Icons.badge_outlined,
        'challenge' => Icons.emoji_events_outlined,
        _ => Icons.notifications_none,
      };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final c = ref.read(appProvider.notifier);
    final items = [...s.p6.inbox]..sort((a, b) => b.ts.compareTo(a.ts));
    final unread = items.where((n) => !n.read).length;
    return FcPage(
      title: l.navInbox,
      onRefresh: c.refreshPhase6,
      actions: [if (unread > 0) IconButton(key: const Key('inbox-read-all'), tooltip: l.inboxReadAll, onPressed: c.readAllInbox, icon: const Icon(Icons.done_all))],
      slivers: [
        if (items.isEmpty) Pad(child: Note(l.inboxEmpty, kind: NoteKind.ok)),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.separated(
            itemCount: items.length,
            separatorBuilder: (_, _) => const Gap(8),
            itemBuilder: (context, i) {
              final n = items[i];
              final ts = DateTime.tryParse(n.ts);
              return FcCard(
                key: Key('inbox-${n.id}'),
                color: n.read ? null : fc.accentSoft,
                onTap: () {
                  c.readInbox(n.id);
                  final link = n.link;
                  if (link != null && link.startsWith('/')) {
                    // Nutrition is a shell tab; the rest are pushed pages.
                    const tabs = {'/today', '/train', '/nutrition', '/progress', '/more'};
                    tabs.contains(link) ? context.go(link) : context.push(link);
                  }
                },
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(icon(n.kind), color: n.read ? fc.text3 : fc.accentText),
                  const Gap(12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(n.title, style: context.tt.titleSmall?.copyWith(fontWeight: n.read ? null : FontWeight.w800)),
                      Text(n.body, style: context.tt.bodySmall),
                      if (ts != null) Text(DateFormat('d MMM, HH:mm').format(ts), style: context.tt.bodySmall?.copyWith(color: fc.text3, fontSize: 10.5)),
                    ]),
                  ),
                  if (!n.read) Container(width: 8, height: 8, margin: const EdgeInsets.only(top: 6), decoration: const BoxDecoration(color: FcColors.volt, shape: BoxShape.circle)),
                ]),
              );
            },
          ),
        ),
      ],
    );
  }
}

/// Bell with the unread inbox count, for page headers.
class InboxBell extends ConsumerWidget {
  const InboxBell({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(appProvider);
    final n = ref.read(appProvider.notifier).unreadInbox;
    return IconButton(
      key: const Key('inbox-bell'),
      tooltip: context.l.navInbox,
      onPressed: () => context.push('/inbox'),
      icon: Badge(isLabelVisible: n > 0, label: Text('$n'), backgroundColor: FcColors.volt, textColor: FcColors.voltInk, child: const Icon(Icons.notifications_none)),
    );
  }
}
