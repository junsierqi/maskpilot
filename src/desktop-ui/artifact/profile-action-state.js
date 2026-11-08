(function () {
  /** Presentation state only. Eligibility and execution remain owned by Profile Core. */
  function createProfileActionState() {
    let current;
    let sequence = 0;

    function matches(token) {
      return current?.token === token;
    }

    return {
      begin(actionId, targets) {
        if (current?.pending || !targets.length) return undefined;
        const token = Object.freeze({ sequence: ++sequence });
        const ids = new Set();
        const items = targets.map(target => {
          if (!target.id || ids.has(target.id)) throw new Error("Profile action targets must have distinct IDs.");
          ids.add(target.id);
          return { id: target.id, name: target.name, status: target.eligible ? "queued" : "skipped" };
        });
        current = { token, actionId, pending: true, items };
        return token;
      },
      start(token, id) {
        if (!matches(token) || !current.pending) return false;
        const item = current.items.find(item => item.id === id);
        if (item?.status !== "queued") return false;
        item.status = "running";
        return true;
      },
      settle(token, id, status) {
        if (!matches(token) || !current.pending) return false;
        if (!["succeeded", "failed", "uncertain"].includes(status)) throw new Error("Profile action result is invalid.");
        const item = current.items.find(item => item.id === id);
        if (item?.status !== "running") return false;
        item.status = status;
        return true;
      },
      finish(token) {
        if (!matches(token) || !current.pending) return false;
        if (current.items.some(item => ["queued", "running"].includes(item.status))) throw new Error("Profile action still has unsettled targets.");
        current.pending = false;
        return true;
      },
      isPending(id) {
        return Boolean(current?.pending && (id === undefined || current.items.some(item => item.id === id)));
      },
      view() {
        if (!current) return undefined;
        return { sequence: current.token.sequence, actionId: current.actionId, pending: current.pending, items: current.items.map(item => ({ ...item })) };
      }
    };
  }

  window.MaskPilotProfileActionState = { createProfileActionState };
})();
