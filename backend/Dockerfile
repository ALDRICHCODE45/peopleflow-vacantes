# syntax=docker/dockerfile:1.7
#
# PeopleFlow backend runtime image: the API plus the one-off binaries that ECS runs
# from the same image (migrations and retention purges).
#
#   default command        /app/api
#   migrations             /app/migrate up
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
    for bin in api migrate notifications-purge audit-purge psychometric-purge; do \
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

ENV PORT=8080
EXPOSE 8080
USER nonroot:nonroot
CMD ["/app/api"]
