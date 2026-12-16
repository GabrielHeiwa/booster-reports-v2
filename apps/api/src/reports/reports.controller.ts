import type { ReportInput } from '@booster/core';
import { reportInputSchema } from '@booster/core/schema';
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUserId } from '../auth/visitor.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../shared/prisma.service.js';
import { ZodPipe } from '../shared/zod.pipe.js';

const MAX_REPORTS = 50;
const summary = { id: true, name: true, updatedAt: true } as const;
type Summary = Prisma.ReportGetPayload<{ select: typeof summary }>;

const toRow = ({ doc, data }: ReportInput) => ({
  name: doc.name || 'Relatório sem nome',
  doc: doc as unknown as Prisma.InputJsonObject,
  data: data as unknown as Prisma.InputJsonObject,
});

/** Relatórios salvos. Toda consulta leva o dono junto: o de outra pessoa é como se não existisse. */
@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentUserId() userId: string): Promise<Summary[]> {
    return this.prisma.report.findMany({ where: { userId }, select: summary, orderBy: { updatedAt: 'desc' } });
  }

  @Get(':id')
  async find(@CurrentUserId() userId: string, @Param('id', ParseUUIDPipe) id: string): Promise<ReportInput> {
    const report = await this.prisma.report.findFirst({ where: { id, userId }, select: { doc: true, data: true } });
    if (!report) throw new NotFoundException('Relatório não encontrado.');
    return report as unknown as ReportInput;
  }

  @Post()
  async create(
    @CurrentUserId() userId: string,
    @Body(new ZodPipe(reportInputSchema)) input: ReportInput,
  ): Promise<Summary> {
    if ((await this.prisma.report.count({ where: { userId } })) >= MAX_REPORTS) {
      throw new ConflictException(`Sua conta já tem ${MAX_REPORTS} relatórios. Exclua um para salvar outro.`);
    }
    return this.prisma.report.create({ data: { userId, ...toRow(input) }, select: summary });
  }

  @Put(':id')
  async update(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(reportInputSchema)) input: ReportInput,
  ): Promise<Summary> {
    const { count } = await this.prisma.report.updateMany({ where: { id, userId }, data: toRow(input) });
    if (!count) throw new NotFoundException('Relatório não encontrado.');
    return this.prisma.report.findUniqueOrThrow({ where: { id }, select: summary });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUserId() userId: string, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { count } = await this.prisma.report.deleteMany({ where: { id, userId } });
    if (!count) throw new NotFoundException('Relatório não encontrado.');
  }
}
