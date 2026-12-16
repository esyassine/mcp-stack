# Backend del chat y pantalla, en una sola imagen. Se construye desde mcp-ui: ver compose.yaml
ARG NODE_IMAGE=node:24-alpine

FROM ${NODE_IMAGE} AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM ${NODE_IMAGE} AS server
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/tsconfig*.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

FROM ${NODE_IMAGE}
ENV NODE_ENV=production
# server busca la pantalla en ../web/dist
WORKDIR /app/server
COPY --from=server /app/server/package.json ./
COPY --from=server /app/server/node_modules ./node_modules
COPY --from=server /app/server/dist ./dist
COPY --from=web /app/web/dist /app/web/dist
USER node
EXPOSE 3070
CMD ["node", "dist/index.js"]
