import { connectDatabase, disconnectDatabase } from '../config/database';
import { ensureSeededFactory } from '../utils/seedData';
import { simulationEngine } from '../simulation/simulationEngine';
import { logger } from '../utils/logger';

async function main() {
  const reset = process.argv.includes('--reset');
  await connectDatabase();
  const { factoryId, seededFresh } = await ensureSeededFactory(reset);
  if (seededFresh || reset) {
    await simulationEngine.seedHistoricalSimulationTicks(factoryId, 12);
  }
  logger.info(`Seed script complete (factoryId=${factoryId}, reset=${reset})`);
  await disconnectDatabase();
}

main().catch((err) => {
  logger.error('Seed script failed', err);
  process.exit(1);
});
