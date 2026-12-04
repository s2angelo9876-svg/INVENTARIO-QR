FROM node:24-slim AS builder
WORKDIR /app

COPY client/package*.json ./client/
COPY server/package*.json ./server/

RUN npm --prefix client ci && npm --prefix server ci

COPY client ./client
COPY server ./server

RUN npm --prefix client run build && npm --prefix server run build

FROM node:24-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV STORAGE_DIR=/data

COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev && mkdir -p /data

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 3000

CMD ["node", "server/dist/index.js"]
