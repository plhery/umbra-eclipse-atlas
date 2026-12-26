# First the site…
FROM node:26-slim AS site
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html about.html vite.config.ts tsconfig.json ./
COPY public public
COPY src src
RUN npx vite build

# …then the server that hands it out and makes the squares.
FROM node:26-slim
# Big pieces of memory go back to the machine as soon as they are free.
ENV NODE_ENV=production MALLOC_ARENA_MAX=2 MALLOC_MMAP_THRESHOLD_=131072 CACHE_DIR=/cache
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force && mkdir /cache && chown node:node /cache
COPY server server
COPY src src
COPY --from=site /site/dist dist
USER node
EXPOSE 4180
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:4180/icon.svg').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--max-old-space-size=300", "server/index.ts"]
