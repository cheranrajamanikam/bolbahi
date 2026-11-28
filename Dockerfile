# Multi-stage production build for Bolbahi (Node 22)
FROM node:22-alpine AS builder

WORKDIR /app

# Copy root manifests and workspace package files
COPY package*.json ./
COPY tsconfig.base.json ./
COPY packages/core/package*.json ./packages/core/
COPY packages/server/package*.json ./packages/server/
COPY packages/web/package*.json ./packages/web/

# Install all dependencies including devDependencies for build
RUN npm ci

# Copy full source tree and dataset
COPY packages/ ./packages/
COPY eval/ ./eval/

# Build all packages in order
RUN npm run build --workspaces

# Run evaluation to generate report in container
RUN npm run eval -w @bolbahi/core

# Production runtime stage
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

# Copy built artifacts and necessary files
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/core/dist ./packages/core/dist
COPY --from=builder /app/packages/core/package*.json ./packages/core/
COPY --from=builder /app/packages/server/dist ./packages/server/dist
COPY --from=builder /app/packages/server/package*.json ./packages/server/
COPY --from=builder /app/packages/web/dist ./packages/web/dist
COPY --from=builder /app/packages/web/package*.json ./packages/web/
COPY --from=builder /app/eval/results ./eval/results

# Create persistent data directory
RUN mkdir -p /app/data

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

CMD ["node", "packages/server/dist/index.js"]
