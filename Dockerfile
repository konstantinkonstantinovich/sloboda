# The page is assembled and tested here, so a broken version never becomes an image.
FROM node:26-alpine AS build
RUN apk add --no-cache bash
WORKDIR /build
COPY . .
RUN npm run build && npm test

# The game has no dependencies: Node.js and a few files are enough.
FROM node:26-alpine
ENV NODE_ENV=production PORT=8000 DATA_DIR=/data
WORKDIR /app
COPY --from=build /build/package.json /build/index.html ./
COPY --from=build /build/src/rules.js ./src/
COPY --from=build /build/app ./app
COPY --from=build /build/server ./server
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "server/health.cjs"]
CMD ["node", "server/index.cjs"]
