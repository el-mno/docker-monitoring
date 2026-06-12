const express = require('express');
const helmet = require('helmet');

const { metricsMiddleware, metricsHandler } = require('./metrics');
const { router: itemsRouter } = require('./routes/items');

const app = express();

app.use(helmet());
app.use(express.json({ limit: '10kb' }));
app.use(metricsMiddleware);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.get('/metrics', metricsHandler);

app.use('/items', itemsRouter);

app.use((req, res) => {
  res.status(404).json({ error: 'not found' });
});

// Express identifies the error handler by its four-argument signature, so
// `next` must stay even though it is unused.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Malformed JSON surfaces here from express.json as a SyntaxError with a
  // status; treat it as a client error rather than a 500.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'request body is not valid JSON' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'request body too large' });
  }

  // Never leak internals to the client; the message goes to stderr where the
  // container runtime picks it up.
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
});

module.exports = app;
