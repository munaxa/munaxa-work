import 'package:flutter_test/flutter_test.dart';
import 'package:munaxa_work/src/config.dart';

void main() {
  final config = AppConfig(workOrigin: Uri.parse('https://work.test.munaxa.com'));

  test('keeps a query written in the path a query, so one file of several opens (9 Dec)', () {
    final uri = config.api('/me/leave/claims/abc/document?file=0193a2b4-0000-7000-8000-000000000001');
    expect(uri.path, '/api/v1/me/leave/claims/abc/document');
    expect(uri.queryParameters, {'file': '0193a2b4-0000-7000-8000-000000000001'});
    expect(uri.toString(), isNot(contains('%3F')));
  });

  test('adds a query map beside one in the path, and leaves a plain path plain', () {
    expect(config.api('/me/payslips?year=2026', {'size': '10'}).queryParameters, {'year': '2026', 'size': '10'});
    expect(config.api('/me/profile').toString(), 'https://work.test.munaxa.com/api/v1/me/profile');
  });
}
