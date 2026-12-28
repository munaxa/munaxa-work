import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:munaxa_work/src/api/work_api.dart';
import 'package:munaxa_work/src/app/app_state.dart';
import 'package:munaxa_work/src/app/location.dart';
import 'package:munaxa_work/src/app/punch_sender.dart';
import 'package:munaxa_work/src/app/push.dart';
import 'package:munaxa_work/src/app/waiting.dart';
import 'package:munaxa_work/src/auth/identity_client.dart';
import 'package:munaxa_work/src/auth/session.dart';
import 'package:munaxa_work/src/auth/token_store.dart';
import 'package:munaxa_work/src/config.dart';
import 'package:munaxa_work/src/ui/widgets/clock_map.dart';

/// A Munaxa Work server in memory: Identity's token routes and the Work API's self-service routes.
class FakeBackend {
  FakeBackend({this.online = true, this.noCompany = false});

  bool online;

  /// My photo as HR put it on my record; none when null.
  Uint8List? photo;

  /// The Work server is off while the gateway still answers (503).
  bool workDown = false;
  bool noCompany;
  int tokenCalls = 0;
  String currentRefresh = 'refresh-1';
  final List<Map<String, Object?>> punches = [];
  final List<Map<String, Object?>> decisions = [];
  final List<String> calls = [];

  /// Every address asked for, with its query.
  final List<Uri> urls = [];

  bool clockedIn = true;

  /// A direct report's reimbursement waits on the manager's step (owner ask, 5 Dec 2026).
  bool teamClaim = false;

  /// HR's cover (owner, 13 Dec 2026): Lina decides for Karim, or Rania stands in for Omar.
  bool managerCovered = false;
  bool standingIn = false;
  final List<Map<String, Object?>> claimDecisions = [];

  /// The leave types and balances a company with the usual leave types has (owner test, 6 Dec
  /// 2026): Sick leave listed before Annual leave, and one hourly type.
  bool usualLeaveTypes = false;

  /// Annual leave earned a twelfth a month (owner, 16 Dec 2026), with its months.
  bool earnsMonthly = false;

  /// More of my own leave requests and claims, after the usual ones.
  final List<Map<String, Object?>> moreRequests = [];
  final List<Map<String, Object?>> moreClaims = [];

  /// More leave types and claim types after the usual ones (pictures of a full company list).
  final List<Map<String, Object?>> moreLeaveTypes = [];
  final List<Map<String, Object?>> moreClaimTypes = [];

  /// What the phone sent to raise and submit leave, and the drafts it took back.
  final List<Map<String, Object?>> raisedLeave = [];
  final List<Map<String, Object?>> submittedLeave = [];
  final List<String> withdrawnDrafts = [];

  /// The submission answers with a server error, to check the app takes its draft back.
  bool submissionFails = false;

  /// The company checks where people clock in (ADR-0084), and whether this phone is outside it.
  bool locationRequired = false;
  bool outsideArea = false;

  /// What the signed-in person may do in their company (`/session/me`).
  List<String> grants = [
    'leave.read-own',
    'leave.approve-team',
    'attendance.read-own',
    'people.read-own',
    'letter.request-own',
  ];

  /// The in-app sign-in form: the account's password, whether it has two-step, the code it takes.
  static const password = 'Correct-Horse-1';
  static const twoStepCode = '123456';
  bool twoStep = false;
  bool edgeLimited = false;
  final List<Map<String, Object?>> formBodies = [];
  final List<String?> userAgents = [];

