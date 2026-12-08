import { pipeline } from 'node:stream/promises';
import { RequestHandler } from 'express';
import { AppError } from '../errors';
import { FileUrls } from '../lib/fileUrls';
import { Logger } from '../lib/logger';
import { FileStorage } from '../ports';

/**
 * Serves the file a signed URL from `fileUrls` names, for the browser to show. Mounted before session
 * authentication: the signature is the authorization. Only PDFs are ever stored, so the type is fixed.
 */
export const fileContentRoute =
  ({
    storage,
    fileUrls,
    logger,
  }: {
    storage: FileStorage;
    fileUrls: FileUrls;
    logger: Logger;
  }): RequestHandler =>
  (req, res, next) => {
    const path = fileUrls.verify(req.query);
    if (!path) return next(new AppError('NOT_FOUND', 'This file link is invalid or has expired'));

    storage
      .read(path)
      .then((content) => {
        if (!content) throw new AppError('NOT_FOUND', 'File not found');
        res.set({
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline',
          'Cache-Control': 'private, no-store',
        });
        // Helmet's policy is for API responses; under it a browser may refuse to run its PDF viewer for the file.
        res.removeHeader('Content-Security-Policy');
        // A reader closing the tab mid-download is not an error worth logging.
        pipeline(content, res).catch((error) => {
          if (error?.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
            logger.error(`Failed to stream ${req.method} ${req.path}`, error);
          }
        });
      })
      .catch(next);
  };
