import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// `npm test` runs tests/**/*.test.ts offline with no keys.
// `npm run test:live` runs tests/**/*.live.test.ts with .env.local loaded.
export default defineConfig(({ mode }) => {
  const live = mode === "live";
  return {
    resolve: {
      alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
    },
    test: {
      environment: "node",
      include: live ? ["tests/**/*.live.test.ts"] : ["tests/**/*.test.ts"],
      exclude: live ? [] : ["tests/**/*.live.test.ts"],
      setupFiles: live ? [] : ["./tests/setup.ts"],
      env: live ? loadEnv("", process.cwd(), "") : {},
      passWithNoTests: live,
      testTimeout: live ? 120_000 : 5_000,
      unstubGlobals: true,
      unstubEnvs: true,
    },
  };
});