  late final http.Client client = MockClient((request) async {
    if (!online) throw http.ClientException('offline');
    // Testing switched off: the phone has internet, but the gateway finds no Work server behind it.
    if (workDown && request.url.host == realConfig.workOrigin.host) return http.Response('', 503);
    final path = request.url.path;
    calls.add('${request.method} $path');
    urls.add(request.url);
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

  /// My devices and my password.
  bool othersSignedOut = false;
  String? changedPassword;
  final List<Map<String, Object?>> passwordBodies = [];

  /// My letters: what the app asked for.
  final List<Map<String, Object?>> letterRequests = [];

  /// Announcements meant for me (owner, 8 Dec 2026); none unless a test adds them.
  final List<Map<String, Object?>> announcements = [];

  /// Days before today with a punch missing, as `/me/attendance` lists them (owner, 9 Dec 2026).
  final List<Map<String, Object?>> missedPunches = [];

  /// Days before today on My attendance, as `/me/attendance` lists them; none unless a test adds them.
  final List<Map<String, Object?>> earlierDays = [];

  /// Requests to HR to fix a missed punch, as the app sent them (owner, 10 Dec 2026).
  final List<Map<String, Object?>> fixRequests = [];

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
      case 'sessions':
        return _json({
          'sessions': [
            {
              'id': 's-1',
              'current': true,
              'device': 'Android',
              'signed_in_at': '2026-12-02T06:40:00Z',
              'last_active_at': '2026-12-02T08:10:00Z',
            },
            if (!othersSignedOut)
              {
                'id': 's-2',
                'current': false,
                'device': 'Chrome on Windows',
                'signed_in_at': '2026-11-28T07:00:00Z',
                'last_active_at': '2026-12-01T15:30:00Z',
              },
          ],
        });
      case 'sessions/sign-out-others':
        othersSignedOut = true;
        return _json({'ok': true, 'signed_out': 1});
      case 'password':
        passwordBodies.add(Map<String, Object?>.from(body));
        if (body['current_password'] != password) return _json({'error': 'invalid_credentials'}, 400);
        if ((body['new_password'] as String).length < 12) {
          return _json({'error': 'password_rejected', 'reason': 'too_short', 'violations': []}, 400);
        }
        if (enrolled && !confirmed) return _json({'error': 'confirm_required'}, 403);
        changedPassword = body['new_password'] as String;
        return _json({'ok': true, 'signed_out': 2});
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
        return _json({'secret': 'JBSWY3DPEHPK3PXP', 'uri': 'otpauth://totp/Munaxa:rania?secret=JBSWY3DPEHPK3PXP'});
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
        'grants': grants,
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
        if (managerCovered)
          'managerStandIn': {
            'employmentId': 'e-5',
            'name': {'en': 'Lina Haddad'},
          },
        if (standingIn)
          'standingInFor': [
            {
              'approver': {
                'employmentId': 'e-7',
                'name': {'en': 'Omar Nasser'},
              },
              'until': '2026-12-20T21:00:00Z',
            },
          ],
      }),
      ('GET', '/me/attendance') => _json(_attendance()),
      ('PUT', '/me/push-device') => _pushDevice(request),
      ('POST', '/me/push-device/forget') => _forgetPushDevice(request),
      ('POST', '/me/attendance/events') => _punch(request),
      ('POST', '/me/attendance/corrections') => _askFix(request),
      ('GET', '/me/leave/balances') when usualLeaveTypes => _json({
        'items': [
          {
            'leaveTypeId': 't-annual',
            'leaveYearStart': '2026-01-01',
            'leaveYearEnd': '2026-12-31',
            'openingMinutes': 6720,
            'accruedMinutes': 0,
            'carriedInMinutes': 1920,
            'consumedMinutes': 2400,
            'adjustedMinutes': 480,
            'expiredMinutes': 0,
            'availableMinutes': 6720,
            if (earnsMonthly) ...{
              'openingMinutes': 0,
              'carriedInMinutes': 0,
              'accruedMinutes': 10080,
              'consumedMinutes': 2400,
              'adjustedMinutes': 0,
              // By December the year's 21 days are all earned; 5 taken.
              'availableMinutes': 10080 - 2400,
              'earnedByMonth': [
                for (var k = 1; k <= 12; k++)
                  {'month': '2026-${k.toString().padLeft(2, '0')}', 'earnedMinutes': 10080 * k ~/ 12},
              ],
            },
          },
        ],
      }),
      ('GET', '/me/leave/balances') => _json({
        'items': [
          {'leaveTypeId': 't-annual', 'availableMinutes': 6720},
        ],
      }),
      ('GET', '/me/leave/types' || '/my-team/leave/types') when usualLeaveTypes => _json({
        'items': [
          {
            'leaveTypeId': 't-sick',
            'code': 'sick',
            'name': {'en': 'Sick leave', 'ar': 'إجازة مرضية'},
            'unit': 'days',
          },
          {
            'leaveTypeId': 't-annual',
            'code': 'annual',
            'name': {'en': 'Annual leave', 'ar': 'إجازة سنوية'},
            'unit': 'days',
          },
          {
            'leaveTypeId': 't-personal-hourly',
            'code': 'personal-hourly',
            'name': {'en': 'Personal hours', 'ar': 'مغادرة شخصية'},
            'unit': 'hours',
          },
          ...moreLeaveTypes,
        ],
      }),
      // The real API's answers (owner test, 6 Dec 2026): raising returns the new id and its totals
      // but no version, and submitting refuses an expectedVersion below 1 with a 400.
      ('POST', '/me/leave/requests') => _raiseLeave(request),
      ('POST', '/me/leave/requests/r-new/submission') => _submitLeave(request),
      ('POST', '/me/leave/requests/r-new/withdrawal') => _withdrawDraft(request),
      ('GET', '/me/leave/types' || '/my-team/leave/types') => _json({
        'items': [
          {
            'leaveTypeId': 't-annual',
            'name': {'en': 'Annual leave', 'ar': 'إجازة سنوية'},
            'unit': 'days',
          },
        ],
      }),
      ('GET', '/me/leave/claim-types') => _json([
        {
          'claimTypeId': 'ct-overtime',
          'kind': 'overtime',
          'name': {'en': 'Overtime on a working day', 'ar': 'عمل إضافي في يوم عمل'},
        },
        {
          'claimTypeId': 'ct-fuel',
          'kind': 'expense',
          'name': {'en': 'Vehicle fuel', 'ar': 'وقود المركبة'},
          'attachmentRequired': true,
          'currency': 'JOD',
        },
        ...moreClaimTypes,
      ]),
      ('GET', '/me/leave/claims') => _json([
        {
          'claimId': 'c-1',
          'kind': 'expense',
          'typeName': {'en': 'Vehicle fuel', 'ar': 'وقود المركبة'},
          'workDate': '2026-11-20',
          'amount': '12.500',
          'currency': 'JOD',
          'state': 'pending_approval',
          'version': 1,
          'note': 'Client visit in Zarqa',
          'hasDocument': true,
          // The manager approved; it now waits for HR, as a leave request does.
          'approvalSteps': ['line_manager', 'hr'],
          'awaiting': 'hr',
          'decisions': [
            {'step': 'line_manager', 'decision': 'approved', 'decidedAt': '2026-12-04T09:00:00Z', 'comment': 'Fine'},
          ],
        },
        {
          'claimId': 'c-0',
          'kind': 'overtime',
          'typeName': {'en': 'Overtime on a working day', 'ar': 'عمل إضافي في يوم عمل'},
          'workDate': '2026-11-10',
          'startTime': '17:00',
          'endTime': '19:30',
          'minutes': 150,
          'project': 'Year-end stock count',
          'state': 'rejected',
          'version': 2,
          'approvalSteps': ['line_manager', 'hr'],
          'decisions': [
            {
              'step': 'line_manager',
              'decision': 'rejected',
              'decidedAt': '2026-11-11T09:00:00Z',
              'comment': 'Not agreed beforehand',
            },
          ],
        },
        ...moreClaims,
      ]),
      ('GET', '/my-team/leave/claims') => _json([
        if (teamClaim)
          {
            'claimId': 'c-2',
            'employmentId': 'e-2',
            'kind': 'expense',
            'typeName': {'en': 'Vehicle fuel', 'ar': 'وقود المركبة'},
            'workDate': '2026-12-03',
            'amount': '20.000',
            'currency': 'JOD',
            'note': 'Site visit',
            'state': 'pending_approval',
            'version': 1,
            'approvalSteps': ['line_manager', 'hr'],
            'awaiting': 'line_manager',
            'decisions': <Object?>[],
          },
      ]),
      ('POST', '/my-team/leave/claims/c-2/decision') => _decideClaim(request),
      ('POST', '/me/leave/claims/c-1/withdrawal') => _withdrawClaim(),
      ('GET', '/me/leave/requests') => _json({
        'items': [
          {
            ..._request('r-1', 'e-1', 'pending_approval'),
            // Owner test, 5 Dec 2026: the manager approved; it now waits for HR.
            'approvalSteps': ['line_manager', 'hr'],
            'awaiting': managerCovered ? 'line_manager' : 'hr',
            'stepDecisions': [
              if (!managerCovered)
                {'step': 'line_manager', 'decision': 'approved', 'decidedAt': '2026-12-04T09:00:00Z'},
            ],
          },
          ...moreRequests,
        ],
      }),
      ('POST', '/me/leave/requests/r-1/withdrawal') => _withdrawRequest(),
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
      ('GET', '/me/profile') => _json(_profile),
      ('GET', '/me/payroll/bank-account') => _json(const {
        'recorded': true,
        'iban': 'JO94CBJO0010000000000131000302',
        'accountHolder': 'Rania Saeed',
        'bankName': 'Arab Bank',
        'branchName': 'Shmeisani',
        'accountNumber': '0131-000302-500',
      }),
      ('GET', '/me/profile/photo') => photo == null
          ? _json({'title': 'No photo'}, 404)
          : http.Response.bytes(photo!, 200, headers: {'content-type': 'image/png'}),
      ('GET', '/me/letters') => _json(_letters()),
      ('POST', '/me/letters/requests') => _askLetter(request),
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
      ('GET', '/me/loans') => _json({
        'items': [
          {
            'loanId': 'loan-1',
            'kind': 'advance',
            'state': 'active',
            'amount': {'amountMinor': '300000', 'currencyCode': 'JOD', 'currencyExponent': 3},
            'instalmentCount': 3,
            'instalment': {'amountMinor': '100000', 'currencyCode': 'JOD', 'currencyExponent': 3},
            'repaymentsKnown': true,
            'repaid': {'amountMinor': '100000', 'currencyCode': 'JOD', 'currencyExponent': 3},
            'remaining': {'amountMinor': '200000', 'currencyCode': 'JOD', 'currencyExponent': 3},
            'repayments': [
              {
                'period': '2026-11',
                'amount': {'amountMinor': '100000', 'currencyCode': 'JOD', 'currencyExponent': 3},
              },
            ],
            'upcoming': [
              {
                'period': '2026-12',
                'amount': {'amountMinor': '100000', 'currencyCode': 'JOD', 'currencyExponent': 3},
              },
              {
                'period': '2027-01',
                'amount': {'amountMinor': '100000', 'currencyCode': 'JOD', 'currencyExponent': 3},
              },
            ],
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
      ('GET', '/me/announcements') => _json({'items': announcements}),
      ('POST', final path) when path.startsWith('/me/announcements/') && path.endsWith('/read') => _markRead(path),
      _ => _json({'detail': 'Not found'}, 404),
    };
  }

  http.Response _markRead(String path) {
    final id = path.split('/')[3];
    for (final one in announcements) {
      if (one['announcementId'] == id) one['read'] = true;
    }
    return _json({'read': true});
  }

  static const Map<String, Object?> _profile = {
    'linked': true,
    'personNumber': 'P-1007',
    'legalName': {'en': 'Rania Saeed', 'ar': 'رانيا سعيد'},
    'job': {
      'grade': {'en': 'B', 'ar': 'B'},
      'contractTypeCode': 'indefinite',
      'joinedOn': '2021-08-15',
    },
    'contacts': [
      {'channel': 'mobile', 'purpose': 'personal', 'value': '+962 79 123 4567', 'isPrimary': true},
      {'channel': 'email', 'purpose': 'personal', 'value': 'rania.saeed@example.test', 'isPrimary': false},
    ],
    'addresses': [
      {
        'kind': 'residential',
        'lines': [
          {'en': 'Mecca Street 12', 'ar': 'شارع مكة 12'},
        ],
        'city': {'en': 'Amman', 'ar': 'عمّان'},
        'countryCode': 'JO',
      },
    ],
    'emergencyContacts': [
      {
        'name': {'en': 'Noura Saeed', 'ar': 'نورة سعيد'},
        'relationshipCode': 'sister',
        'telephone': '+962 79 765 4321',
        'priority': 1,
      },
    ],
    'education': [
      {
        'organizationName': {'en': 'University of Jordan', 'ar': 'الجامعة الأردنية'},
        'title': {'en': 'BSc Accounting', 'ar': 'بكالوريوس محاسبة'},
        'fromDate': '2010-09-01',
        'toDate': '2014-06-30',
      },
    ],
    'experience': [],
    'certificates': [
      {
        'organizationName': {'en': 'PMI', 'ar': 'معهد إدارة المشاريع'},
        'title': {'en': 'PMP', 'ar': 'محترف إدارة المشاريع'},
        'fromDate': '2022-01-01',
        'expiresOn': '2028-01-01',
      },
    ],
  };

  Map<String, Object?> _letters() => {
    'linked': true,
    'types': [
      {
        'letterTemplateId': '0190a3e1-0000-7000-8000-000000000001',
        'name': {'en': 'Salary certificate', 'ar': 'شهادة راتب'},
        'category': 'salary',
        'requiresApproval': false,
      },
      {
        'letterTemplateId': '0190a3e1-0000-7000-8000-000000000002',
        'name': {'en': 'Experience letter', 'ar': 'شهادة خبرة'},
        'category': 'experience',
        'requiresApproval': true,
      },
    ],
    'requests': [
      for (final (i, asked) in letterRequests.reversed.indexed)
        {
          'letterRequestId': 'lr-new-$i',
          'name': {'en': 'Salary certificate', 'ar': 'شهادة راتب'},
          'status': 'requested',
          'locale': asked['locale'],
          'requestedAt': DateTime.now().toUtc().toIso8601String(),
          if (asked['purpose'] != null) 'purpose': asked['purpose'],
        },
      {
        'letterRequestId': 'lr-1',
        'name': {'en': 'Salary certificate', 'ar': 'شهادة راتب'},
        'status': 'issued',
        'locale': 'en',
        'requestedAt': '2026-11-20T07:00:00Z',
        'purpose': 'Bank loan',
        'referenceNumber': 'HR-2026-0412',
        'issuedAt': '2026-11-22T09:00:00Z',
      },
    ],
  };

  http.Response _askLetter(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    letterRequests.add(body);
    return _json({'letterRequestId': 'lr-new', 'status': 'requested'}, 201);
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
    'requestedAt': '2026-12-01T08:00:00Z',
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
        ...earlierDays,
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
        if (clockedIn) {'kind': 'clock_in', 'occurredAt': inAt, 'attendanceDate': today},
      ],
      if (clockedIn) 'openSince': inAt,
      if (clockedIn) 'openDate': today,
      'locationRequired': locationRequired,
      'missedPunches': missedPunches,
      'ownRequests': [
        for (final (i, sent) in fixRequests.indexed)
          {
            'correctionId': 'fix-$i',
            'attendanceDate': sent['attendanceDate'],
            'punchKind': sent['punchKind'],
            'occurredAt': sent['occurredAt'],
            'reason': sent['reason'],
            'state': 'requested',
            'requestedAt': sent['occurredAt'],
            'version': 1,
          },
      ],
      'requestAllowance': {'days': 7, 'perMonth': 5, 'usedThisMonth': fixRequests.length},
    };
  }

