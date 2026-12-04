# Server mode (optional; the default build is a static P2P site). One container: Bun serves the
# built client and the game WebSocket on $PORT.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/engine/package.json packages/engine/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build:server

FROM oven/bun:1-slim
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/packages/engine packages/engine
COPY --from=build /app/packages/server packages/server
COPY --from=build /app/packages/client/dist packages/client/dist
COPY --from=build /app/node_modules node_modules
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["bun", "packages/server/src/index.ts"]
