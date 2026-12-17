import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:maplibre_gl/maplibre_gl.dart';

import '../../app/location.dart';
import '../../theme/theme.dart';

/// Munaxa's own map (munaxa-platform infra/maps): one OpenStreetMap file in the PMTiles format with
/// its styles, fonts and icons, on maps.munaxa.com. No outside map service is called, and no place
/// name is looked up anywhere else: the name under the pin is read from the map's own labels.
/// Another host: `--dart-define=MAP_BASE_URL=https://…`.
const mapBaseUrl = String.fromEnvironment('MAP_BASE_URL', defaultValue: 'https://maps.munaxa.com');

/// The light style in the reader's language (Arabic labels in Arabic, English otherwise).
String mapStyleUrl(String language) {
  final base = mapBaseUrl.endsWith('/') ? mapBaseUrl.substring(0, mapBaseUrl.length - 1) : mapBaseUrl;
  return '$base/styles/light-${language == 'ar' ? 'ar' : 'en'}.json';
}

Widget liveClockMap(BuildContext context, PunchLocation? at, String language, ValueChanged<String?> onPlace) =>
    LiveClockMap(at: at, language: language, onPlace: onPlace);

/// The real map: MapLibre on Munaxa's map, with the phone's position as a dot and its accuracy as a
/// soft circle. Not interactive: it is a picture of where you are, not a map to explore.
class LiveClockMap extends StatefulWidget {
  const LiveClockMap({super.key, required this.at, required this.language, required this.onPlace});

  final PunchLocation? at;
  final String language;
  final ValueChanged<String?> onPlace;

  @override
  State<LiveClockMap> createState() => _LiveClockMapState();
}

class _LiveClockMapState extends State<LiveClockMap> {
  static const _amman = LatLng(31.9539, 35.9106);
  // A little wider, so the streets around show (owner test, 16 Dec 2026).
  static const _zoom = 14.0;

  /// The map's own place labels, smallest first: a neighbourhood, then a town or city.
  static const _placeLayers = ['places_subplace', 'places_locality'];

  /// Pictures of the map already drawn, by language and position (about 10 m). Home shows the
  /// picture, not a live map, so coming back to Home or to the app draws nothing new (owner test
  /// on iPhone, 16 Dec 2026: the app lagged after the background and tabs did not show).
  static final _pictures = <String, ({Uint8List image, String? place})>{};

  MapLibreMapController? _controller;
  bool _styleReady = false;
  bool _synced = false;
  bool _taking = false;
  Circle? _halo;
  Circle? _dot;

  /// The still picture shown in place of the live map, once the live map has drawn.
  Uint8List? _picture;

  static String _keyFor(PunchLocation? at, String language) => at == null
      ? '$language|none'
      : '$language|${at.latitude.toStringAsFixed(4)}|${at.longitude.toStringAsFixed(4)}';

  @override
  void initState() {
    super.initState();
    _usePicture();
  }

