import 'dart:async';

import 'package:flutter/material.dart';

import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';

/// The app's state, from anywhere below the root.
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState app, required super.child}) : super(notifier: app);

  static AppState of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;

  static AppState read(BuildContext context) => context.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}

/// A white rounded card on the grey page.
class CardBox extends StatelessWidget {
  const CardBox({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.onTap,
    this.radius = 16,
    this.shadow = false,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final double radius;
  final bool shadow;

  @override
  Widget build(BuildContext context) {
    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius));
    final card = Material(
      color: Palette.card,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        customBorder: shape,
        child: Padding(padding: padding, child: child),
      ),
    );
    if (!shadow) return card;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        boxShadow: [
          BoxShadow(color: Palette.band.withValues(alpha: 0.10), blurRadius: 24, offset: const Offset(0, 6)),
        ],
      ),
      child: card,
    );
  }
}

enum PillTone { ok, wait, info, neutral, danger }

/// A small coloured status label, such as "Waiting" or "Approved".
class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.tone = PillTone.neutral});

  final String label;
  final PillTone tone;

  @override
  Widget build(BuildContext context) {
    final (bg, ink) = switch (tone) {
      PillTone.ok => (Palette.okBg, Palette.okInk),
      PillTone.wait => (Palette.waitBg, Palette.waitInk),
      PillTone.info => (Palette.infoBg, Palette.infoInk),
      PillTone.neutral => (Palette.neutralBg, Palette.neutralInk),
      PillTone.danger => (Palette.dangerBg, Palette.danger),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
      child: Text(
        label,
        style: AppScope.of(context).type.small(color: ink, weight: FontWeight.w600),
      ),
    );
  }
}

/// Initials on a soft circle.
/// The signed-in person's own photo when HR added one (owner pick, 10 Dec 2026), else initials.
class OwnAvatar extends StatelessWidget {
  const OwnAvatar(this.name, {super.key, this.size = 40});

  final String name;
  final double size;

  @override
  Widget build(BuildContext context) {
    final photo = AppScope.of(context).ownPhoto;
    if (photo == null) return Initials(name, size: size);
    return ExcludeSemantics(
      child: ClipOval(
        child: Image.memory(
          photo,
          width: size,
          height: size,
          fit: BoxFit.cover,
          gaplessPlayback: true,
          errorBuilder: (context, error, stack) => Initials(name, size: size),
        ),
      ),
    );
  }
}

class Initials extends StatelessWidget {
  const Initials(this.name, {super.key, this.size = 40});

  final String name;
  final double size;

  static String of(String name) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '';
    final first = parts.first.characters.first;
    final last = parts.length > 1 ? parts.last.characters.first : '';
    return (first + last).toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: Palette.avatar, shape: BoxShape.circle),
        // Decoration sized to its circle, so it ignores the system text size (the name beside it
        // grows instead).
        child: Text(
          of(name),
          textScaler: TextScaler.noScaling,
          style: AppScope.of(
            context,
          ).type.strong(color: Palette.band).copyWith(fontSize: size * 0.38, height: 1),
        ),
      ),
    );
  }
}

/// A plain page: a title on the grey background, then scrolling content, pull to refresh.
class PlainPage extends StatelessWidget {
  const PlainPage({
    super.key,
    required this.title,
    required this.children,
    this.onRefresh,
    this.subtitle,
    this.leading,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    final list = ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(16, MediaQuery.paddingOf(context).top + 16, 16, 24),
      children: [
        Row(
          children: [
            ?leading,
            Expanded(
              child: Semantics(header: true, child: Text(title, style: type.title())),
            ),
          ],
        ),
        if (subtitle != null) ...[const SizedBox(height: 4), Text(subtitle!, style: type.small())],
        const SizedBox(height: 16),
        ...children,
      ],
    );
    return onRefresh == null
        ? list
        : RefreshIndicator(color: Palette.brand, onRefresh: onRefresh!, child: list);
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});

  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 20, bottom: 10),
      child: Row(
        children: [
          Expanded(
            child: Semantics(header: true, child: Text(text, style: AppScope.of(context).type.heading())),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

/// A short muted sentence under a section.
class Note extends StatelessWidget {
  const Note(this.text, {super.key, this.icon = Icons.info_outline});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 16, color: Palette.muted),
          const SizedBox(width: 6),
          Expanded(child: Text(text, style: AppScope.of(context).type.small())),
        ],
      ),
    );
  }
}

