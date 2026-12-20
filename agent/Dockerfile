FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && mkdir /state && chown node:node /state
COPY tsconfig.json ./
COPY agent ./agent
COPY src/runtime ./src/runtime
COPY src/lib ./src/lib
COPY src/db/seed-data ./src/db/seed-data
ENV RUNTIME_DOCKER=1 RUNTIME_DB=/state/agent.sqlite
USER node
EXPOSE 8110
CMD ["node","--import","tsx","agent/start.ts"]

