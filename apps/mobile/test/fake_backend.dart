import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:munaxa_work/src/api/work_api.dart';
import 'package:munaxa_work/src/app/app_state.dart';
import 'package:munaxa_work/src/app/punch_queue.dart';
import 'package:munaxa_work/src/auth/identity_client.dart';
import 'package:munaxa_work/src/auth/session.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/config.dart';

/// A Munaxa Work server in memory: Identity's token routes and the Work API's self-service routes.
class FakeBackend {
  FakeBackend({this.online = true, this.noCompany = false});

  bool online;
  bool noCompany;
  int tokenCalls = 0;
  String currentRefresh = 'refresh-1';
  final List<Map<String, Object?>> punches = [];
  final List<Map<String, Object?>> decisions = [];
  final List<String> calls = [];

  bool clockedIn = true;

  /// The in-app sign-in form: the account's password, whether it has two-step, the code it takes.
  static const password = 'Correct-Horse-1';
  static const twoStepCode = '123456';
  bool twoStep = false;
  bool edgeLimited = false;
  final List<Map<String, Object?>> formBodies = [];
  final List<String?> userAgents = [];

  late final http.Client client = MockClient((request) async {
    if (!online) throw http.ClientException('offline');
    final path = request.url.path;
    calls.add('${request.method} $path');
    if (path == '/api/auth/native/token') return _token(request);
    if (path == '/api/auth/native/revoke') return http.Response('', 200);
    if (path == '/api/auth/native/password' && edgeLimited) {
      return http.Response(
        jsonEncode({'code': 'SECURITY_RATE_LIMITED', 'retryAfterSeconds': 30}),
        429,
        headers: {'content-type': 'application/json', 'retry-after': '30'},
      );
    }
    if (path == '/api/auth/native/password') return _password(request);
    if (path == '/api/auth/native/two-step') return _twoStep(request);
    if (path.startsWith('/api/auth/native/password-reset')) return _reset(request);
    if (path == '/api/auth/native/setup-code') return _setupCode(request);
    if (path.startsWith('/api/auth/native/account/')) return _account(request);
    if (request.headers['authorization'] != 'Bearer access-$tokenCalls') {
      return _json({'detail': 'Unauthorized'}, 401);
    }
    if (noCompany) return _json({'detail': 'No tenant resolved for this request'}, 401);
    return _api(request);
  });

  http.Response _password(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    formBodies.add(body);
    userAgents.add(request.headers['user-agent']);
    if (body['client_id'] != 'work-mobile') return _json({'error': 'invalid_client'}, 401);
    // Staff with no email sign in with the organisation and their employee number (ADR-0015).
    final byNumber = body['organization'] == organization && body['identifier'] == employeeNumber;
    if ((body['identifier'] != 'rania@example.test' && !byNumber) || body['password'] != password) {
      return _json({'error': 'invalid_credentials'}, 400);
    }
    if (twoStep) return _json({'next': 'two_step', 'challenge': 'challenge-1', 'expires_in': 300});
    return _granted();
  }

  http.Response _twoStep(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    formBodies.add(body);
    userAgents.add(request.headers['user-agent']);
    if (body['challenge'] != 'challenge-1') return _json({'error': 'expired'}, 400);
    if (body['code'] != twoStepCode) return _json({'error': 'invalid_code'}, 400);
    return _granted();
  }

  /// The forgotten password by emailed code (Identity ADR-0014).
  static const resetCode = '12345678';
  final List<Map<String, Object?>> resetBodies = [];
  String? newPassword;

  http.Response _reset(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    resetBodies.add(body);
    if (body['client_id'] != 'work-mobile') return _json({'error': 'invalid_client'}, 401);
    switch (request.url.path) {
      case '/api/auth/native/password-reset':
        return _json({'ok': true, 'expires_in': 1800});
      case '/api/auth/native/password-reset/code':
        if (body['code'] != resetCode) return _json({'error': 'invalid_code'}, 400);
        return _json({'reset_token': 'reset-token-1', 'organization': 'org-1', 'expires_in': 1800});
      default:
        if (body['reset_token'] != 'reset-token-1') return _json({'error': 'expired'}, 400);
        if ((body['password'] as String).length < 12) {
          return _json({'error': 'password_rejected', 'reason': 'too_short', 'violations': []}, 400);
        }
        newPassword = body['password'] as String;
        return _json({'ok': true});
    }
  }

  /// A setup code from the administrator, for a login with no email address (Identity ADR-0015).
  static const organization = 'nour-bakery';
  static const employeeNumber = 'EMP-2026-000001';
  static const setupCode = '48213907';

  http.Response _setupCode(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    resetBodies.add(body);
    if (body['client_id'] != 'work-mobile') return _json({'error': 'invalid_client'}, 401);
    if (body['organization'] != organization ||
        body['employee_number'] != employeeNumber ||
        body['code'] != setupCode) {
      return _json({'error': 'invalid_code'}, 400);
    }
    return _json({'reset_token': 'reset-token-1', 'organization': 'org-1', 'expires_in': 1800});
  }

