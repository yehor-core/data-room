import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { PrismaClient } from '@prisma/client';
import { FILE_CONTENT_ROUTE, FileUrls } from './lib/fileUrls';
import { Logger } from './lib/logger';
import { FileStorage, Sessions } from './ports';
import { authenticate } from './middleware/auth';
import { errorHandler, notFound } from './middleware/errorHandler';
import { createDataRoomAccess } from './access/dataRoomAccess';
import { AccessFor } from './routes/accessFor';
import { dataRoomRoutes } from './routes/dataRooms';
import { fileContentRoute } from './routes/fileContent';
import { fileRoutes } from './routes/files';
import { folderRoutes } from './routes/folders';
import { route } from './routes/route';

export interface AppDependencies {
  db: PrismaClient;
  storage: FileStorage;
  /** Verifies the links the file content route serves; the same signer the storage adapter signs them with. */
  fileUrls: FileUrls;
  sessions: Sessions;
  logger: Logger;
  /** `publicUrl`: where browsers reach this API (the site, in production); file view links point at it. */
  config: { allowedOrigins: string[]; publicUrl: string };
}

export function createApp({ db, storage, fileUrls, sessions, logger, config }: AppDependencies) {
  const accessFor: AccessFor = (req) => createDataRoomAccess({ db, storage, logger }, req.user.id);

  const app = express();

  // In production a request passes two proxies, the shared Caddy and the frontend's nginx, and each appends to
  // X-Forwarded-For. Trusting exactly those two hops makes req.ip the client, so rate limiting counts each client.
  app.set('trust proxy', 2);
  app.use(helmet());
  // Credentials: in development the app and the API are on different ports, and the session cookie must go along.
  app.use(cors({ origin: config.allowedOrigins, credentials: true }));
  app.use(morgan('combined', { stream: { write: (line) => logger.info(line.trimEnd()) } }));
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 100,
      message: 'Too many requests from this IP, please try again later.',
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ success: true, data: { status: 'OK' } });
  });

  app.get(FILE_CONTENT_ROUTE, fileContentRoute({ storage, fileUrls, logger }));

  // /api/auth/me is the app's own. Every other /api/auth path is the auth provider's (Google sign-in and callback,
  // session, sign-out), which reads the body itself, so it comes before express.json().
  app.get(
    '/api/auth/me',
    authenticate({ sessions }),
    route(async (req) => req.user),
  );
  app.all('/api/auth/*', (req, res, next) => {
    sessions.handler(req, res).catch(next);
  });

  app.use(express.json());
  app.use('/api', authenticate({ sessions }));
  app.use('/api/data-rooms', dataRoomRoutes(accessFor));
  app.use('/api/folders', folderRoutes(accessFor));
  app.use('/api/files', fileRoutes(accessFor, config.publicUrl));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
