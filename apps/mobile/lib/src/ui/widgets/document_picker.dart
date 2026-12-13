import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import 'common.dart';
import '../../api/work_api.dart';
import '../../app/app_state.dart';
import '../../l10n/strings.dart';
import '../../theme/theme.dart';

/// The largest document the API takes, and the kinds it takes (ADR-0086).
const maxDocument = 5 * 1024 * 1024;
const documentTypes = {'pdf': 'application/pdf', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png'};

/// A document chosen for a leave request or a claim, ready to upload.
typedef PickedDocument = ({String name, List<int> bytes, String mediaType});

/// The media type for a file name, by its extension; `application/octet-stream` when unknown (the
/// API refuses that, so the person is told).
String documentMediaType(String name) {
  final dot = name.lastIndexOf('.');
  final extension = dot < 0 ? '' : name.substring(dot + 1).toLowerCase();
  return documentTypes[extension] ?? 'application/octet-stream';
}

/// A PDF, JPEG or PNG from the phone's files. `null` when the person backs out.
Future<PickedDocument?> pickDocumentFile() async {
  final file = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: documentTypes.keys.toList());
  if (file == null) return null;
  return (name: file.name, bytes: await file.readAsBytes(), mediaType: documentMediaType(file.name));
}

/// A photo taken now with the camera, such as a sick note on paper (owner ask, 6 Dec 2026). Sent as
/// a JPEG, scaled so that a page stays readable and well under the 5 MB limit. `null` when the
/// person backs out.
Future<PickedDocument?> takeDocumentPhoto() async {
  final photo = await ImagePicker().pickImage(
    source: ImageSource.camera,
    maxWidth: 2400,
    maxHeight: 2400,
    imageQuality: 85,
    requestFullMetadata: false,
  );
  if (photo == null) return null;
  final now = DateTime.now();
  String two(int n) => n.toString().padLeft(2, '0');
  final name =
      'photo-${now.year}${two(now.month)}${two(now.day)}-${two(now.hour)}${two(now.minute)}${two(now.second)}.jpg';
  return (name: name, bytes: await photo.readAsBytes(), mediaType: 'image/jpeg');
}

/// At most this many documents on one request or claim (owner, 8 Dec 2026: "many attachments").
const maxDocuments = 5;

/// One more document, checked for size. Returns the text to show when it could not be added, or
/// `null` when it was added or the person backed out.
Future<String?> addDocument(S s, List<PickedDocument> documents, Future<PickedDocument?> Function() pick) async {
  if (documents.length >= maxDocuments) return s.tooManyDocuments;
  final PickedDocument? document;
  try {
    document = await pick();
  } on Object {
    // No camera, or the person refused the camera or files permission: nothing is attached.
    return s.couldNotAttach;
  }
  if (document == null) return null;
  if (document.bytes.length > maxDocument) return s.documentTooLarge;
  documents.add(document);
  return null;
}

/// Every document, uploaded first and one by one: the request or claim names what came back, and
/// only this person's request for this job can claim them (ADR-0086). The ids on success, or the
/// failure that stopped it.
Future<(List<String>?, ApiResult<Object?>?)> uploadDocuments(AppState app, List<PickedDocument> documents) async {
  final ids = <String>[];
  for (final document in documents) {
    final stored = await app.api.upload(
      '/me/leave/documents',
      document.bytes,
      mediaType: document.mediaType,
      fileName: document.name,
      parse: (json) => (json as Map<String, Object?>?)?['attachmentId'] as String?,
    );
    if (stored is! ApiOk<String?>) return (null, stored);
    final id = stored.value;
    if (id != null) ids.add(id);
  }
  return (ids, null);
}

/// The documents: each chosen one with a way to take it off, then a button to take a photo and one
/// to choose a file, until there are [maxDocuments]. Photos and files can be mixed.
class DocumentsBox extends StatelessWidget {
  const DocumentsBox({
    super.key,
    required this.names,
    required this.onPickFile,
    required this.onTakePhoto,
    required this.onRemove,
  });

  final List<String> names;
  final VoidCallback onPickFile;
  final VoidCallback onTakePhoto;
  final void Function(int index) onRemove;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(s.attachDocuments, style: app.type.small(weight: FontWeight.w600)),
        for (final (index, name) in names.indexed)
          Row(
            children: [
              Icon(Icons.description_outlined, color: Palette.brand),
              const SizedBox(width: 8),
              Expanded(
                child: Text(name, style: app.type.body(), overflow: TextOverflow.ellipsis),
              ),
              IconButton(tooltip: s.removeDocument, onPressed: () => onRemove(index), icon: const Icon(Icons.close)),
            ],
          ),
        if (names.length < maxDocuments) ...[
          const SizedBox(height: 8),
          // One above the other: side by side they do not fit a narrow phone in larger text.
          OnlineOnly(
            child: OutlinedButton.icon(
              onPressed: onTakePhoto,
              icon: const Icon(Icons.photo_camera_outlined),
              label: Text(names.isEmpty ? s.takePhoto : s.takeAnotherPhoto),
            ),
          ),
          const SizedBox(height: 8),
          OnlineOnly(
            child: OutlinedButton.icon(
              onPressed: onPickFile,
              icon: const Icon(Icons.attach_file),
              label: Text(names.isEmpty ? s.chooseFile : s.chooseAnotherFile),
            ),
          ),
        ],
        const SizedBox(height: 4),
        Text(s.attachDocumentHelp, style: app.type.small(color: Palette.muted)),
      ],
    );
  }
}
