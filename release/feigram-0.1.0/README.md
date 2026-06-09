# fnOS Package Notes

This directory contains the fnOS packaging metadata and Docker compose template for Feigram.

The canonical package builder is expected to run in GitHub Actions. The workflow publishes:

- Docker image: `ghcr.io/g-star1024/feigram:latest`
- Package artifact: `feigram-0.1.0.fpk`

If the community `fnpack` binary is available in the build environment, the workflow uses it. If it is not available, the workflow creates a deterministic fallback `.fpk` archive that contains:

- `manifest.json`
- `docker-compose.yml`
- `README.md`

That fallback is useful for inspection and future fnOS packaging adjustment, but final installation should be verified on fnOS.
