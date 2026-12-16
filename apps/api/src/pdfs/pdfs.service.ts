import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { ReportInput } from '@booster/core';
import { InjectQueue } from '@nestjs/bullmq';
import { GoneException, Injectable, NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Visitor } from '../auth/visitor.js';
import type { Pdf } from '../generated/prisma/client.js';
import { JOB_OPTIONS, PDF_QUEUE, PRIORITY, type PdfJob } from '../queue/jobs.js';
import { apiConfig } from '../shared/config.js';
import { PrismaService } from '../shared/prisma.service.js';
import { StorageService } from '../shared/storage.service.js';
import { type Charge, LimitsService, type LimitStatus, visitorKey } from './limits.service.js';

const compress = promisify(gzip);
const POLL = 150;

export interface PdfView {
  id: string;
  status: Pdf['status'];
  pages: number | null;
  engine: string | null;
  renderMs: number | null;
  expiresAt: Date;
}

const view = ({ id, status, pages, engine, renderMs, expiresAt }: Pdf): PdfView => ({
  id,
  status,
  pages,
  engine,
  renderMs,
  expiresAt,
});

@Injectable()
export class PdfsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly limits: LimitsService,
    @InjectQueue(PDF_QUEUE) private readonly queue: Queue<PdfJob>,
  ) {}

  async create(visitor: Visitor, input: ReportInput): Promise<PdfView> {
    const content = JSON.stringify(input);
    const hash = createHash('sha256').update(content).digest('hex');
    const { owner } = visitor;

    // O mesmo relatório com os mesmos dados devolve o PDF que já existe, sem gastar do limite.
    const existing = await this.prisma.pdf.findFirst({
      where: { owner, hash, status: { not: 'failed' }, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return view(existing);

    const charge = await this.charge(visitor);
    const id = randomUUID();
    try {
      await this.storage.put(StorageService.input(id), await compress(content), 'application/gzip');
      const pdf = await this.prisma.pdf.create({
        data: {
          id,
          owner,
          hash,
          name: input.doc.name,
          rows: input.data.rows.length,
          expiresAt: this.expiry(visitor),
          charge: { ...charge },
        },
      });
      await this.queue.add('pdf', { kind: 'pdf', id }, { ...JOB_OPTIONS, jobId: id, priority: PRIORITY.screen });
      return view(pdf);
    } catch (error) {
      await Promise.allSettled([
        this.limits.giveBack(charge),
        this.prisma.pdf.deleteMany({ where: { id } }),
        this.storage.remove([StorageService.input(id)]),
      ]);
      throw error;
    }
  }

  /** Espera o PDF ficar pronto por até `wait` ms, para a tela não precisar perguntar toda hora. */
  async find(owner: string, id: string, wait = 0, stopped: () => boolean = () => false): Promise<PdfView> {
    const until = Date.now() + wait;
    for (;;) {
      const pdf = await this.owned(owner, id);
      if (pdf.status !== 'waiting' || Date.now() >= until || stopped()) return view(pdf);
      await new Promise((resolve) => setTimeout(resolve, POLL));
    }
  }

  async file(owner: string, id: string): Promise<{ name: string; content: Uint8Array }> {
    const pdf = await this.owned(owner, id);
    if (pdf.status !== 'done') throw new NotFoundException('Este PDF ainda não está pronto.');
    return { name: pdf.name, content: await this.storage.get(StorageService.pdf(id)) };
  }

  limitStatus({ userId, visitorId }: Visitor): Promise<LimitStatus> {
    return userId
      ? this.limits.monthStatus(userId, apiConfig().ACCOUNT_MONTHLY_LIMIT)
      : this.limits.hourStatus(visitorKey(visitorId), apiConfig().VISITOR_HOURLY_LIMIT);
  }

  /** PDF de outra pessoa responde igual a PDF que não existe. */
  private async owned(owner: string, id: string): Promise<Pdf> {
    const pdf = await this.prisma.pdf.findFirst({ where: { id, owner } });
    if (!pdf) throw new NotFoundException('PDF não encontrado.');
    if (pdf.expiresAt <= new Date()) throw new GoneException('O prazo deste PDF acabou. Gere de novo.');
    return pdf;
  }

  private charge({ userId, visitorId, ipKey }: Visitor): Promise<Charge> {
    const config = apiConfig();
    if (userId) return this.limits.takeMonth(userId, config.ACCOUNT_MONTHLY_LIMIT);
    return this.limits.takeHour(
      [
        { key: visitorKey(visitorId), max: config.VISITOR_HOURLY_LIMIT },
        { key: `limit:ip:${ipKey}`, max: config.IP_HOURLY_LIMIT },
      ],
      (minutes) =>
        `Sem conta dá para gerar ${config.VISITOR_HOURLY_LIMIT} PDFs por hora. ` +
        `Tente de novo em ${minutes} min ou entre com a sua conta Google.`,
    );
  }

  private expiry({ userId }: Visitor): Date {
    const { ACCOUNT_RETENTION_DAYS, VISITOR_RETENTION_HOURS } = apiConfig();
    return new Date(Date.now() + (userId ? ACCOUNT_RETENTION_DAYS * 24 : VISITOR_RETENTION_HOURS) * 3_600_000);
  }
}
