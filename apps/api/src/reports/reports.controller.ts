import type { ReportInput } from '@booster/core';
import { reportInputSchema } from '@booster/core/schema';
import {
  Body,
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
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../shared/prisma.service.js';
import { ZodPipe } from '../shared/zod.pipe.js';

const summary = { id: true, name: true, updatedAt: true } as const;
type Summary = Prisma.ReportGetPayload<{ select: typeof summary }>;

const toRow = ({ doc, data }: ReportInput) => ({
  name: doc.name || 'Relatório sem nome',
  doc: doc as unknown as Prisma.InputJsonObject,
  data: data as unknown as Prisma.InputJsonObject,
});

@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(): Promise<Summary[]> {
    return this.prisma.report.findMany({ select: summary, orderBy: { updatedAt: 'desc' } });
  }

  @Get(':id')
  async find(@Param('id', ParseUUIDPipe) id: string): Promise<ReportInput> {
    const report = await this.prisma.report.findUnique({ where: { id }, select: { doc: true, data: true } });
    if (!report) throw new NotFoundException('Relatório não encontrado.');
    return report as unknown as ReportInput;
  }

  @Post()
  create(@Body(new ZodPipe(reportInputSchema)) input: ReportInput): Promise<Summary> {
    return this.prisma.report.create({ data: toRow(input), select: summary });
  }

  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(reportInputSchema)) input: ReportInput,
  ): Promise<Summary> {
    const [report] = await this.prisma.report.updateManyAndReturn({
      where: { id },
      data: toRow(input),
      select: summary,
    });
    if (!report) throw new NotFoundException('Relatório não encontrado.');
    return report;
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { count } = await this.prisma.report.deleteMany({ where: { id } });
    if (!count) throw new NotFoundException('Relatório não encontrado.');
  }
}
