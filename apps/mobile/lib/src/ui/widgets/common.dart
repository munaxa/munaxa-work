import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';

import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import 'time_card.dart';

/// The app's state, from anywhere below the root.
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState app, required super.child}) : super(notifier: app);

  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;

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
        boxShadow: [BoxShadow(color: Palette.band.withValues(alpha: 0.10), blurRadius: 24, offset: const Offset(0, 6))],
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

/// Initials on a soft circle.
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
          style: AppScope.of(context).type.strong(color: Palette.band).copyWith(fontSize: size * 0.38, height: 1),
        ),
      ),
    );
  }
}

/// A tab page in the time card look (owner, 16 Dec 2026): a burgundy top with a big white title,
/// my picture (it opens Me) and the faint Munaxa mark, then a light panel with the content. The
/// list pulls down to refresh with the Munaxa mark.
class PlainPage extends StatefulWidget {
  const PlainPage({
    super.key,
    required this.title,
    required this.children,
    this.onRefresh,
    this.subtitle,
    this.leading,
    this.hero,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final Widget? leading;

  /// What the burgundy top shows under the title: a big figure, a white button.
  final Widget? hero;

  @override
  State<PlainPage> createState() => _PlainPageState();
}

class _PlainPageState extends State<PlainPage> {
  final _scroll = ScrollController();
  final _topKey = GlobalKey();
  double? _topHeight;

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final type = AppScope.of(context).type;
    // The burgundy top is measured after each layout, so the white card starts right below it,
    // whatever the text size.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final height = _topKey.currentContext?.size?.height;
      if (mounted && height != null && height != _topHeight) setState(() => _topHeight = height);
    });
    final top = _topHeight ?? 160;
    // The top stays still while it takes at most half the screen. Taller (very large text on a
    // small phone) it scrolls with the page, so nothing on it is ever out of reach.
    final still = top <= MediaQuery.sizeOf(context).height / 2;
    final burgundyTop = RepaintBoundary(
      child: HeroBackdrop(
        key: _topKey,
        child: Padding(
          padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 12, 20, 28),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              HeroTitle(title: widget.title, leading: widget.leading),
              if (widget.subtitle != null) ...[
                const SizedBox(height: 2),
                Text(widget.subtitle!, style: type.small(color: Palette.onBandMuted)),
              ],
              if (widget.hero != null) ...[const SizedBox(height: 18), widget.hero!],
            ],
          ),
        ),
      ),
    );
    final list = SingleChildScrollView(
      controller: _scroll,
      physics: MunaxaRefresh.pullPhysics,
      // Every touch reaches the scroll; which ones also reach the top is decided by [ScrollHits].
      hitTestBehavior: HitTestBehavior.opaque,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Room for the burgundy top, which stays still behind.
          if (still) SizedBox(height: top - 2) else burgundyTop,
          // The white card is pulled up over the bottom of the burgundy top, and slides up over it.
          Transform.translate(
            offset: const Offset(0, -2),
            child: HeroPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ...widget.children,
                  // Room for the glass tab bar that floats over the end of the list.
                  SizedBox(height: MediaQuery.paddingOf(context).bottom + 24),
                ],
              ),
            ),
          ),
        ],
      ),
    );
    final page = widget.onRefresh == null ? list : MunaxaRefresh(onRefresh: widget.onRefresh!, child: list);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: ColoredBox(
        color: Palette.page,
        child: Stack(
          children: [
            // Burgundy behind the top, so pulling down shows the top's colour, not a gap.
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              height: top + 140,
              child: DecoratedBox(decoration: BoxDecoration(gradient: Palette.heroGradient)),
            ),
            // The burgundy top with the title stays still, as on Home: only the white card moves
            // (owner, 26 Dec 2026: "it scroll also the nav bar").
            if (still) Positioned(top: 0, left: 0, right: 0, child: burgundyTop),
            ScrollHits(
              overTimeCard: (point) => still && (!_scroll.hasClients || point.dy < top - 2 - _scroll.offset),
              moving: () => _scroll.hasClients && _scroll.position.isScrollingNotifier.value,
              child: page,
            ),
          ],
        ),
      ),
    );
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
/// screen when the server cannot be reached (the bar at the top says so).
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
    if (!keepOld) setState(() => _result = result);
  }

  @override
  Widget build(BuildContext context) {
    // Offline, the last answer stays on screen; the one bar at the top says so (owner, 13 Dec 2026).
    return widget.builder(context, _result, _reload);
  }
}

