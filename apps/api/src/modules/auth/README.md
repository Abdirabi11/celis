# Auth module

Phone OTP (+252, Hormuud/Telesom routing, aggregator fallback) and email magic-link sign-in; JWT access tokens (15 min) and rotating refresh tokens per device; refresh-token reuse revokes the device family.

- Blueprint: §2.5, §3.2, §4.4 (OTP limits)
- Endpoints: POST /v1/auth/otp/request, /otp/verify, /refresh, /logout, /logout-all;
  /email/magic-link, /email/verify; POST /v1/me/identities/{phone,email}/{request,verify} (linking);
  POST /v1/webhooks/sms/:provider (delivery reports).
  POST /v1/admin/2fa/{setup,verify,disable} (staff).
- Tables: users, user_identities, sessions, otp_requests, staff_totp, denied_identifiers, audit_log

## Layout

| Path                                     | What                                                                                                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `otp/otp-code.ts`                        | 6-digit crypto-random codes, HMAC-SHA256 hashing (phone-bound), expiry/attempt state                                                                                                 |
| `otp/otp.service.ts`                     | Sends phone codes; checks one exactly once                                                                                                                                           |
| `magic-link/`                            | Email links: single use, 15 minutes, SHA-256 stored, token in the URL fragment                                                                                                       |
| `identities/`                            | Linking a phone or email to the signed-in account; erasing them on deletion                                                                                                          |
| `verification/`                          | Shared by codes and links: purpose (login/link), rate-limit rules, **lock order** (`locks.ts`)                                                                                       |
| `sms/`                                   | `OtpProvider` interface, Hormuud / Telesom / aggregator (Infobip or Twilio shape) / console adapters, `SmsRouter` (operator routing, 3 s timeout, fallback), delivery-report webhook |
| `tokens/token.service.ts`                | Access JWTs (EdDSA/ES256, `kid`), opaque refresh tokens (SHA-256 stored)                                                                                                             |
| `sessions/`                              | Refresh-token families per device; rotation, reuse detection (`refresh-decision.ts`)                                                                                                 |
| `two-factor/`                            | TOTP for staff (RFC 6238); secrets encrypted with `TOTP_ENCRYPTION_KEY`; the `tfa` claim lasts 12 hours                                                                              |
| `deny-list/`                             | Phones and devices of banned accounts; checked when a code or link is requested and at sign-in                                                                                       |
| `guards/`                                | `JwtAuthGuard` (global; `@Public()` opts out), `RolesGuard` (`@Roles()`)                                                                                                             |
| `auth.service.ts` / `auth.controller.ts` | The endpoints                                                                                                                                                                        |

Decorators other modules use (`@Public`, `@Roles`, `@CurrentUser`) live in
`src/common/auth/auth.decorators.ts`; `@StaffOnly()` (role and second factor) in `src/common/auth/staff.ts`; `@RequireDeviceId` in `src/common/request-context`.

## Rules

- Never log a phone number, email, OTP code or token. Phone numbers and emails are masked by the
  logger; codes and tokens are redacted by key. The console SMS provider (dev
  only) is the single place a code is printed, straight to stderr.
- Errors: `PHONE_NOT_SUPPORTED`, `OTP_INVALID` (`details.attemptsRemaining`),
  `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED`, `OTP_DELIVERY_FAILED` (503),
  `ACCESS_TOKEN_EXPIRED` (refresh and retry), `REFRESH_TOKEN_INVALID` (sign in
  again), `MAGIC_LINK_INVALID`, `EMAIL_DELIVERY_FAILED` (503), `CONSENT_REQUIRED` (retry the same
  code or link with `consent`), `IDENTITY_IN_USE` / `IDENTITY_ALREADY_LINKED` (409), `ACCOUNT_BANNED` / `ACCOUNT_SUSPENDED` (403).

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
