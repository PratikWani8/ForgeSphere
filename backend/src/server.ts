import http from 'http';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env } from './config/env';
import { createApp } from './app';
import { initSocketGateway } from './sockets/socketGateway';
import { ensureSeededFactory } from './utils/seedData';
import { simulationEngine } from './simulation/simulationEngine';
import { logger } from './utils/logger';

async function startServer() {
  await connectDatabase();
  await ensureSeededFactory(false);

  const app = createApp();
  const server = http.createServer(app);
  initSocketGateway(server);

  await simulationEngine.bootstrap();

  server.listen(env.PORT, () => {
    logger.info(`ForgeSphere Backend running on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down ForgeSphere Backend...');
    simulationEngine.stopLoop();
    server.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

startServer().catch((err) => {
  logger.error('Failed to start ForgeSphere Backend', err);
  process.exit(1);
});
