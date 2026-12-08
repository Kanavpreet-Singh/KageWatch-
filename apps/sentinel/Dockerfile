# Build from the repository root:
#   docker build --file apps/sentinel/Dockerfile --tag kagewatch-sentinel .
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable

# Manifests first, so dependencies are cached until they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/probe/package.json packages/probe/
COPY apps/sentinel/package.json apps/sentinel/
RUN pnpm install --frozen-lockfile --prod --filter "@kagewatch/sentinel..."

COPY packages/core packages/core
COPY packages/db packages/db
COPY packages/probe packages/probe
COPY apps/sentinel apps/sentinel

USER node
WORKDIR /app/apps/sentinel
EXPOSE 4100
# Run Node directly so it receives SIGTERM and can drain before exiting.
CMD ["node", "--import", "tsx", "src/main.ts"]
