import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/server_config.dart';
import '../../data/api/api.dart';
import '../../data/api/token_store.dart';
import '../../widgets/ui.dart';

/// Lets a member or the studio point the app at a FitCognix API (e.g. `192.168.1.20:3000`
/// on the gym Wi-Fi, or `https://api.fitcognix.in`). "Test" calls the public `GET /health`.
Future<void> showServerDialog(BuildContext context, WidgetRef ref) async {
  final current = ref.read(apiBaseUrlProvider);
  final ctl = TextEditingController(text: current);
  String? status;
  var ok = false;
  var busy = false;
  await showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) {
        Future<void> test() async {
          setState(() {
            busy = true;
            status = null;
          });
          final url = ApiBaseUrl.normalise(ctl.text);
          try {
            final r = await FitCognixApi(tokens: MemoryTokenStore(), baseUrl: url).health();
            ok = true;
            status = 'Connected · database ${r['db'] == true ? 'up' : 'down'}';
          } on ApiException catch (e) {
            ok = false;
            status = e.message;
          }
          if (ctx.mounted) setState(() => busy = false);
        }

        return AlertDialog(
          title: const Text('FitCognix server'),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            TextField(
              key: const Key('server-url'),
              controller: ctl,
              keyboardType: TextInputType.url,
              autocorrect: false,
              decoration: const InputDecoration(labelText: 'API URL', hintText: 'https://api.fitcognix.in/api'),
            ),
            const Gap(8),
            Text('Leave empty to use the offline demo only. “/api” is added if missing.', style: Theme.of(ctx).textTheme.bodySmall),
            if (status != null) ...[const Gap(10), Note(status!, kind: ok ? NoteKind.ok : NoteKind.danger)],
          ]),
          actions: [
            TextButton(onPressed: busy ? null : test, child: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Test')),
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: () async {
                await ref.read(apiBaseUrlProvider.notifier).set(ctl.text);
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('Save'),
            ),
          ],
        );
      },
    ),
  );
}
