import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:geolocator/geolocator.dart';

/// Where the phone was when a punch was tapped: the evidence a punch carries, nothing more.
///
/// Read once, at the tap, while the app is open. Never followed in the background, never kept
/// after the punch is sent, and never required: a person who says no still clocks in.
class PunchLocation {
  const PunchLocation({required this.latitude, required this.longitude, this.accuracyMetres});

  /// Null unless both coordinates are there and on the globe: a damaged entry is dropped, never
  /// sent as a made-up point.
  static PunchLocation? fromJson(Map<String, Object?> json) {
    final latitude = json['latitude'];
    final longitude = json['longitude'];
    final accuracy = json['accuracyMetres'];
    if (latitude is! num || longitude is! num) return null;
    final read = PunchLocation(
      latitude: latitude.toDouble(),
      longitude: longitude.toDouble(),
      accuracyMetres: accuracy is num && accuracy >= 0 ? accuracy.toInt() : null,
    );
    return read.valid ? read : null;
  }

  final double latitude;
  final double longitude;

  /// How far the true position may be from this point, in whole metres.
  final int? accuracyMetres;

  bool get valid => latitude.isFinite && longitude.isFinite && latitude.abs() <= 90 && longitude.abs() <= 180;

  /// The Work API's `location` on a punch (`PunchLocationBody`).
  Map<String, Object?> toJson() => {
    'latitude': latitude,
    'longitude': longitude,
    'accuracyMetres': ?accuracyMetres,
  };
}

/// Whether the app may read the phone's location now.
enum LocationAccess { granted, denied, deniedForever, serviceOff }

/// The phone's location. The real one asks the phone; tests use a fake.
abstract class PhoneLocation {
  /// What the phone allows now, without asking.
  Future<LocationAccess> check();

  /// Asks the person when they have not answered yet (the phone's own prompt), then reads.
  Future<LocationAccess> request();

  /// One fresh reading, or null when there is none within a few seconds.
  Future<PunchLocation?> current();

  Future<void> openSettings();
}

class GeolocatorPhoneLocation implements PhoneLocation {
  /// A punch never waits longer than this for a position: past it, the punch goes without one.
  static const wait = Duration(seconds: 6);

  LocationAccess _map(LocationPermission permission) => switch (permission) {
    LocationPermission.always || LocationPermission.whileInUse => LocationAccess.granted,
    LocationPermission.deniedForever => LocationAccess.deniedForever,
    _ => LocationAccess.denied,
  };

  @override
  Future<LocationAccess> check() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return LocationAccess.serviceOff;
      return _map(await Geolocator.checkPermission());
    } on Object {
      return LocationAccess.denied;
    }
  }

  @override
  Future<LocationAccess> request() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return LocationAccess.serviceOff;
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
      return _map(permission);
    } on Object {
      return LocationAccess.denied;
    }
  }

  @override
  Future<PunchLocation?> current() async {
    try {
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: wait),
      ).timeout(wait + const Duration(seconds: 1));
      return PunchLocation(
        latitude: position.latitude,
        longitude: position.longitude,
        accuracyMetres: position.accuracy.isFinite ? position.accuracy.round().clamp(0, 100000) : null,
      );
    } on Object {
      // No fix in time, or the phone said no meanwhile: the punch goes without a location.
      try {
        final last = await Geolocator.getLastKnownPosition();
        if (last == null || DateTime.now().difference(last.timestamp) > const Duration(minutes: 2)) {
          return null;
        }
        return PunchLocation(
          latitude: last.latitude,
          longitude: last.longitude,
          accuracyMetres: last.accuracy.isFinite ? last.accuracy.round().clamp(0, 100000) : null,
        );
      } on Object {
        return null;
      }
    }
  }

  @override
  Future<void> openSettings() async {
    try {
      await Geolocator.openAppSettings();
    } on Object {
      // Nothing to open on this platform.
    }
  }
}

/// Draws the map on the clock card, and reports the place name it shows under the pin. Replaceable,
/// so tests and screenshots need no network and no native map view.
typedef ClockMapBuilder =
    Widget Function(BuildContext context, PunchLocation? at, String language, ValueChanged<String?> onPlace);
