# Items API — Dockerized Observability Stack

A small Express.js REST API instrumented with Prometheus metrics, shipped with a complete monitoring stack (Prometheus, Grafana, node-exporter, cAdvisor) via Docker Compose, and a GitHub Actions pipeline that lints, tests, and publishes the image to GitHub Container Registry.

The API itself is deliberately simple — an in-memory items resource — so the focus stays on the operational side: containerization, metrics, dashboards, and CI/CD.

## Components

| Component | Role |
|---|---|
| `app` (items-api) | Express API exposing `/health`, `/items` CRUD, and a Prometheus `/metrics` endpoint instrumented with `prom-client` |
| `prometheus` | Scrapes the app, node-exporter, cAdvisor, and itself every 15s; retains 15 days of data |
| `grafana` | Visualizes Prometheus data; datasource and dashboard are provisioned from config files at startup |
| `node-exporter` | Host-level metrics (CPU, memory, disk, network) |
| `cadvisor` | Per-container metrics (CPU, memory, I/O) from the Docker runtime |

## Architecture

```
                        host machine
  ┌─────────────────────────────────────────────────────────┐
  │                                                         │
  │   :3000                       :3001                     │
  │     │                           │                       │
  │  ┌──▼───────┐             ┌─────▼────┐                  │
  │  │   app    │             │ grafana  │                  │
  │  │ (express)│             └─────▲────┘                  │
  │  └──▲───────┘                   │ queries               │
  │     │ /metrics                  │                       │
  │     │            ┌──────────────┴┐                      │
  │     ├────────────┤  prometheus   │ (internal only)      │
  │     │   scrapes  └──┬─────────┬──┘                      │
  │     │               │         │                         │
  │  ┌──┴─────────────┐ │  ┌──────▼────┐                    │
  │  │ node-exporter  │◄┘  │ cadvisor  │ (internal only)    │
  │  │ (host metrics) │    │ (container│                    │
  │  └────────────────┘    │  metrics) │                    │
  │                        └───────────┘                    │
  │            docker network: monitoring                   │
  └─────────────────────────────────────────────────────────┘
```

Only the API (`:3000`) and Grafana (`:3001`) are published to the host. Prometheus, node-exporter, and cAdvisor are reachable solely on the internal `monitoring` network.

## Prerequisites

- Docker Engine 24+ with the Compose plugin
- Node.js 22+ and npm (only needed to run tests/lint outside Docker)

## Running locally

1. Clone the repository and create your environment file:

   ```sh
   cp .env.example .env
   ```

2. Set a real Grafana admin password in `.env` (Compose refuses to start while `GRAFANA_ADMIN_PASSWORD` is unset):

   ```sh
   GRAFANA_ADMIN_PASSWORD=pick-something-strong
   ```

3. Build and start the stack:

   ```sh
   docker compose up --build -d
   ```

4. Verify the API:

   ```sh
   curl http://localhost:3000/health
   curl -X POST http://localhost:3000/items \
     -H 'Content-Type: application/json' \
     -d '{"name": "widget", "quantity": 5}'
   curl http://localhost:3000/items
   ```

5. Generate some traffic so the dashboard has data, including a few validation errors:

   ```sh
   for i in $(seq 1 50); do
     curl -s http://localhost:3000/items > /dev/null
     curl -s -X POST http://localhost:3000/items \
       -H 'Content-Type: application/json' -d '{}' > /dev/null
   done
   ```

To stop everything: `docker compose down` (add `-v` to also drop the Prometheus/Grafana data volumes).

### Running tests and lint without Docker

```sh
npm ci
npm run lint
npm test        # runs Jest with coverage; thresholds are enforced
```

## Grafana

Open <http://localhost:3001> and sign in with `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` from your `.env`.

The **Items API Overview** dashboard is provisioned automatically (no manual setup) and shows:

- **Request rate** — requests/second per route and method
- **Request latency** — p50 and p95 derived from the duration histogram
- **Error rate** — share of 4xx/5xx responses, with a separate 5xx-only series
- **Container CPU / memory** — per-container usage from cAdvisor
- **Host CPU** — overall utilisation from node-exporter

The Prometheus datasource is provisioned from `grafana/provisioning/datasources/prometheus.yml`; the dashboard JSON lives in `grafana/dashboards/overview.json` and is loaded by the file provider configured in `grafana/provisioning/dashboards/dashboard.yml`.

## Metrics exposed by the API

`GET /metrics` (Prometheus text format) includes:

- `http_requests_total{method, route, status_code}` — request counter
- `http_request_duration_seconds{method, route, status_code}` — latency histogram
- `http_request_errors_total{method, route, status_code}` — 4xx/5xx counter
- Default `prom-client` process metrics (event loop lag, heap, CPU)

Unmatched paths are recorded under a single `route="unmatched"` label so arbitrary URLs cannot blow up label cardinality.

## CI/CD pipeline

`.github/workflows/ci.yml` runs on every push and pull request targeting `main`:

1. **Lint** — `eslint` over the codebase
2. **Test** — Jest with coverage (uploaded as a build artifact); runs only if lint passes
3. **Build & Push** — builds the Docker image and pushes it to `ghcr.io/<owner>/<repo>` tagged with `latest` and the commit SHA; runs only if tests pass, and **only on pushes to `main`** — pull requests stop at the test gate

Registry auth uses the workflow's built-in `GITHUB_TOKEN` with `packages: write` scope; no external secrets are required.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port the Express API listens on |
| `GRAFANA_ADMIN_USER` | `admin` | Grafana admin username |
| `GRAFANA_ADMIN_PASSWORD` | — (required) | Grafana admin password; Compose fails fast if unset |

Copy `.env.example` to `.env` and fill in values. `.env` is gitignored and never baked into the image.

## Security notes

- The app container runs as the unprivileged `node` user, not root
- The image is built from a pinned `node:24-alpine` tag in a multi-stage build, with dev dependencies excluded from the final stage
- `helmet` sets standard HTTP security headers; `x-powered-by` is disabled
- All request input is validated with `zod`; malformed JSON and oversized bodies return 4xx instead of 500
- Prometheus, node-exporter, and cAdvisor are not published to the host
- Dependencies are pinned to exact versions
