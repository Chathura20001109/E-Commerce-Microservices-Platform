#!/usr/bin/env bash
set -euo pipefail

OVERLAY="${1:-dev}"

echo "==> Applying k8s/overlays/${OVERLAY}"
kubectl apply -k "k8s/overlays/${OVERLAY}"

echo "==> Waiting for rollouts"
for svc in user-service product-service order-service notification-service api-gateway; do
  kubectl -n ecommerce rollout status "deployment/${svc}" --timeout=180s
done

echo "==> Done. Port-forward the gateway with:"
echo "    kubectl -n ecommerce port-forward svc/api-gateway 8000:8000"
