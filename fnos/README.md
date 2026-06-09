# fnOS Package Notes

This directory contains the fnOS packaging metadata and Docker compose template for Feigram.

The canonical package builder is expected to run in GitHub Actions. The workflow publishes:

- Docker image: `ghcr.io/g-star1024/feigram:latest`
- Package artifact: `feigram-0.1.0.fpk`

The package is generated with the fnOS-compatible archive layout:

- top-level `manifest`
- top-level `cmd`, `wizard`, `config`, and icon files
- nested `app.tgz` containing `docker`, `ui`, and `config`

The Docker application builds Feigram locally during installation from the source files embedded in the FPK.
