# Production image for the backend (see deploy/docker-compose.yml).
FROM oven/bun:1.3.14 AS bun

FROM node:22-bookworm-slim

# Prisma needs OpenSSL; CA certificates are for TLS to Supabase and other APIs.
# python3 and g++ are there in case bcrypt has to be compiled.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx

WORKDIR /app

COPY . .

RUN bun install --frozen-lockfile && bunx turbo run build --filter=backend

ENV NODE_ENV=production
USER node
