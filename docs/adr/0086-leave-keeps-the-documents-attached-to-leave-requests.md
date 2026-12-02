# ADR-0086 — Leave keeps the documents attached to leave requests

**Status** Accepted by implementation (owner request of 2 Dec 2026)
**Date** 2026-12-02
**Author** Munaxa Work engineering
**Approval** Owner, 2 Dec 2026: "add a place to attach a document in leave request, also the HR
should have ability to add different leaves and assign workflow for them". Independent security
review before merge.

## Context

A leave rule could say that a document is needed beyond so many minutes of leave
(`attachmentRequiredBeyondMinutes`), but nothing stored a document: the request carried a free-text
reference and no `DocumentPort` adapter exists. A sick note is health data, so whoever stores it
must decide who may open it, and that decision already lives in Leave (the employee, the line
manager, HR, and since ADR-0085 the company doctor on their step).

## Decision

**Leave stores the file itself**, in PostgreSQL (`leave_request_attachment`, `bytea`), under the
same row-level tenant isolation as every Leave table. Only PDF, JPEG and PNG are accepted, at most
5 MB; the type is checked again from the file's first bytes, the name is reduced to a safe base
name, and the row records its size (checked against the bytes) and SHA-256.

**Upload first, then the request claims it once.** `POST me/leave/documents` (own) or
`POST leave/documents?employmentId=` (HR) stores an unlinked file keyed to the uploader and the
employment. Raising a request with `attachmentId` claims it in the same transaction, only for the
person who uploaded it and the same employment, and never twice. Nobody keeps more than five files
waiting to be claimed, and an unclaimed file is deleted a day after it was uploaded (security
review M-2). The request's reference becomes
`leave-attachment:<id>`, which satisfies the rule's document requirement. An amendment keeps the
document of the request it replaces.

**Four doors open it, each answering 404 otherwise.** The employee's own request; the HR register
(`leave.read`); the direct manager's team door, on any request of a direct report; and the company
doctor's door, only while the request waits on the doctor. The security review (M-3) pointed out
that this lets the manager read sick notes; the owner decided on 2 Dec 2026 (21:13 Amman) that the
doctor, the direct manager and HR all open the attachment. Files are served as downloads with `nosniff` and a sandboxing CSP, never
inline.

**The body of an upload is read by the route itself**, after authentication, the rate limits and
the guards (security review M-1), at most eight at once per process, refused above 5 MB, and
given up after 60 seconds or when the connection closes so a slot always comes back (re-review
N-1, N-2). Before
that, a middleware on the two paths answers 413 to a body declared larger than 5 MB without reading
it. Every other route keeps the 100 kB JSON parser.

**A new leave type is made in one step on Leave setup**: name, days or hours, whether a document is
needed (never, always, beyond 1, 2 or 3 days), its approval steps, and it is published and applied
to the whole company from today, each step as the signed-in HR person through the existing Leave
commands. Hourly types are asked for with a from and to time on the portal and in the app.

## Consequences

- Sick notes and other documents are stored once, inside the company's own tenant, and travel with
  backups and tenant deletion like any Leave row.
- The database grows with the files; 5 MB per file and one file per request bound it. Moving bytes
  to object storage later changes only the repository.
- Unclaimed uploads are cleared lazily, by the next upload in the same company; a company that
  never uploads again keeps at most five files per person for longer, readable by nobody.

## Alternatives considered

- **Object storage (S3) with signed URLs.** Better for large volumes, but no storage adapter is
  wired yet, and a signed URL leaks the access decision outside Leave. Deferred.
- **A shared Documents module.** The right long-term home, but its port has no implementor; leave
  would wait on it. The repository boundary keeps the move cheap.
- **Multipart form uploads.** A raw body with the file's type and an `X-File-Name` header needs no
  multipart parser and keeps one file per call.
