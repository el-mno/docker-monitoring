const app = require('./app');

const port = Number(process.env.PORT) || 3000;

const server = app.listen(port, () => {
  console.log(`items-api listening on port ${port}`);
});

// Docker sends SIGTERM on `docker stop`; close the listener so in-flight
// requests finish instead of being cut off at the 10s kill timeout.
function shutdown(signal) {
  console.log(`received ${signal}, shutting down`);
  server.close(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
