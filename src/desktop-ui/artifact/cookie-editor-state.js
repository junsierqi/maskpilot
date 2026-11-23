(function () {
  /** UI drafts only. Browser Storage remains authoritative for validation and persistence. */
  function createCookieEditorState({ createSnapshotId, defaultSnapshotName }) {
    const sessions = new Map();
    const operations = new Map();
    const projectionReads = new WeakSet();
    let activeKey;
    let operationSequence = 0;

    const copyRows = rows => rows.map(row => ({ ...row, ...(row.partitionKey && typeof row.partitionKey === "object" ? { partitionKey: { ...row.partitionKey } } : {}) }));
    const copySnapshot = snapshot => ({ id: snapshot.id, name: snapshot.name, cookies: copyRows(snapshot.cookies) });
    const keyFor = (profileId, storageId) => JSON.stringify([profileId, storageId]);

    function sessionFor(profileId, storageId) {
      const key = keyFor(profileId, storageId);
      if (!sessions.has(key)) {
        sessions.set(key, {
          key, profileId, storageId,
          snapshots: new Map(), persisted: new Map(), dirty: new Set(), buffers: new Map(),
          revisions: new Map(), acknowledgements: new Map(), pending: new Set(), transfers: new Map(),
          activeSnapshotId: "", selectionRevision: 0, lastWriteSequence: 0
        });
      }
      return sessions.get(key);
    }

    function active() {
      const session = sessions.get(activeKey);
      if (!session) throw new Error("Cookie editor context is not active.");
      return session;
    }

    function transferFor(session, id) {
      if (!session.transfers.has(id)) session.transfers.set(id, { format: "json", origin: "", preview: undefined, previewStale: false });
      return session.transfers.get(id);
    }

    function ensureSelection(session) {
      if (!session.snapshots.has(session.activeSnapshotId)) session.activeSnapshotId = session.snapshots.keys().next().value || "";
      if (!session.activeSnapshotId) {
        const id = createSnapshotId(session.profileId);
        session.snapshots.set(id, { id, name: defaultSnapshotName(), cookies: [] });
        session.activeSnapshotId = id;
      }
      transferFor(session, session.activeSnapshotId);
    }

    function changed(session, id) {
      session.dirty.add(id);
      session.revisions.set(id, (session.revisions.get(id) || 0) + 1);
    }

    function startOperation(kind, rows) {
      const session = active();
      const snapshot = copySnapshot(session.snapshots.get(session.activeSnapshotId));
      if (rows !== undefined) snapshot.cookies = copyRows(rows);
      snapshot.cookies.forEach(row => { if (row.partitionKey && typeof row.partitionKey === "object") Object.freeze(row.partitionKey); Object.freeze(row); });
      Object.freeze(snapshot.cookies);
      Object.freeze(snapshot);
      const cleanContent = !session.buffers.has(snapshot.id) && JSON.stringify(snapshot.cookies) === JSON.stringify(session.persisted.get(snapshot.id)?.cookies);
      const transfer = transferFor(session, snapshot.id);
      const token = Object.freeze({ contextKey: session.key, profileId: session.profileId, storageId: session.storageId, snapshotId: snapshot.id, snapshot, transfer: Object.freeze({ format: transfer.format, origin: transfer.origin, text: session.buffers.get(snapshot.id), dirty: session.buffers.has(snapshot.id) }), revision: session.revisions.get(snapshot.id) || 0, selectionRevision: session.selectionRevision, sequence: ++operationSequence, kind, persisted: session.persisted.has(snapshot.id), cleanContent });
      operations.set(token, session);
      session.pending.add(token);
      session.lastWriteSequence = token.sequence;
      return token;
    }

    function finishOperation(token, kind) {
      const session = operations.get(token);
      if (!session || token.kind !== kind) return undefined;
      operations.delete(token);
      session.pending.delete(token);
      return session;
    }

    return {
      activate(profileId, storageId) {
        const session = sessionFor(profileId, storageId);
        activeKey = session.key;
        ensureSelection(session);
      },
      beginProjectionRead() {
        const ticket = Object.freeze({ sequence: operationSequence });
        projectionReads.add(ticket);
        return ticket;
      },
      receiveProjection(profileId, storageId, snapshots, ticket) {
        if (!projectionReads.has(ticket)) throw new Error("Cookie projection read ticket is missing.");
        const session = sessionFor(profileId, storageId);
        if (ticket.sequence < session.lastWriteSequence) return;
        // A live command's result owns its update; a later explicit read can refresh it.
        if ([...session.pending].some(token => token.kind === "runtime")) return;
        const incoming = new Map(snapshots.map(snapshot => [snapshot.id, copySnapshot(snapshot)]));
        for (const [id, snapshot] of incoming) {
          if (JSON.stringify(snapshot.cookies) !== JSON.stringify(session.persisted.get(id)?.cookies) && !session.buffers.has(id)) {
            const transfer = transferFor(session, id);
            transfer.previewStale = transfer.format !== "json";
          }
        }
        const merged = new Map([...incoming].map(([id, snapshot]) => [id, copySnapshot(snapshot)]));
        for (const [id, snapshot] of session.snapshots) {
          if (session.dirty.has(id) || [...session.pending].some(token => token.snapshotId === id)) merged.set(id, snapshot);
        }
        session.persisted = incoming;
        session.snapshots = merged;
        ensureSelection(session);
      },
      view() {
        const session = active();
        const snapshot = session.snapshots.get(session.activeSnapshotId);
        const pending = [...session.pending].some(token => token.kind === "runtime");
        const writePending = [...session.pending].some(token => token.kind !== "runtime" && token.snapshotId === snapshot.id);
        const canWrite = !pending && !writePending;
        const transfer = session.transfers.get(snapshot.id);
        return {
          contextKey: session.key, profileId: session.profileId, storageId: session.storageId,
          snapshots: [...session.snapshots.values()].map(row => ({ id: row.id, name: row.name, cookieCount: row.cookies.length })), activeSnapshotId: snapshot.id,
          selectionRevision: session.selectionRevision,
          snapshot: { id: snapshot.id, name: snapshot.name, cookieCount: snapshot.cookies.length }, rows: copyRows(snapshot.cookies),
          dirty: session.dirty.has(snapshot.id) || !session.persisted.has(snapshot.id),
          bufferDirty: session.buffers.has(snapshot.id), bufferText: session.buffers.get(snapshot.id) ?? transfer.preview ?? "",
          format: transfer.format, origin: transfer.origin, previewStale: transfer.previewStale,
          pending, writePending,
          actions: { new: canWrite, save: canWrite, rename: canWrite && session.persisted.has(snapshot.id), deleteSnapshot: canWrite, convert: canWrite, add: !pending && !session.buffers.has(snapshot.id), revert: !pending }
        };
      },
      editRows(rows) {
        const session = active();
        const snapshot = session.snapshots.get(session.activeSnapshotId);
        if (JSON.stringify(rows) === JSON.stringify(snapshot.cookies)) return;
        snapshot.cookies = copyRows(rows);
        session.buffers.delete(snapshot.id);
        transferFor(session, snapshot.id).previewStale = true;
        changed(session, snapshot.id);
      },
      editBuffer(text) {
        const session = active();
        session.buffers.set(session.activeSnapshotId, text);
        changed(session, session.activeSnapshotId);
      },
      editOrigin(origin) {
        const session = active(), transfer = transferFor(session, session.activeSnapshotId);
        if (transfer.origin === origin) return;
        transfer.origin = origin;
        session.revisions.set(session.activeSnapshotId, (session.revisions.get(session.activeSnapshotId) || 0) + 1);
      },
      beginConvert() { return startOperation("convert"); },
      completeConvert(token, result) {
        const session = finishOperation(token, "convert");
        if (!session || (session.revisions.get(token.snapshotId) || 0) !== token.revision) return false;
        const transfer = transferFor(session, token.snapshotId);
        transfer.format = result.format;
        transfer.preview = result.text;
        transfer.previewStale = false;
        session.snapshots.get(token.snapshotId).cookies = copyRows(result.rows);
        if (token.transfer.dirty) session.buffers.set(token.snapshotId, result.text);
        session.revisions.set(token.snapshotId, token.revision + 1);
        return true;
      },
      failConvert(token) { finishOperation(token, "convert"); },
      selectSnapshot(id) {
        const session = active();
        if (!session.snapshots.has(id)) throw new Error("Cookie snapshot is not in the active editor context.");
        session.activeSnapshotId = id;
        transferFor(session, id);
        session.selectionRevision++;
      },
      newSnapshot() {
        const session = active();
        const id = createSnapshotId(session.profileId);
        session.snapshots.set(id, { id, name: defaultSnapshotName(), cookies: [] });
        session.activeSnapshotId = id;
        transferFor(session, id);
        session.selectionRevision++;
        changed(session, id);
      },
      renameSnapshot(name) {
        const session = active();
        const snapshot = session.snapshots.get(session.activeSnapshotId);
        if (snapshot.name === name) return;
        snapshot.name = name;
        changed(session, snapshot.id);
      },
      revert() {
        const session = active();
        const id = session.activeSnapshotId;
        const persisted = session.persisted.get(id);
        session.snapshots.set(id, persisted ? copySnapshot(persisted) : { id, name: defaultSnapshotName(), cookies: [] });
        session.buffers.delete(id);
        const transfer = transferFor(session, id);
        transfer.preview = undefined;
        transfer.previewStale = transfer.format !== "json";
        session.dirty.delete(id);
        session.revisions.set(id, (session.revisions.get(id) || 0) + 1);
      },
      beginSave(rows) {
        active().dirty.add(active().activeSnapshotId);
        return startOperation("save", rows);
      },
      completeSave(token, snapshot) {
        const session = finishOperation(token, "save");
        if (!session || token.sequence < (session.acknowledgements.get(token.snapshotId) || 0)) return;
        if (snapshot.id !== token.snapshotId) throw new Error("Cookie save acknowledgement has a different snapshot ID.");
        session.acknowledgements.set(snapshot.id, token.sequence);
        session.persisted.set(snapshot.id, copySnapshot(snapshot));
        if ((session.revisions.get(snapshot.id) || 0) === token.revision) {
          session.snapshots.set(snapshot.id, copySnapshot(snapshot));
          session.dirty.delete(snapshot.id);
          if (session.buffers.has(snapshot.id)) {
            const transfer = transferFor(session, snapshot.id);
            transfer.preview = session.buffers.get(snapshot.id);
            transfer.previewStale = false;
          }
          session.buffers.delete(snapshot.id);
        } else {
          session.dirty.add(snapshot.id);
        }
      },
      failSave(token) {
        finishOperation(token, "save");
      },
      beginRename() {
        if (!active().persisted.has(active().activeSnapshotId)) throw new Error("Save the new Cookie snapshot before renaming its stored metadata.");
        return startOperation("rename");
      },
      completeRename(token, snapshot) {
        const session = finishOperation(token, "rename");
        if (!session || token.sequence < (session.acknowledgements.get(token.snapshotId) || 0)) return;
        if (snapshot.id !== token.snapshotId) throw new Error("Cookie rename acknowledgement has a different snapshot ID.");
        session.acknowledgements.set(snapshot.id, token.sequence);
        session.persisted.set(snapshot.id, copySnapshot(snapshot));
        const draft = session.snapshots.get(snapshot.id);
        if (!draft) return;
        if (draft.name === token.snapshot.name) draft.name = snapshot.name;
        if (token.cleanContent && !session.buffers.has(snapshot.id) && JSON.stringify(draft.cookies) === JSON.stringify(token.snapshot.cookies)) {
          draft.cookies = copyRows(snapshot.cookies);
        }
        if (!session.buffers.has(snapshot.id) && draft.name === snapshot.name && JSON.stringify(draft.cookies) === JSON.stringify(snapshot.cookies)) session.dirty.delete(snapshot.id);
        else session.dirty.add(snapshot.id);
      },
      failRename(token) {
        finishOperation(token, "rename");
      },
      beginDelete() {
        return startOperation("delete");
      },
      completeDelete(token) {
        const session = finishOperation(token, "delete");
        if (!session || token.sequence < (session.acknowledgements.get(token.snapshotId) || 0)) return;
        session.acknowledgements.set(token.snapshotId, token.sequence);
        session.persisted.delete(token.snapshotId);
        if ((session.revisions.get(token.snapshotId) || 0) === token.revision) {
          session.snapshots.delete(token.snapshotId);
          session.dirty.delete(token.snapshotId);
          session.buffers.delete(token.snapshotId);
          ensureSelection(session);
        } else {
          session.dirty.add(token.snapshotId);
        }
      },
      failDelete(token) {
        finishOperation(token, "delete");
      },
      beginRuntime() {
        if ([...active().pending].some(token => token.kind === "runtime")) throw new Error("A Cookie runtime action is already pending.");
        return startOperation("runtime");
      },
      acceptExport(token, snapshot, transfer) {
        const session = operations.get(token);
        if (!session || token.kind !== "runtime") return;
        session.snapshots.set(snapshot.id, copySnapshot(snapshot));
        session.persisted.set(snapshot.id, copySnapshot(snapshot));
        if (transfer) session.transfers.set(snapshot.id, { format: transfer.format, origin: token.transfer.origin, preview: transfer.text, previewStale: false });
        else transferFor(session, snapshot.id);
        if (session.selectionRevision === token.selectionRevision) {
          session.activeSnapshotId = snapshot.id;
          session.selectionRevision++;
        }
      },
      acceptImport(token, rows) {
        const session = operations.get(token);
        if (!session || token.kind !== "runtime" || (session.revisions.get(token.snapshotId) || 0) !== token.revision) return;
        session.snapshots.get(token.snapshotId).cookies = copyRows(rows);
        if (token.transfer.dirty) {
          const transfer = transferFor(session, token.snapshotId);
          transfer.preview = token.transfer.text;
          transfer.previewStale = false;
          session.buffers.delete(token.snapshotId);
        }
        session.dirty.add(token.snapshotId);
        session.revisions.set(token.snapshotId, token.revision + 1);
      },
      finishRuntime(token) {
        finishOperation(token, "runtime");
      }
    };
  }

  window.MaskPilotCookieEditorState = { createCookieEditorState };
})();
