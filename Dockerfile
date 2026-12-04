# Wavecudo: multi-stage image (Node 22). The data folder is a volume at /data (DATA_DIR).
# Phones need HTTPS for the camera and the GPS: put a reverse proxy with a certificate in front of port 3000 and set TRUST_PROXY=true.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# builds the calculation worker (dist/calc-worker.mjs), the MCP stdio entry (dist/mcp/stdio.js) and the standalone server (.next/standalone)
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--use-system-ca \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/dist ./dist
# the sourced data files are read at run time; the 19.6 MB terrain mosaic is not copied, it is downloaded into /data when needed
COPY --from=build /app/assets/data ./assets/data
RUN mkdir -p /data && chown -R node:node /data /app
VOLUME ["/data"]
USER node
EXPOSE 3000
CMD ["node", "server.js"]