  /// Two-step settings for this device's session.
  bool enrolled = false;
  bool confirmed = false;
  final List<String> accountCalls = [];

  http.Response _account(http.Request request) {
    final route = request.url.path.replaceFirst('/api/auth/native/account/', '');
    accountCalls.add(route);
    if (request.headers['authorization'] != 'Bearer access-$tokenCalls') {
      return _json({'error': 'invalid_token'}, 401);
    }
    final body = request.method == 'POST' ? jsonDecode(request.body) as Map<String, Object?> : const {};
    final client = request.method == 'GET' ? request.url.queryParameters['client_id'] : body['client_id'];
    if (client != 'work-mobile') return _json({'error': 'invalid_client'}, 401);
    switch (route) {
      case 'two-step':
        return _json({
          'available': true,
          'enabled': enrolled,
          'required': false,
          'recovery_codes_left': enrolled ? 10 : null,
          'confirmed': confirmed,
          'has_password': true,
        });
      case 'confirm':
        if (body['password'] != password || (enrolled && body['code'] != twoStepCode)) {
          return _json({'error': 'invalid_credentials'}, 400);
        }
        confirmed = true;
        return _json({'ok': true, 'expires_in': 300});
    }
    if (!confirmed) return _json({'error': 'confirm_required'}, 403);
    switch (route) {
      case 'two-step/setup':
        return _json({
          'secret': 'JBSWY3DPEHPK3PXP',
          'uri': 'otpauth://totp/Munaxa:rania?secret=JBSWY3DPEHPK3PXP',
        });
      case 'two-step/confirm':
        if (body['code'] != twoStepCode) return _json({'error': 'invalid_code'}, 400);
        enrolled = true;
        return _json({
          'recovery_codes': ['aaaa-bbbb', 'cccc-dddd'],
        });
      case 'two-step/off':
        enrolled = false;
        return _json({'ok': true});
      default:
        return _json({
          'recovery_codes': ['eeee-ffff'],
        });
    }
  }

  http.Response _granted() {
    tokenCalls++;
    currentRefresh = 'refresh-${tokenCalls + 1}';
    return _json({
      'access_token': 'access-$tokenCalls',
      'token_type': 'Bearer',
      'expires_in': 300,
      'refresh_token': currentRefresh,
      'organization': 'org-1',
    });
  }

  http.Response _token(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    if (body['grant_type'] == 'refresh_token' && body['refresh_token'] != currentRefresh) {
      return _json({'error': 'invalid_grant'}, 400);
    }
    tokenCalls++;
    currentRefresh = 'refresh-${tokenCalls + 1}';
    return _json({
      'access_token': 'access-$tokenCalls',
      'token_type': 'Bearer',
      'expires_in': 300,
      'refresh_token': currentRefresh,
      'organization': 'org-1',
    }, 200);
  }

  http.Response _api(http.Request request) {
    final path = request.url.path.replaceFirst('/api/v1', '');
    return switch ((request.method, path)) {
      ('GET', '/session/me') => _json({
        'grants': ['leave.read-own', 'leave.approve-team', 'attendance.read-own'],
        'displayName': {'en': 'Rania Saeed', 'ar': 'رانيا سعيد'},
        'organizationName': {'en': 'Al Noor Trading', 'ar': 'النور للتجارة'},
      }),
      ('GET', '/me/leave/profile') => _json({
        'employment': {
          'employmentId': 'e-1',
          'employmentNumber': 'E-1007',
          'name': {'en': 'Rania Saeed'},
        },
        'manager': {
          'employmentId': 'e-9',
          'name': {'en': 'Karim Jaber', 'ar': 'كريم جابر'},
        },
        'directReports': 2,
      }),
      ('GET', '/me/attendance') => _json(_attendance()),
      ('POST', '/me/attendance/events') => _punch(request),
      ('GET', '/me/leave/balances') => _json({
        'items': [
          {'leaveTypeId': 't-annual', 'availableMinutes': 6720},
        ],
      }),
      ('GET', '/me/leave/types' || '/my-team/leave/types') => _json({
        'items': [
          {
            'leaveTypeId': 't-annual',
            'name': {'en': 'Annual leave', 'ar': 'إجازة سنوية'},
            'unit': 'days',
          },
        ],
      }),
      ('GET', '/me/leave/requests') => _json({
        'items': [_request('r-1', 'e-1', 'pending_approval')],
      }),
      ('GET', '/my-team/leave/members') => _json({
        'items': [
          {
            'employmentId': 'e-2',
            'name': {'en': 'Omar Saleh'},
          },
        ],
      }),
      ('GET', '/my-team/leave/requests') => _json({
        'items': [_request('r-2', 'e-2', 'pending_approval')],
      }),
      ('POST', '/my-team/leave/requests/r-2/decision') => _decide(request),
      ('GET', '/me/payroll/payslips') => _json({
        'items': [
          {
            'payrollResultId': 'p-1',
            'periodStart': '2026-11-01',
            'periodEnd': '2026-11-30',
            'paymentDate': '2026-11-30',
            'gross': {'amount': '1267.000', 'currencyCode': 'JOD'},
            'totalDeductions': {'amount': '82.500', 'currencyCode': 'JOD'},
            'net': {'amount': '1184.500', 'currencyCode': 'JOD'},
          },
        ],
      }),
      ('GET', '/me/payroll/payslips/p-1') => _json({
        'payrollResultId': 'p-1',
        'periodStart': '2026-11-01',
        'periodEnd': '2026-11-30',
        'paymentDate': '2026-11-30',
        'gross': {'amount': '1267.000', 'currencyCode': 'JOD'},
        'totalDeductions': {'amount': '82.500', 'currencyCode': 'JOD'},
        'net': {'amount': '1184.500', 'currencyCode': 'JOD'},
        'earnings': [
          {
            'lineId': 'l-1',
            'code': 'BASIC_SALARY',
            'amount': {'amount': '1100.000', 'currencyCode': 'JOD'},
          },
          {
            'lineId': 'l-2',
            'code': 'TRANSPORT_ALLOWANCE',
            'amount': {'amount': '167.000', 'currencyCode': 'JOD'},
          },
        ],
        'deductions': [
          {
            'lineId': 'l-3',
            'code': 'SSC_EMPLOYEE',
            'amount': {'amount': '82.500', 'currencyCode': 'JOD'},
            'statutory': {
              'explanationEn': '7.5% of a contribution wage of JOD 1,100.000',
              'explanationAr': '7.5% من أجر الاشتراك 1,100.000 دينار',
              'flaggedForReview': false,
            },
          },
        ],
      }),
      _ => _json({'detail': 'Not found'}, 404),
    };
  }

