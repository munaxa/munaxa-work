import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../theme/theme.dart';
import '../screens/me_screen.dart';
import 'common.dart';

/// The "time card" look (owner, 16 Dec 2026: option B approved): a deep burgundy top with the
/// faint Munaxa mark on the right, then a light panel with rounded top corners for the lists.

/// The burgundy top: soft rose light at the top right, plum at the left, deep at the bottom.
class HeroBackdrop extends StatelessWidget {
  const HeroBackdrop({super.key, required this.child, this.watermarkTop = 40, this.brandLabel, this.background});

  final Widget child;
  final double watermarkTop;

  /// What a screen reader says for the mark ("Munaxa Work", in Latin in every language); silent
  /// when null.
  final String? brandLabel;

  /// Shown under the burgundy, which then lets it show through (owner test, 16 Dec 2026: the map
  /// behind the time card).
  final Widget? background;

  @override
  Widget build(BuildContext context) {
    final tint = background == null
        ? Palette.heroGradient
        : LinearGradient(
            begin: Palette.heroGradient.begin,
            end: Palette.heroGradient.end,
            stops: Palette.heroGradient.stops,
            colors: [
              for (final (i, c) in Palette.heroGradient.colors.indexed) c.withValues(alpha: const [0.92, 0.66, 0.84][i]),
            ],
          );
    final tinted = DecoratedBox(
      decoration: BoxDecoration(gradient: tint),
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: RadialGradient(
            center: const Alignment(0.75, -0.85),
            radius: 0.9,
            // Softer over the map, so the light streets under it do not wash out the text.
            colors: [
              background == null ? Palette.heroGlow : Palette.heroGlow.withValues(alpha: Palette.heroGlow.a * 0.35),
              Palette.heroGlow.withValues(alpha: 0),
            ],
          ),
        ),
        child: Stack(
          children: [
            // Always on the right, in Arabic too (owner, 14 Dec 2026 for sign-in; 16 Dec for Home).
            Positioned(
              right: -70,
              top: watermarkTop,
              child: IgnorePointer(
                child: Semantics(
                  image: brandLabel != null,
                  label: brandLabel,
                  excludeSemantics: true,
                  child: Opacity(
                    opacity: Palette.dark ? 0.07 : 0.09,
                    child: Image.asset('assets/brand/munaxa_symbol_white.png', height: 220),
                  ),
                ),
              ),
            ),
            child,
          ],
        ),
      ),
    );
    if (background == null) return tinted;
    return Stack(
      children: [
        Positioned.fill(child: IgnorePointer(child: ExcludeSemantics(child: background!))),
        tinted,
      ],
    );
  }
}

/// The light (or dark) panel under the burgundy top.
class HeroPanel extends StatelessWidget {
  const HeroPanel({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Palette.page,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
      ),
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 38,
              height: 5,
              decoration: BoxDecoration(color: Palette.border, borderRadius: BorderRadius.circular(3)),
            ),
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

/// A round see-through button on the burgundy top (48 x 48: Apple asks for 44, Android for 48).
class GlassCircle extends StatelessWidget {
  const GlassCircle({super.key, required this.child, this.onTap, this.label, this.size = 48});

  final Widget child;
  final VoidCallback? onTap;
  final String? label;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: onTap != null,
      label: label,
      child: Material(
        color: Palette.onBand.withValues(alpha: 0.15),
        shape: CircleBorder(side: BorderSide(color: Palette.onBand.withValues(alpha: 0.28), width: 0.5)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox(width: size, height: size, child: Center(child: child)),
        ),
      ),
    );
  }
}

/// My picture or initials at the top right of every tab. It opens Me (owner, 16 Dec 2026: there is
/// no Me tab any more).
class MeButton extends StatelessWidget {
  const MeButton({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final name = app.profile?.displayName.inLanguage(app.language) ?? '';
    return GlassCircle(
      key: const Key('me-button'),
      label: app.s.tabMe,
      onTap: () => showMePanel(context),
      child: name.isEmpty
          ? Icon(Icons.person, color: Palette.onBand)
          : Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(shape: BoxShape.circle, color: Palette.onBand.withValues(alpha: 0.12)),
              alignment: Alignment.center,
              child: app.ownPhoto == null
                  ? Text(
                      Initials.of(name),
                      textScaler: TextScaler.noScaling,
                      style: app.type.strong(color: Palette.onBand).copyWith(fontSize: 15, height: 1),
                    )
                  : OwnAvatar(name, size: 44),
            ),
    );
  }
}

