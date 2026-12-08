import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'data/app_state.dart';
import 'features/auth/login_screen.dart';
import 'features/branches/branches_screen.dart';
import 'features/classes/classes_screen.dart';
import 'features/coach/coach_screen.dart';
import 'features/community/community_screen.dart';
import 'features/formcheck/form_check_screen.dart';
import 'features/inbox/inbox_screen.dart';
import 'features/membership/membership_screen.dart';
import 'features/messages/messages_screen.dart';
import 'features/more/more_screen.dart';
import 'features/nutrition/nutrition_screen.dart';
import 'features/onboarding/onboarding_screen.dart';
import 'features/privacy/privacy_screen.dart';
import 'features/progress/progress_screen.dart';
import 'features/settings/settings_screen.dart';
import 'features/shell/home_shell.dart';
import 'features/today/today_screen.dart';
import 'features/train/session_screen.dart';
import 'features/train/train_screen.dart';
import 'features/trainer/trainer_screen.dart';
import 'state/app_controller.dart';

final _rootKey = GlobalKey<NavigatorState>(debugLabel: 'root');

/// Re-runs redirects when sign-in or onboarding state changes.
class _AuthListenable extends ChangeNotifier {
  _AuthListenable(Ref ref) {
    ref.listen<AppState?>(appProvider, (prev, next) {
      final a = (prev?.signedIn, prev?.profile.onboarded, prev?.role);
      final b = (next?.signedIn, next?.profile.onboarded, next?.role);
      if (a != b) notifyListeners();
    });
  }
}

CustomTransitionPage<void> _fade(GoRouterState s, Widget child) => CustomTransitionPage(
      key: s.pageKey,
      child: child,
      transitionDuration: const Duration(milliseconds: 380),
      transitionsBuilder: (context, a, _, child) {
        final curved = CurvedAnimation(parent: a, curve: Curves.easeOutCubic);
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(position: Tween(begin: const Offset(0, 0.04), end: Offset.zero).animate(curved), child: child),
        );
      },
    );

final routerProvider = Provider<GoRouter>((ref) {
  final listenable = _AuthListenable(ref);
  ref.onDispose(listenable.dispose);
  return GoRouter(
    navigatorKey: _rootKey,
    initialLocation: '/today',
    refreshListenable: listenable,
    redirect: (context, st) {
      final s = ref.read(appProvider);
      final loc = st.matchedLocation;
      final signedIn = s?.signedIn ?? false;
      if (!signedIn) return loc == '/login' ? null : '/login';
      if (!s!.profile.onboarded) return loc == '/onboarding' ? null : '/onboarding';
      if (loc == '/login' || loc == '/onboarding') return '/today';
      if (loc == '/trainer') return s.role == AppRole.member ? '/more' : '/desk';
      if (loc == '/desk' && s.role == AppRole.member) return '/more';
      if (loc == '/branches' && (s.role == AppRole.member || s.role == AppRole.trainer)) return '/more';
      return null;
    },
    routes: [
      GoRoute(path: '/login', pageBuilder: (c, s) => _fade(s, const LoginScreen())),
      GoRoute(path: '/onboarding', pageBuilder: (c, s) => _fade(s, const OnboardingScreen())),
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) => HomeShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [GoRoute(path: '/today', builder: (c, s) => const TodayScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/train', builder: (c, s) => const TrainScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/nutrition', builder: (c, s) => const NutritionScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/progress', builder: (c, s) => const ProgressScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/more', builder: (c, s) => const MoreScreen())]),
          // Trainer mode; the tab is only shown for trainer / admin / owner roles.
          StatefulShellBranch(routes: [GoRoute(path: '/desk', builder: (c, s) => const TrainerScreen())]),
        ],
      ),
      GoRoute(
        path: '/session',
        parentNavigatorKey: _rootKey,
        pageBuilder: (c, s) => _fade(s, SessionScreen(dayName: s.uri.queryParameters['day'])),
      ),
      GoRoute(path: '/classes', parentNavigatorKey: _rootKey, builder: (c, s) => const ClassesScreen()),
      GoRoute(path: '/membership', parentNavigatorKey: _rootKey, builder: (c, s) => const MembershipScreen()),
      GoRoute(path: '/community', parentNavigatorKey: _rootKey, builder: (c, s) => const CommunityScreen()),
      GoRoute(path: '/coach', parentNavigatorKey: _rootKey, builder: (c, s) => const CoachScreen()),
      GoRoute(path: '/form-check', parentNavigatorKey: _rootKey, builder: (c, s) => const FormCheckScreen()),
      GoRoute(path: '/trainer', parentNavigatorKey: _rootKey, redirect: (c, s) => '/desk'),
      GoRoute(path: '/settings', parentNavigatorKey: _rootKey, builder: (c, s) => const SettingsScreen()),
      GoRoute(path: '/branches', parentNavigatorKey: _rootKey, builder: (c, s) => const BranchesScreen()),
      GoRoute(path: '/messages', parentNavigatorKey: _rootKey, builder: (c, s) => const MessagesScreen()),
      GoRoute(path: '/messages/:id', parentNavigatorKey: _rootKey, builder: (c, s) => ThreadScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/inbox', parentNavigatorKey: _rootKey, builder: (c, s) => const InboxScreen()),
      GoRoute(path: '/privacy', parentNavigatorKey: _rootKey, builder: (c, s) => const PrivacyScreen()),
    ],
  );
});
