# ADR-0084 — An employee's own clock-in is checked against work sites a company draws

**Status** Accepted by implementation (owner decision of 2 Dec 2026)
**Date** 2026-12-02
**Author** Munaxa Work engineering
**Approval** Owner chose "Block outside the area" on 2 Dec 2026 (13:28 UTC). Independent security
and privacy review before merge.
**Refines** [ADR-0055](0055-the-schedule-owns-the-time-zone.md) (its "no geofence" consequence)
**Relates to** [ADR-0041](0041-work-location-is-not-modelled.md)

## Context

ADR-0055 kept punch coordinates as evidence only: there was no place to check them against, so a
geofence verdict would have been a claim. Since 2 Dec 2026 the Munaxa Work app sends the phone's
location with a punch when the person allows it (work#96), but nothing checks that people are at
work. The owner asked for a geofence and chose, of three options, to **block** a clock-in or
clock-out made outside the area or without the phone's location (the others were "allow and flag
for the manager" and "warn only").

## Decision

**A work site is a circle a company draws**: a name, a centre and a radius (default 150 m, allowed
50 to 5000 m), on or off. It exists for the clock-in check and nothing else reads it: it is not an
organisational unit, carries no time zone (the schedule still owns that) and is not a place of work
in the employment record (ADR-0041 still holds there).

**A site rule says how one employment is checked**: held to one named site, or `remote` (not
checked). At most one standing rule per employment (a partial unique index). No rule means any
active site.

**The check runs on the server, in `attendance.record-own-punch`, before ingestion.** While the
tenant has at least one active site and the person is not remote:

- no location in the request: refused, `attendance.rejection.location_required`;
- the location is farther from every allowed site than its radius plus the phone's reported
  accuracy, capped at 50 m: refused, `attendance.rejection.outside_work_site`;
- otherwise the punch is recorded, with the site it was made at.

**What is kept (owner decision 2 Dec 2026, 14:03 UTC, "keep only the site name"):** a punch that
passed the check keeps which site it was made at (`work_site_id` on the event, the nearest site
when areas overlap) and **no coordinates**; the database refuses a row with both. A refused punch
records nothing. A punch that is not checked (a remote person, or a company with no active site)
keeps the coarsened location (4 decimal places, about 11 m) as before, unchanged from work#96.
The site, like coordinates, is shown only to a reader holding `attendance.event.read`.

**Only an employee's own punch is checked.** A clock, an import and an administrator's or
correction's entry are decisions by somebody accountable for them and stay unchecked.

**Nobody sets their own rule**: setting a rule for the caller's own employment is refused
(`site_rule_for_yourself`), so an HR officer cannot exempt themselves.

**Who sets it up:** `attendance.policy.manage` (HR administrator and HR officer), on the admin's
Clock-in areas screen, which draws the sites on Munaxa's own map (maps.munaxa.com). No new
permission: where a person must stand to clock in is attendance policy.

**What the employee learns:** only whether their clock-in is checked (`locationRequired` on
`GET me/attendance`), never where a site is or how far they were.

## Consequences

- A company with no active site behaves exactly as before. Adding the first site turns the check on
  for everyone not marked remote, which the screen says in words.
- A phone's position can be faked: Android's developer options let any app supply a mock location
  without rooting the phone, and the server cannot tell. The check stops the ordinary case (clocking in from home), not a
  forger. Device attestation is not part of this decision.
- A punch tapped offline carries the location from the moment of the tap and is checked when it
  is sent; a refused one is dropped from the phone's queue and the app says once that it was not
  recorded, and why.
- Indoors a phone can be 20 to 40 m out, which the capped accuracy allowance absorbs; a site drawn
  too tight still refuses honest people, so 150 m is the default.
- Removing a site removes the rules that named it, so those people fall back to any active site.
- No history of where people were is added: sites and rules are a company's settings, and a
  checked punch keeps less than before (a site, not a position). This answers the security
  review's M-1 (platform#314).

## Alternatives considered

**Allow and flag for the manager.** Recommended to the owner because GPS is imprecise and fakeable;
not chosen.

**Warn only.** Not chosen.

**Polygons instead of circles.** More work to draw and to check, and a circle with a sensible
radius covers an office or a site; not built.

**A site on the employment record.** Would be the location model ADR-0041 declined; the rule lives
in Attendance and names the employment only.
