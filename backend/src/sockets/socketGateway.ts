import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { env } from '../config/env';
import { AuthUserPayload, verifyAccessToken } from '../middleware/auth';
import { User } from '../models/User';
import { logger } from '../utils/logger';

let ioInstance: SocketIOServer | null = null;

interface AuthenticatedSocket extends Socket {
  user?: AuthUserPayload;
}

export function initSocketGateway(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket: AuthenticatedSocket, next) => {
    try {
      const authToken =
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
        (typeof socket.handshake.headers.authorization === 'string' &&
          socket.handshake.headers.authorization.replace(/^Bearer\s+/i, ''));

      if (!authToken) {
        next(new Error('Unauthorized: missing socket token'));
        return;
      }

      const decoded = verifyAccessToken(authToken);
      const user = await User.findById(decoded.userId).select('name email role isActive');
      if (!user || !user.isActive) {
        next(new Error('Unauthorized: user inactive'));
        return;
      }

      socket.user = {
        userId: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
      };
      next();
    } catch {
      next(new Error('Unauthorized: invalid socket token'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    if (!socket.user) {
      socket.disconnect(true);
      return;
    }

    const { userId, role } = socket.user;
    void socket.join(`user:${userId}`);
    void socket.join(`role:${role}`);

    logger.debug(`Socket connected user=${userId} role=${role} id=${socket.id}`);

    socket.on('subscribe:factory', (factoryId: string) => {
      if (typeof factoryId === 'string' && factoryId.trim()) {
        void socket.join(`factory:${factoryId.trim()}`);
      }
    });

    socket.on('unsubscribe:factory', (factoryId: string) => {
      if (typeof factoryId === 'string' && factoryId.trim()) {
        void socket.leave(`factory:${factoryId.trim()}`);
      }
    });

    socket.on('subscribe:machine', (machineId: string) => {
      if (typeof machineId === 'string' && machineId.trim()) {
        void socket.join(`machine:${machineId.trim().toUpperCase()}`);
      }
    });

    socket.on('unsubscribe:machine', (machineId: string) => {
      if (typeof machineId === 'string' && machineId.trim()) {
        void socket.leave(`machine:${machineId.trim().toUpperCase()}`);
      }
    });

    socket.on('disconnect', () => {
      logger.debug(`Socket disconnected id=${socket.id}`);
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketGateway(): SocketIOServer | null {
  return ioInstance;
}

export function emitFactoryEvent(factoryId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`factory:${factoryId}`).emit(event, payload);
}

export function emitMachineEvent(
  factoryId: string,
  machineId: string,
  event: string,
  payload: unknown
): void {
  if (!ioInstance) return;
  ioInstance.to(`factory:${factoryId}`).to(`machine:${machineId.toUpperCase()}`).emit(event, payload);
}

export function emitRoleEvent(role: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`role:${role}`).emit(event, payload);
}
