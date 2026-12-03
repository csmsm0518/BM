// 저장 계층: IndexedDB + gzip. localStorage(크롬 약 520만 글자, 사파리는 그 절반 수준으로 알려짐)
// 한도를 벗어나고, 여러 번 부르는 저장을 한 번으로 모은다. 브라우저·Node 22 모두에서 돈다(Node는 IndexedDB 없음 → 주입).
// 게임 원본의 lx()/J()/Ax() 자리에 옮겨 넣는 용도. 자세한 순서는 docs/성능_개선_목록.md 「저장」 항목.

const DB_NAME = 'baseball-manager-saves';
const STORE = 'saves';

/** 문자열 → gzip 바이트 */
export async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** gzip 바이트 → 문자열 */
export async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

function req(r) { return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }

export function openDb(idb = globalThis.indexedDB) {
  if (!idb) return Promise.reject(new Error('IndexedDB 없음'));
  return new Promise((ok, no) => {
    const r = idb.open(DB_NAME, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  });
}

/**
 * @param {{ idb?: IDBFactory, local?: Storage|null, legacyKey?: string, legacyBackupKey?: string, debounceMs?: number }} [opt]
 */
export function createSaveStore(opt = {}) {
  const local = opt.local === undefined ? globalThis.localStorage ?? null : opt.local;
  const legacyKey = opt.legacyKey ?? 'baseball-manager-save-v1';
  const legacyBackupKey = opt.legacyBackupKey ?? 'baseball-manager-save-v1-backup';
  const debounceMs = opt.debounceMs ?? 400;
  let dbp = null;
  const db = () => (dbp ??= openDb(opt.idb));
  let timer = null, pending = null, inflight = Promise.resolve();

  async function put(slot, json) {
    const data = await gzip(json);
    const d = await db();
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ v: 1, at: Date.now(), chars: json.length, data }, slot);
    await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error ?? new Error('abort')); });
    return { chars: json.length, bytes: data.byteLength };
  }
  async function get(slot) {
    const d = await db();
    const row = await req(d.transaction(STORE, 'readonly').objectStore(STORE).get(slot));
    return row ? gunzip(row.data) : null;
  }

  return {
    /** 바로 저장. backup=true면 지금 저장돼 있던 main을 backup 칸으로 먼저 옮긴다(날짜가 바뀐 첫 저장에서만). */
    async save(json, { backup = false } = {}) {
      const run = async () => {
        if (backup) { const prev = await get('main'); if (prev) await put('backup', prev); }
        return put('main', json);
      };
      inflight = inflight.then(run, run);
      return inflight;
    },
    /** 여러 번 불러도 마지막 것만, 조용해진 뒤 한 번 저장. getJson은 실제 쓸 때 부른다(직렬화도 한 번만). */
    schedule(getJson, { backup = false } = {}) {
      pending = { getJson, backup: backup || pending?.backup || false };
      clearTimeout(timer);
      timer = setTimeout(() => { const p = pending; pending = null; this.save(p.getJson(), { backup: p.backup }).catch((e) => opt.onError?.(e)); }, debounceMs);
    },
    /** 탭을 닫거나 화면이 숨을 때 남은 저장을 바로 실행 */
    async flush() { if (!pending) return inflight; clearTimeout(timer); const p = pending; pending = null; return this.save(p.getJson(), { backup: p.backup }); },
    /** main을 읽는다. IndexedDB에 없고 예전 localStorage 저장이 있으면 옮겨 오고(예전 것은 지우지 않음) 그것을 돌려준다. */
    async load(slot = 'main') {
      const s = await get(slot);
      if (s !== null) return s;
      const key = slot === 'main' ? legacyKey : legacyBackupKey;
      const old = local?.getItem(key) ?? null;
      if (old !== null) { await put(slot, old); return old; }
      return null;
    },
    async remove(slot = 'main') { const d = await db(); const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(slot); await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); }); },
    /** 브라우저가 저장을 지우지 않게 요청(사파리 7일 정리 등). 결과 true/false */
    async persist() { try { return !!(await globalThis.navigator?.storage?.persist?.()); } catch { return false; } },
    async estimate() { try { return await globalThis.navigator?.storage?.estimate?.(); } catch { return null; } },
  };
}
