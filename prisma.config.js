import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.js' },
  // Empty during "npm install" is fine: only migrations need a real URL.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
