import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../api/models.dart';
import '../../auth/identity_client.dart';
import '../../theme/theme.dart';
import '../widgets/common.dart';

/// Where I am signed in: this phone first, then my other devices with when each was last used,
/// and one button that signs out all the others (Identity `account/sessions`).
class DevicesScreen extends StatefulWidget {
  const DevicesScreen({super.key});

  @override
  State<DevicesScreen> createState() => _DevicesScreenState();
}

class _DevicesScreenState extends State<DevicesScreen> {
  List<SignedInDevice>? _devices;
  String? _error;
  bool _working = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<AccountAnswer> _call(Future<AccountAnswer> Function(IdentityClient identity, String token) call) {
    final session = AppScope.read(context).session;
    return session.withAccessToken((token) => call(session.identity, token));
  }

  Future<void> _load() async {
    final app = AppScope.read(context);
    final answer = await _call((identity, token) => identity.devices(token));
    if (!mounted) return;
    if (answer.error == 'invalid_token') return app.signOut();
    setState(() {
      _devices = answer.ok ? SignedInDevice.list(answer.body['sessions']) : null;
      _error = answer.ok ? null : app.s.twoStepError(answer.error ?? 'failed');
    });
  }

  Future<void> _signOutOthers() async {
    final app = AppScope.read(context);
    final s = app.s;
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        content: Text(s.signOutOthersQuestion, style: app.type.body()),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(s.cancel)),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text(s.signOutOthers)),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() => _working = true);
    final answer = await _call((identity, token) => identity.signOutOtherDevices(token));
    if (!mounted) return;
    setState(() => _working = false);
    if (!answer.ok) {
      showToast(context, s.twoStepError(answer.error ?? 'failed'));
      return;
    }
    HapticFeedback.mediumImpact();
    showToast(context, s.signedOutOthers(answer.number('signed_out') ?? 0));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final devices = _devices;
    final others = devices?.where((d) => !d.current).length ?? 0;
    return SubPage(
      title: s.devices,
      onRefresh: _load,
      children: [
        if (devices == null && _error == null) const Skeleton(blocks: [72, 72]),
        if (_error != null) StatusPanel(message: _error, onRetry: _load),
        if (devices != null) ...[
          CardBox(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Column(
              children: [
                for (final (i, device) in devices.indexed) ...[
                  if (i > 0) Divider(height: 1, color: Palette.hairline),
                  _DeviceRow(device: device),
                ],
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (others == 0)
            Note(s.onlyThisDevice, icon: Icons.verified_user_outlined)
          else
            OnlineOnly(
              child: OutlinedButton.icon(
                onPressed: _working ? null : _signOutOthers,
                icon: Icon(Icons.logout, color: Palette.danger),
                style: OutlinedButton.styleFrom(foregroundColor: Palette.danger),
                label: Text(s.signOutOthers),
              ),
            ),
          Note(s.devicesHelp),
        ],
      ],
    );
  }
}

class _DeviceRow extends StatelessWidget {
  const _DeviceRow({required this.device});

  final SignedInDevice device;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    final type = app.type;
    final f = app.formats;
    final name = s.deviceName(device.device);
    final icon = switch (device.device) {
      'Android' || 'iOS' => Icons.smartphone,
      final other when other.contains(' on ') => Icons.laptop,
      _ => Icons.devices_other,
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: Palette.brand),
          const SizedBox(width: 12),
          Expanded(
            child: SideBySide(
              crossAxisAlignment: CrossAxisAlignment.start,
              main: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: type.strong()),
                  if (device.signedInAt != null) Text(s.signedInAt(f.dayTime(device.signedInAt!)), style: type.small()),
                  if (device.lastActiveAt != null && !device.current)
                    Text(s.lastUsed(f.dayTime(device.lastActiveAt!)), style: type.small()),
                ],
              ),
              trailing: device.current ? Pill(s.thisPhone, tone: PillTone.ok) : const SizedBox.shrink(),
            ),
          ),
        ],
      ),
    );
  }
}
