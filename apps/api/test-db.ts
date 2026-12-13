import { config } from "dotenv";

config();

const { sql } = await import("../../packages/db/src/index.ts");

try {
  const result = await sql`
    SELECT
      current_database() AS database_name,
      NOW() AS server_time
  `;

  console.log("Neon PostgreSQL connection successful!");
const row = result[0];

if (!row) {
  throw new Error("Database query returned no rows.");
}

console.log("Database:", row.database_name);
console.log("Server time:", row.server_time);
} catch (error) {
  console.error("Database connection failed:", error);
  process.exit(1);
}
