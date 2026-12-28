import { defineConfig } from '@playwright/test';

export default defineConfig({
  webServer: {
    command: 'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3195',
    url: 'http://127.0.0.1:3195',
  },
  use: {
    trace: 'retain-on-failure',
    baseURL: 'http://127.0.0.1:3195',
    channel: process.platform === 'win32' ? 'msedge' : 'chromium',
  },
});