/// Me as a panel over the current tab, with Done to close it.
Future<void> showMePanel(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (context) => const FractionallySizedBox(heightFactor: 0.94, child: MeScreen(panel: true)),
  );
}

/// The title row of a tab on the burgundy top: a big white title and Me at the end.
class HeroTitle extends StatelessWidget {
  const HeroTitle({super.key, required this.title, this.trailing = const [], this.leading});

  final String title;
  final List<Widget> trailing;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Row(
      children: [
        ?leading,
        Expanded(
          child: Semantics(
            header: true,
            child: Text(
              title,
              style: app.type.display(color: Palette.onBand).copyWith(fontSize: 32, letterSpacing: -0.6),
            ),
          ),
        ),
        for (final one in trailing) ...[one, const SizedBox(width: 8)],
        const MeButton(),
      ],
    );
  }
}

/// A big white number with a small word after it, as on the time card ("14.5 days").
class HeroFigure extends StatelessWidget {
  const HeroFigure({super.key, required this.value, this.unit, this.label});

  final String value;
  final String? unit;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Semantics(
      label: [label, value, unit].whereType<String>().join(' '),
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (label != null) Text(label!, style: app.type.body(color: Palette.onBandMuted, weight: FontWeight.w600)),
          const SizedBox(height: 2),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.end,
            spacing: 8,
            children: [
              Text(
                value,
                style: app.type
                    .figure(color: Palette.onBand, size: 60)
                    .copyWith(height: 1.05, letterSpacing: -2.5, fontFeatures: const [FontFeature.tabularFigures()]),
              ),
              if (unit != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(unit!, style: app.type.heading(color: Palette.onBandMuted)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// A small see-through pill on the burgundy top ("Sick leave 12 days").
class HeroPill extends StatelessWidget {
  const HeroPill(this.text, {super.key, this.onTap});

  final String text;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return Material(
      color: Palette.onBand.withValues(alpha: 0.14),
      shape: StadiumBorder(side: BorderSide(color: Palette.onBand.withValues(alpha: 0.26), width: 0.5)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
          child: Text(text, style: app.type.small(color: Palette.onBand, weight: FontWeight.w600)),
        ),
      ),
    );
  }
}

/// The white button on the burgundy top ("End work", "New request").
class HeroButton extends StatelessWidget {
  const HeroButton({super.key, required this.label, required this.icon, this.onPressed, this.busy = false});

  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final height = math.max(60.0, MediaQuery.textScalerOf(context).scale(18) + 36);
    return FilledButton.icon(
      onPressed: busy ? null : onPressed,
      style: FilledButton.styleFrom(
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF6E1E43),
        disabledBackgroundColor: Colors.white.withValues(alpha: 0.7),
        disabledForegroundColor: const Color(0xFF6E1E43),
        minimumSize: Size.fromHeight(height),
        shape: const StadiumBorder(),
        textStyle: app.type.button().copyWith(fontSize: 18, fontWeight: FontWeight.w700),
      ),
      icon: busy
          ? const SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(strokeWidth: 2.5, color: Color(0xFF6E1E43)),
            )
          : Icon(icon),
      label: Text(label),
    );
  }
}

/// The bottom bar: four tabs on frosted glass that floats over the page (owner, 16 Dec 2026:
/// "classy", "glassy", "a little transparent").
class GlassTabBar extends StatelessWidget {
  const GlassTabBar({super.key, required this.items, required this.selected, required this.onSelect});

