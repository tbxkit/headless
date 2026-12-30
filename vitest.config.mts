import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": root("."),
      // The package throws outside a React Server Components bundle.
      "server-only": root("./node_modules/server-only/empty.js"),
    },
  },
  test: {
    environment: "node",
    maxWorkers: 4,
    setupFiles: ["./test/setup.ts"],
    unstubGlobals: true,
    restoreMocks: true,
    // Throwaway values. Without REDIS_URL everything runs in this process.
    env: {
      REDIS_URL: "",
      TEBEX_STORE_TOKEN: "test-token",
      ADMIN_USERNAME: "test.admin",
      ADMIN_PASSWORD: "test-password",
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    },
  },
});