  http.Response _askFix(http.Request request) {
    fixRequests.add(jsonDecode(request.body) as Map<String, Object?>);
    return _json({'correctionId': 'fix-${fixRequests.length - 1}', 'state': 'requested'}, 201);
  }

  http.Response _punch(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    if (locationRequired && (outsideArea || body['location'] == null)) {
      final reason = outsideArea ? 'outside_work_site' : 'location_required';
      return _json({'status': 422, 'detail': 'attendance.rejection.$reason'}, 422);
    }
    punches.add(body);
    clockedIn = body['kind'] == 'clock_in';
    return _json({
      'kind': body['kind'],
      'occurredAt': DateTime.now().toUtc().toIso8601String(),
      'alreadyRecorded': false,
    });
  }

  http.Response _decide(http.Request request) {
    decisions.add(jsonDecode(request.body) as Map<String, Object?>);
    return _json(_request('r-2', 'e-2', 'approved'));
  }

  http.Response _decideClaim(http.Request request) {
    claimDecisions.add(jsonDecode(request.body) as Map<String, Object?>);
    return _json({'claimId': 'c-2', 'state': 'pending_approval', 'version': 2});
  }

  /// This phone's push registrations, as the server holds them (Work ADR-0089).
  final Map<String, Map<String, Object?>> pushDevices = {};

