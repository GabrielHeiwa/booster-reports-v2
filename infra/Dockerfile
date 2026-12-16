# syntax=docker/dockerfile:1
# Um arquivo, três imagens: `api` (API e geradores), `migrate` e `web`.

FROM node:26-trixie-slim AS base
WORKDIR /app

FROM base AS build
ENV PNPM_HOME=/pnpm CI=true
RUN npm install --global pnpm@12.29.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter '@booster/*'
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm --filter '@booster/*' build

FROM build AS api-files
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @booster/api deploy --prod --legacy /out

# Aplica as mudanças no banco e termina.
FROM build AS migrate
WORKDIR /app/apps/api
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS api
RUN apt-get update \
    && apt-get install --yes --no-install-recommends fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
# A conferência garante que o arquivo baixado é o publicado pelo projeto.
ADD --checksum=sha256:712d221eecca767c142141bdeb798a681a9cce028a6561df605ff18c6f7df896 --chmod=755 \
    https://github.com/nforst/fagus/releases/download/v1.5.1/fagus-x86_64-unknown-linux-gnu \
    /usr/local/bin/fagus
COPY --from=api-files /out ./
ENV NODE_ENV=production
USER node
CMD ["node", "dist/main.js"]

FROM nginxinc/nginx-unprivileged:1.31-alpine-slim AS web
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
