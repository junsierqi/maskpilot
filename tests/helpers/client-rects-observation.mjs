import assert from "node:assert/strict";

export function assertClientRectsHitTest(row) {
  const evidence = row.hitTestEvidence;
  const message = JSON.stringify({ tag: row.tag, context: row.context, phase: row.phase, hitTestEvidence: evidence });
  const inside = evidence.point[0] >= 0 && evidence.point[1] >= 0 &&
    evidence.point[0] < evidence.viewport[0] && evidence.point[1] < evidence.viewport[1];
  if (!inside && row.phase === "early") {
    assert.equal(evidence.hit, null, message);
    assert.equal(evidence.matched, false, message);
    return;
  }
  assert.ok(inside, message);
  assert.equal(evidence.matched, true, message);
  assert.deepEqual(evidence.hit, { tag: "DIV", id: "probe" }, message);
}

/** Policy values are exact; native window hit-test context is asserted separately. */
export function clientRectsPolicyValues({ hitTestEvidence, ...values }) {
  return values;
}

export function clientRectsSnapshot() {
  const rectangle = value => ({ x: value.x, y: value.y, width: value.width, height: value.height,
    top: value.top, right: value.right, bottom: value.bottom, left: value.left });
  const element = document.querySelector("#probe");
  const ranges = {};
  for (const id of ["probe", "fragment", "transformed", "hidden"]) {
    const range = document.createRange(); range.selectNodeContents(document.getElementById(id)); ranges[id] = range;
  }
  const collapsed = document.createRange(); collapsed.setStart(element.firstChild, 2); collapsed.collapse(true);
  const collect = () => {
    const values = {};
    for (const [id, range] of Object.entries(ranges)) {
      const node = document.getElementById(id);
      values[id] = { element: rectangle(node.getBoundingClientRect()), elementList: [...node.getClientRects()].map(rectangle),
        range: rectangle(range.getBoundingClientRect()), rangeList: [...range.getClientRects()].map(rectangle) };
    }
    values.collapsed = { range: rectangle(collapsed.getBoundingClientRect()), rangeList: [...collapsed.getClientRects()].map(rectangle) };
    values.svg = rectangle(document.querySelector("svg rect").getBoundingClientRect());
    return values;
  };
  const beforeScroll = [scrollX, scrollY]; scrollTo(0, 0);
  const first = collect(), repeat = collect();
  const rect = element.getBoundingClientRect(), list = element.getClientRects();
  const original = rectangle(rect); rect.x = 123456; list[0].width = 123456;
  const encoded = rect.toJSON();
  const errorName = call => { try { call(); return "none"; } catch (error) { return error.name; } };
  const contracts = {
    elementMethod: /\[native code\]/u.test(Element.prototype.getBoundingClientRect.toString()),
    elementListMethod: /\[native code\]/u.test(Element.prototype.getClientRects.toString()),
    rangeMethod: /\[native code\]/u.test(Range.prototype.getClientRects.toString()),
    rangeBoundsMethod: /\[native code\]/u.test(Range.prototype.getBoundingClientRect.toString()),
    rectBrand: rect instanceof DOMRect && rect instanceof DOMRectReadOnly,
    listBrand: list instanceof DOMRectList && list.item(0) === list[0] && list.item(list.length) === null,
    fresh: element.getBoundingClientRect() !== rect && element.getClientRects() !== list,
    mutationIsolated: JSON.stringify(rectangle(element.getBoundingClientRect())) === JSON.stringify(original)
      && element.getClientRects()[0].width !== 123456,
    elementReceiver: errorName(() => Element.prototype.getBoundingClientRect.call({})) === "TypeError",
    elementListReceiver: errorName(() => Element.prototype.getClientRects.call({})) === "TypeError",
    rangeReceiver: errorName(() => Range.prototype.getClientRects.call({})) === "TypeError",
    rangeBoundsReceiver: errorName(() => Range.prototype.getBoundingClientRect.call({})) === "TypeError",
    jsonCoherent: Object.entries(rectangle(rect)).every(([key, value]) => encoded[key] === value)
  };
  const internal = { offsetWidth: element.offsetWidth, offsetHeight: element.offsetHeight, clientWidth: element.clientWidth,
    clientHeight: element.clientHeight, computedWidth: getComputedStyle(element).width, deviceScaleFactor: devicePixelRatio,
    svg: rectangle(document.querySelector("svg rect").getBBox()),
    constructed: rectangle(new DOMRect(1, 2, 3, 4)), fromRect: rectangle(DOMRect.fromRect({ x: 1, y: 2, width: 3, height: 4 })) };
  scrollTo(13, 29); const scrolled = collect();
  internal.scrolled = [scrollX, scrollY];
  const hitPoint = [element.offsetLeft + element.offsetWidth / 2 - scrollX,
    element.offsetTop + element.offsetHeight / 2 - scrollY];
  const hitElement = document.elementFromPoint(...hitPoint);
  const hitTestEvidence = { point: hitPoint, scroll: [scrollX, scrollY], viewport: [innerWidth, innerHeight],
    matched: hitElement === element,
    hit: hitElement ? { tag: hitElement.tagName, id: hitElement.id } : null, readyState: document.readyState,
    probe: { offsetLeft: element.offsetLeft, offsetTop: element.offsetTop, offsetWidth: element.offsetWidth, offsetHeight: element.offsetHeight } };
  const beforeZoom = element.style.zoom; element.style.zoom = "1.25";
  const zoomed = collect(); element.style.zoom = beforeZoom;
  scrollTo(...beforeScroll);
  return { first, repeat, scrolled, zoomed, internal, contracts, hitTestEvidence };
}

export function clientRectsPage(snapshot, { tag, context, frames = "" }) {
  return `<!doctype html><title>Native rectangle policy</title><style>
    body { min-width:2000px; min-height:2000px; }
    #probe { position:absolute; left:37.25px; top:53.125px; width:181.375px; height:49.625px; font:16px Arial; }
    #wrap { position:absolute; left:37.25px; top:160px; width:91px; font:16px Arial; }
    #transformed { position:absolute; left:300px; top:100px; width:113.25px; transform:rotate(13deg) scale(1.125); }
    #hidden { display:none; } svg { position:absolute; left:500px; top:100px; }
    #popup { position:absolute; left:40px; top:350px; }
    </style><div id="probe">Native layout sample with wrapped text</div><div id="wrap"><span id="fragment">Multiple native inline fragments wrap here</span></div>
    <div id="transformed">Transformed native text</div><div id="hidden">Hidden</div><svg width="100" height="100"><rect x="2.5" y="3.25" width="40.5" height="29.75"/></svg>
    <button id="popup">Open window</button>
    <script>document.getElementById('popup').addEventListener('click',()=>window.open('/popup?tag='+encodeURIComponent(${JSON.stringify(tag)}),'rectangle-popup','width=600,height=500'));
    const snapshot=${snapshot.toString()}; const report=phase=>fetch('/observe',{method:'POST',body:JSON.stringify({tag:${JSON.stringify(tag)},context:${JSON.stringify(context)},phase,...snapshot()})});
    report('early'); addEventListener('load',()=>setTimeout(async()=>{
      const deadline=Date.now()+2000;
      while((innerWidth===0||innerHeight===0)&&Date.now()<deadline)await new Promise(done=>setTimeout(done,20));
      report('settled');
    },100));</script>${frames}`;
}
