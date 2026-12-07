import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { PrismaClient } from '@prisma/client';
import { FILE_CONTENT_ROUTE, FileUrls } from './lib/fileUrls';
import { Logger } from './lib/logger';
import { FileStorage, TokenVerifier } from './ports';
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
  tokenVerifier: TokenVerifier;
  logger: Logger;
  config: { allowedOrigins: string[] };
}

export function createApp({
  db,
  storage,
  fileUrls,
  tokenVerifier,
  logger,
  config,
}: AppDependencies) {
  const accessFor: AccessFor = (req) => createDataRoomAccess({ db, storage, logger }, req.user.id);

  const app = express();

  // In production a request passes two proxies, the shared Caddy and the frontend's nginx, and each appends to
  // X-Forwarded-For. Trusting exactly those two hops makes req.ip the client, so rate limiting counts each client.
  app.set('trust proxy', 2);
  app.use(helmet());
  app.use(cors({ origin: config.allowedOrigins }));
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
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ success: true, data: { status: 'OK' } });
  });

  app.get(FILE_CONTENT_ROUTE, fileContentRoute({ storage, fileUrls, logger }));

  app.use('/api', authenticate({ db, tokenVerifier }));
  app.get(
    '/api/auth/me',
    route(async (req) => req.user),
  );
  app.use('/api/data-rooms', dataRoomRoutes(accessFor));
  app.use('/api/folders', folderRoutes(accessFor));
  app.use('/api/files', fileRoutes(accessFor));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
