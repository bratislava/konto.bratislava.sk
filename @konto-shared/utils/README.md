# @konto-shared/utils

Utils shared by the konto services, so that each lives in one place instead of a copy per
service. Import a module by its path, e.g. `@konto-shared/utils/env`, so a service only loads
what it uses.

| Module                                      | Contents                                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `@konto-shared/utils/env`                   | `Env*` decorators for the environment class, `validateEnvironmentVariables`, `NodeEnv`, `ClusterEnv` |
| `@konto-shared/utils/crypto`                | `timingSafeStringEqual`                                                                              |
| `@konto-shared/utils/birth-number`          | `addSlashToBirthNumber`                                                                              |
| `@konto-shared/utils/identity-verification` | `isAuthorized`, `hasMinimumTier` and the tier and account type types                                 |

Run `pnpm run build` after a change: the services use the built `dist`. Their Docker images copy
it, see `COPY ... /app/@konto-shared/utils/dist` in their Dockerfiles.

## Dependencies

- Take a dependency the services also use (e.g. `@nestjs/common`, `class-validator`) from the
  pnpm catalog (`"catalog:"`), so they share one version and one copy.
- `@bratislava/log-nest` must be the services' copy: it keeps an error's alert and console under
  module-local symbols, so another copy's errors would lose them. Keep `vitest` (one of its peers)
  at the services' version, and take the service's `ErrorFactoryService` as a parameter, so its
  alert rules apply.
