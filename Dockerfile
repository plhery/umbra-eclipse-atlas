# The built site (dist/, made before with `npm run build`) and the server that makes the squares.
FROM node:26-slim
ENV NODE_ENV=production MALLOC_ARENA_MAX=2 CACHE_DIR=/cache
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force && mkdir /cache && chown node:node /cache
COPY server server
COPY src src
COPY dist dist
USER node
EXPOSE 4180
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:4180/icon.svg').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--max-old-space-size=900", "server/index.ts"]
