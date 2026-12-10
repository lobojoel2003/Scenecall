# syntax=docker/dockerfile:1.7
# Scenecall solver service (Apache-2.0): OR-Tools CP-SAT behind a small FastAPI app.

FROM --platform=$BUILDPLATFORM python:3.12-slim AS build
WORKDIR /src
RUN pip install --no-cache-dir build==1.2.2
COPY pyproject.toml README.md LICENSE ./
COPY src ./src
RUN python -m build --wheel --outdir /dist

FROM python:3.12-slim
ARG VERSION=dev
ARG BUILD_NUMBER=dev
ARG COMMIT=unknown
LABEL org.opencontainers.image.title="scenecall-solver" \
      org.opencontainers.image.description="Rehearsal schedule solver (OR-Tools CP-SAT) for Scenecall" \
      org.opencontainers.image.source="https://github.com/lobojoel2003/Scenecall" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${COMMIT}"
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    SCENECALL_BUILD_NUMBER=${BUILD_NUMBER} \
    SCENECALL_COMMIT=${COMMIT} \
    HOST=0.0.0.0 \
    PORT=8000
COPY --from=build /dist/*.whl /tmp/
RUN pip install --no-cache-dir "$(ls /tmp/*.whl)[server]" && rm /tmp/*.whl \
 && useradd --create-home --uid 10001 solver
USER solver
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=4s --start-period=10s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8000\")}/healthz', timeout=3)"
CMD ["scenecall-solver-server"]