  /// Shows the picture already drawn for this place, with its place name; false when none.
  bool _usePicture() {
    final cached = _pictures[_keyFor(widget.at, widget.language)];
    if (cached == null) return false;
    _picture = cached.image;
    final place = cached.place;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onPlace(place);
    });
    return true;
  }

  @override
  void didUpdateWidget(covariant LiveClockMap old) {
    super.didUpdateWidget(old);
    if (_keyFor(old.at, old.language) == _keyFor(widget.at, widget.language)) return;
    if (_usePicture()) return;
    if (_picture != null) {
      // A new place with no picture yet: the live map draws it once more.
      _picture = null;
      _controller = null;
      _styleReady = false;
      _synced = false;
      _halo = null;
      _dot = null;
    } else if (_styleReady) {
      _sync();
    }
  }

  Future<void> _sync() async {
    final controller = _controller;
    final at = widget.at;
    if (controller == null || at == null) return;
    final point = LatLng(at.latitude, at.longitude);
    final brand = '#${(Palette.brand.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
    try {
      final halo = _halo, dot = _dot;
      if (halo == null || dot == null) {
        _halo = await controller.addCircle(
          CircleOptions(geometry: point, circleRadius: 26, circleColor: brand, circleOpacity: 0.16),
        );
        _dot = await controller.addCircle(
          CircleOptions(
            geometry: point,
            circleRadius: 8,
            circleColor: brand,
            circleStrokeColor: '#FFFFFF',
            circleStrokeWidth: 3,
          ),
        );
      } else {
        await controller.updateCircle(halo, CircleOptions(geometry: point));
        await controller.updateCircle(dot, CircleOptions(geometry: point));
      }
      await controller.moveCamera(CameraUpdate.newLatLngZoom(point, _zoom));
      _synced = true;
    } on Object {
      // The map is a picture beside the punch; it never stands in the way of one.
    }
  }

  /// Once the map has settled: reads the place name, then keeps a still picture of the map and
  /// lets the live map go.
  Future<void> _settled() async {
    if (!_synced || _taking) return;
    _taking = true;
    try {
      final place = await _findPlace();
      final controller = _controller;
      if (controller == null || !mounted) return;
      await controller.waitUntilMapTilesAreLoaded();
      final image = await controller.takeSnapshot();
      if (!mounted || image.isEmpty) return;
      _pictures[_keyFor(widget.at, widget.language)] = (image: image, place: place);
      setState(() => _picture = image);
    } on Object {
      // No picture: the live map stays.
    } finally {
      _taking = false;
    }
  }

  /// The nearest place label the map drew around the pin, in the reader's language.
  Future<String?> _findPlace() async {
    final controller = _controller;
    final at = widget.at;
    if (controller == null || at == null || !mounted) return null;
    final size = context.size;
    if (size == null) return null;
    try {
      final features = await controller.queryRenderedFeaturesInRect(Offset.zero & size, _placeLayers, null);
      final place = nearestPlaceName(features, at, widget.language);
      if (mounted) widget.onPlace(place);
      return place;
    } on Object {
      if (mounted) widget.onPlace(null);
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final picture = _picture;
    if (picture != null) {
      return Stack(
        fit: StackFit.expand,
        children: [
          Image.memory(picture, fit: BoxFit.cover, gaplessPlayback: true, excludeFromSemantics: true),
          // The phone's dot over the picture: the picture is taken with the map centred on it, and
          // the map's own snapshot leaves the dot out (owner test, 17 Dec 2026: the dot showed for a
          // second, then went). The snapshot already carries the map data's credit, so no second one.
          if (widget.at != null) const Center(child: LocationDot()),
        ],
      );
    }
    final at = widget.at;
    return MapLibreMap(
      styleString: mapStyleUrl(widget.language),
      initialCameraPosition: CameraPosition(
        target: at == null ? _amman : LatLng(at.latitude, at.longitude),
        zoom: at == null ? 11 : _zoom,
      ),
      myLocationEnabled: false,
      dragEnabled: false,
      scrollGesturesEnabled: false,
      zoomGesturesEnabled: false,
      rotateGesturesEnabled: false,
      tiltGesturesEnabled: false,
      doubleClickZoomEnabled: false,
      compassEnabled: false,
      attributionButtonPosition: AttributionButtonPosition.bottomLeft,
      onMapCreated: (controller) => _controller = controller,
      onStyleLoadedCallback: () {
        _styleReady = true;
        _sync();
      },
      onMapIdle: _settled,
    );
  }
}

/// The phone's position: a soft halo with a brand dot ringed in white, as on the live map.
class LocationDot extends StatelessWidget {
  const LocationDot({super.key});

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: SizedBox(
      key: const Key('location-dot'),
      width: 52,
      height: 52,
      child: CustomPaint(painter: _DotPainter(Palette.brand)),
    ),
  );
}

class _DotPainter extends CustomPainter {
  const _DotPainter(this.brand);

  final Color brand;

