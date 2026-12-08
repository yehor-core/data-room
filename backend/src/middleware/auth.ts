import { RequestHandler } from 'express';
import { AppError } from '../errors';
import { Sessions } from '../ports';
import { AuthenticatedRequest } from '../types';

/** Reads the session from the request's cookies and puts its user on the request. */
export const authenticate =
  ({ sessions }: { sessions: Sessions }): RequestHandler =>
  (req, _res, next) => {
    sessions
      .userOf(req.headers)
      .then((user) => {
        if (!user) throw new AppError('UNAUTHENTICATED', 'Sign in to continue');
        (req as AuthenticatedRequest).user = user;
        next();
      })
      .catch(next);
  };
