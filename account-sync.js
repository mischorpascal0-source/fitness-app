// Synchronisiert Tagebuch und Trainingsprotokoll eines Kontos zwischen Browser und Server.
// localStorage bleibt der schnelle lokale Speicher; der Server hält den gemeinsamen Stand für alle Geräte.
const accountSyncMerge = (() => {
  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

  function equal(a, b) {
    if (a === b) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, index) => equal(item, b[index]));
    if (isObject(a)) {
      if (!isObject(b)) return false;
      const keys = Object.keys(a);
      return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && equal(a[key], b[key]));
    }
    return false;
  }

  const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

  // Listen mit eindeutiger "id" (oder "key") werden eintragsweise zusammengeführt, alle anderen als Ganzes.
  function identity(...lists) {
    for (const field of ["id", "key"]) {
      if (lists.every((list) => {
        const values = list.map((item) => isObject(item) ? item[field] : undefined);
        return values.every((value) => typeof value === "string" || typeof value === "number") && new Set(values).size === values.length;
      })) return field;
    }
    return null;
  }

  // Drei-Wege-Merge: base ist der zuletzt gemeinsam bekannte Stand, local und server die beiden neuen Stände.
  // Änderungen nur einer Seite werden übernommen. Bei echten Konflikten gewinnt das aktuelle Gerät;
  // ein auf einer Seite gelöschter Eintrag bleibt gelöscht.
  function merge(base, local, server) {
    if (equal(local, server)) return clone(local);
    if (equal(local, base)) return clone(server);
    if (equal(server, base)) return clone(local);

    if (isObject(base) && base.id !== undefined && (local === null || server === null)) {
      const other = local === null ? server : local;
      if (isObject(other) && other.id === base.id) return null;
    }
    if (isObject(local) && isObject(server)) {
      if ((local.id !== undefined || server.id !== undefined) && local.id !== server.id) return clone(local);
      const previous = isObject(base) ? base : {};
      const result = {};
      for (const key of new Set([...Object.keys(local), ...Object.keys(server)])) {
        const inLocal = Object.hasOwn(local, key), inServer = Object.hasOwn(server, key), inBase = Object.hasOwn(previous, key);
        if (inLocal && inServer) result[key] = merge(previous[key], local[key], server[key]);
        else if (!inBase) result[key] = clone(inLocal ? local[key] : server[key]);
      }
      return result;
    }
    if (Array.isArray(local) && Array.isArray(server)) {
      const previous = Array.isArray(base) ? base : [];
      const field = identity(previous, local, server);
      if (field) {
        const byId = (list) => new Map(list.map((item) => [item[field], item]));
        const before = byId(previous), mine = byId(local), theirs = byId(server);
        const result = [];
        for (const item of local) {
          const id = item[field];
          if (theirs.has(id)) result.push(merge(before.get(id), item, theirs.get(id)));
          else if (!before.has(id)) result.push(clone(item));
        }
        for (const item of server) {
          if (!mine.has(item[field]) && !before.has(item[field])) result.push(clone(item));
        }
        return result;
      }
    }
    return clone(local);
  }

  return { merge, equal };
})();

if (typeof module !== "undefined") module.exports = accountSyncMerge;

