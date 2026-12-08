import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/l10n.dart';
import '../../data/app_state.dart';
import '../../state/app_controller.dart';

class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key, required this.shell});
  final StatefulNavigationShell shell;
  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Live mode: pull fresh data and push any offline writes on launch.
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(ref.read(appProvider.notifier).refreshFromServer()));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(ref.read(appProvider.notifier).flush());
  }

  /// Shell branches, in router order.
  static const _today = 0, _train = 1, _nutrition = 2, _progress = 3, _more = 4, _desk = 5;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final staff = ref.watch(appProvider.select((s) => s?.role ?? AppRole.member)) != AppRole.member;
    // Unread messages + notifications badge the More tab (both live behind it).
    ref.watch(appProvider);
    final c = ref.read(appProvider.notifier);
    final badge = ref.read(appProvider) == null ? 0 : c.unreadMessages + c.unreadInbox;
    // Tab order on screen → shell branch. Trainers get a Desk tab before More.
    final tabs = [_today, _train, _nutrition, _progress, if (staff) _desk, _more];
    final selected = tabs.indexOf(widget.shell.currentIndex);
    return Scaffold(
      extendBody: true,
      body: widget.shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: selected < 0 ? tabs.length - 1 : selected,
        onDestinationSelected: (i) {
          HapticFeedback.selectionClick();
          final b = tabs[i];
          widget.shell.goBranch(b, initialLocation: b == widget.shell.currentIndex);
        },
        destinations: [
          NavigationDestination(icon: const Icon(Icons.wb_sunny_outlined), selectedIcon: const Icon(Icons.wb_sunny), label: l.navHome),
          NavigationDestination(icon: const Icon(Icons.fitness_center_outlined), selectedIcon: const Icon(Icons.fitness_center), label: l.navTrain),
          NavigationDestination(icon: const Icon(Icons.restaurant_outlined), selectedIcon: const Icon(Icons.restaurant), label: l.navNutrition),
          NavigationDestination(icon: const Icon(Icons.show_chart), selectedIcon: const Icon(Icons.insights), label: l.navProgress),
          if (staff)
            NavigationDestination(
              key: const Key('tab-desk'),
              icon: const Icon(Icons.assignment_ind_outlined),
              selectedIcon: const Icon(Icons.assignment_ind),
              label: l.navDesk,
            ),
          NavigationDestination(
            icon: Badge(isLabelVisible: badge > 0, label: Text('$badge'), child: const Icon(Icons.grid_view_outlined)),
            selectedIcon: Badge(isLabelVisible: badge > 0, label: Text('$badge'), child: const Icon(Icons.grid_view_rounded)),
            label: l.navMore,
          ),
        ],
      ),
    );
  }
}
