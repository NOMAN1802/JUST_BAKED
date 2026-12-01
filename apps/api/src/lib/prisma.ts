import { createPrismaClient, type PrismaClient } from '@jb/db';

let client: PrismaClient | undefined;

/** Connects the shared Prisma client. Called once at startup (and by the test setup). */
export const connectDb = (url: string): PrismaClient => {
  client = createPrismaClient(url);
  return client;
};

export const db = (): PrismaClient => {
  if (!client) throw new Error('Database not connected; call connectDb() first');
  return client;
};

/** A Prisma client or an interactive transaction client. */
export type Db = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;
