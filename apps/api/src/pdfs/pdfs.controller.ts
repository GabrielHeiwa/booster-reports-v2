import type { ReportInput } from '@booster/core';
import { reportInputSchema } from '@booster/core/schema';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentVisitor, type Visitor } from '../auth/visitor.js';
import { ZodPipe } from '../shared/zod.pipe.js';
import { PdfsService, type PdfView } from './pdfs.service.js';

const MAX_WAIT = 25;

@Controller('pdfs')
export class PdfsController {
  constructor(private readonly pdfs: PdfsService) {}

  @Post()
  create(
    @CurrentVisitor() visitor: Visitor,
    @Body(new ZodPipe(reportInputSchema)) input: ReportInput,
  ): Promise<PdfView> {
    return this.pdfs.create(visitor, input);
  }

  @Get(':id')
  find(
    @CurrentVisitor() visitor: Visitor,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('wait') wait: string | undefined,
    @Req() request: Request,
  ): Promise<PdfView> {
    const seconds = Math.min(Math.max(Number(wait) || 0, 0), MAX_WAIT);
    return this.pdfs.find(visitor.owner, id, seconds * 1_000, () => request.socket.destroyed);
  }

  @Get(':id/file')
  async file(
    @CurrentVisitor() visitor: Visitor,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { name, content } = await this.pdfs.file(visitor.owner, id);
    const filename = encodeURIComponent(name || 'relatorio').replace(/['()*]/g, '');
    response.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(content, {
      type: 'application/pdf',
      length: content.byteLength,
      disposition: `attachment; filename*=UTF-8''${filename}.pdf`,
    });
  }
}
