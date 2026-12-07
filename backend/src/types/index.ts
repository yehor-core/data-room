import { Request } from 'express';
import { SessionUser } from '../ports';

export interface AuthenticatedRequest extends Request {
  user: SessionUser;
}
