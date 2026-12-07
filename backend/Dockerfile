# Build context is backend/ (each package has its own lockfile).
FROM node:24-alpine AS build
# Prisma's query engine needs OpenSSL.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma prisma
RUN npm ci
COPY tsconfig.json ./
COPY src src
RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma prisma
# The Prisma CLI is a runtime dependency: it applies migrations at start. npm 11 skips dependency install scripts,
# so the client is generated explicitly.
RUN npm ci --omit=dev && npx prisma generate && npm cache clean --force
COPY --from=build /app/dist dist
USER node
EXPOSE 3001
# Migrations apply at every start (through DIRECT_URL); `migrate deploy` applies only the ones not applied yet.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
