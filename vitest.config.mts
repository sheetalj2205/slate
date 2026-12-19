import { defineConfig } from "vitest/config";
import path from "node:path";
import { config } from "dotenv";

config({ path: ".env.test" });
config({ path: ".env.local" });
// Tests never call a paid model or post to Slack: drop any real keys .env.local brought in.
for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ADAPTION_API_KEY", "GEMINI_API_KEY", "SLATE_SLACK_CHANNEL", "SLACK_WEBHOOK_URL"]) delete process.env[k];

export default defineConfig({
  resolve: { alias: { "@": path.resolve("src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
