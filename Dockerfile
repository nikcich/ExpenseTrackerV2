FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html demo.html web.html tsconfig.json tsconfig.node.json vite.config.ts vite.demo.config.ts vite.web.config.ts ./
COPY public ./public
COPY src ./src
RUN npx tsc && npx vite build --config vite.web.config.ts

FROM rust:1-slim-bookworm AS server
WORKDIR /app
COPY src-tauri ./src-tauri
WORKDIR /app/src-tauri
RUN cargo build --release --locked -p expense_server

FROM debian:bookworm-slim
RUN useradd --system --create-home --uid 10001 app \
    && mkdir -p /data \
    && chown app:app /data
COPY --from=server /app/src-tauri/target/release/expense-tracker-server /usr/local/bin/expense-tracker-server
COPY --from=web /app/dist-web /app/web
USER app
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION} \
    STATIC_DIR=/app/web \
    DATA_DIR=/data \
    PORT=8080
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["expense-tracker-server", "healthcheck"]
ENTRYPOINT ["expense-tracker-server"]
