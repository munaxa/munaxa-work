# ADR-0097 — Company announcements, with no read count

**Status** Accepted by implementation (owner decision of 8 Dec 2026)
**Date** 2026-12-08
**Author** Munaxa Work engineering
**Approval** Owner, 8 Dec 2026: asked for announcements HR writes on the website and pushes to the
app, approved the drawn design, said "no need for must confirm", and picked "Build without the read
count" on a decision card. Independent security review before merge.

## Context

HR needs to tell the company something (an office closure, a holiday, a new rule) and have it
reach phones. Work already sends push notifications through Firebase (ADR-0089), but only fixed
templates about a person's own requests, and it has no scheduler (`JobPort` has no adapter).

## Decision

1. **A new `announcements` module** (`@work/announcements`, tables `announcement` and
   `announcement_read`). An announcement has a title and a message in English and/or Arabic (a
   reader whose language is missing sees the other), an audience (everyone, up to 50 departments,
   or up to 50 work sites), and a state: `draft`, `scheduled`, `sent` or `withdrawn`.
2. **Audience.** A department means that unit and every unit under it, as the organisation chart
   stands today. A work site means the people whose clock-in rule names it. Only active members are
   reached. The audience is resolved when read, not frozen at send time: somebody who joins Sales
   later sees Sales' earlier announcements.
3. **No read count.** HR's screens and API never say who opened an announcement or how many did.
   `announcement_read` holds a reader's own mark only so their own list loses its dot; the only
   statement that reads it is scoped to the caller's own membership.
4. **No must-confirm.** There is no acknowledgement step.
5. **A sent announcement is never edited.** Drafts and scheduled ones can be changed; a sent one
   can only be withdrawn, which takes it off every list. What people read stays what was sent.
6. **Scheduled sending without a scheduler.** A scheduled announcement becomes `sent` the first
   time anybody in the company reads announcements after its time (an employee's app or website,
   or HR's list), in one conditional update, so the phones are told exactly once. Readers only see
   `sent` ones and the release runs before every read, so nobody ever sees one early or misses one
   that is due. The cost: the phone notification waits for the first read after the time. When a
   job runner exists, it should call the same release.
7. **Push.** Sending (now, or the release of a scheduled one) tells every phone of the audience, 50
   at a time, after the database commit, never retried and never in the caller's way. The
   notification shows the title and the first 160 characters of the message in the phone's
   language and opens the announcements screen. This is the **one exception** to ADR-0089's rule
   that a push names nothing: the text is what HR wrote for the whole audience, and HR's form says
   it shows on lock screens and must hold no private details. Logs carry the outcome and a count,
   never the text.
8. **Permissions.** `announcements.announcement.manage` (HR administrator, organisation
   administrator; not a second-factor permission, as it reads no HR record) and
   `announcements.announcement.read-own` (every employee).

## Consequences

- The audience is read straight from Identity, Employment, Organization and Attendance tables in
  `apps/api/src/announcements`, like the push device lookup (ADR-0089), rather than through four
  service-granted queries. It is read-only and tenant-scoped twice.
- A scheduled announcement in a company where nobody opens Work for a day is pushed a day late,
  though it is shown on time to the first reader.

## Alternatives considered

- **Read count / read list for HR.** Offered; the owner chose not to build it.
- **Must confirm ("I have read this").** The owner said there is no need.
- **A scheduler for timed sends.** None exists; building one is a platform decision (D-16E-03).
