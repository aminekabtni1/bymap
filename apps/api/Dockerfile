FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include-workspace-root -w apps/api --no-audit
COPY apps/api apps/api
RUN npm run build -w apps/api && npm prune --omit=dev -w apps/api
FROM node:26-bookworm-slim
WORKDIR /app
COPY --from=build /app/ ./
USER node
CMD ["sh","-c","set -e; node apps/api/dist/scripts/indexes.js; if [ \"$SEED_ENABLED\" = true ]; then node apps/api/dist/scripts/seed.js; fi; unset SEED_ADMIN_PASSWORD SEED_MODERATOR_PASSWORD; exec node apps/api/dist/server.js"]

