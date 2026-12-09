import { defineConfig } from "@playwright/test";

// Runs against the production build (npm run build first). Browsers come from
// PLAYWRIGHT_BROWSERS_PATH (D:\Tools\ms-playwright); nothing is downloaded.
export default defineConfig({
  testDir: "e2e",
  outputDir: ".artifacts/playwright/app/test-results",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: ".artifacts/playwright/app/results.json" }]],
  use: {
    baseURL: "http://127.0.0.1:5181/",
    viewport: { width: 1600, height: 1000 },
    launchOptions: { args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] },
  },
  webServer: { command: "npm run preview", url: "http://127.0.0.1:5181/", reuseExistingServer: true, timeout: 60_000 },
});