/// What a screen shows instead of its content: loading, an error with "Try again", or a message.
class StatusPanel extends StatelessWidget {
  const StatusPanel({super.key, this.message, this.onRetry, this.loading = false, this.icon});

  final String? message;
  final VoidCallback? onRetry;
  final bool loading;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    if (loading) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 48),
        child: Center(
          child: Semantics(
            label: app.s.loading,
            child: CircularProgressIndicator(color: Palette.brand),
          ),
        ),
      );
    }
    return CardBox(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          if (icon != null) ...[Icon(icon, color: Palette.muted, size: 28), const SizedBox(height: 10)],
          Text(
            message ?? '',
            style: app.type.body(color: Palette.muted),
            textAlign: TextAlign.center,
          ),
          if (onRetry != null) ...[
            const SizedBox(height: 14),
            OutlinedButton(onPressed: onRetry, child: Text(app.s.tryAgain)),
          ],
        ],
      ),
    );
  }
}

/// The friendly sentence for an API result that is not a success.
String problemText(AppState app, ApiResult<Object?> result) => switch (result) {
  ApiNoCompany() => app.s.noCompany,
  ApiNotAllowed() => app.s.notAllowed,
  ApiRefused(:final reason) => app.s.refusal(reason),
  ApiServerError() => app.s.serverProblem,
  _ => app.s.offline,
};

/// A short message at the bottom of the screen. From inside an open sheet or dialog it is shown in
/// front of it (owner test, 9 Dec 2026: a message about a claim's file showed behind the open
/// claim), because a SnackBar belongs to the page underneath.
void showToast(BuildContext context, String text) {
  if (ModalRoute.of(context) is PopupRoute) {
    _FrontToast.show(context, text);
    return;
  }
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
}

/// The toast in the app's top layer, coloured like the SnackBar (`snackBarTheme`), gone after four
/// seconds or when the next one comes.
class _FrontToast extends StatefulWidget {
  const _FrontToast({required this.text, required this.onDone});

  final String text;
  final VoidCallback onDone;

  static OverlayEntry? _current;

  static void show(BuildContext context, String text) {
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) return;
    final previous = _current;
    if (previous != null && previous.mounted) previous.remove();
    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (_) => _FrontToast(
        text: text,
        onDone: () {
          if (entry.mounted) entry.remove();
          if (identical(_current, entry)) _current = null;
        },
      ),
    );
    _current = entry;
    overlay.insert(entry);
  }

  @override
  State<_FrontToast> createState() => _FrontToastState();
}

class _FrontToastState extends State<_FrontToast> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(seconds: 4), widget.onDone);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context).snackBarTheme;
    final media = MediaQuery.of(context);
    return Positioned(
      left: 16,
      right: 16,
      bottom: 16 + media.padding.bottom + media.viewInsets.bottom,
      child: Material(
        color: theme.backgroundColor ?? Palette.ink,
        elevation: 6,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Text(widget.text, style: theme.contentTextStyle),
        ),
      ),
    );
  }
}

/// Loads one API answer for a screen and rebuilds with it. Pull to refresh calls [reload].
///
/// With a [cacheKey], the last good answer shows at once while a fresh one loads, and stays on
/// screen, marked, when the phone is offline.
class Loader<T> extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.cacheKey});

  final Future<ApiResult<T>> Function() load;
  final Widget Function(BuildContext context, ApiResult<T>? result, Future<void> Function() reload) builder;
  final String? cacheKey;

  @override
  State<Loader<T>> createState() => _LoaderState<T>();
}

class _LoaderState<T> extends State<Loader<T>> {
  ApiResult<T>? _result;
  bool _stale = false;
  late final ValueNotifier<int> _freshness;

  @override
  void initState() {
    super.initState();
    final app = AppScope.read(context);
    final key = widget.cacheKey;
    final cached = key == null ? null : app.screenCache[key];
    if (cached is T) _result = ApiOk<T>(cached);
    _freshness = app.freshness..addListener(_reload);
    _reload();
  }

