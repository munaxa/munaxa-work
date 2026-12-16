import 'package:intl/intl.dart';

/// Dates, times, durations and money, in the reader's language.
///
/// Times and amounts keep Western digits in Arabic too, as the web portals do, so a payslip reads
/// the same on the phone as on paper. Month and day names follow the language.
class Formats {
  const Formats(this.language);

  final String language;

  String get _locale => language == 'ar' ? 'ar' : 'en';

  /// A date pattern in the reader's language, always with Western digits.
  DateFormat _date(String pattern, [String? locale]) => DateFormat(pattern, locale ?? _locale)..useNativeDigits = false;

  String time(DateTime value) => _date('HH:mm', 'en').format(value.toLocal());

  /// "10:42:07", the clock card's live time.
  String clock(DateTime value) => _date('HH:mm:ss', 'en').format(value.toLocal());

  /// "2 Dec, 10:42".
  String dayTime(DateTime value) =>
      '${_date('d MMM').format(value.toLocal())}${language == 'ar' ? '، ' : ', '}${time(value)}';

  /// "2 Dec".
  String shortDay(DateTime value) => _date('d MMM').format(value.toLocal());

  /// "Tuesday, 1 December".
  String longDay(DateTime value) => _date(language == 'ar' ? 'EEEE، d MMMM' : 'EEEE, d MMMM').format(value.toLocal());

  /// "Tuesday 1 Dec".
  String dayLabel(String civilDate) {
    final date = civilDateOf(civilDate);
    if (date == null) return civilDate;
    return _date(language == 'ar' ? 'EEEE d MMMM' : 'EEEE d MMM').format(date);
  }

  /// "6 Dec" or "6 to 10 Dec".
  String range(String fromDate, String toDate) {
    final from = civilDateOf(fromDate);
    final to = civilDateOf(toDate);
    if (from == null || to == null) return '$fromDate – $toDate';
    final dayMonth = _date('d MMM');
    if (from == to) return dayMonth.format(from);
    final sameMonth = from.month == to.month && from.year == to.year;
    final start = sameMonth ? _date('d', 'en').format(from) : dayMonth.format(from);
    final joiner = language == 'ar' ? ' إلى ' : ' to ';
    return '$start$joiner${dayMonth.format(to)}';
  }

  /// "November 2026".
  String month(String civilDate) {
    final date = civilDateOf(civilDate);
    if (date == null) return civilDate;
    return _date('MMMM y').format(date);
  }

  /// "30 Nov".
  String dayMonth(String civilDate) {
    final date = civilDateOf(civilDate);
    if (date == null) return civilDate;
    return _date('d MMM').format(date);
  }

  String shortDate(String civilDate) {
    final date = civilDateOf(civilDate);
    if (date == null) return civilDate;
    return _date('d MMM y').format(date);
  }

  /// "4 h 10 min", "45 min".
  String duration(int minutes) {
    final hours = minutes ~/ 60;
    final rest = minutes % 60;
    final h = language == 'ar' ? 'س' : 'h';
    final m = language == 'ar' ? 'د' : 'min';
    if (hours == 0) return '$rest $m';
    if (rest == 0) return '$hours $h';
    return '$hours $h $rest $m';
  }

  /// Leave held in minutes, as days of eight hours (how Leave keeps day-based balances and how
  /// the employee portal shows them): "14 days", "1 day", "0.5 days".
  String days(int minutes) {
    final value = (minutes / 480 * 10).round() / 10;
    final text = value == value.roundToDouble() ? value.toStringAsFixed(0) : value.toStringAsFixed(1);
    if (language == 'ar') {
      if (value == 1) return 'يوم واحد';
      if (value == 2) return 'يومان';
      return value > 2 && value <= 10 && value == value.roundToDouble() ? '$text أيام' : '$text يوم';
    }
    return value == 1 ? '1 day' : '$text days';
  }

  /// A month's share of leave, to two decimals as people work it out (14 / 12 = 1.17 days).
  String daysExact(int minutes) {
    final value = (minutes / 480 * 100).round() / 100;
    var text = value.toStringAsFixed(2);
    if (text.endsWith('0')) text = text.substring(0, text.length - 1);
    if (text.endsWith('.0')) text = text.substring(0, text.length - 2);
    if (language == 'ar') return value == 1 ? 'يوم واحد' : '$text يوم';
    return value == 1 ? '1 day' : '$text days';
  }

  /// "Mar", "آذار": a month's short name from `2026-03`.
  String shortMonth(String month) {
    final date = civilDateOf('$month-01');
    if (date == null) return month;
    return _date('MMM').format(date);
  }

  /// A leave request's length: hours for hourly leave ("2 h 30 min"), days otherwise.
  String leaveLength(int minutes, {required bool hourly}) => hourly ? duration(minutes) : days(minutes);

  /// A leave balance held in minutes, as hours: "112 hours", "7.5 hours".
  String hours(int minutes) {
    final value = minutes / 60;
    final text = value == value.roundToDouble() ? value.toStringAsFixed(0) : value.toStringAsFixed(1);
    if (language == 'ar') return '$text ساعة';
    return value == 1 ? '1 hour' : '$text hours';
  }

  /// The API's exact decimal, grouped, with its currency: "JOD 1,184.500".
  String money(String amount, String currency) {
    final negative = amount.startsWith('-');
    final digits = negative ? amount.substring(1) : amount;
    final parts = digits.split('.');
    final whole = parts.first.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
    final text = parts.length > 1 ? '$whole.${parts[1]}' : whole;
    return '${negative ? '-' : ''}$currency $text';
  }

  static DateTime? civilDateOf(String value) {
    final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(value);
    if (match == null) return null;
    return DateTime(int.parse(match[1]!), int.parse(match[2]!), int.parse(match[3]!));
  }

  static String civil(DateTime value) =>
      '${value.year.toString().padLeft(4, '0')}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';
}
