#!/bin/sh
# Provisions code-review-graph inside the container: its own .venv (with uv,
# whose uvx .mcp.json launches) and its own graph DB. Both are volumes
# separate from the host's (see codeReviewGraphMounts in index.ts): host
# .venv binaries are macOS-only, and graph.db stores absolute paths, which
# differ between the host checkout and /workspace. index.ts adds this to
# postCreateCommand only when the project uses code-review-graph.
# postCreateCommand runs before postStartCommand brings up the firewall, so
# PyPI is reachable here. Building the graph also warms the uvx cache, so
# the first MCP start doesn't download code-review-graph and time out.
set -e
cd /workspace
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/pip install --quiet --upgrade pip uv
.venv/bin/uvx code-review-graph build
