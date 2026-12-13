import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../auth/session.dart';
import '../config.dart';

/// Every way a Work API call can end. Screens switch on it; none of them sees an exception.
sealed class ApiResult<T> {
  const ApiResult();
}

class ApiOk<T> extends ApiResult<T> {
  const ApiOk(this.value);
  final T value;
}

/// The session is gone: the app returns to the sign-in screen.
class ApiSignedOut<T> extends ApiResult<T> {
  const ApiSignedOut();
}

/// Signed in, but this account is not a member of any Work company yet.
class ApiNoCompany<T> extends ApiResult<T> {
  const ApiNoCompany();
}

/// The person lacks the permission (403) or the record is not theirs (404).
class ApiNotAllowed<T> extends ApiResult<T> {
  const ApiNotAllowed();
}

/// A business rule refused it. [reason] is a catalogue key such as `leave.rejection.overlap`.
class ApiRefused<T> extends ApiResult<T> {
  const ApiRefused(this.reason);
  final String reason;
}

/// No connection, a timeout or a server error: worth trying again.
class ApiUnavailable<T> extends ApiResult<T> {
  const ApiUnavailable();
}

/// The server answered, but with an error of its own (5xx) or an answer the app could not read:
/// still worth trying again, but not the phone's connection, so not shown as one (owner test,
/// 6 Dec 2026).
class ApiServerError<T> extends ApiUnavailable<T> {
  const ApiServerError();
}

/// The Munaxa Work API with this phone's session: `Authorization: Bearer <access token>`, the same
/// routes and the same permission checks as the browser portals (Phase 19.1, AD-001 and AD-003).
class WorkApi {
  WorkApi({required this.config, required this.session, http.Client? httpClient}) : _http = httpClient ?? http.Client();

  final AppConfig config;
  final SessionController session;
  final http.Client _http;

  static const Duration _timeout = Duration(seconds: 20);

  /// Told after every call whether the Munaxa Work server could be reached (owner, 13 Dec 2026:
  /// one clear "No connection" bar, and nothing can be sent, while it cannot). `true` when the
  /// server answered anything of its own; `false` for no connection, a timeout, or a gateway saying
  /// the server behind it is not there (502, 503, 504: Testing switched off). A GET that worked also
  /// tells [onLoaded], for the bar's "last updated" time.
  void Function(bool reached)? onReach;
  void Function()? onLoaded;

  void _reached(http.Response? response, String method) {
    final status = response?.statusCode;
    final reached = status != null && status != 502 && status != 503 && status != 504;
    onReach?.call(reached);
    if (reached && method == 'GET' && status >= 200 && status < 300) onLoaded?.call();
  }

  static const String _noTenant = 'no tenant resolved';

  Future<ApiResult<T>> get<T>(String path, T Function(Object? json) parse, {Map<String, String>? query}) =>
      _call(() => config.api(path, query), 'GET', null, parse);

  Future<ApiResult<T>> post<T>(String path, Map<String, Object?> body, T Function(Object? json) parse) =>
      _call(() => config.api(path), 'POST', body, parse);

  Future<ApiResult<T>> put<T>(String path, Map<String, Object?> body, T Function(Object? json) parse) =>
      _call(() => config.api(path), 'PUT', body, parse);

  /// Uploads one file as the body of a POST (a document for a leave request, ADR-0086).
  Future<ApiResult<T>> upload<T>(
    String path,
    List<int> bytes, {
    required String mediaType,
    required String fileName,
    required T Function(Object? json) parse,
  }) => _call(() => config.api(path), 'POST', null, parse, file: (bytes: bytes, mediaType: mediaType, name: fileName));

  /// A file's bytes (the company logo on a payslip), with the same sign-in and refusal handling.
  Future<ApiResult<Uint8List>> bytes(String path) async {
    final token = await session.accessToken();
    if (token == null) return _noSession();
    var response = await _send(config.api(path), 'GET', null, token);
    _reached(response, 'BYTES');
    if (response == null) return const ApiUnavailable();
    if (response.statusCode == 401 && !_detail(response).toLowerCase().contains(_noTenant)) {
      final again = await session.recoverFromUnauthorized();
      if (again == null) return _noSession();
      response = await _send(config.api(path), 'GET', null, again);
      _reached(response, 'BYTES');
      if (response == null) return const ApiUnavailable();
    }
    if (response.statusCode >= 200 && response.statusCode < 300) return ApiOk(response.bodyBytes);
    return _outcome(response, (_) => Uint8List(0));
  }

