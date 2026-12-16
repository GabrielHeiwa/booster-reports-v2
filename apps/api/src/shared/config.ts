import { z } from 'zod';

const shared = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('booster'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
});

const limit = (value: number) => z.coerce.number().int().min(1).default(value);

const api = shared.extend({
  PORT: z.coerce.number().int().default(3000),
  /** Endereço que a pessoa abre no navegador. */
  PUBLIC_URL: z.url().transform((url) => new URL(url).origin),
  SESSION_SECRET: z.string().min(32, 'use 32 caracteres ou mais'),
  /** Vazio desliga o login. */
  GOOGLE_CLIENT_ID: z.string().default(''),
  VISITOR_HOURLY_LIMIT: limit(5),
  IP_HOURLY_LIMIT: limit(20),
  ACCOUNT_MONTHLY_LIMIT: limit(200),
  DEMO_HOURLY_LIMIT: limit(6),
  VISITOR_RETENTION_HOURS: limit(1),
  ACCOUNT_RETENTION_DAYS: limit(7),
});

const worker = shared.extend({
  FAGUS_PATH: z.string().default('/usr/local/bin/fagus'),
  /** Fontes do sistema para os caracteres que a Barlow não tem. */
  FAGUS_FONT_DIR: z.string().default('/usr/share/fonts/truetype/dejavu'),
  GOTENBERG_URL: z.url(),
});

function reader<T>(schema: z.ZodType<T>): () => T {
  let value: T | undefined;
  return () => {
    if (value) return value;
    const result = schema.safeParse(process.env);
    // Só o nome da variável aparece no erro, nunca o valor.
    if (!result.success) throw new Error(`Configuração inválida:\n${z.prettifyError(result.error)}`);
    return (value = result.data);
  };
}

export const sharedConfig = reader(shared);
export const apiConfig = reader(api);
export const workerConfig = reader(worker);
