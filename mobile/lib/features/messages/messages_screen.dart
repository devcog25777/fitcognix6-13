import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/api/api.dart';
import '../../data/app_state.dart';
import '../../data/seed.dart';
import '../../state/app_controller.dart';
import '../../widgets/ui.dart';

/// Member ↔ trainer / dietitian conversations (Phase 6). One thread per pair, unread counts on both sides.
class MessagesScreen extends ConsumerWidget {
  const MessagesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final s = ref.watch(appProvider)!;
    final c = ref.read(appProvider.notifier);
    final member = s.role == AppRole.member;
    final threads = c.myThreads;
    final roster = member ? const <String, String>{} : {for (final m in makeRoster()) m.id: m.name};
    return FcPage(
      title: l.navMessages,
      onRefresh: c.refreshPhase6,
      slivers: [
        if (threads.isEmpty) Pad(child: Note(l.msgEmpty)),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.separated(
            itemCount: threads.length,
            separatorBuilder: (_, _) => const Gap(10),
            itemBuilder: (context, i) {
              final t = threads[i];
              final name = member ? t.staffName : (roster[t.memberId] ?? t.memberName);
              final unread = t.unread(memberSide: member);
              final last = t.last;
              return Rise(
                index: i,
                child: FcCard(
                  key: Key('thread-${t.id}'),
                  onTap: () => context.push('/messages/${t.id}'),
                  child: Row(children: [
                    Avatar(initials(name), size: 44, highlight: unread > 0),
                    const Gap(12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Flexible(child: Text(name, style: context.tt.titleMedium, overflow: TextOverflow.ellipsis)),
                          const Gap(6),
                          if (member) Tag(t.staffRole == 'dietitian' ? l.msgDietitian : l.msgTrainer),
                        ]),
                        if (last != null) Text(last.text, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(fontWeight: unread > 0 ? FontWeight.w700 : null)),
                      ]),
                    ),
                    if (unread > 0) UnreadBadge(unread, key: Key('unread-${t.id}')),
                  ]),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

class ThreadScreen extends ConsumerStatefulWidget {
  const ThreadScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<ThreadScreen> createState() => _ThreadScreenState();
}

class _ThreadScreenState extends ConsumerState<ThreadScreen> {
  final _input = TextEditingController();
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => ref.read(appProvider.notifier).openThread(widget.id));
  }

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_input.text.trim().isEmpty || _sending) return;
    HapticFeedback.lightImpact();
    setState(() => _sending = true);
    try {
      await ref.read(appProvider.notifier).sendMessage(widget.id, _input.text);
      _input.clear();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final member = s.role == AppRole.member;
    final t = s.p6.threads.where((t) => t.id == widget.id).firstOrNull;
    if (t == null) return Scaffold(appBar: AppBar(), body: Center(child: Text(l.msgEmpty)));
    final name = member ? t.staffName : (t.memberName.isNotEmpty ? t.memberName : t.memberId);
    final mineSide = member;
    final lastMine = t.messages.lastIndexWhere((m) => m.fromMember == mineSide);
    return Scaffold(
      appBar: AppBar(title: Text(name), backgroundColor: fc.bg),
      body: SafeArea(
        child: Column(children: [
          Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: Note(l.msgSafety, kind: NoteKind.warn)),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: t.messages.length,
              itemBuilder: (context, i) {
                final m = t.messages[i];
                final mine = m.fromMember == mineSide;
                final ts = DateTime.tryParse(m.ts);
                return Align(
                  alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.78),
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(color: mine ? FcColors.volt : fc.surface2, borderRadius: BorderRadius.circular(16)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(m.text, style: TextStyle(color: mine ? FcColors.voltInk : fc.text, height: 1.4)),
                      const Gap(4),
                      Row(mainAxisSize: MainAxisSize.min, children: [
                        if (!member && m.flags.isNotEmpty) ...[const Icon(Icons.health_and_safety, size: 14, color: FcColors.danger), const Gap(4)],
                        Text(ts == null ? '' : DateFormat('d MMM, HH:mm').format(ts), style: TextStyle(fontSize: 10.5, color: mine ? FcColors.voltInk.withValues(alpha: 0.7) : fc.text3)),
                        if (mine && i == lastMine && m.read) ...[const Gap(6), Text(l.msgSeen, style: const TextStyle(fontSize: 10.5, color: FcColors.voltInk))],
                      ]),
                    ]),
                  ),
                );
              },
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
            child: Row(children: [
              Expanded(
                child: TextField(
                  key: const Key('msg-input'),
                  controller: _input,
                  minLines: 1,
                  maxLines: 4,
                  maxLength: 2000,
                  buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
                  textInputAction: TextInputAction.send,
                  onSubmitted: (_) => _send(),
                  decoration: InputDecoration(hintText: l.msgHint),
                ),
              ),
              const Gap(8),
              IconButton.filled(key: const Key('msg-send'), onPressed: _sending ? null : _send, icon: const Icon(Icons.send)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Small volt pill with an unread count.
class UnreadBadge extends StatelessWidget {
  const UnreadBadge(this.count, {super.key});
  final int count;
  @override
  Widget build(BuildContext context) => Container(
        constraints: const BoxConstraints(minWidth: 22),
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
        decoration: BoxDecoration(color: FcColors.volt, borderRadius: BorderRadius.circular(99)),
        child: Text('$count', textAlign: TextAlign.center, style: const TextStyle(color: FcColors.voltInk, fontWeight: FontWeight.w800, fontSize: 12)),
      );
}
