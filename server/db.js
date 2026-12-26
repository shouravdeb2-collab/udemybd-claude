import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
}

export const sql = postgres(process.env.DATABASE_URL, {
  ssl: process.env.DATABASE_SSL === "false" ? false : "require",
});
