ARG NODE_VERSION
ARG TURBO_VERSION
FROM node:${NODE_VERSION}-alpine AS base

ENV TURBO_TELEMETRY_DISABLED=1
ENV PNPM_HOME=/pnpm
ENV PATH="/opt/pnpm:$PNPM_HOME/bin:$PATH"

WORKDIR /app
COPY --from=pnpm-dist /opt/pnpm /opt/pnpm

FROM base AS prepare
COPY . .
ARG TURBO_VERSION
RUN pnpm dlx turbo@${TURBO_VERSION} prune nest-tax-backend --docker

FROM base AS builder-deps

COPY --from=prepare /app/out/json/ .
RUN pnpm install --frozen-lockfile

COPY --from=prepare /app/out/full/ .

RUN pnpm --filter nest-tax-backend db:generate

ARG TURBO_API
ENV TURBO_API=$TURBO_API

ARG TURBO_TEAM
ENV TURBO_TEAM=$TURBO_TEAM

ARG TURBO_TOKEN
ENV TURBO_TOKEN=$TURBO_TOKEN

RUN pnpm turbo run build --filter=nest-tax-backend^... --filter=!nest-tax-backend

FROM builder-deps AS builder
RUN pnpm turbo run build --filter=nest-tax-backend

FROM builder-deps AS test
RUN pnpm turbo run test --filter=nest-tax-backend

FROM builder-deps AS typecheck
RUN pnpm turbo run typecheck --filter=nest-tax-backend

FROM builder-deps AS test-e2e
ARG CI_E2E_DATABASE_URL
ARG CI_E2E_MSSQL_HOST
ARG CI_E2E_MSSQL_PORT
ARG CI_E2E_MSSQL_USERNAME
ARG CI_E2E_MSSQL_PASSWORD
ENV CI_E2E_DATABASE_URL=${CI_E2E_DATABASE_URL} \
    CI_E2E_MSSQL_HOST=${CI_E2E_MSSQL_HOST} \
    CI_E2E_MSSQL_PORT=${CI_E2E_MSSQL_PORT} \
    CI_E2E_MSSQL_USERNAME=${CI_E2E_MSSQL_USERNAME} \
    CI_E2E_MSSQL_PASSWORD=${CI_E2E_MSSQL_PASSWORD}
RUN pnpm turbo run test:e2e --filter=nest-tax-backend

FROM builder AS lint
RUN pnpm turbo run lint --filter=nest-tax-backend

FROM base AS prod-deps
COPY --from=prepare /app/out/json/ .
RUN pnpm install --frozen-lockfile --prod

FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production

RUN apk add --no-cache tini

WORKDIR /app
RUN chown -R node:node /app

USER node

COPY --from=prod-deps --chown=node:node /app ./
COPY --from=builder --chown=node:node /app/nest-tax-backend/nest-cli.json ./nest-tax-backend/nest-cli.json
COPY --from=builder --chown=node:node /app/nest-tax-backend/prisma.config.ts ./nest-tax-backend/prisma.config.ts
COPY --from=builder --chown=node:node /app/nest-tax-backend/prisma ./nest-tax-backend/prisma
COPY --from=builder --chown=node:node /app/@konto-shared/utils/dist ./@konto-shared/utils/dist
COPY --from=builder --chown=node:node /app/openapi-clients/dist ./openapi-clients/dist
COPY --from=builder --chown=node:node /app/nest-tax-backend/dist ./nest-tax-backend/dist

WORKDIR /app/nest-tax-backend

EXPOSE 3000

# `exec` replaces the shell with `node`, making it tini's direct child so
# Kubernetes' SIGTERM reaches it. Without `exec` the shell dies on SIGTERM and
# tini tears the container down before `node` can drain in-flight requests.
ENTRYPOINT [ "/sbin/tini", "--" ]
CMD [ "sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main" ]

FROM runner AS verify-bootstrap
COPY --chown=node:node nest-tax-backend/.env.example ./.env.example
RUN node --run verify-bootstrap
