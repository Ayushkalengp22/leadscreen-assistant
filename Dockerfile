# One image: API + built dashboard. Runs database migrations on start.
FROM node:22-alpine AS build
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY server/package.json server/
COPY dashboard/package.json dashboard/
COPY extension/package.json extension/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY data data
COPY server server
COPY dashboard dashboard
RUN npm run build -w @bla/dashboard && npm run build -w @bla/server
# Drop dev dependencies, then generate the Prisma client for this platform.
RUN npm prune --omit=dev && npx -w @bla/server prisma generate

FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production PORT=4000 DASHBOARD_DIR=/app/dashboard/dist APP_TIME_ZONE=Asia/Kolkata
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/server/prisma ./server/prisma
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/dashboard/dist ./dashboard/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${PORT}/api/health || exit 1
WORKDIR /app/server
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/index.cjs"]