  Future<ApiResult<T>> _call<T>(
    Uri Function() address,
    String method,
    Map<String, Object?>? body,
    T Function(Object? json) parse, {
    _File? file,
  }) async {
    final token = await session.accessToken();
    if (token == null) return _noSession();
    var response = await _send(address(), method, body, token, file);
    _reached(response, method);
    if (response == null) return const ApiUnavailable();
    if (response.statusCode == 401 && !_detail(response).toLowerCase().contains(_noTenant)) {
      // An access token can be ended early (sign-out elsewhere, a password change): refresh once.
      final again = await session.recoverFromUnauthorized();
      if (again == null) return _noSession();
      response = await _send(address(), method, body, again, file);
      _reached(response, method);
      if (response == null) return const ApiUnavailable();
    }
    return _outcome(response, parse);
  }

  /// Still signed in but no token: Identity could not be reached to refresh it, so the server is
  /// out of reach as well.
  ApiResult<T> _noSession<T>() {
    if (session.phase != SessionPhase.signedIn) return const ApiSignedOut();
    onReach?.call(false);
    return const ApiUnavailable();
  }

  Future<http.Response?> _send(Uri uri, String method, Map<String, Object?>? body, String token, [_File? file]) async {
    final headers = {
      'authorization': 'Bearer $token',
      'accept': 'application/json',
      if (body != null) 'content-type': 'application/json',
      if (file != null) 'content-type': file.mediaType,
      if (file != null) 'x-file-name': Uri.encodeComponent(file.name),
    };
    try {
      final future = switch (method) {
        'POST' => _http.post(uri, headers: headers, body: file?.bytes ?? jsonEncode(body)),
        'PUT' => _http.put(uri, headers: headers, body: jsonEncode(body)),
        _ => _http.get(uri, headers: headers),
      };
      return await future.timeout(_timeout);
    } on Object {
      return null;
    }
  }

  ApiResult<T> _outcome<T>(http.Response response, T Function(Object? json) parse) {
    final status = response.statusCode;
    if (status >= 200 && status < 300) {
      try {
        return ApiOk(parse(response.body.isEmpty ? null : jsonDecode(response.body)));
      } on Object {
        return const ApiServerError();
      }
    }
    switch (status) {
      case 401:
        return _detail(response).toLowerCase().contains(_noTenant) ? const ApiNoCompany() : const ApiSignedOut();
      case 403:
      case 404:
        return const ApiNotAllowed();
      // 400: the request itself was refused (a field the API does not accept). Not a connection
      // problem, so it reads as "not accepted", never as "check your connection" (owner test,
      // 6 Dec 2026).
      case 400:
      case 409:
      case 422:
        return ApiRefused(_detail(response));
      case 408:
      case 429:
        return const ApiUnavailable();
      default:
        return const ApiServerError();
    }
  }

  static String _detail(http.Response response) {
    try {
      final body = jsonDecode(response.body);
      if (body is Map && body['detail'] is String) return (body['detail'] as String).trim();
    } on Object {
      // Not JSON: no detail.
    }
    return '';
  }
}

/// A failed result carried over to another value type, for a screen that combines several reads.
ApiResult<U> failureAs<U>(ApiResult<Object?> result) => switch (result) {
  ApiSignedOut() => ApiSignedOut<U>(),
  ApiNoCompany() => ApiNoCompany<U>(),
  ApiNotAllowed() => ApiNotAllowed<U>(),
  ApiRefused(:final reason) => ApiRefused<U>(reason),
  ApiServerError() => ApiServerError<U>(),
  _ => ApiUnavailable<U>(),
};

typedef _File = ({List<int> bytes, String mediaType, String name});