  final List<GlassTab> items;
  final int selected;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final dark = Palette.dark;
    return Padding(
      padding: EdgeInsets.fromLTRB(14, 0, 14, math.max(bottom, 10) + 4),
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(34),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: dark ? 0.55 : 0.22),
              blurRadius: 30,
              offset: const Offset(0, 12),
              spreadRadius: -10,
            ),
          ],
        ),
        child: _Frosted(
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(34),
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: _Frosted.live
                      ? (dark
                            ? [const Color(0x66403A3E), const Color(0x571E1A1E)]
                            : [const Color(0x8CFFFFFF), const Color(0x66FFFFFF)])
                      // Without the live blur, nearly solid so the page behind stays quiet.
                      : (dark
                            ? [const Color(0xF22E282C), const Color(0xEB1E1A1E)]
                            : [const Color(0xF5FFFFFF), const Color(0xEBFBF8FA)]),
                ),
                border: Border.all(
                  color: dark ? Colors.white.withValues(alpha: 0.16) : Colors.white.withValues(alpha: 0.75),
                ),
              ),
              padding: const EdgeInsets.all(6),
              child: Row(
                children: [
                  for (var i = 0; i < items.length; i++)
                    Expanded(
                      child: _GlassTabButton(item: items[i], selected: i == selected, onTap: () => onSelect(i)),
                    ),
                ],
              ),
            ),
          ),
      ),
    );
  }
}

/// The glass under the tab bar. On iPhone a live blur of the page behind; on Android a plain
/// near-solid bar, because a live blur redrawn on every scroll made the app stutter there (owner
/// test, 16 Dec 2026).
class _Frosted extends StatelessWidget {
  const _Frosted({required this.child});

  final Widget child;

  static bool get live => defaultTargetPlatform == TargetPlatform.iOS;

  @override
  Widget build(BuildContext context) {
    final rounded = ClipRRect(borderRadius: BorderRadius.circular(34), child: child);
    if (!live) return rounded;
    return ClipRRect(
      borderRadius: BorderRadius.circular(34),
      child: BackdropFilter(filter: ui.ImageFilter.blur(sigmaX: 14, sigmaY: 14), child: child),
    );
  }
}

class GlassTab {
  const GlassTab({
    required this.id,
    required this.icon,
    required this.selectedIcon,
    required this.label,
    this.count = 0,
    this.countLabel,
  });

  /// home, leave, pay or team; the button's key is `tab-<id>`.
  final String id;
  final IconData icon;
  final IconData selectedIcon;
  final String label;

  /// A number on the icon (the Team tab's waiting requests); none when 0.
  final int count;

  /// What a screen reader says about [count].
  final String? countLabel;
}

class _GlassTabButton extends StatelessWidget {
  _GlassTabButton({required this.item, required this.selected, required this.onTap}) : super(key: Key('tab-${item.id}'));

  final GlassTab item;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final color = selected ? Palette.brandText : Palette.ink;
    final icon = Icon(selected ? item.selectedIcon : item.icon, color: color, size: 24);
    return Semantics(
      button: true,
      selected: selected,
      label: item.count > 0 && item.countLabel != null ? '${item.label}, ${item.countLabel}' : item.label,
      excludeSemantics: true,
      child: Material(
        color: selected
            ? (Palette.dark ? Colors.white.withValues(alpha: 0.14) : Colors.white.withValues(alpha: 0.8))
            : Colors.transparent,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () {
            HapticFeedback.selectionClick();
            onTap();
          },
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 54),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Badge(
                    isLabelVisible: item.count > 0,
                    label: Text(item.count > 99 ? '99+' : '${item.count}'),
                    backgroundColor: Palette.count,
                    textColor: Palette.onCount,
                    child: icon,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    item.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: app.type
                        .tiny(color: color, weight: selected ? FontWeight.w700 : FontWeight.w500)
                        .copyWith(fontSize: 11.5),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Pull down to refresh with the Munaxa M (owner, 16 Dec 2026): the M fills in from the bottom as
/// the page is pulled, a ring closes round it at the point where letting go refreshes (with a light
/// tap of the phone), and the ring turns while the new data loads. With reduced motion the ring
/// does not turn; the M only fades.
class MunaxaRefresh extends StatefulWidget {
  const MunaxaRefresh({super.key, required this.onRefresh, required this.child, this.top = 0});

  final Future<void> Function() onRefresh;

  /// A scroll view whose physics let it pull past its top ([pullPhysics]).
  final Widget child;

  /// Where the M sits under the top of the screen.
  final double top;

  /// Lets a list pull past its top on Android too, as on iPhone.
  static const pullPhysics = BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics());

  @override
  State<MunaxaRefresh> createState() => _MunaxaRefreshState();
}

class _MunaxaRefreshState extends State<MunaxaRefresh> with SingleTickerProviderStateMixin {
  static const _trigger = 90.0;
  double _pull = 0;
  bool _armed = false;
  bool _loading = false;
  late final AnimationController _spin = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));