  @override
  void paint(Canvas canvas, Size size) {
    final centre = size.center(Offset.zero);
    canvas
      ..drawCircle(centre, 26, Paint()..color = brand.withValues(alpha: 0.16))
      ..drawCircle(centre, 11, Paint()..color = Colors.white)
      ..drawCircle(centre, 8, Paint()..color = brand);
  }

  @override
  bool shouldRepaint(covariant _DotPainter old) => old.brand != brand;
}

/// Of the place features the map drew, the name of the one nearest [at], in [language] when the
/// map has it. Null when there is none.
String? nearestPlaceName(List<Object?> features, PunchLocation at, String language) {
  String? best;
  var bestDistance = double.infinity;
  for (final feature in features) {
    if (feature is! Map) continue;
    final properties = feature['properties'];
    final geometry = feature['geometry'];
    if (properties is! Map || geometry is! Map) continue;
    final name = [
      properties['name:$language'],
      properties['pgf:name:$language'],
      properties['name'],
    ].whereType<String>().where((n) => n.trim().isNotEmpty).firstOrNull;
    final coordinates = geometry['coordinates'];
    if (name == null || coordinates is! List || coordinates.length < 2) continue;
    final lng = coordinates[0], lat = coordinates[1];
    if (lng is! num || lat is! num) continue;
    final distance = distanceMetres(at.latitude, at.longitude, lat.toDouble(), lng.toDouble());
    if (distance < bestDistance) {
      bestDistance = distance;
      best = name.trim();
    }
  }
  return best;
}

/// Straight-line distance in metres.
double distanceMetres(double lat1, double lng1, double lat2, double lng2) {
  const r = 6371000.0;
  double rad(double degrees) => degrees * math.pi / 180;
  final dLat = rad(lat2 - lat1);
  final dLng = rad(lng2 - lng1);
  final h =
      math.pow(math.sin(dLat / 2), 2) + math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(dLng / 2), 2);
  return 2 * r * math.asin(math.min(1, math.sqrt(h)));
}

/// A drawn stand-in for the map, for tests and design screenshots (no network). The streets and
/// park are an illustration, not map data.
class SampleClockMap extends StatelessWidget {
  const SampleClockMap({super.key, this.at, this.place, this.onPlace});

  final PunchLocation? at;
  final String? place;
  final ValueChanged<String?>? onPlace;

  @override
  Widget build(BuildContext context) {
    if (onPlace != null && place != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => onPlace!(place));
    }
    return CustomPaint(
      painter: _SamplePainter(located: at != null),
      child: const SizedBox.expand(),
    );
  }
}

class _SamplePainter extends CustomPainter {
  const _SamplePainter({required this.located});

  final bool located;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFFF2EFE9));
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.64, h * 0.1, w * 0.26, h * 0.34), const Radius.circular(14)),
      Paint()..color = const Color(0xFFD9EAD3),
    );
    void street(Offset a, Offset b, double width) {
      canvas
        ..drawLine(
          a,
          b,
          Paint()
            ..color = const Color(0xFFDDD8CF)
            ..strokeWidth = width + 2
            ..strokeCap = StrokeCap.round,
        )
        ..drawLine(
          a,
          b,
          Paint()
            ..color = const Color(0xFFFFFFFF)
            ..strokeWidth = width
            ..strokeCap = StrokeCap.round,
        );
    }

    for (var i = 1; i < 4; i++) {
      street(Offset(0, h * i / 4), Offset(w, h * i / 4 - 14), i == 2 ? 10 : 5);
    }
    for (var i = 1; i < 6; i++) {
      street(Offset(w * i / 6, 0), Offset(w * i / 6 + 18, h), i == 3 ? 10 : 5);
    }
    if (!located) return;
    final centre = Offset(w / 2, h / 2);
    canvas
      ..drawCircle(centre, 26, Paint()..color = Palette.brand.withValues(alpha: 0.16))
      ..drawCircle(centre, 9, Paint()..color = Colors.white)
      ..drawCircle(centre, 7, Paint()..color = Palette.brand);
  }

  @override
  bool shouldRepaint(covariant _SamplePainter old) => old.located != located;
}
