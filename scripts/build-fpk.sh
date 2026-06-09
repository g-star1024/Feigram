#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${VERSION:-0.1.0}"
PKG_NAME="feigram-${VERSION}"
RELEASE_DIR="${ROOT_DIR}/release"
WORK_DIR="${RELEASE_DIR}/${PKG_NAME}"

rm -rf "${RELEASE_DIR}"
mkdir -p "${WORK_DIR}"

cp -R "${ROOT_DIR}/fnos/." "${WORK_DIR}/"

if command -v fnpack >/dev/null 2>&1; then
  fnpack pack "${WORK_DIR}" "${RELEASE_DIR}/${PKG_NAME}.fpk"
else
  (
    cd "${WORK_DIR}"
    tar -czf "${RELEASE_DIR}/${PKG_NAME}.fpk" .
  )
  echo "fnpack not found; created fallback archive ${RELEASE_DIR}/${PKG_NAME}.fpk"
fi

ls -lh "${RELEASE_DIR}/${PKG_NAME}.fpk"
