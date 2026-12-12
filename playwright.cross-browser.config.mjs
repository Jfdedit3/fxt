import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";
export default defineConfig({ ...base, testMatch: "**/cross-browser.check.js", projects: [{ name: "firefox", use: { browserName: "firefox" } }, { name: "webkit", use: { browserName: "webkit" } }], use: { baseURL: base.use.baseURL, viewport: base.use.viewport } });