  @override
  void dispose() {
    _spin.dispose();
    super.dispose();
  }

  bool _onScroll(ScrollNotification note) {
    if (note.depth != 0 || note.metrics.axis != Axis.vertical) return false;
    final pull = math.max(0.0, note.metrics.minScrollExtent - note.metrics.pixels);
    if (pull != _pull && !_loading) {
      setState(() => _pull = pull);
      final armed = pull >= _trigger;
      if (armed && !_armed) HapticFeedback.lightImpact();
      _armed = armed;
    }
    final released = note is ScrollEndNotification || (note is ScrollUpdateNotification && note.dragDetails == null);
    if (released && _armed && !_loading) _run();
    return false;
  }

  Future<void> _run() async {
    _armed = false;
    setState(() => _loading = true);
    final still = MediaQuery.disableAnimationsOf(context);
    if (!still) _spin.repeat();
    try {
      await widget.onRefresh();
    } finally {
      if (mounted) {
        _spin.stop();
        setState(() {
          _loading = false;
          _pull = 0;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final progress = _loading ? 1.0 : (_pull / _trigger).clamp(0.0, 1.0);
    final visible = _loading || _pull > 4;
    final still = MediaQuery.disableAnimationsOf(context);
    return Stack(
      children: [
        NotificationListener<ScrollNotification>(onNotification: _onScroll, child: widget.child),
        if (visible)
          Positioned(
            top: MediaQuery.paddingOf(context).top + widget.top + 4,
            left: 0,
            right: 0,
            child: IgnorePointer(
              child: Center(
                child: Semantics(
                  liveRegion: _loading,
                  label: _loading ? AppScope.of(context).s.loading : null,
                  child: AnimatedBuilder(
                    animation: _spin,
                    builder: (context, _) => _RefreshMark(
                      fill: _loading ? 1 : progress,
                      ring: _loading ? (still ? 1 : 0.3) : progress,
                      turn: _loading && !still ? _spin.value : 0,
                      fade: _loading && still ? 0.55 + 0.45 * (1 - _spin.value) : 1,
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _RefreshMark extends StatelessWidget {
  const _RefreshMark({required this.fill, required this.ring, required this.turn, required this.fade});

  final double fill;
  final double ring;
  final double turn;
  final double fade;

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: fade.clamp(0.0, 1.0),
      child: SizedBox(
        width: 60,
        height: 60,
        child: CustomPaint(
          painter: _RingPainter(progress: ring, turn: turn),
          child: Center(
            child: ClipRect(
              clipper: _FromBottom(fill),
              child: Image.asset('assets/brand/munaxa_symbol_white.png', width: 30),
            ),
          ),
        ),
      ),
    );
  }
}

class _FromBottom extends CustomClipper<Rect> {
  _FromBottom(this.fill);

  final double fill;

  @override
  Rect getClip(Size size) => Rect.fromLTRB(0, size.height * (1 - fill), size.width, size.height);

  @override
  bool shouldReclip(_FromBottom old) => old.fill != fill;
}

class _RingPainter extends CustomPainter {
  _RingPainter({required this.progress, required this.turn});

  final double progress;
  final double turn;

  @override
  void paint(Canvas canvas, Size size) {
    final centre = size.center(Offset.zero);
    final radius = size.width / 2 - 2;
    canvas.drawCircle(centre, radius, Paint()..color = Colors.white.withValues(alpha: 0.12));
    canvas.drawCircle(
      centre,
      radius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3
        ..color = Colors.white.withValues(alpha: 0.2),
    );
    canvas.drawArc(
      Rect.fromCircle(center: centre, radius: radius),
      -math.pi / 2 + turn * 2 * math.pi,
      progress * 2 * math.pi,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3
        ..strokeCap = StrokeCap.round
        ..color = Colors.white,
    );
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.progress != progress || old.turn != turn;
}
