import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` não precisa de banco; só a migração usa o endereço.
  datasource: { url: process.env['DATABASE_URL'] ?? 'postgresql://localhost/booster' },
});
