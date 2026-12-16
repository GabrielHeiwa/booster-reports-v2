import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FONT_FILES } from '@booster/core';
import { EngineError, type EngineResult, type PdfEngine } from './engine.js';

const MIB = 1024 * 1024;
const MEMORY_BUDGET = 512 * MIB;
/** Acima disto o processo é trocado por um novo depois de entregar o PDF. */
const MAX_RSS = 400 * MIB;
/** Tempo a mais que o Fagus tem para cumprir o próprio limite antes de ser encerrado à força. */
const KILL_GRACE = 2_000;
const MAX_FRAME = 1024 * MIB;

interface Frame {
  type: string;
  header: Record<string, unknown>;
  blobs: Buffer[];
}

export interface FagusOptions {
  binary: string;
  fontDir: string;
  /** Pasta com os arquivos da Barlow. */
  reportFonts: string;
}

/** Monta uma mensagem do protocolo: tamanho, tipo, cabeçalho JSON e os dados em seguida. */
function encodeFrame(type: string, header: object, blobs: Uint8Array[]): Uint8Array[] {
  const json = Buffer.from(JSON.stringify({ ...header, blobs: blobs.map((blob) => blob.byteLength) }));
  const start = Buffer.alloc(9);
  const size = blobs.reduce((sum, blob) => sum + blob.byteLength, 5 + json.byteLength);
  start.writeUInt32LE(size, 0);
  start.write(type, 4, 'latin1');
  start.writeUInt32LE(json.byteLength, 5);
  return [start, json, ...blobs];
}

function decodeFrame(frame: Buffer): Frame {
  const headerEnd = 5 + frame.readUInt32LE(1);
  const header = JSON.parse(frame.toString('utf8', 5, headerEnd)) as Frame['header'];
  let at = headerEnd;
  const blobs = ((header['blobs'] as number[] | undefined) ?? []).map((size) => frame.subarray(at, (at += size)));
  return { type: String.fromCharCode(frame[0]!), header, blobs };
}

/** Um processo `fagus worker`, que fica aberto e faz um documento por vez. */
class FagusProcess {
  private readonly child: ChildProcessWithoutNullStreams;
  private chunks: Buffer[] = [];
  private received = 0;
  private waiting: { resolve: (frame: Frame) => void; reject: (error: Error) => void } | undefined;
  private stderr = '';
  private killReason: EngineError | undefined;
  private nextId = 1;
  ended = false;
  readonly hello: Promise<Frame>;

  constructor({ binary, fontDir }: FagusOptions) {
    // Sem as variáveis de ambiente: quem lê documento de fora não precisa conhecer senha nenhuma.
    this.child = spawn(binary, ['worker', '--font-dir', fontDir], { env: {}, stdio: 'pipe' });
    this.child.stdout.on('data', (chunk: Buffer) => this.read(chunk));
    this.child.stderr.on('data', (chunk: Buffer) => (this.stderr = (this.stderr + chunk).slice(-500)));
    this.child.stdin.on('error', () => {}); // O motivo chega pelo evento `close`.
    this.child.on('error', (error) => this.end(error.message));
    this.child.on('close', (code, signal) => this.end(`encerrou com ${signal ?? code}. ${this.stderr}`));
    this.hello = this.next();
    this.hello.catch(() => {});
  }

  private read(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.received += chunk.byteLength;
    while (this.received >= 4) {
      if (this.chunks[0]!.byteLength < 4) this.chunks = [Buffer.concat(this.chunks)];
      const size = this.chunks[0]!.readUInt32LE(0);
      if (size < 5 || size > MAX_FRAME) return this.kill(new EngineError('crash', 'Resposta ilegível do Fagus'));
      if (this.received < 4 + size) return;
      const all = this.chunks.length > 1 ? Buffer.concat(this.chunks) : this.chunks[0]!;
      const rest = all.subarray(4 + size);
      this.chunks = rest.byteLength ? [rest] : [];
      this.received = rest.byteLength;
      const { waiting } = this;
      this.waiting = undefined;
      try {
        waiting?.resolve(decodeFrame(all.subarray(4, 4 + size)));
      } catch {
        waiting?.reject(new EngineError('crash', 'Resposta ilegível do Fagus'));
        return this.kill();
      }
    }
  }

  private next(): Promise<Frame> {
    return new Promise((resolve, reject) => {
      if (this.ended) reject(new EngineError('crash', 'O Fagus já estava encerrado'));
      else this.waiting = { resolve, reject };
    });
  }

  private end(message: string): void {
    this.ended = true;
    this.waiting?.reject(this.killReason ?? new EngineError('crash', `O Fagus ${message}`));
    this.waiting = undefined;
  }

  private kill(reason?: EngineError): void {
    this.killReason ??= reason;
    this.ended = true;
    this.child.kill('SIGKILL');
  }

  async request(type: string, header: object, blobs: Uint8Array[], killAfter: number): Promise<Frame> {
    const timer = setTimeout(
      () => this.kill(new EngineError('time', 'O Fagus não respondeu no tempo')),
      killAfter,
    );
    try {
      await this.hello;
      const answer = this.next();
      for (const part of encodeFrame(type, { id: this.nextId++, ...header }, blobs)) this.child.stdin.write(part);
      return await answer;
    } finally {
      clearTimeout(timer);
    }
  }

  async close(): Promise<void> {
    if (this.ended) return;
    const closed = new Promise((resolve) => this.child.once('close', resolve));
    this.child.stdin.end();
    const timer = setTimeout(() => this.kill(), 1_000);
    await closed;
    clearTimeout(timer);
  }
}

export class FagusEngine implements PdfEngine {
  readonly name = 'fagus';
  private process: FagusProcess | undefined;
  private fonts: Promise<Buffer[]> | undefined;

  constructor(private readonly options: FagusOptions) {}

  async render(html: string, timeLimit: number): Promise<EngineResult> {
    this.fonts ??= Promise.all(FONT_FILES.map((file) => readFile(join(this.options.reportFonts, file))));
    const fonts = await this.fonts;
    if (!this.process || this.process.ended) this.process = new FagusProcess(this.options);
    const { process } = this;

    // Sem `base` e sem `ask`, o Fagus não lê arquivo nem busca endereço: só usa o que segue aqui.
    const answer = await process.request(
      'R',
      {
        html: 0,
        resources: FONT_FILES.map((url, i) => ({ url, blob: i + 1 })),
        timeLimit,
        memoryBudget: MEMORY_BUDGET,
      },
      [Buffer.from(html), ...fonts],
      timeLimit + KILL_GRACE,
    );
    if (typeof answer.header['rss'] === 'number' && answer.header['rss'] > MAX_RSS) void this.close();

    if (answer.type === 'P' && answer.blobs[0]?.byteLength) {
      return { pdf: answer.blobs[0], pages: Number(answer.header['pages']) };
    }
    const codes = ((answer.header['diagnostics'] as { code?: string }[] | undefined) ?? []).map(({ code }) => code);
    const reason = codes.includes('limit.time') ? 'time' : codes.includes('limit.memory') ? 'memory' : 'document';
    throw new EngineError(reason, `O Fagus recusou o documento: ${String(answer.header['message'])}`);
  }

  /** Diz quanto do isolamento do Fagus está valendo: `on`, `partial` ou `off`. */
  async sandbox(): Promise<string> {
    if (!this.process || this.process.ended) this.process = new FagusProcess(this.options);
    return String((await this.process.hello).header['sandbox']);
  }

  async close(): Promise<void> {
    const { process } = this;
    this.process = undefined;
    await process?.close();
  }
}
