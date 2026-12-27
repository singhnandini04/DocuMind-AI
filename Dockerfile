FROM node:22-bookworm-slim AS web
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY client/index.html client/vite.config.js ./
COPY client/public/ ./public/
COPY client/src/ ./src/
# Only public values belong in build arguments.
ARG GOOGLE_CLIENT_ID
ARG CLIENT_URL
RUN test -n "$GOOGLE_CLIENT_ID" && test -n "$CLIENT_URL" && \
    VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" VITE_API_BASE_URL=/api npm run build

FROM node:22-bookworm-slim AS api
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/app.js server/server.js ./
COPY server/config/ ./config/
COPY server/controllers/ ./controllers/
COPY server/middleware/ ./middleware/
COPY server/models/ ./models/
COPY server/routes/ ./routes/
COPY server/utils/ ./utils/
COPY --from=web /app/client/dist /app/client/dist
RUN mkdir -p uploads /app/ocr && chown node:node uploads /app/ocr
ENV NODE_ENV=production SERVE_CLIENT=true PORT=5000
USER node
WORKDIR /app/ocr
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "/app/server/server.js"]
