import 'dart:math' as math;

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

Widget liveClockMap(
  BuildContext context,
  PunchLocation? at,
  String language,
  ValueChanged<String?> onPlace,
) => LiveClockMap(at: at, language: language, onPlace: onPlace);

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
  static const _zoom = 15.0;

  /// The map's own place labels, smallest first: a neighbourhood, then a town or city.
  static const _placeLayers = ['places_subplace', 'places_locality'];

  MapLibreMapController? _controller;
  bool _styleReady = false;
  Circle? _halo;
  Circle? _dot;

  @override
  void didUpdateWidget(covariant LiveClockMap old) {
    super.didUpdateWidget(old);
    final a = old.at, b = widget.at;
    if (_styleReady && (a?.latitude != b?.latitude || a?.longitude != b?.longitude)) _sync();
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
    } on Object {
      // The map is a picture beside the punch; it never stands in the way of one.
    }
  }

  /// The nearest place label the map drew around the pin, in the reader's language.
  Future<void> _findPlace() async {
    final controller = _controller;
    final at = widget.at;
    if (controller == null || at == null || !mounted) return;
    final size = context.size;
    if (size == null) return;
    try {
      final features = await controller.queryRenderedFeaturesInRect(Offset.zero & size, _placeLayers, null);
      widget.onPlace(nearestPlaceName(features, at, widget.language));
    } on Object {
      widget.onPlace(null);
    }
  }

  @override
  Widget build(BuildContext context) {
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
      onMapIdle: _findPlace,
    );
  }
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
      math.pow(math.sin(dLat / 2), 2) +
      math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(dLng / 2), 2);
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
      RRect.fromRectAndRadius(
        Rect.fromLTWH(w * 0.64, h * 0.1, w * 0.26, h * 0.34),
        const Radius.circular(14),
      ),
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
