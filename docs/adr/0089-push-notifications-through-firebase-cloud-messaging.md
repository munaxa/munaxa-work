# ADR-0089 — Push notifications through Firebase Cloud Messaging

**Status** Accepted by implementation (owner request and decision of 5 Dec 2026)
**Date** 2026-12-05
**Author** Munaxa Work engineering
**Approval** Owner, 5 Dec 2026: "the application should send push notifications for waiting
approvals or request, also when leaves approved or waiting for approval received". Provider chosen
by the owner on a decision card the same day: Firebase Cloud Messaging directly. Independent
security review before merge.

## Context

The Munaxa Work app showed requests and approvals only when opened. Managers did not know a
request was waiting; employees did not know theirs had been received, had moved on, or had been
decided. Leave already emails the line manager and the employee (walkthrough E14).

Android delivers a push reliably only through Firebase Cloud Messaging (FCM): Amazon SNS mobile
push also sends Android messages through FCM and needs the same Firebase project, and an app that
checks for news itself is put to sleep by Android and is late or silent.

## Decision

1. **FCM HTTP v1, called directly**, signed in as a Google service account. No Google SDK: the API
   signs a JWT with the account's key (RFC 7523) and keeps the one-hour access token in memory
   (`apps/api/src/notifications/push-transport.ts`). The key is `FCM_SERVICE_ACCOUNT_JSON`,
   injected from the task's AWS Secrets Manager secret; it is never committed or logged.
   `NOTIFICATIONS_PUSH_TRANSPORT` is `none` (default), `log` (refused in production) or `fcm`.
2. **Phones are registered per membership** in `push_device` (tenant policy, ADR-0030). The app
   calls `PUT /api/v1/me/push-device` after sign-in and on every new token, and
   `POST /api/v1/me/push-device/forget` on sign-out. No route takes a membership: it is the caller's
   own. Both need `identity.preference.manage`, which the employee and organisation administrator
   roles already hold. At most ten phones per member; a token Firebase calls `UNREGISTERED` is
   deleted. A member who leaves (membership not active) is not pushed to.
3. **Who is told** (`deliveriesFor` in `apps/api/src/leave/leave-notifications.ts`):

   | Event | Line manager, when the step waiting is theirs | Employee |
   | --- | --- | --- |
   | Leave or claim submitted | waiting for your approval | received |
   | A step approved | waiting for your approval | moved to the next approval |
   | Approved | | approved |
   | Rejected | | not approved |

   HR and company doctor steps name a role, not a person, and are not pushed to (as with email).
   Claims (ADR-0087) now raise `leave.claim.submitted`, `step-approved`, `approved` and `rejected`
   with the employment and the step waiting only.
4. **No business content.** A push says that something happened to "a leave request" or "a
   claim" and opens the Approvals or the requests screen. Never a name, a date, a reason, an
   amount or a record identifier, because it is read on a lock screen. English and Arabic, by the
   language the app registered; "Munaxa" stays in Latin letters.
5. **After the commit, at most once, never in the way**, like the emails: a failed push is logged
   by outcome, template and correlation only, and never turns a decision into an error.
6. **The app** uses `firebase_core` and `firebase_messaging`. Its Firebase settings are build-time
   values (`--dart-define`), not a committed `google-services.json`; an APK built without them has
   push switched off and works as before. Android 13+ asks the person's permission once after
   sign-in.

## Consequences

- Push works only after the owner creates the Firebase project, puts the service account key in
  the Work API's secret, sets `NOTIFICATIONS_PUSH_TRANSPORT=fcm` in the Testing stack, and adds the
  app's Firebase settings to the APK build.
- The service account behind `FCM_SERVICE_ACCOUNT_JSON` is a **dedicated** one holding only the
  role *Firebase Cloud Messaging API Admin* (`roles/firebasecloudmessaging.admin`), never the
  default `firebase-adminsdk` account, which can also manage the project's other Firebase services.
  Its key lives only in AWS Secrets Manager; rotate it by adding a new key, updating the secret and
  deleting the old key (security review of work#113, L-4).
- The app's Firebase API key ships inside every APK. Restrict it in Google Cloud (Credentials) to
  the Android app `com.munaxa.work` with its signing certificate fingerprints, and to the Firebase
  APIs the app uses (security review of work#113, I-2).
- Google receives the token, the title and the body of each push. That is why the text carries no
  personal or business detail.
- iPhone needs an Apple push key uploaded to Firebase when the iPhone app is built (TestFlight).

## Alternatives considered

- **Amazon SNS mobile push**: still needs the same Firebase project for Android, adds a platform
  application and an endpoint per phone in AWS, for no gain at this size.
- **The app checks by itself**: no new account, but Android's battery rules make it unreliable.
- **`firebase-admin` on the server**: a large SDK for one HTTPS call; the repository's standards
  keep infrastructure SDKs at the edge, and the direct call is small and testable.
