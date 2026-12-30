import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const URL = `http://localhost:${PORT}/proxy/3000/`; // the tests go through a proxy path, as in code-server

export default defineConfig({
  testDir: "test/e2e",
  timeout: 20_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: URL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node test/e2e/proxy.js",
    url: URL,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
  },
});