const accountSync = typeof window === "undefined" ? null : (() => {
  const documents = new Map();
  let accountId = null;
  let epoch = 0;
  const timers = new Map();
  const running = new Map();

  const metaKey = (kind) => `fitness-app.sync.v1.${kind}.${accountId}`;

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }

  function readMeta(kind) {
    const meta = readJson(metaKey(kind));
    return meta && Number.isSafeInteger(meta.revision) ? meta : { revision: null, base: null, dirty: false };
  }

  function writeMeta(kind, meta) {
    try { localStorage.setItem(metaKey(kind), JSON.stringify(meta)); } catch { /* Die nächste Synchronisierung versucht es erneut. */ }
  }

  function readLocal(kind) {
    return readJson(documents.get(kind).key(accountId));
  }

  function writeLocal(kind, data) {
    localStorage.setItem(documents.get(kind).key(accountId), JSON.stringify(data));
    documents.get(kind).reload();
  }

  async function api(kind, method, data) {
    const response = await fetch("/api/documents/" + kind, {
      method,
      headers: { "X-Fitness-Account": accountId, ...(data ? { "Content-Type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(25_000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      const error = new Error(result?.error ?? "Synchronisierung fehlgeschlagen.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function withRevision(kind, data, ...revisions) {
    if (!documents.get(kind).revisioned || !data) return data;
    return { ...data, revision: Math.max(0, ...revisions.map((value) => Number(value) || 0)) + 1 };
  }

  async function pull(kind, current) {
    const server = await api(kind, "GET");
    if (current !== epoch) return;
    const meta = readMeta(kind);
    const local = readLocal(kind);
    const dirty = meta.dirty || (meta.revision === null && local !== null);
    if (server.revision === meta.revision) {
      if (dirty) await push(kind, current);
      return;
    }
    if (!server.data) {
      if (local) {
        writeMeta(kind, { revision: 0, base: null, dirty: true });
        await push(kind, current);
      }
      return;
    }
    if (!dirty || !local) {
      writeMeta(kind, { revision: server.revision, base: server.data, dirty: false });
      if (!accountSyncMerge.equal(local, server.data)) writeLocal(kind, server.data);
      return;
    }
    const merged = withRevision(kind, accountSyncMerge.merge(meta.base ?? {}, local, server.data), local.revision, server.data.revision);
    writeMeta(kind, { revision: server.revision, base: server.data, dirty: true });
    writeLocal(kind, merged);
    await push(kind, current);
  }

  async function push(kind, current, attempt = 0) {
    const sent = readLocal(kind);
    if (!sent) return;
    const meta = readMeta(kind);
    try {
      const result = await api(kind, "PUT", { revision: meta.revision ?? 0, data: sent });
      if (current !== epoch) return;
      const now = readLocal(kind);
      writeMeta(kind, { revision: result.revision, base: sent, dirty: !accountSyncMerge.equal(now, sent) });
      if (!accountSyncMerge.equal(now, sent)) schedule(kind);
    } catch (error) {
      if (error.status === 409 && attempt < 3 && current === epoch) return pull(kind, current);
      throw error;
    }
  }

  function run(kind, task) {
    if (!accountId || !documents.has(kind)) return Promise.resolve();
    const current = epoch;
    const previous = running.get(kind) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() => current === epoch ? task(kind, current) : undefined)
      .catch((error) => { if (error.status !== 401) console.warn("Synchronisierung fehlgeschlagen:", kind, error.message); });
    running.set(kind, next);
    return next;
  }

  function schedule(kind) {
    clearTimeout(timers.get(kind));
    timers.set(kind, setTimeout(() => run(kind, push), 1500));
  }

  function syncAll() {
    return Promise.all([...documents.keys()].map((kind) => run(kind, pull)));
  }
  let initial = Promise.resolve();

  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncAll(); });
  window.addEventListener("online", syncAll);
  setInterval(() => { if (!document.hidden) syncAll(); }, 120_000);

  return {
    // key(accountId) liefert den localStorage-Schlüssel, reload() lädt das Modul nach einer Übernahme neu.
    register(kind, options) { documents.set(kind, options); },
    setAccount(id) {
      epoch++;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      running.clear();
      accountId = id ?? null;
      initial = accountId ? syncAll() : Promise.resolve();
    },
    // Erfüllt sich nach dem ersten Abgleich mit dem Server (höchstens nach timeout ms).
    ready(timeout = 8000) {
      return Promise.race([initial, new Promise((resolve) => setTimeout(resolve, timeout))]);
    },
    changed(kind) {
      if (!accountId || !documents.has(kind)) return;
      const meta = readMeta(kind);
      if (!meta.dirty) writeMeta(kind, { ...meta, dirty: true });
      schedule(kind);
    },
    syncNow: syncAll,
  };
})();
