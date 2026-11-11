FROM node:22-alpine AS dependencies
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS builder
WORKDIR /workspace
RUN corepack enable
ENV DATABASE_URL=postgresql://build:build@localhost/build?sslmode=verify-full \
    BETTER_AUTH_URL=https://build.invalid \
    BETTER_AUTH_SECRET=synthetic-build-only-secret-never-used-at-runtime \
    SMTP_HOST=build.invalid \
    SMTP_PORT=587 \
    MAIL_FROM=build@example.invalid \
    PRIVACY_NOTICE_VERSION=build-only \
    PRIVATE_STORAGE_ROOT=/var/lib/health-app/evidence \
    TRUSTED_PROXY_CONFIGURED=true \
    TRANSPORT_SECURITY_VERIFIED=true \
    STORAGE_ENCRYPTION_VERIFIED=true \
    BACKUP_RESTORE_VERIFIED=true
COPY --from=dependencies /workspace/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production DEPLOYMENT_ENVIRONMENT=production
WORKDIR /workspace
RUN addgroup -S app && adduser -S app -G app
COPY --from=builder --chown=app:app /workspace/.next/standalone ./
COPY --from=builder --chown=app:app /workspace/.next/static ./.next/static
COPY --from=builder --chown=app:app /workspace/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -q -O - http://127.0.0.1:3000/api/health/ready >/dev/null || exit 1
CMD ["node", "server.js"]
