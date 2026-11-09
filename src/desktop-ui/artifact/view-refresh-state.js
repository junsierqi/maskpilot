(function () {
  /** Presentation coordination only; received data and action eligibility stay outside. */
  function createViewRefreshState() {
    const pointers = new Set();
    let deferredView;
    return {
      beginPointer(id) { if (Number.isInteger(id) && id >= 0) pointers.add(id); },
      endPointer(id) { pointers.delete(id); },
      cancelPointers() { pointers.clear(); },
      isPointerActive() { return pointers.size > 0; },
      defer(viewId) { if (typeof viewId === "string" && viewId) deferredView = viewId; },
      clearDeferred() { deferredView = undefined; },
      take(viewId, blocked = false) {
        if (pointers.size) return false;
        const requested = deferredView; deferredView = undefined;
        return requested !== undefined && requested === viewId && !blocked;
      }
    };
  }
  window.MaskPilotViewRefreshState = { createViewRefreshState };
})();
