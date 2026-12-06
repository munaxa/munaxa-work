import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import 'common.dart';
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

/// The optional document: a button to choose a file and one to take a photo, or the chosen
/// document's name and a way to take it off again.
class DocumentRow extends StatelessWidget {
  const DocumentRow({
    super.key,
    required this.name,
    required this.onPickFile,
    required this.onTakePhoto,
    required this.onRemove,
  });

  final String? name;
  final VoidCallback onPickFile;
  final VoidCallback onTakePhoto;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final s = app.s;
    if (name == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(s.attachDocument, style: app.type.small(weight: FontWeight.w600)),
          const SizedBox(height: 8),
          // One above the other: side by side they do not fit a narrow phone in larger text.
          OutlinedButton.icon(
            onPressed: onTakePhoto,
            icon: const Icon(Icons.photo_camera_outlined),
            label: Text(s.takePhoto),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: onPickFile,
            icon: const Icon(Icons.attach_file),
            label: Text(s.chooseFile),
          ),
          const SizedBox(height: 4),
          Text(s.attachDocumentHelp, style: app.type.small(color: Palette.muted)),
        ],
      );
    }
    return Row(
      children: [
        const Icon(Icons.description_outlined, color: Palette.brand),
        const SizedBox(width: 8),
        Expanded(
          child: Text(name!, style: app.type.body(), overflow: TextOverflow.ellipsis),
        ),
        IconButton(tooltip: s.removeDocument, onPressed: onRemove, icon: const Icon(Icons.close)),
      ],
    );
  }
}
