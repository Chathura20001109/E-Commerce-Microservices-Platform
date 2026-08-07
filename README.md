# E-Commerce Microservices Platform

An advanced, production-shaped reference project demonstrating **Docker**, **Kubernetes**,
and **CI/CD** best practices with a real (if intentionally small) microservices system.

## Architecture

```
                         ┌─────────────────┐
                Client → │   API Gateway    │
                         └────────┬─────────┘
                 ┌────────────────┼────────────────┐
                 ▼                ▼                ▼
         ┌───────────────┐ ┌───────────────┐ ┌───────────────┐
         │  User Service  │ │Product Service│ │ Order Service  │
         │   (FastAPI)    │ │   (FastAPI)   │ │   (FastAPI)    │──┐
         └───────┬────────┘ └───────┬───────┘ └───────┬────────┘  │
                 ▼                  ▼                  ▼          │ publishes
           ┌──────────┐       ┌──────────┐       ┌──────────┐     │ order.created
           │ user-db  │       │product-db│       │ order-db │     ▼
           │(Postgres)│       │(Postgres)│       │(Postgres)│ ┌──────────┐
           └──────────┘       └──────────┘       └──────────┘ │ RabbitMQ │
                                                                └────┬─────┘
                                                                     ▼
                                                          ┌───────────────────┐
                                                          │Notification Service│
                                                          │  (queue consumer)  │
                                                          └───────────────────┘
```

**Patterns demonstrated:**
- Database-per-service (each service owns its own Postgres instance)
- API Gateway as single entrypoint / request router
- Async event-driven communication (Order → RabbitMQ → Notification) alongside
  synchronous REST calls (Order → User/Product), showing both integration styles
- Health (`/health`) vs. readiness (`/ready`) probe separation
- Horizontal Pod Autoscaling, PodDisruptionBudgets, default-deny NetworkPolicies
- Multi-stage Docker builds running as non-root

## Repository layout

```
services/                  # 5 independently deployable services
  api-gateway/
  user-service/
  product-service/
  order-service/
  notification-service/
k8s/
  base/                    # Kustomize base manifests (namespace, deployments, HPA, NetworkPolicy...)
  overlays/dev/            # 1 replica, relaxed limits
  overlays/prod/           # 3 replicas, CI-pinned image tags
.github/workflows/ci-cd.yml  # lint -> test -> build -> scan -> deploy pipeline
docker-compose.yml         # full local stack
scripts/                   # build-all.sh, deploy.sh helpers
```

## Run it locally (Docker Compose)

```bash
docker compose up --build
```

Then:
```bash
# Register a user
curl -X POST localhost:8000/users -d '{"email":"a@b.com","password":"pw123456"}' -H 'Content-Type: application/json'

# Create a product
curl -X POST localhost:8000/products -d '{"name":"Widget","price":9.99,"stock":100}' -H 'Content-Type: application/json'

# Place an order (use the returned ids)
curl -X POST localhost:8000/orders -d '{"user_id":"...","product_id":"...","quantity":2}' -H 'Content-Type: application/json'
```
RabbitMQ management UI: http://localhost:15672 (guest/guest).

## Run it on Kubernetes

Requires a cluster (kind/minikube for local, or any managed cluster) and `kustomize`
(bundled with `kubectl` ≥ 1.14).

```bash
# Build & (optionally) push images first, or point overlays at images you've pushed
./scripts/build-all.sh

# Apply the dev overlay
kubectl apply -k k8s/overlays/dev

# Watch it come up
kubectl -n ecommerce get pods -w

# Access the gateway
kubectl -n ecommerce port-forward svc/api-gateway 8000:8000
```

## CI/CD pipeline

`.github/workflows/ci-cd.yml` runs on every push/PR:

1. **Lint** each service with `ruff` (matrix job, fails fast)
2. **Test** each service with `pytest` (matrix job)
3. **Build & push** multi-arch Docker images to GHCR, tagged by commit SHA and branch
4. **Scan** every image with Trivy — build fails on unresolved HIGH/CRITICAL CVEs
5. **Deploy**:
   - `develop` branch → dev overlay, auto-deployed
   - `main` branch → prod overlay, behind a GitHub **environment** you can gate with
     required reviewers, then rolled out via `kubectl apply -k`, with automatic
     `rollout undo` if the deployment doesn't stabilize

To wire this up for real: create a GHCR-capable repo, add `KUBE_CONFIG_DEV` /
`KUBE_CONFIG_PROD` (base64-encoded kubeconfigs) as repo secrets, and replace
`YOUR_ORG` in the k8s manifests and workflow with your GHCR namespace.

## What's intentionally left as an exercise (next steps)

These are flagged rather than included so the project stays readable — each is a
natural "advanced" extension:

- **GitOps**: swap the direct `kubectl apply` deploy jobs for ArgoCD/Flux watching
  the `k8s/overlays/*` paths — the CI job would then only need to update image tags
  and open/merge a PR (or push directly) rather than talking to the cluster itself.
- **Observability**: add `prometheus-fastapi-instrumentator` to each service and
  wire up the included `ServiceMonitor` + a Grafana dashboard; add structured
  JSON logging and an OpenTelemetry collector for distributed tracing across the
  gateway → order-service → user/product-service call chain.
- **Secrets management**: replace the plaintext `Secret` manifests with Sealed
  Secrets, External Secrets Operator, or your cloud provider's secret store.
- **Helm chart**: the Kustomize base could be converted to a Helm chart if you
  need per-environment `values.yaml` templating instead of patches.
- **Service mesh**: Istio/Linkerd for mTLS between services, retries, and circuit
  breaking instead of the current default-deny NetworkPolicy approach.
- **Saga / outbox pattern**: order-service currently calls product-service
  synchronously to reserve stock; under real load you'd want an outbox table +
  saga orchestrator for proper distributed-transaction semantics.
