import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

const databaseUrl =
  process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("Database connection URL is missing.");
}

const sql = neon(databaseUrl);

export const db = drizzle({ client: sql });
export { sql };
