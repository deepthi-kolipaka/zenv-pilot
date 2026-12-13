
import { defineConfig } from "drizzle-kit";
import { config } from "dotenv";

config({ path: "../../apps/api/.env" });
config();

const databaseUrl = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL or DATABASE_URL_POOLED before running Drizzle Kit.");

export default defineConfig({
  schema: "./src/schema/*.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
});