  http.Response _pushDevice(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    pushDevices[body['token']! as String] = body;
    return http.Response('', 204);
  }

  http.Response _forgetPushDevice(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    pushDevices.remove(body['token']);
    return http.Response('', 204);
  }

  /// Claims taken back, by id (Work ADR-0087).
  final List<String> withdrawnClaims = [];
  final List<String> withdrawnRequests = [];

  http.Response _raiseLeave(http.Request request) {
    raisedLeave.add(jsonDecode(request.body) as Map<String, Object?>);
    return _json({'leaveRequestId': 'r-new', 'totalMinutes': 960, 'days': 2, 'excluded': []}, 201);
  }

  http.Response _submitLeave(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    final version = body['expectedVersion'];
    if (version is! int || version < 1) {
      return _json({
        'statusCode': 400,
        'message': ['expectedVersion must not be less than 1'],
        'error': 'Bad Request',
      }, 400);
    }
    if (submissionFails) return _json({'detail': 'Internal server error'}, 500);
    submittedLeave.add(body);
    return _json({..._request('r-new', 'e-1', 'pending_approval'), 'version': 2});
  }

  http.Response _withdrawDraft(http.Request request) {
    final body = jsonDecode(request.body) as Map<String, Object?>;
    if (body['expectedVersion'] != 1) return _json({'detail': 'stale_version'}, 409);
    withdrawnDrafts.add('r-new');
    return _json({'leaveRequestId': 'r-new', 'state': 'withdrawn', 'version': 2});
  }

