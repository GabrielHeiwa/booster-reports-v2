import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Module } from '@nestjs/common';
import { FagusEngine } from './pdf/fagus.engine.js';
import { GotenbergEngine } from './pdf/gotenberg.engine.js';
import { PdfRenderer } from './pdf/pdf-renderer.js';
import { PdfProcessor } from './queue/pdf.processor.js';
import { workerConfig } from './shared/config.js';
import { SharedModule } from './shared/shared.module.js';

const reportFonts = join(dirname(fileURLToPath(import.meta.resolve('@booster/core'))), '../fonts');

@Module({
  imports: [SharedModule],
  providers: [
    PdfProcessor,
    {
      provide: PdfRenderer,
      useFactory: () => {
        const { FAGUS_PATH, FAGUS_FONT_DIR, GOTENBERG_URL } = workerConfig();
        return new PdfRenderer(
          new FagusEngine({ binary: FAGUS_PATH, fontDir: FAGUS_FONT_DIR, reportFonts }),
          new GotenbergEngine({ url: GOTENBERG_URL, reportFonts }),
        );
      },
    },
  ],
})
export class WorkerModule {}