  @override
  void dispose() {
    _freshness.removeListener(_reload);
    super.dispose();
  }

  Future<void> _reload() async {
    final app = AppScope.read(context);
    final result = await widget.load();
    if (!mounted) return;
    if (result is ApiSignedOut) {
      await app.signOut();
      return;
    }
    final key = widget.cacheKey;
    if (key != null && result is ApiOk<T>) app.screenCache[key] = result.value;
    final keepOld = result is ApiUnavailable && _result is ApiOk<T>;
    setState(() {
      _stale = keepOld;
      if (!keepOld) _result = result;
    });
  }

  @override
  Widget build(BuildContext context) {
    final child = widget.builder(context, _result, _reload);
    if (!_stale) return child;
    return Stack(children: [child, const OfflineBanner()]);
  }
}

/// A small note at the bottom: what is on screen is the last thing loaded.
class OfflineBanner extends StatelessWidget {
  const OfflineBanner({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Positioned(
      left: 16,
      right: 16,
      bottom: 12,
      child: Semantics(
        liveRegion: true,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(color: Palette.ink, borderRadius: BorderRadius.circular(12)),
          child: Row(
            children: [
              Icon(Icons.cloud_off_outlined, size: 18, color: Palette.onBand),
              const SizedBox(width: 8),
              Expanded(
                child: Text(app.s.showingSaved, style: app.type.small(color: Palette.onBand)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Grey shapes where content is about to appear, gently pulsing (still when the phone asks for
/// less motion).
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.blocks = const [96, 64, 64, 64]});

  final List<double> blocks;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context);
    final app = AppScope.of(context);
    final column = Column(
      children: [
        for (final height in widget.blocks)
          Container(
            height: height,
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(color: Palette.card, borderRadius: BorderRadius.circular(16)),
          ),
      ],
    );
    return Semantics(
      label: app.s.loading,
      child: ExcludeSemantics(
        child: still
            ? column
            : FadeTransition(opacity: Tween<double>(begin: 0.55, end: 1).animate(_pulse), child: column),
      ),
    );
  }
}

/// Whether the reader has asked for text well above normal size (system setting).
bool largeText(BuildContext context) => MediaQuery.textScalerOf(context).scale(10) > 13.5;

/// Text beside a small badge or action. With very large text the badge moves under the text, so
/// nothing is squeezed into a narrow column or pushed off the screen.
class SideBySide extends StatelessWidget {
  const SideBySide({
    super.key,
    required this.main,
    required this.trailing,
    this.gap = 8,
    this.crossAxisAlignment = CrossAxisAlignment.center,
  });

  final Widget main;
  final Widget trailing;
  final double gap;
  final CrossAxisAlignment crossAxisAlignment;

  @override
  Widget build(BuildContext context) {
    if (largeText(context)) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          main,
          SizedBox(height: gap),
          Align(alignment: AlignmentDirectional.centerStart, child: trailing),
        ],
      );
    }
    return Row(
      crossAxisAlignment: crossAxisAlignment,
      children: [
        Expanded(child: main),
        SizedBox(width: gap),
        trailing,
      ],
    );
  }
}

/// A refusal or problem, read out to screen readers when it appears.
class ErrorNote extends StatelessWidget {
  const ErrorNote(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Palette.dangerBg, borderRadius: BorderRadius.circular(12)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.error_outline, size: 18, color: Palette.danger),
            const SizedBox(width: 8),
            Expanded(
              child: Text(text, style: type.small(color: Palette.danger)),
            ),
          ],
        ),
      ),
    );
  }
}

/// A screen opened from another one: a title bar with the way back, then scrolling content, pull to
/// refresh.
class SubPage extends StatelessWidget {
  const SubPage({super.key, required this.title, required this.children, this.onRefresh});

  final String title;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final list = ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: children,
    );
    return Scaffold(
      appBar: AppBar(
        backgroundColor: Palette.page,
        surfaceTintColor: Palette.page,
        title: Text(title, style: app.type.heading()),
      ),
      body: onRefresh == null
          ? list
          : RefreshIndicator(color: Palette.brand, onRefresh: onRefresh!, child: list),
    );
  }
}
