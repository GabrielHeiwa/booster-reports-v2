import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Confere o corpo do pedido e deixa passar só o que está no formato esperado. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const { path, message } = result.error.issues[0]!;
    throw new BadRequestException(`O relatório tem um dado inválido em "${path.join('.') || 'raiz'}": ${message}`);
  }
}
