const env = require('./config/env');
const { connectDatabase } = require('./config/database');
const { csfleService } = require('./crypto/csfleService');
const app = require('./app');

async function startServer() {
  try {
    await connectDatabase();
    await csfleService.initialize();

    app.listen(env.port, () => {
      console.log(
        `[Server] Knowledge Privacy-Preserving Document Verification Vault listening on http://localhost:${env.port} (${env.nodeEnv})`
      );
    });
  } catch (err) {
    console.error('[Server] Fatal startup failure:', err);
    process.exit(1);
  }
}

startServer();