  http.Response _withdrawRequest() {
    withdrawnRequests.add('r-1');
    return _json({'leaveRequestId': 'r-1', 'state': 'withdrawn', 'version': 3});
  }

  http.Response _withdrawClaim() {
    withdrawnClaims.add('c-1');
    return _json({'claimId': 'c-1', 'state': 'withdrawn'});
  }

  static http.Response _json(Object body, [int status = 200]) =>
      http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

  /// A signed-in app wired to this backend, with a stored session.
  Future<AppState> signedInApp({String? language, PushService? push, IconBadge? iconBadge}) async {
    final store = MemoryTokenStore()..session = StoredSession(refreshToken: currentRefresh, organization: 'org-1');
    if (language != null) store.preferences['language'] = language;
    return appWith(store, push: push, iconBadge: iconBadge);
  }

  /// Where the phone is, for punches and the clock card's map.
  final FakeLocation location = FakeLocation();

  AppState appWith(
    TokenStore store, {
    BrowserSignIn? browser,
    DeviceLock? lock,
    PushService? push,
    IconBadge? iconBadge,
  }) {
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
      punches: PunchSender(store: store, api: api),
      lock: lock ?? FakeLock(),
      location: location,
      push: push,
      iconBadge: iconBadge ?? const NoIconBadge(),
      clockMap: (context, at, language, onPlace) =>
          SampleClockMap(at: at, place: language == 'ar' ? 'الشميساني' : 'Shmeisani', onPlace: onPlace),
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

/// The phone's location in tests: allowed or not, and where the phone is.
class FakeLocation implements PhoneLocation {
  LocationAccess access = LocationAccess.granted;

  /// What the phone answers when the app asks (the phone's own prompt).
  LocationAccess answer = LocationAccess.granted;
  PunchLocation? here = const PunchLocation(latitude: 31.9665, longitude: 35.8936, accuracyMetres: 12);
  int asked = 0;

  @override
  Future<LocationAccess> check() async => access;

  @override
  Future<LocationAccess> request() async {
    asked++;
    if (access == LocationAccess.denied) access = answer;
    return access;
  }

  @override
  Future<PunchLocation?> current() async => access == LocationAccess.granted ? here : null;

  @override
  Future<void> openSettings() async {}
}

/// The app icon's mark, as the phone would be told it.
class FakeIconBadge implements IconBadge {
  final List<int> shown = [];

  @override
  Future<void> show(int count) async => shown.add(count);
}