  Map<String, Object?> _request(String id, String employment, String state) => {
    'leaveRequestId': id,
    'employmentId': employment,
    'leaveTypeId': 't-annual',
    'fromDate': '2026-12-06',
    'toDate': '2026-12-10',
    'totalMinutes': 2400,
    'state': state,
    'version': 2,
  };

  Map<String, Object?> _attendance() {
    final now = DateTime.now();
    final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final start = DateTime(now.year, now.month, now.day, 8).toUtc().toIso8601String();
    final end = DateTime(now.year, now.month, now.day, 16).toUtc().toIso8601String();
    final inAt = now.subtract(const Duration(hours: 2)).toUtc().toIso8601String();
    return {
      'linked': true,
      'today': today,
      'zone': 'Asia/Amman',
      'days': [
        {
          'attendanceDate': today,
          'dayKind': 'working',
          'state': 'pending',
          'expectedStartAt': start,
          'expectedEndAt': end,
          'expectedMinutes': 480,
          'workedMinutes': 0,
          'leaveState': 'none',
          'firstInAt': inAt,
        },
      ],
      'recentPunches': [
        if (clockedIn) {'kind': 'clock_in', 'occurredAt': inAt},
      ],
    };
  }

  http.Response _punch(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    punches.add(body);
    clockedIn = body['kind'] == 'clock_in';
    return _json({'kind': body['kind'], 'occurredAt': body['reportedAt'], 'alreadyRecorded': false});
  }

  http.Response _decide(http.Request request) {
    decisions.add(jsonDecode(request.body) as Map<String, Object?>);
    return _json(_request('r-2', 'e-2', 'approved'));
  }

  static http.Response _json(Object body, [int status = 200]) =>
      http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

  /// A signed-in app wired to this backend, with a stored session.
  Future<AppState> signedInApp({String? language}) async {
    final store = MemoryTokenStore()
      ..session = StoredSession(refreshToken: currentRefresh, organization: 'org-1');
    if (language != null) store.preferences['language'] = language;
    return appWith(store);
  }

  AppState appWith(TokenStore store, {BrowserSignIn? browser, DeviceLock? lock}) {
    final session = SessionController(
      config: realConfig,
      store: store,
      identity: IdentityClient(realConfig, httpClient: client),
      browser: browser,
    );
    final api = WorkApi(config: realConfig, session: session, httpClient: client);
    return AppState(
      config: realConfig,
      session: session,
      store: store,
      api: api,
      punches: PunchQueue(store: store, api: api),
      lock: lock ?? FakeLock(),
    );
  }
}

final realConfig = AppConfig(
  workOrigin: Uri.parse('https://work.test.munaxa.com'),
  identityIssuer: 'https://id.test.munaxa.com',
  environmentLabel: 'Testing',
);

class FakeLock implements DeviceLock {
  FakeLock({this.has = true, this.pass = true});
  bool has;
  bool pass;
  int asked = 0;

  @override
  Future<bool> available() async => has;

  @override
  Future<bool> unlock(String reason) async {
    asked++;
    return pass;
  }
}
