import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../../api/models.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../theme/theme.dart';
import 'common.dart';

/// "Open documents" on a leave request or claim (owner, 8 Dec 2026: the line manager and HR see the
/// attachment on any leave, overtime or expense). Lists the files by name, then opens the one
/// tapped: a photo full screen, a PDF in the phone's own viewer. The app keeps no copy.
class DocumentsButton extends StatefulWidget {
  const DocumentsButton({super.key, required this.files, required this.filePath});

  /// The files' names: read from the claim, or asked for on a leave request.
  final Future<ApiResult<List<AttachedFile>>> Function() files;

  /// Where one file is read: `?file=<id>` is added for the one tapped.
  final String filePath;

  @override
  State<DocumentsButton> createState() => _DocumentsButtonState();
}

class _DocumentsButtonState extends State<DocumentsButton> {
  bool _busy = false;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        onPressed: _busy ? null : _open,
        icon: const Icon(Icons.attach_file),
        label: Text(s.openDocuments),
      ),
    );
  }

  Future<void> _open() async {
    final app = AppScope.read(context);
    setState(() => _busy = true);
    try {
      final listed = await widget.files();
      if (!mounted) return;
      if (listed is! ApiOk<List<AttachedFile>>) return showToast(context, problemText(app, listed));
      final files = listed.value;
      if (files.isEmpty) return;
      final chosen = files.length == 1 ? files.first : await _choose(app, files);
      if (chosen == null || !mounted) return;
      await _show(app, chosen);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<AttachedFile?> _choose(AppState app, List<AttachedFile> files) => showModalBottomSheet<AttachedFile>(
    context: context,
    useSafeArea: true,
    backgroundColor: Palette.page,
    builder: (context) => ListView(
      shrinkWrap: true,
      padding: const EdgeInsets.symmetric(vertical: 12),
      children: [
        for (final file in files)
          ListTile(
            leading: Icon(file.pdf ? Icons.picture_as_pdf_outlined : Icons.image_outlined, color: Palette.brand),
            title: Text(file.name, style: app.type.body(), overflow: TextOverflow.ellipsis),
            onTap: () => Navigator.of(context).pop(file),
          ),
      ],
    ),
  );

  Future<void> _show(AppState app, AttachedFile file) async {
    final answer = await app.api.bytes('${widget.filePath}?file=${Uri.encodeQueryComponent(file.id)}');
    if (!mounted) return;
    if (answer is! ApiOk<Uint8List>) return showToast(context, problemText(app, answer));
    final bytes = answer.value;
    if (file.pdf) {
      await Printing.layoutPdf(name: file.name, onLayout: (_) async => bytes);
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (context) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            foregroundColor: Colors.white,
            title: Text(file.name, overflow: TextOverflow.ellipsis),
          ),
          body: Center(child: InteractiveViewer(maxScale: 5, child: Image.memory(bytes))),
        ),
      ),
    );
  }
}
