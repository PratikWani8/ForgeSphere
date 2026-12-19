const levels = {
  info: 'INFO',
  warn: 'WARN',
  error: 'ERROR',
  debug: 'DEBUG',
} as const;

function formatLog(level: keyof typeof levels, message: string, meta?: unknown): string {
  const timestamp = new Date().toISOString();
  const base = `[${timestamp}] [${levels[level]}] ${message}`;
  if (meta !== undefined) {
    return `${base} ${typeof meta === 'string' ? meta : JSON.stringify(meta)}`;
  }
  return base;
}

export const logger = {
  info: (msg: string, meta?: unknown) => console.log(formatLog('info', msg, meta)),
  warn: (msg: string, meta?: unknown) => console.warn(formatLog('warn', msg, meta)),
  error: (msg: string, meta?: unknown) => console.error(formatLog('error', msg, meta)),
  debug: (msg: string, meta?: unknown) => {
    if (process.env.NODE_ENV !== 'production') {
      console.debug(formatLog('debug', msg, meta));
    }
  },
};
