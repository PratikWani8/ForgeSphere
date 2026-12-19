import axios, { AxiosInstance } from 'axios';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const http: AxiosInstance = axios.create({
  baseURL: env.AI_SERVICE_URL,
  timeout: 35000,
  headers: {
    'Content-Type': 'application/json',
    'X-AI-Service-Secret': env.AI_SERVICE_SECRET,
  },
});

async function postToAi<TReq, TRes>(endpoint: string, payload: TReq): Promise<TRes> {
  const { data } = await http.post<TRes>(endpoint, payload);
  return data;
}

export const aiClient = {
  async healthCheck(): Promise<Record<string, unknown>> {
    try {
      const { data } = await http.get('/health', { timeout: 4000 });
      return data;
    } catch (err) {
      logger.warn('AI service health check unreachable', err instanceof Error ? err.message : err);
      return { status: 'unreachable', groqConfigured: false };
    }
  },
  getMethods: async () => {
    const { data } = await http.get('/intelligence/methods');
    return data;
  },
  analyzeAnomalies: <TReq, TRes>(payload: TReq) => postToAi<TReq, TRes>('/analyze/anomalies', payload),
  analyzeMachineHealth: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/analyze/machine-health', payload),
  analyzeFailureRisk: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/analyze/failure-risk', payload),
  analyzeRul: <TReq, TRes>(payload: TReq) => postToAi<TReq, TRes>('/analyze/rul', payload),
  evaluateAdaptiveBaselines: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/analyze/adaptive-baselines', payload),
  analyzeEnergy: <TReq, TRes>(payload: TReq) => postToAi<TReq, TRes>('/analyze/energy', payload),
  analyzeBottlenecks: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/analyze/bottlenecks', payload),
  optimizeProduction: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/optimize/production', payload),
  simulateScenario: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/simulate/scenario', payload),
  copilotChat: <TReq, TRes>(payload: TReq) =>
    postToAi<TReq, TRes>('/copilot/chat', payload),
};
