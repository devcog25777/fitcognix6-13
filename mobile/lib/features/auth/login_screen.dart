import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../core/server_config.dart';
import '../../core/theme.dart';
import '../../data/api/api.dart';
import '../../state/app_controller.dart';
import '../../state/providers.dart';
import '../../widgets/ui.dart';
import '../settings/server_dialog.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  bool _sent = false;
  bool _busy = false;
  String? _error;

  String get _e164 => '+91${_phone.text.replaceAll(RegExp(r'\D'), '')}';
  bool get _phoneOk => RegExp(r'^\+91[6-9]\d{9}$').hasMatch(_e164);

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final dev = await ref.read(apiProvider).requestOtp(_e164);
      setState(() => _sent = true);
      if (dev != null) _code.text = dev; // OTP_DEV_ECHO on a dev server
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final session = await ref.read(apiProvider).verifyOtp(_e164, _code.text.trim());
      await ref.read(appProvider.notifier).signInLive(session);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final fc = context.fc;
    final lang = ref.watch(appProvider.select((s) => s?.lang ?? 'en'));
    final server = ref.watch(apiBaseUrlProvider);
    return Scaffold(
      body: Stack(children: [
        // Ambient volt glow.
        Positioned(
          top: -160,
          right: -120,
          child: Container(
            width: 420,
            height: 420,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(colors: [FcColors.volt.withValues(alpha: context.isDark ? 0.22 : 0.35), Colors.transparent]),
            ),
          ),
        ),
        SafeArea(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(24, 20, 24, 32),
            physics: const BouncingScrollPhysics(),
            children: [
              Row(children: [
                const BrandMark(size: 34),
                const Gap(10),
                Flexible(child: Text('FITCOGNIX', maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: AppTheme.display(size: 24, color: fc.text, height: 1))),
                const Spacer(),
                PopupMenuButton<String>(
                  key: const Key('login-lang'),
                  initialValue: lang,
                  onSelected: (code) => ref.read(appProvider.notifier).setLang(code),
                  itemBuilder: (_) => [for (final e in langLabel.entries) PopupMenuItem(value: e.key, child: Text(e.value))],
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), border: Border.all(color: fc.line)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.translate, size: 16, color: fc.text2),
                      const Gap(6),
                      Text(langLabel[lang]!, style: context.tt.labelMedium?.copyWith(color: fc.text2)),
                    ]),
                  ),
                ),
              ]),
              const Gap(56),
              Rise(child: Text(l.onbWelcome.toUpperCase(), style: AppTheme.display(size: 64, color: fc.text, height: 0.9))),
              const Gap(14),
              Rise(index: 1, child: Text(l.onbTagline, style: context.tt.bodyLarge?.copyWith(color: fc.text2))),
              const Gap(36),
              Rise(
                index: 2,
                child: FcCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    CardTitle(l.loginTitle, icon: Icons.phone_iphone),
                    if (server.isEmpty) ...[
                      Note(l.loginNoServer),
                    ] else ...[
                      TextField(
                        controller: _phone,
                        enabled: !_sent,
                        keyboardType: TextInputType.phone,
                        inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                        onChanged: (_) => setState(() {}),
                        decoration: InputDecoration(prefixText: '+91  ', labelText: l.onbPhone, hintText: l.loginPhoneHint),
                      ),
                      AnimatedSize(
                        duration: const Duration(milliseconds: 280),
                        curve: Curves.easeOutCubic,
                        child: _sent
                            ? Padding(
                                padding: const EdgeInsets.only(top: 12),
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(l.loginOtpSent('+91 ${_phone.text}'), style: context.tt.bodySmall),
                                  const Gap(8),
                                  TextField(
                                    controller: _code,
                                    autofocus: true,
                                    keyboardType: TextInputType.number,
                                    autofillHints: const [AutofillHints.oneTimeCode],
                                    inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                                    onChanged: (_) => setState(() {}),
                                    style: AppTheme.display(size: 30, color: fc.text).copyWith(letterSpacing: 12),
                                    decoration: InputDecoration(labelText: l.loginOtpLabel),
                                  ),
                                  TextButton(onPressed: () => setState(() => _sent = false), child: Text(l.loginChangeNumber)),
                                ]),
                              )
                            : const SizedBox(width: double.infinity),
                      ),
                      if (_error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Note(_error!, kind: NoteKind.danger)),
                      const Gap(14),
                      FilledButton(
                        onPressed: _busy || (!_sent && !_phoneOk) || (_sent && _code.text.length != 6) ? null : (_sent ? _verify : _send),
                        child: _busy
                            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: FcColors.voltInk))
                            : Text(_sent ? l.loginVerify : l.loginSendOtp),
                      ),
                    ],
                  ]),
                ),
              ),
              const Gap(14),
              Rise(
                index: 3,
                child: OutlinedButton.icon(
                  key: const Key('demo-button'),
                  onPressed: () {
                    HapticFeedback.mediumImpact();
                    ref.read(appProvider.notifier).startDemo(lang: lang);
                  },
                  icon: const Icon(Icons.play_circle_outline),
                  label: Text(l.loginTryDemo),
                ),
              ),
              const Gap(10),
              Text(l.loginDemoNote, textAlign: TextAlign.center, style: context.tt.bodySmall?.copyWith(color: fc.text3)),
              const Gap(6),
              Center(
                child: TextButton.icon(
                  key: const Key('server-button'),
                  onPressed: () => showServerDialog(context, ref),
                  icon: const Icon(Icons.dns_outlined, size: 18),
                  label: Text(server.isEmpty ? 'Connect a server' : server.replaceFirst(RegExp(r'^https?://'), ''), overflow: TextOverflow.ellipsis),
                ),
              ),
            ],
          ),
        ),
      ]),
    );
  }
}
