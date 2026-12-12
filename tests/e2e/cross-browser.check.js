import { test, expect } from "@playwright/test";
test("home, profile, gallery and player controls render", async ({ page }) => {
  await page.route("**/*", route => ["media","font"].includes(route.request().resourceType()) ? route.abort() : route.request().resourceType() === "image" ? route.fulfill({ contentType:"image/svg+xml", body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }) : route.continue());
  await page.goto("/");
  await page.getByRole("textbox").fill("https://x.com/HoldingNuts_3D");
  await page.getByRole("button", { name: "Open link" }).click();
  await expect(page.locator(".profileHandle")).toHaveText("@HoldingNuts_3D");
  await page.getByRole("button", { name: "Open image 1", exact: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const player = page.getByRole("region", { name: "Video player" }).first();
  await expect(player.getByRole("combobox", { name: "Playback speed" })).toBeVisible();
  await player.getByRole("combobox", { name: "Playback speed" }).selectOption("4");
  await expect(player.getByRole("combobox", { name: "Playback speed" })).toHaveValue("4");
});
