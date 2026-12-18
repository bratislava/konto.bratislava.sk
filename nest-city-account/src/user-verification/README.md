# Identity verification

Where a user's verification is stored, how its tier is computed, and which flows change it.

## Source of truth and cache

| What                                      | Where                                                            | Role                                                                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `IdentityVerification` rows               | city-account database                                            | **Source of truth.** One row per verification (`IDENTITY_CARD`, `EID` or `MANUAL`), owned by one `User` or `LegalPerson`. A revoked row has `revokedAt` set. |
| Birth number (and ICO for a legal person) | `User.birthNumber`, `LegalPerson.birthNumber`, `LegalPerson.ico` | Required too: an account without them isn't verified, whatever its rows say.                                                                                 |
| `cognitoTier` column                      | `User`, `LegalPerson`                                            | Cache. Also the only place the ID card check states (`QUEUE_IDENTITY_CARD`, `NOT_VERIFIED_IDENTITY_CARD`) are kept.                                          |
| `custom:tier`                             | Cognito                                                          | Cache, the same value as `cognitoTier`. Read by next for the UI only.                                                                                        |
| `custom:account_type`                     | Cognito                                                          | Set at registration, not used for authorization. Used only to tell `po` from `fo-p` for a legal person, and for an account not in the database yet.          |

Everything lives in `src/identity-verification/identity-verification.service.ts`. Its `syncTier` is the only writer of both caches: it computes the
tier from the rows and writes `cognitoTier`, then `custom:tier`, in one transaction under a per-account advisory lock. If
Cognito fails, the database write rolls back. The other way round isn't covered: if the commit fails after Cognito took the
tier, `custom:tier` is ahead of the database until the next sync. Only next reads it, for the UI, and it is to take the tier
from city-account instead.

## What tier is returned

`IdentityVerificationService.getIdentity` returns the tier and account type. In order:

1. **No `User` or `LegalPerson` yet:** `NEW`, and the account type from Cognito.
2. **The account has its identifiers and an active row:** the highest tier of its active rows: `EID` over `IDENTITY_CARD`
   (`MANUAL` counts as `IDENTITY_CARD`).
3. **Otherwise the account isn't verified**, and the tier comes from the cache:
   - `QUEUE_IDENTITY_CARD` or `NOT_VERIFIED_IDENTITY_CARD`: returned as is.
   - `IDENTITY_CARD` or `EID`: stale, since there is no active row behind it. Returns `NEW`.
   - `NULL`: `NEW`.

The account type is `fo` for a `User`. For a `LegalPerson` it is `fo-p` if Cognito says `fo-p`, otherwise `po`.

A Cognito account finds its `User` and `LegalPerson` only by `externalId`, never by email. Email is the user pool's
username attribute, so each email belongs to one Cognito account, and another row with it has a stale email (its account
changed the email, but the database didn't): upsert removes it from there.

## What changes it

| Flow                                                | Tier                             | How                                                                                                                                                                           |
| --------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /user-verification/identity-card` (`fo` only) | `QUEUE_IDENTITY_CARD`            | `setUnverifiedTier`, then the request goes to the RabbitMQ queue. Already verified users get `ALREADY_VERIFIED` and nothing changes.                                          |
| Queue: RFO confirms the birth number and ID card    | `IDENTITY_CARD`                  | `recordVerification(IDENTITY_CARD)`. A user verified another way while the message waited keeps their tier and birth number: nothing is saved.                                |
| Queue: RFO rejects them                             | `NOT_VERIFIED_IDENTITY_CARD`     | `setUnverifiedTier`. A user verified another way in the meantime keeps their tier.                                                                                            |
| Queue: retryable error                              | stays `QUEUE_IDENTITY_CARD`      | The message is requeued with a delay. So is a failure to write the result to Cognito, which logs an alert.                                                                    |
| Queue: unhandled error                              | `NOT_VERIFIED_IDENTITY_CARD`     | The RabbitMQ error handler calls `setUnverifiedTier`.                                                                                                                         |
| `POST /user-verification/eid`                       | `EID`                            | Saves the birth number (and ICO), then `recordVerification(EID)`.                                                                                                             |
| Admin `POST /admin/user/verify-manually/:email`     | `IDENTITY_CARD` (or stays `EID`) | Saves the birth number (and ICO), then `recordVerification(MANUAL)`.                                                                                                          |
| `POST /user/remove-birthnumber`                     | `NEW`                            | `revokeVerifications(BIRTH_NUMBER_REMOVED)` removes the identifiers in the same transaction.                                                                                  |
| Admin `GET /admin/deactivate/:externalId`           | `NEW`                            | `revokeAllVerifications(ACCOUNT_DEACTIVATED)` removes the data in the same transaction. It covers both the `User` and the `LegalPerson` of the Cognito account, just in case. |

`setUnverifiedTier` never lowers a verified account: it only changes the cached state shown while the account has no
active row. So a late queue message can't unverify anyone.

```mermaid
stateDiagram-v2
    [*] --> NEW
    NEW --> QUEUE_IDENTITY_CARD: identity card sent
    NOT_VERIFIED_IDENTITY_CARD --> QUEUE_IDENTITY_CARD: identity card sent again
    QUEUE_IDENTITY_CARD --> IDENTITY_CARD: RFO confirms
    QUEUE_IDENTITY_CARD --> NOT_VERIFIED_IDENTITY_CARD: RFO rejects or unhandled error
    NEW --> EID: eID
    NOT_VERIFIED_IDENTITY_CARD --> EID: eID
    IDENTITY_CARD --> EID: eID
    NEW --> IDENTITY_CARD: verified manually
    IDENTITY_CARD --> NEW: birth number removed or account deactivated
    EID --> NEW: birth number removed or account deactivated
```
