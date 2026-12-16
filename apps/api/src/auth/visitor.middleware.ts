import { ForbiddenException, Injectable, type NestMiddleware } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NextFunction, Response } from 'express';
import { apiConfig } from '../shared/config.js';
import {
  cookieOptions,
  ipKey,
  isVisitorId,
  newVisitorId,
  SESSION_COOKIE,
  VISITOR_COOKIE,
  type VisitorRequest,
} from './visitor.js';

const VISITOR_AGE = 30 * 24 * 3_600_000;

@Injectable()
export class VisitorMiddleware implements NestMiddleware {
  constructor(private readonly jwt: JwtService) {}

  use(request: VisitorRequest, response: Response, next: NextFunction): void {
    const config = apiConfig();
    // Outro site não consegue agir em nome de quem está com a sessão aberta aqui.
    const { origin } = request.headers;
    if (!['GET', 'HEAD'].includes(request.method) && origin !== config.PUBLIC_URL) {
      throw new ForbiddenException('Pedido de outra origem.');
    }

    const cookies = request.cookies as Record<string, unknown>;
    const userId = this.readSession(cookies[SESSION_COOKIE]);
    const known = cookies[VISITOR_COOKIE];
    const visitorId = isVisitorId(known) ? known : newVisitorId();
    if (visitorId !== known) response.cookie(VISITOR_COOKIE, visitorId, cookieOptions(VISITOR_AGE));
    request.visitor = {
      userId,
      visitorId,
      owner: userId ? `u:${userId}` : `v:${visitorId}`,
      ipKey: ipKey(request.ip ?? '', config.SESSION_SECRET),
    };
    next();
  }

  private readSession(token: unknown): string | null {
    if (typeof token !== 'string') return null;
    try {
      return this.jwt.verify<{ sub: string }>(token).sub;
    } catch {
      return null;
    }
  }
}
