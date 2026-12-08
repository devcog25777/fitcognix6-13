// Food photo logging: the result of POST /nutrition/photo as editable items, the offline
// demo result, and turning reviewed items into meal-log rows. Pure Dart, unit-tested.
import '../data/catalog.dart';
import '../data/models.dart';
import 'derived.dart';

enum PhotoConfidence { high, medium, low }

PhotoConfidence confidenceLevel(double c) => c >= 0.75 ? PhotoConfidence.high : c >= 0.5 ? PhotoConfidence.medium : PhotoConfidence.low;

/// One detected item the member can edit before logging. Every number is an approximate estimate.
class PhotoItem {
  PhotoItem({
    required this.name,
    this.foodId,
    required this.servings,
    required this.serving,
    required this.portion,
    required this.kcal,
    required this.p,
    required this.c,
    required this.f,
    required this.confidence,
  });

  /// Name the vision model gave (English).
  String name;

  /// Food database id when matched; null for a custom item.
  String? foodId;

  /// Servings of the database item (its [serving] unit). For custom items, a multiplier of the estimate.
  double servings;
  String serving;

  /// The model's portion description, e.g. "1 medium dosa (~150 g)".
  String portion;

  /// For custom items: the estimate for the portion as detected (servings = 1).
  double kcal, p, c, f;
  double confidence;

  bool get matched => foodId != null;
  PhotoConfidence get level => confidenceLevel(confidence);

  /// Current nutrition for the chosen servings: database values when matched, else the scaled estimate.
  Macros macros(Catalog cat) {
    final food = foodId == null ? null : cat.foodById[foodId];
    if (food != null) return Macros(food.kcal * servings, food.p * servings, food.c * servings, food.f * servings);
    return Macros(kcal * servings, p * servings, c * servings, f * servings);
  }

  /// Swap to a database food (member corrected the match).
  void matchTo(Food food) {
    foodId = food.id;
    serving = food.serving;
    name = food.name;
    servings = servings.clamp(0.25, 20);
  }

  factory PhotoItem.fromJson(Json j) {
    final id = j['foodId'] as String?;
    final matched = id != null && id.isNotEmpty;
    final servings = _num(j['servings'], 1);
    return PhotoItem(
      name: '${j['displayName'] ?? j['name'] ?? ''}',
      foodId: matched ? id : null,
      servings: matched ? servings : 1,
      serving: '${j['serving'] ?? j['portion'] ?? '1 portion'}',
      portion: '${j['portion'] ?? ''}',
      // Custom items carry the estimate for the whole detected portion.
      kcal: _num(j['kcal'], 0),
      p: _num(j['protein'] ?? j['p'], 0),
      c: _num(j['carbs'] ?? j['c'], 0),
      f: _num(j['fat'] ?? j['f'], 0),
      confidence: _num(j['confidence'], 0.5).clamp(0, 1).toDouble(),
    );
  }
}

double _num(Object? v, double fallback) => v is num ? v.toDouble() : double.tryParse('$v') ?? fallback;

/// What the review sheet shows: items plus where they came from and the server's notes.
class PhotoResult {
  PhotoResult({required this.items, this.provider, this.disclaimer, this.message, this.safetyNote, this.demo = false});
  final List<PhotoItem> items;
  final String? provider, disclaimer, message, safetyNote;
  final bool demo;

  factory PhotoResult.fromJson(Json j) => PhotoResult(
        items: [for (final i in (j['items'] as List? ?? const [])) PhotoItem.fromJson(i as Json)],
        provider: j['providerName'] as String? ?? j['provider'] as String?,
        disclaimer: j['disclaimer'] as String?,
        message: j['message'] as String?,
        safetyNote: j['safetyNote'] as String?,
      );
}

/// Offline demo: a typical Hubballi lunch thali, matched against the bundled database,
/// plus one item that is not in it so the custom path is shown too.
PhotoResult demoPhotoResult(Catalog cat) {
  PhotoItem db(String id, double servings, double confidence, String portion) {
    final food = cat.foodById[id]!;
    return PhotoItem(name: food.name, foodId: id, servings: servings, serving: food.serving, portion: portion, kcal: 0, p: 0, c: 0, f: 0, confidence: confidence);
  }

  return PhotoResult(
    demo: true,
    provider: 'Demo',
    items: [
      if (cat.foodById.containsKey('jowar-roti-jolada-rotti')) db('jowar-roti-jolada-rotti', 2, 0.85, '2 jolada rotti'),
      if (cat.foodById.containsKey('dal-tadka')) db('dal-tadka', 1, 0.7, '1 katori dal (~150 ml)'),
      if (cat.foodById.containsKey('steamed-rice')) db('steamed-rice', 1, 0.8, '1 cup rice (~150 g)'),
      if (cat.foodById.containsKey('cucumber-salad')) db('cucumber-salad', 0.5, 0.6, 'Small side of cucumber'),
      PhotoItem(name: 'Ennegayi palya (brinjal side)', servings: 1, serving: '1 small bowl (~100 g)', portion: '1 small bowl (~100 g)', kcal: 140, p: 3, c: 10, f: 10, confidence: 0.45),
    ],
  );
}

/// Rows to log for the reviewed items (skips anything set to zero servings).
List<MealLog> photoItemsToMeals(Catalog cat, List<PhotoItem> items, {required MealSlot slot, required String date, required String Function() newId}) => [
      for (final it in items)
        if (it.servings > 0)
          it.matched && cat.foodById.containsKey(it.foodId)
              ? MealLog(id: newId(), date: date, slot: slot, foodId: it.foodId, qty: it.servings, source: 'photo', confidence: it.confidence)
              : MealLog(
                  id: newId(), date: date, slot: slot, foodId: null, qty: it.servings,
                  name: it.name.trim().isEmpty ? 'Custom item' : it.name.trim(),
                  kcal: it.kcal, p: it.p, c: it.c, f: it.f, source: 'photo', confidence: it.confidence,
                ),
    ];
