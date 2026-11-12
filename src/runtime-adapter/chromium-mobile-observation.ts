/** Read-only native values, evaluated only in the owned isolated reader world. */
export const CHROMIUM_MOBILE_OBSERVATION_EXPRESSION = `({
  maxTouchPoints: navigator.maxTouchPoints,
  coarse: matchMedia('(pointer: coarse)').matches,
  fine: matchMedia('(pointer: fine)').matches,
  anyCoarse: matchMedia('(any-pointer: coarse)').matches,
  anyFine: matchMedia('(any-pointer: fine)').matches,
  hover: matchMedia('(hover: hover)').matches,
  anyHover: matchMedia('(any-hover: hover)').matches,
  deviceScaleFactor: devicePixelRatio,
  screen: { width: screen.width, height: screen.height },
  orientation: { type: screen.orientation.type, angle: screen.orientation.angle },
  deviceWidth: matchMedia('(device-width: ' + screen.width + 'px)').matches,
  deviceHeight: matchMedia('(device-height: ' + screen.height + 'px)').matches,
  layout: { width: innerWidth, height: innerHeight },
  visual: { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale }
})`;
