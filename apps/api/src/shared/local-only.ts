import { ForbiddenException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { apiConfig } from './config.js';

/**
 * Sem login, o que protege os relatórios é só esta máquina chegar até aqui. Um site qualquer aberto
 * no mesmo navegador também chega, então o pedido precisa vir do endereço do próprio sistema.
 */
export function localOnly(request: Request, _response: Response, next: NextFunction): void {
  const { origin, host } = new URL(apiConfig().PUBLIC_URL);
  if (request.headers.host !== host) throw new ForbiddenException(`Abra o Booster Reports por ${origin}`);
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.origin !== origin) {
    throw new ForbiddenException('Pedido de outra origem.');
  }
  next();
}
