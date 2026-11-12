import assert from "node:assert/strict";

/** Explicit test-only input; the ordinary physical/speech baselines remain native. */
export function androidPhysicalFixture() {
  const choice = process.env.MASKPILOT_TEST_ANDROID_PHYSICAL;
  if (choice === undefined) return undefined;
  assert.equal(choice, "1", "Android physical qualification must be selected explicitly");
  return { mobile: { mode: "android", model: "Android physical fixture", orientation: "portrait", maxTouchPoints: 5 },
    display: { width: 390, height: 844, deviceScaleFactor: 2.625 }, hardware: { platform: "Linux armv8l" },
    browser: { majorVersion: 149, userAgent: "Mozilla/5.0 (Linux; Android 14; K) Chrome/149.0.0.0 Mobile Safari/537.36", clientHintsPlatform: "Android", clientHintsMobile: true } };
}

export async function observeAndroidPhysicalContext(page, schema) {
  if (!schema) return undefined;
  const product = (await page.send("Browser.getVersion")).product;
  assert.ok(["122", "149"].includes(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR), "Select the independently expected owned kernel");
  assert.equal(/\/(\d+)\./u.exec(product)?.[1], process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
  const state = await page.send("Browser.getMaskPilotMobileState"); assert.deepEqual(state, { valid: true, configured: true });
  const actual = await page.evaluate("(async()=>({model:(await navigator.userAgentData.getHighEntropyValues(['model'])).model,mobile:navigator.userAgentData.mobile,platform:navigator.userAgentData.platform,touch:navigator.maxTouchPoints,screen:[screen.width,screen.height],dpr:devicePixelRatio,orientation:[screen.orientation.type,screen.orientation.angle]}))()");
  assert.deepEqual(actual, { model: schema.mobile.model, mobile: true, platform: "Android", touch: 5, screen: [390, 844], dpr: 2.625, orientation: ["portrait-primary", 0] });
  return { product, state, actual, physicalPhoneProven: false };
}
