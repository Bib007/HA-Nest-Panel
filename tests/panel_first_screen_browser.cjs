const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    args: ["--no-sandbox"],
  });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 600 } });
    page.setDefaultTimeout(7500);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("http://127.0.0.1:17843/builder.html");
    const show = page.getByRole("link", { name: "Show on screen", exact: true });
    assert.equal(await show.isVisible(), false);
    await page.getByRole("button", { name: "New panel", exact: true }).click();
    await page.getByRole("button", { name: "+ Add a card on the panel", exact: true }).click();
    await page.getByLabel("Card type", { exact: true }).selectOption("graph");
    await page.locator("#find").fill("Testtemperatur");
    await page.getByRole("button", { name: "Add Testtemperatur", exact: true }).click();
    await page.locator("#save").click();
    await show.waitFor();
    await page.locator("#show-design").click();
    await page.locator("#name").fill("First screen");
    assert.equal(await show.isVisible(), false);
    await page.locator("#save").click();
    await show.click();
    await page.getByRole("heading", { name: "Show on screen", exact: true }).waitFor();
    assert.equal(await page.locator("#settings-intro").innerText(), "First screen");
    assert.equal(await page.locator("#cast-panel-choice").isVisible(), false);
    const openBrowser = page.getByRole("button", { name: "Open in browser", exact: true });
    assert.equal(await openBrowser.isDisabled(), true);
    await page.locator("#lan-address").fill("192.168.1.10:17844");
    await page.locator("#save-cast").click();
    await page.getByText("Cast settings saved.", { exact: true }).waitFor({ state: "attached" });
    assert.equal(await page.locator("#cast-setup").evaluate(el => el.open), false);
    await openBrowser.click();
    assert.equal(await page.locator("#cast-device").isVisible(), false);
    await page.locator("#make-link").click();
    const screenLink = page.locator("#open-link");
    await screenLink.waitFor();
    const screen = await browser.newPage({ viewport: { width: 1024, height: 600 } });
    const url = new URL(await screenLink.getAttribute("href"));
    url.hostname = "127.0.0.1";
    await screen.goto(url.href);
    await screen.getByText("21.2 °C").waitFor();
    await page.getByText("A screen confirmed that it displayed the panel.").waitFor();

    const discover = page.waitForRequest(r => r.url().endsWith("/api/lan/devices"));
    await page.getByRole("button", { name: "Cast to Nest Hub", exact: true }).click();
    await discover;
    await page.locator('#cast-device option[value="media_player.test_hub"]').waitFor({state:"attached"});
    assert.equal(await page.locator("#browser-controls").isVisible(), false);
    assert.equal(await page.locator("#cast-advanced").evaluate(el => el.open), false);
    await page.locator("#cast-device").selectOption("media_player.test_hub");
    const send = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/api/lan/cast"));
    await page.locator("#send-cast").click();
    const request = (await send).postDataJSON();
    assert.equal(request.device, "media_player.test_hub");
    assert.equal(request.controls, false);
    await page.getByRole("link", { name: "Panel Builder", exact: true }).click();
    await page.locator("#profiles").waitFor();
    assert.equal(await page.locator("#profiles option:checked").innerText(), "First screen");
    assert.deepEqual(errors, []);
    console.log("PASS saved panel → browser or Cast without opening Settings");
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
