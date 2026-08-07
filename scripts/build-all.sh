#!/usr/bin/env bash
set -euo pipefail

SERVICES="user-service product-service order-service notification-service api-gateway"
REGISTRY="${REGISTRY:-ghcr.io/YOUR_ORG}"
TAG="${TAG:-local}"

for svc in $SERVICES; do
  echo "==> Building $svc"
  docker build -t "${REGISTRY}/${svc}:${TAG}" "./services/${svc}"
done

echo "All images built with tag: ${TAG}"
