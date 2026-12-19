import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { sanitizeRequestInputs } from './middleware/sanitize';
import { authRouter } from './routes/authRoutes';
import {
  factoryRouter,
  machineRouter,
  telemetryRouter,
} from './routes/factoryAndMachineRoutes';
import {
  intelligenceRouter,
  simulationRouter,
} from './routes/simulationAndIntelligenceRoutes';
import {
  energyRouter,
  productionRouter,
} from './routes/productionAndEnergyRoutes';
import {
  maintenanceRouter,
  recommendationRouter,
  scenarioRouter,
} from './routes/operationsRoutes';
import {
  copilotRouter,
  dashboardRouter,
  internalToolsRouter,
  notificationsRouter,
  reportsRouter,
} from './routes/copilotAndReportsRoutes';
import { aiClient } from './services/aiClient';
import { sendSuccess } from './utils/apiResponse';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(sanitizeRequestInputs);

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('short'));
  }

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const copilotLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMIT', message: 'Too many Copilot requests, please wait briefly.' },
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 60 : 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMIT', message: 'Too many authentication attempts, please try again shortly.' },
    },
  });

  app.get('/health', async (_req, res) => {
    const aiHealth = await aiClient.healthCheck();
    sendSuccess(res, {
      status: 'ok',
      service: 'forgesphere-backend',
      environment: env.NODE_ENV,
      aiService: aiHealth,
    });
  });

  app.use('/api/v1', apiLimiter);
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/factories', factoryRouter);
  app.use('/api/v1/machines', machineRouter);
  app.use('/api/v1/telemetry', telemetryRouter);
  app.use('/api/v1/simulation', simulationRouter);
  app.use('/api/v1/intelligence', intelligenceRouter);
  app.use('/api/v1/production', productionRouter);
  app.use('/api/v1/energy', energyRouter);
  app.use('/api/v1/recommendations', recommendationRouter);
  app.use('/api/v1/scenarios', scenarioRouter);
  app.use('/api/v1/maintenance', maintenanceRouter);
  app.use('/api/v1/copilot', copilotLimiter, copilotRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/internal/copilot-tools', internalToolsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
