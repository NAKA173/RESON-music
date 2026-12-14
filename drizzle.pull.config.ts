import { defineConfig } from "drizzle-kit";

const url = process.env.RESON_DRIZZLE_DATABASE_URL;
if (!url) {
  throw new Error("検証用DBの接続URLを RESON_DRIZZLE_DATABASE_URL に設定してください。");
}

export default defineConfig({
  dialect: "postgresql",
  dbCredentials: { url },
  schemaFilter: ["public"],
  out: "./.reson/drizzle",
});
