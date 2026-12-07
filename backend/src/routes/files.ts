import { RequestHandler, Router } from 'express';
import { check } from 'express-validator';
import multer from 'multer';
import { MAX_UPLOAD_BYTES } from '../access/uploads';
import { nameRule, optionalId, requiredId, validate } from '../middleware/validate';
import { AccessFor } from './accessFor';
import { route } from './route';

// Busboy rejects a file once it reaches `fileSize` bytes, so one byte more lets a file of exactly the limit through.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES + 1, files: 1 },
});

const nameDefaultsToFileName: RequestHandler = (req, _res, next) => {
  req.body.name ||= req.file?.originalname;
  next();
};

/** `publicUrl` is where browsers reach this API; view links are made absolute against it. */
export function fileRoutes(accessFor: AccessFor, publicUrl: string) {
  const router = Router();

  router.post(
    '/upload',
    upload.single('file'),
    nameDefaultsToFileName,
    validate(
      check('file')
        .custom((_value, { req }) => Boolean(req.file))
        .withMessage('A file is required'),
      requiredId('dataRoomId'),
      optionalId('folderId'),
      nameRule('file'),
    ),
    route((req) => {
      const file = req.file!;
      const { dataRoomId, folderId, name } = req.body;
      return accessFor(req).files.upload({
        dataRoomId,
        folderId,
        name,
        mimeType: file.mimetype,
        content: file.buffer,
      });
    }, 201),
  );

  router.patch(
    '/:id/rename',
    validate(nameRule('file')),
    route((req) => accessFor(req).files.rename(req.params.id, req.body.name)),
  );

  // Storage may sign a URL relative to this API (the local adapter does). It is made absolute against the
  // configured public URL, so it also works where the frontend is served from another origin. Not against the
  // request's Host: nginx forwards it without the port, and a client must not choose where an API link points.
  router.get(
    '/:id/view',
    route(async (req) => {
      const { url } = await accessFor(req).files.viewLink(req.params.id);
      return { url: new URL(url, publicUrl).href };
    }),
  );

  router.delete(
    '/:id',
    route((req) => accessFor(req).files.delete(req.params.id)),
  );

  return router;
}
