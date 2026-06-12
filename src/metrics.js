const client = require('prom-client');

const register = new client.Registry();

// Default process metrics (event loop lag, heap usage, etc.) come for free
// and are useful when correlating app latency with resource pressure.
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'],
  // Buckets skew low because this API does no I/O; the top buckets exist to
  // catch event-loop stalls rather than expected behaviour.
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

const httpRequestErrorsTotal = new client.Counter({
  name: 'http_request_errors_total',
  help: 'Total number of HTTP requests that resulted in a 4xx or 5xx response',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

// Express only attaches req.route once a handler matches, so unmatched
// requests (404s) are grouped under a single label to keep cardinality bounded.
function routeLabel(req) {
  if (req.route) {
    return req.baseUrl + req.route.path;
  }
  return 'unmatched';
}

function metricsMiddleware(req, res, next) {
  // Skip self-observation: scraping /metrics every 15s would dominate the
  // request-rate panels for a low-traffic demo API.
  if (req.path === '/metrics') {
    return next();
  }

  const endTimer = httpRequestDurationSeconds.startTimer();

  res.on('finish', () => {
    const labels = {
      method: req.method,
      route: routeLabel(req),
      status_code: String(res.statusCode),
    };

    httpRequestsTotal.inc(labels);
    endTimer(labels);

    if (res.statusCode >= 400) {
      httpRequestErrorsTotal.inc(labels);
    }
  });

  next();
}

async function metricsHandler(req, res) {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
}

module.exports = {
  register,
  metricsMiddleware,
  metricsHandler,
};
