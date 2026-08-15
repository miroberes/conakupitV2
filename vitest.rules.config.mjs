import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["firestore-tests/**/*.test.mjs"],
    hookTimeout: 30000,
    testTimeout: 30000,
  },
});
