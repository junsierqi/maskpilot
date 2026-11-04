export function displayContextSnapshot() {
  if (typeof window === "undefined" || typeof screen === "undefined") {
    return { available: false, reason: "This context does not expose Window screen metrics." };
  }
  return {
    available: true,
    screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight,
      colorDepth: screen.colorDepth, pixelDepth: screen.pixelDepth },
    deviceScaleFactor: devicePixelRatio,
    orientation: { type: screen.orientation?.type, angle: screen.orientation?.angle },
    viewport: { width: innerWidth, height: innerHeight, outerWidth, outerHeight },
    media: {
      width: matchMedia(`(device-width: ${screen.width}px)`).matches,
      height: matchMedia(`(device-height: ${screen.height}px)`).matches,
      aspectRatio: matchMedia(`(device-aspect-ratio: ${screen.width}/${screen.height})`).matches,
      resolution: matchMedia(`(resolution: ${devicePixelRatio}dppx)`).matches
    }
  };
}

export function displaySnapshotIssues(observed, expected, requireViewport = true) {
  if (!observed?.available) return [observed?.reason ?? "Screen observation is unavailable."];
  const issues = [];
  if (observed.screen?.width !== expected.width || observed.screen?.height !== expected.height) issues.push("Logical screen dimensions differ from the Profile.");
  if (observed.deviceScaleFactor !== expected.deviceScaleFactor) issues.push("Native device scale differs from the Profile.");
  if (expected.width !== expected.height && !observed.orientation?.type?.startsWith(expected.width > expected.height ? "landscape" : "portrait")) issues.push("Screen orientation differs from its logical dimensions.");
  for (const axis of ["Width", "Height"]) {
    const value = observed.screen?.[`avail${axis}`];
    if (!(value > 0 && value <= expected[axis.toLowerCase()])) issues.push(`Available screen ${axis.toLowerCase()} exceeds logical bounds.`);
  }
  if (observed.screen?.colorDepth !== observed.screen?.pixelDepth || !(observed.screen?.colorDepth > 0)) issues.push("Native screen color depth is inconsistent.");
  if (!["width", "height", "aspectRatio", "resolution"].every(key => observed.media?.[key] === true)) issues.push("Screen and CSS device media queries disagree.");
  if (requireViewport && !["width", "height", "outerWidth", "outerHeight"].every(key => Number.isFinite(observed.viewport?.[key]) && observed.viewport[key] > 0)) issues.push("Native viewport or window bounds are unavailable.");
  return issues;
}