/// The one "No connection" bar, at the top of every screen while the Munaxa Work server cannot be
/// reached (owner, 13 Dec 2026). It replaces the old note at the bottom, which could not be read in
/// dark mode. Tapping it checks again at once; it also checks by itself every 15 seconds.
class ConnectionBar extends StatefulWidget {
  const ConnectionBar({super.key, required this.app});

  final AppState app;

  @override
  State<ConnectionBar> createState() => _ConnectionBarState();
}

class _ConnectionBarState extends State<ConnectionBar> {
  bool _checking = false;
  Timer? _again;

  /// How often the bar asks the server again while it is shown.
  static const checkEvery = Duration(seconds: 15);

  @override
  void initState() {
    super.initState();
    _again = Timer.periodic(checkEvery, (_) => widget.app.checkConnection());
  }

  @override
  void dispose() {
    _again?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    if (_checking) return;
    setState(() => _checking = true);
    await widget.app.checkConnection();
    if (mounted) setState(() => _checking = false);
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final s = app.s;
    final last = app.lastLoaded;
    final now = DateTime.now();
    final sameDay = last != null && last.year == now.year && last.month == now.month && last.day == now.day;
    final when = last == null ? null : (sameDay ? app.formats.time(last) : app.formats.dayTime(last));
    final ink = Palette.waitInk;
    return Material(
      color: Palette.waitBg,
      child: Container(
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: ink.withValues(alpha: 0.35))),
        ),
        child: SafeArea(
          bottom: false,
          child: Semantics(
            liveRegion: true,
            button: true,
            child: InkWell(
              onTap: _check,
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(16, 10, 8, 10),
                child: Row(
                  children: [
                    Icon(Icons.cloud_off_outlined, size: 22, color: ink),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(s.noConnectionTitle, style: app.type.strong(color: ink)),
                          const SizedBox(height: 2),
                          Text(s.noConnectionBody(when), style: app.type.small(color: ink)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    SizedBox(
                      width: 40,
                      height: 40,
                      child: Center(
                        child: _checking
                            ? SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2, color: ink),
                              )
                            : Icon(Icons.refresh, color: ink, semanticLabel: s.tryAgain),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Wraps anything that sends to the server (punch, requests, approvals, withdrawals, uploads): while
/// the server cannot be reached it is shown faded and does nothing but say why (owner, 13 Dec 2026).
class OnlineOnly extends StatelessWidget {
  const OnlineOnly({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    if (app.serverReachable) return child;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => showToast(context, app.s.notWhileOffline),
      child: Semantics(
        enabled: false,
        child: AbsorbPointer(child: Opacity(opacity: 0.45, child: child)),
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
  late final AnimationController _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))
    ..repeat(reverse: true);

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
      body: onRefresh == null ? list : RefreshIndicator(color: Palette.brand, onRefresh: onRefresh!, child: list),
    );
  }
}

/// Who a touch goes to on a page whose burgundy top stays still while the white card scrolls over
/// it (Home, owner test 16 Dec 2026; every tab, owner 26 Dec 2026). On the white card: the scroll
/// only. On the top above it: the scroll too, so the page moves from anywhere, and the top's buttons,
/// so a tap still punches. While the white card glides, a touch anywhere only stops it: nothing on
/// the top is tapped by the finger that stops the page.
class ScrollHits extends SingleChildRenderObjectWidget {
  const ScrollHits({super.key, required this.overTimeCard, required this.moving, required super.child});

  final bool Function(Offset point) overTimeCard;
  final bool Function() moving;

  @override
  RenderObject createRenderObject(BuildContext context) => RenderScrollHits(overTimeCard, moving);

  @override
  void updateRenderObject(BuildContext context, RenderScrollHits renderObject) {
    renderObject
      ..overTimeCard = overTimeCard
      ..moving = moving;
  }
}

class RenderScrollHits extends RenderProxyBox {
  RenderScrollHits(this.overTimeCard, this.moving);

  bool Function(Offset point) overTimeCard;
  bool Function() moving;

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    if (!size.contains(position)) return false;
    final hit = hitTestChildren(result, position: position);
    // Over the time card and at rest: the time card below takes the touch as well.
    if (overTimeCard(position) && !moving()) return false;
    return hit;
  }
}
