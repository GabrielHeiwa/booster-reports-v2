import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma.service.js';
import { RedisService } from '../shared/redis.service.js';

/** O que foi descontado, para devolver se a geração falhar. */
export type Charge = { type: 'window'; keys: string[] } | { type: 'month'; userId: string; month: string };

export interface WindowLimit {
  key: string;
  max: number;
}

export interface LimitStatus {
  used: number;
  max: number;
  period: 'hour' | 'month';
}

const HOUR = 60 * 60;

export class LimitReached extends HttpException {
  constructor(message: string) {
    super({ message, code: 'limit' }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

// Confere todos antes de somar em qualquer um, sem espaço para dois pedidos passarem juntos.
const TAKE = `
for i, key in ipairs(KEYS) do
  if tonumber(redis.call('GET', key) or '0') >= tonumber(ARGV[i + 1]) then
    return {i, redis.call('TTL', key)}
  end
end
for _, key in ipairs(KEYS) do
  if redis.call('INCR', key) == 1 then redis.call('EXPIRE', key, ARGV[1]) end
end
return {0, 0}`;

const GIVE_BACK = `
for _, key in ipairs(KEYS) do
  if tonumber(redis.call('GET', key) or '0') > 0 then redis.call('DECR', key) end
end`;

export const currentMonth = (date = new Date()): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(date);

export const visitorKey = (visitor: string): string => `limit:visitor:${visitor}`;

@Injectable()
export class LimitsService {
  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  /** Desconta um de cada limite por hora, ou de nenhum se algum já acabou. */
  async takeHour(limits: WindowLimit[], message: (minutes: number) => string): Promise<Charge> {
    const keys = limits.map(({ key }) => key);
    const [blocked, ttl] = (await this.redis.eval(
      TAKE,
      keys.length,
      ...keys,
      HOUR,
      ...limits.map(({ max }) => max),
    )) as [number, number];
    if (blocked) throw new LimitReached(message(Math.max(1, Math.ceil(ttl / 60))));
    return { type: 'window', keys };
  }

  async takeMonth(userId: string, max: number): Promise<Charge> {
    const month = currentMonth();
    // Uma instrução só: dois pedidos ao mesmo tempo não passam do limite.
    const taken = await this.prisma.$executeRaw`
      INSERT INTO "Usage" ("userId", "month", "count") VALUES (${userId}, ${month}, 1)
      ON CONFLICT ("userId", "month") DO UPDATE SET "count" = "Usage"."count" + 1
      WHERE "Usage"."count" < ${max}`;
    if (!taken) throw new LimitReached(`Sua conta já gerou os ${max} PDFs deste mês. O limite renova no dia 1º.`);
    return { type: 'month', userId, month };
  }

  async giveBack(charge: Charge): Promise<void> {
    if (charge.type === 'window') {
      await this.redis.eval(GIVE_BACK, charge.keys.length, ...charge.keys);
    } else {
      const { userId, month } = charge;
      await this.prisma.usage.updateMany({
        where: { userId, month, count: { gt: 0 } },
        data: { count: { decrement: 1 } },
      });
    }
  }

  async hourStatus(key: string, max: number): Promise<LimitStatus> {
    return { used: Math.min(Number((await this.redis.get(key)) ?? 0), max), max, period: 'hour' };
  }

  async monthStatus(userId: string, max: number): Promise<LimitStatus> {
    const usage = await this.prisma.usage.findUnique({
      where: { userId_month: { userId, month: currentMonth() } },
    });
    return { used: Math.min(usage?.count ?? 0, max), max, period: 'month' };
  }
}
