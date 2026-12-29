# Node LTS with TypeScript tooling; CI uses the same Node major version.
FROM mcr.microsoft.com/devcontainers/typescript-node:24-bookworm

# What @vscode/test-electron needs to run VS Code headless for the integration tests.
RUN apt-get update \
    && export DEBIAN_FRONTEND=noninteractive \
    && apt-get install -y --no-install-recommends \
        xvfb \
        xauth \
        libnss3 \
        libgtk-3-0 \
        libgbm1 \
        libasound2 \
        libxkbfile1 \
        libsecret-1-0 \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*
