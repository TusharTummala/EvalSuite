FROM rust:1 AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY src ./src
COPY benches ./benches
RUN cargo build --release --bin evalsuite-backend

FROM debian:stable-slim
RUN useradd --system --no-create-home evalsuite && apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/target/release/evalsuite-backend /usr/local/bin/evalsuite-backend
USER evalsuite
EXPOSE 8080
CMD ["evalsuite-backend"]
