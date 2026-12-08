import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fitcognix/data/api/api.dart';
import 'package:fitcognix/data/api/token_store.dart';
import 'package:flutter_test/flutter_test.dart';

/// Records requests and answers from a route table, like a tiny fake server.
class FakeAdapter implements HttpClientAdapter {
  FakeAdapter(this.routes);
  final Map<String, (int, Object?)> routes;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<Uint8List>? body, Future<void>? cancel) async {
    requests.add(o);
    final key = '${o.method} ${o.uri.path}';
    final hit = routes[key];
    if (hit == null) throw DioException.connectionError(requestOptions: o, reason: 'offline');
    return ResponseBody.fromString(jsonEncode(hit.$2), hit.$1, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    });
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  FitCognixApi make(FakeAdapter a, TokenStore t) {
    final dio = Dio(BaseOptions(baseUrl: 'http://api.test/api/', contentType: 'application/json'))..httpClientAdapter = a;
    return FitCognixApi(tokens: t, dio: dio);
  }

  test('OTP verify maps the session and later calls carry the bearer token', () async {
    final a = FakeAdapter({
      'POST /api/auth/otp/request': (201, {'ok': true, 'devCode': '123456'}),
      'POST /api/auth/otp/verify': (201, {
        'token': 'jwt.abc',
        'user': {'id': 'u1', 'name': 'Rahul Hiremath', 'role': 'MEMBER', 'branchId': 'b1'},
      }),
      'GET /api/members/me': (200, {'id': 'mp1'}),
    });
    final tokens = MemoryTokenStore();
    final api = make(a, tokens);
    expect(await api.requestOtp('+919876543210'), '123456');
    final s = await api.verifyOtp('+919876543210', '123456');
    expect((s.token, s.role, s.name), ('jwt.abc', 'member', 'Rahul Hiremath'));
    await tokens.write(s.token);
    await api.myProfile();
    expect(a.requests.last.headers['Authorization'], 'Bearer jwt.abc');
  });

  test('AI coach goes through POST /ai/complete with the message list', () async {
    final a = FakeAdapter({
      'POST /api/ai/complete': (201, {'text': 'Drink water.', 'provider': 'pollinations', 'flags': <String>[]}),
    });
    final r = await make(a, MemoryTokenStore()).complete(task: 'chat', messages: [
      {'role': 'user', 'content': 'hi'},
    ]);
    expect(r['text'], 'Drink water.');
    final sent = a.requests.single.data as Map;
    expect(sent['task'], 'chat');
    expect(sent.containsKey('maxTokens'), isFalse, reason: 'null-aware entries are omitted');
  });

  test('errors: offline vs server message', () async {
    final a = FakeAdapter({
      'POST /api/classes/c1/book': (409, {'message': ['Class is full']}),
    });
    final api = make(a, MemoryTokenStore());
    await expectLater(api.book('c1'), throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Class is full').having((e) => e.status, 'status', 409)));
    await expectLater(api.workouts(), throwsA(isA<ApiException>().having((e) => e.offline, 'offline', isTrue)));
  });
}
