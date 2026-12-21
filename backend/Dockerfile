# syntax=docker/dockerfile:1.7
#
# PeopleFlow backend runtime image: the API plus the one-off binaries that ECS runs
# from the same image (migrations, geo catalog import and retention purges).
#
#   default command        /app/api
#   migrations             /app/migrate up
#   geo catalog import     /app/geoimport -dir /app/db/geo   (idempotent upsert;
#                          CSVs + sources.json shipped under /app/db/geo)
#   retention purges       /app/notifications-purge -execute
#                          /app/audit-purge -execute
#                          /app/psychometric-purge -execute
#
# Build (context = backend/):
#   docker buildx build --platform linux/arm64 -t peopleflow-api:dev backend
#
# The builder runs on the host platform and cross-compiles (CGO off), so arm64
# images build fast on amd64 machines without emulation.

ARG GO_VERSION=1.26.1

FROM --platform=$BUILDPLATFORM golang:${GO_VERSION}-bookworm AS build
WORKDIR /src

COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    go mod download

COPY . .

ARG TARGETOS=linux
ARG TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    set -eu; \
    for bin in api migrate geoimport notifications-purge audit-purge psychometric-purge; do \
      CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
        go build -trimpath -buildvcs=false \
          -ldflags "-s -w" \
          -o /out/$bin ./cmd/$bin; \
    done

# distroless/static ships CA certificates and runs as uid 65532 (nonroot).
# Time zone data is embedded in the binaries via time/tzdata.
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/ /app/
# Reduced geo catalog snapshot (~500 KB) read by /app/geoimport; data only, root-owned, read-only.
COPY --from=build /src/db/geo/*.csv /src/db/geo/sources.json /app/db/geo/

# /tmp is the only writable path under ECS readonlyRootFilesystem: the task
# mounts a bind volume at /tmp (infra/modules/ecs-service, containerPath
# "/tmp") for the site-media upload spool (os.CreateTemp). A Fargate bind
# volume is created root-owned (not writable by uid 65532) unless the image
# declares VOLUME at the same path: then the image's /tmp, with its mode, is
# copied into the volume. The distroless base ships /tmp as root 1777
# (drwxrwxrwt), so declaring it is enough. Keep this path equal to the task's
# containerPath. (odd/tasks/site-upload-complete-500.md L3, T1b)
VOLUME ["/tmp"]

ENV PORT=8080
EXPOSE 8080
USER nonroot:nonroot
CMD ["/app/api"]
