

import { PrismaClient } from '@prisma/client';
import { config } from './env';

declare global {
  var __prisma: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log: config.isDevelopment
      ? ['query', 'info', 'warn', 'error']
      : ['warn', 'error'],
  });
}

export const db: PrismaClient = global.__prisma ?? createPrismaClient();

if (config.isDevelopment) {
  global.__prisma = db;
}

process.on('beforeExit', async () => {
  await db.$disconnect();
});
