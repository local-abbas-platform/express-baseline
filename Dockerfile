FROM node:24.20.0-bookworm-slim

WORKDIR /app

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --chown=node:node src ./src

# kg-proxy reaches this app at <app>.internal:8080 over an IPv6 private
# network, so the listener binds :: rather than 0.0.0.0.
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

USER node
CMD ["node", "src/server.js"]
