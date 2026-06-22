import { defineConfig } from "drizzle-kit";
import { config } from "./src/lib/config.ts";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: config.dbPath },
});
