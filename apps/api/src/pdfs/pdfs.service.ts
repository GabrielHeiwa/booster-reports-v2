import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { ReportInput } from '@booster/core';
import { InjectQueue } from '@nestjs/bullmq';
import { GoneException, Injectable, NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Pdf } from '../generated/prisma/client.js';
import { JOB_OPTIONS, PDF_QUEUE, PRIORITY, type PdfJob } from '../queue/jobs.js';
import { apiConfig } from '../shared/config.js';
import { PrismaService } from '../shared/prisma.service.js';
import { StorageService } from '../shared/storage.service.js';

const compress = promisify(gzip);
const POLL = 150;
const DAY = 24 * 3_600_000;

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
    @InjectQueue(PDF_QUEUE) private readonly queue: Queue<PdfJob>,
  ) {}

  async create(input: ReportInput): Promise<PdfView> {
    const content = JSON.stringify(input);
    const hash = createHash('sha256').update(content).digest('hex');

    // O mesmo relatório com os mesmos dados devolve o PDF que já existe.
    const existing = await this.prisma.pdf.findFirst({
      where: { hash, status: { not: 'failed' }, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return view(existing);

    const id = randomUUID();
    try {
      await this.storage.put(StorageService.input(id), await compress(content), 'application/gzip');
      const pdf = await this.prisma.pdf.create({
        data: {
          id,
          hash,
          name: input.doc.name,
          rows: input.data.rows.length,
          expiresAt: new Date(Date.now() + apiConfig().PDF_RETENTION_DAYS * DAY),
        },
      });
      await this.queue.add('pdf', { kind: 'pdf', id }, { ...JOB_OPTIONS, jobId: id, priority: PRIORITY.screen });
      return view(pdf);
    } catch (error) {
      await Promise.allSettled([
        this.prisma.pdf.deleteMany({ where: { id } }),
        this.storage.remove([StorageService.input(id)]),
      ]);
      throw error;
    }
  }

  /** Espera o PDF ficar pronto por até `wait` ms, para a tela não precisar perguntar toda hora. */
  async find(id: string, wait = 0, stopped: () => boolean = () => false): Promise<PdfView> {
    const until = Date.now() + wait;
    for (;;) {
      const pdf = await this.current(id);
      if (pdf.status !== 'waiting' || Date.now() >= until || stopped()) return view(pdf);
      await new Promise((resolve) => setTimeout(resolve, POLL));
    }
  }

  async file(id: string): Promise<{ name: string; content: Uint8Array }> {
    const pdf = await this.current(id);
    if (pdf.status !== 'done') throw new NotFoundException('Este PDF ainda não está pronto.');
    return { name: pdf.name, content: await this.storage.get(StorageService.pdf(id)) };
  }

  private async current(id: string): Promise<Pdf> {
    const pdf = await this.prisma.pdf.findUnique({ where: { id } });
    if (!pdf) throw new NotFoundException('PDF não encontrado.');
    if (pdf.expiresAt <= new Date()) throw new GoneException('O prazo deste PDF acabou. Gere de novo.');
    return pdf;
  }
}
