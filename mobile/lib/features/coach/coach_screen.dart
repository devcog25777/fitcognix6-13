import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/theme.dart';
import '../../core/util.dart';
import '../../data/app_state.dart';
import '../../data/models.dart';
import '../../domain/derived.dart';
import '../../domain/safety.dart';
import '../../services/voice.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';
import 'coach_service.dart';

class CoachScreen extends ConsumerStatefulWidget {
  const CoachScreen({super.key});
  @override
  ConsumerState<CoachScreen> createState() => _CoachScreenState();
}

class _CoachScreenState extends ConsumerState<CoachScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final _voice = VoiceService();
  bool _thinking = false;
  bool _listening = false;
  bool _speak = false;

  CoachService get _coach => CoachService(ref.read(apiProvider), ref.read(catalogProvider));

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    _voice.stop();
    _voice.silence();
    super.dispose();
  }

  void _toBottom() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent + 200, duration: const Duration(milliseconds: 350), curve: Curves.easeOutCubic);
      });

  Future<void> _send([String? preset]) async {
    final text = (preset ?? _input.text).trim();
    if (text.isEmpty || _thinking || !ref.read(appProvider)!.p6.aiAllowed) return;
    final s = ref.read(appProvider)!;
    final c = ref.read(appProvider.notifier);
    _input.clear();
    HapticFeedback.lightImpact();
    final flags = detectRedFlags(text);
    c.addChat(ChatMsg(role: 'user', text: text, ts: DateTime.now().toIso8601String(), flags: [for (final f in flags) f.name]));
    setState(() => _thinking = true);
    _toBottom();
    final r = await _coach.ask(s, text);
    if (!mounted) return;
    final note = safetyNote(r.flags, noteLang(text, s.lang));
    c.addChat(ChatMsg(
      role: 'assistant',
      text: r.text,
      ts: DateTime.now().toIso8601String(),
      provider: r.offline ? 'Offline coach' : '${r.provider}${r.model.isNotEmpty ? ' · ${r.model}' : ''}',
      flags: [for (final f in r.flags) f.name],
      safetyNote: note,
    ));
    setState(() => _thinking = false);
    _toBottom();
    if (_speak) await _voice.speak(r.text, locale: speechLocale[s.lang]!);
  }

  Future<void> _mic() async {
    final lang = ref.read(appProvider)!.lang;
    if (_listening) {
      await _voice.stop();
      setState(() => _listening = false);
      return;
    }
    HapticFeedback.mediumImpact();
    final ok = await _voice.listen(
      locale: speechLocale[lang]!,
      onText: (t, done) {
        if (!mounted) return;
        setState(() => _input.text = t);
        if (done) {
          setState(() => _listening = false);
          if (t.trim().isNotEmpty) _send();
        }
      },
    );
    if (!mounted) return;
    setState(() => _listening = ok);
    if (!ok) toast(context, 'Speech recognition is not available on this device.');
  }

  Future<void> _draft(String kind) async {
    final s = ref.read(appProvider)!;
    final c = ref.read(appProvider.notifier);
    // No AI without AI consent; no AI diet drafts for members under 18 (trainer / dietitian plans only).
    if (!s.p6.aiAllowed) return;
    if (kind == 'diet' && !c.aiDietAllowed) {
      toast(context, context.l.privMinorDiet);
      return;
    }
    setState(() => _thinking = true);
    String content;
    var provider = 'Offline coach';
    if (s.source == DataSource.live) {
      final prompt = kind == 'workout'
          ? 'Write a ${s.profile.level} ${s.profile.goal.replaceAll('_', ' ')} training plan for 4 weeks, ${ref.read(catalogProvider).programmeById[s.profile.programmeId]?.perWeek ?? 4} days a week, gym equipment. For each day: heading "Day N — focus", then 4–6 lines "Exercise — sets×reps — rest". End with 3 progression rules.'
          : 'Write a one-day Indian meal plan: ${s.profile.targetKcal} kcal, at least ${s.profile.targetProtein} g protein, ${s.profile.diet.name}. Breakfast / Mid-morning / Lunch / Evening / Dinner with portions and kcal + protein. Then "Swaps:" with 4 swaps.';
      final r = await _coach.ask(s, prompt, task: 'plan', maxTokens: 1200);
      content = r.offline ? (kind == 'workout' ? _coach.offlineWorkoutDraft(s) : _coach.offlineDietDraft(s)) : r.text;
      provider = r.offline ? provider : r.provider;
      if (!r.offline) {
        try {
          await ref.read(apiProvider).savePlan(kind: kind, title: _title(s, kind), content: content, provider: r.provider, model: r.model.isEmpty ? 'default' : r.model);
        } catch (_) {}
      }
    } else {
      await Future<void>.delayed(const Duration(milliseconds: 600));
      content = kind == 'workout' ? _coach.offlineWorkoutDraft(s) : _coach.offlineDietDraft(s);
    }
    if (!mounted) return;
    c.addAiPlan(AiPlan(id: newId('ap'), kind: kind, memberId: 'me', title: _title(s, kind), content: content, createdAt: todayIso(), provider: provider, review: 'pending'));
    c.addChat(ChatMsg(role: 'assistant', text: '${_title(s, kind)}\n\n$content\n\nReviewed by trainer: pending', ts: DateTime.now().toIso8601String(), provider: provider));
    setState(() => _thinking = false);
    _toBottom();
  }

  String _title(AppState s, String kind) => kind == 'workout'
      ? '${ref.read(catalogProvider).programmeById[s.profile.programmeId]?.name ?? 'Training'} · 4-week plan'
      : '${goalLabel(context.l, s.profile.goal)} diet · ${fmtNum(s.profile.targetKcal)} kcal · ${s.profile.diet.name}';

  void _weekly() {
    final s = ref.read(appProvider)!;
    _send(analysisPrompt(weekStats(ref.read(catalogProvider), s), s.profile.targetKcal, s.profile.targetProtein));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final s = ref.watch(appProvider)!;
    final chat = s.chat;
    if (!s.p6.aiAllowed) {
      return Scaffold(
        appBar: AppBar(title: Text(l.navCoach.toUpperCase())),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          Note(l.privAiOff, kind: NoteKind.warn, title: l.privAi),
          const Gap(14),
          FilledButton.icon(key: const Key('coach-open-privacy'), onPressed: () => context.push('/privacy'), icon: const Icon(Icons.lock_outline), label: Text(l.navPrivacy)),
        ]),
      );
    }
    final prompts = switch (s.lang) {
      'hi' => ['आज क्या खाऊँ?', 'स्क्वाट में घुटने दर्द करते हैं', 'प्रोटीन कैसे बढ़ाऊँ?'],
      'kn' => ['ಇಂದು ಏನು ತಿನ್ನಲಿ?', 'ಪ್ರೋಟೀನ್ ಹೆಚ್ಚಿಸುವುದು ಹೇಗೆ?', 'ವಿಶ್ರಾಂತಿ ದಿನ ಏನು ಮಾಡಲಿ?'],
      _ => ['What should I eat after training?', 'How do I fix knees caving on squats?', 'Veg protein ideas under ₹100'],
    };
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [
          Container(
            width: 32,
            height: 32,
            decoration: const BoxDecoration(shape: BoxShape.circle, gradient: LinearGradient(colors: [FcColors.volt, Color(0xFF8FD400)])),
            child: const Icon(Icons.auto_awesome, size: 18, color: FcColors.voltInk),
          ),
          const Gap(10),
          Text(l.navCoach.toUpperCase()),
        ]),
        actions: [
          IconButton(
            tooltip: l.coachSpeak,
            onPressed: () {
              setState(() => _speak = !_speak);
              if (!_speak) _voice.silence();
            },
            icon: Icon(_speak ? Icons.volume_up : Icons.volume_off_outlined, color: _speak ? fc.accentText : null),
          ),
          PopupMenuButton<String>(
            onSelected: (v) => switch (v) { 'workout' || 'diet' => _draft(v), 'week' => _weekly(), _ => ref.read(appProvider.notifier).clearChat() },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'workout', child: Text('Draft workout plan')),
              PopupMenuItem(value: 'diet', child: Text('Draft diet plan')),
              PopupMenuItem(value: 'week', child: Text('Review my week')),
              PopupMenuItem(value: 'clear', child: Text('Clear chat')),
            ],
          ),
        ],
      ),
      body: Column(children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          color: fc.bgRaise,
          child: Row(children: [
            Icon(Icons.health_and_safety_outlined, size: 16, color: fc.text3),
            const Gap(8),
            Expanded(child: Text(l.coachDisclaimer, style: context.tt.bodySmall)),
            if (s.source == DataSource.demo) Tag(l.setDemo),
          ]),
        ),
        Expanded(
          child: chat.isEmpty
              ? ListView(padding: const EdgeInsets.all(20), children: [
                  const Gap(20),
                  Text('${l.dashGreetingMorning.split(' ').last == 'morning' ? 'Hi' : '🙏'} ${s.profile.firstName}.'.toUpperCase(), style: context.tt.displaySmall),
                  const Gap(8),
                  Text(l.coachPlaceholder, style: context.tt.bodyLarge?.copyWith(color: fc.text2)),
                  const Gap(20),
                  for (final p in prompts)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: FcCard(padding: const EdgeInsets.all(14), onTap: () => _send(p), child: Row(children: [Expanded(child: Text(p)), Icon(Icons.north_east, size: 16, color: fc.text3)])),
                    ),
                  const Gap(10),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    ActionChip(avatar: const Icon(Icons.fitness_center, size: 16), label: const Text('Draft workout plan'), onPressed: () => _draft('workout')),
                    ActionChip(avatar: const Icon(Icons.restaurant, size: 16), label: const Text('Draft diet plan'), onPressed: () => _draft('diet')),
                    ActionChip(avatar: const Icon(Icons.insights, size: 16), label: const Text('Review my week'), onPressed: _weekly),
                  ]),
                ])
              : ListView.builder(
                  controller: _scroll,
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                  itemCount: chat.length + (_thinking ? 1 : 0),
                  itemBuilder: (context, i) => i == chat.length ? _bubble(context, null) : _bubble(context, chat[i]),
                ),
        ),
        SafeArea(
          top: false,
          child: Container(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
            decoration: BoxDecoration(color: fc.bgRaise, border: Border(top: BorderSide(color: fc.line))),
            child: Row(children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 250),
                decoration: BoxDecoration(shape: BoxShape.circle, color: _listening ? FcColors.danger : Colors.transparent),
                child: IconButton(onPressed: _mic, icon: Icon(_listening ? Icons.stop : Icons.mic_none, color: _listening ? Colors.white : fc.text2)),
              ),
              Expanded(
                child: TextField(
                  controller: _input,
                  minLines: 1,
                  maxLines: 4,
                  textInputAction: TextInputAction.send,
                  onSubmitted: (_) => _send(),
                  decoration: InputDecoration(hintText: _listening ? l.coachListening : l.coachPlaceholder, isDense: true),
                ),
              ),
              const Gap(8),
              IconButton.filled(onPressed: _thinking ? null : _send, icon: const Icon(Icons.arrow_upward)),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _bubble(BuildContext context, ChatMsg? m) {
    final fc = context.fc;
    if (m == null) {
      return Align(
        alignment: Alignment.centerLeft,
        child: Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(color: fc.surface, borderRadius: BorderRadius.circular(18), border: Border.all(color: fc.line)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
            const Gap(10),
            Text(context.l.coachThinking, style: context.tt.bodySmall),
          ]),
        ),
      );
    }
    final me = m.role == 'user';
    return Rise(
      child: Column(crossAxisAlignment: me ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
        Container(
          constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.82),
          margin: const EdgeInsets.only(bottom: 4),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(
            color: me ? FcColors.volt : fc.surface,
            borderRadius: BorderRadius.only(
              topLeft: const Radius.circular(18),
              topRight: const Radius.circular(18),
              bottomLeft: Radius.circular(me ? 18 : 4),
              bottomRight: Radius.circular(me ? 4 : 18),
            ),
            border: me ? null : Border.all(color: fc.line),
          ),
          child: SelectableText(m.text, style: context.tt.bodyMedium?.copyWith(color: me ? FcColors.voltInk : fc.text, height: 1.5)),
        ),
        if (m.safetyNote != null)
          Container(
            constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.82),
            margin: const EdgeInsets.only(bottom: 4),
            child: Note(m.safetyNote!, kind: NoteKind.danger, title: context.l.coachSafety),
          ),
        if (!me)
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 12),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Text(m.provider ?? '', style: context.tt.bodySmall?.copyWith(fontSize: 10.5, color: fc.text3)),
              const Gap(6),
              InkWell(
                onTap: () => _voice.speak(m.text, locale: speechLocale[ref.read(appProvider)!.lang]!),
                child: Icon(Icons.volume_up_outlined, size: 15, color: fc.text3),
              ),
            ]),
          )
        else
          const Gap(8),
      ]),
    );
  }
}
