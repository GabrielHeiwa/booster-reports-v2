import { createHmac, randomBytes } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { CookieOptions, Request } from 'express';
import { apiConfig } from '../shared/config.js';

/** Quem está do outro lado: uma conta, ou só um navegador. */
export interface Visitor {
  userId: string | null;
  visitorId: string;
  /** Dono dos PDFs que esta pessoa gera. */
  owner: string;
  /** Resumo do endereço IP. O endereço em si não é guardado. */
  ipKey: string;
}

export interface VisitorRequest extends Request {
  visitor?: Visitor;
}

export const SESSION_COOKIE = 'booster_session';
export const VISITOR_COOKIE = 'booster_visitor';

export const cookieOptions = (maxAge: number): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: apiConfig().PUBLIC_URL.startsWith('https:'),
  path: '/',
  maxAge,
});

export const newVisitorId = (): string => randomBytes(18).toString('base64url');
export const isVisitorId = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{24}$/.test(value);

/** Em IPv6 cada casa recebe um bloco inteiro, então o que conta é o começo do endereço. */
export function ipNetwork(ip: string): string {
  const address = ip.replace(/^::ffff:/, '');
  if (!isIPv6(address)) return address;
  const [head = '', tail] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<string>(Math.max(zeros, 0)).fill('0'), ...right].slice(0, 4).join(':');
}

export const ipKey = (ip: string, secret: string): string =>
  createHmac('sha256', secret).update(ipNetwork(ip)).digest('base64url').slice(0, 22);

export const CurrentVisitor = createParamDecorator((_: unknown, context: ExecutionContext): Visitor => {
  return context.switchToHttp().getRequest<VisitorRequest>().visitor!;
});

export const CurrentUserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const userId = context.switchToHttp().getRequest<VisitorRequest>().visitor?.userId;
  if (!userId) throw new UnauthorizedException('Entre com a sua conta para salvar relatórios.');
  return userId;
});
