FROM node:20-alpine

WORKDIR /app

# Install production dependencies only (minimal footprint for 1 GB RAM server)
COPY package*.json ./
RUN npm ci --omit=dev

COPY db ./db
COPY src ./src

# Non-root user for container security
RUN mkdir -p /app/logs && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=5000
ENV NODE_OPTIONS=--max-old-space-size=256

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/health || exit 1

CMD ["node", "src/server.js"]
