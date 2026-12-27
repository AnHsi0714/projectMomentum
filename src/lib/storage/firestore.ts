import { collection, deleteField, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch, type DocumentData, type Firestore } from 'firebase/firestore';
import { joinMonths, type MonthDoc, type MonthKey } from './months';
import type { Loaded, StorageBackend } from './types';

/**
 * 雲端資料庫（Cloud Firestore）。每個帳號的資料都在 users/{帳號 id}/ 底下，安全規則只讓本人讀寫（見 firestore.rules）：
 *   users/{uid}/meta/settings      { json: 設定 }
 *   users/{uid}/months/{YYYY-MM}   { days: { 日期: 那天的紀錄 }, reviews: { 週一日期: 那週的回答 } }
 * 每天、每週各存成一段 JSON 文字：Firestore 不收陣列裡的陣列與 undefined，存成文字最單純。
 * 存檔只改有變動的那幾天，兩台裝置改不同天不會互相蓋掉；同一天以後存的為準。
 * 別的裝置存檔時，onSnapshot 會馬上收到（subscribe）
 */

/** 一個月份文件裡的內容：日期或週一日期對應到 JSON 文字 */
interface StoredMonth {
  days: Record<string, string>;
  reviews: Record<string, string>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const texts = (v: unknown): Record<string, string> =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};

/** JSON 文字讀回來；壞掉的那一筆丟掉，其他照常 */
function parseAll<T>(stored: Record<string, string>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, text] of Object.entries(stored)) {
    try { out[k] = JSON.parse(text) as T; } catch { /* 丟掉 */ }
  }
  return out;
}

const storedOf = (raw: DocumentData): StoredMonth => ({ days: texts(raw.days), reviews: texts(raw.reviews) });

/** 讀到的月份與設定轉成 load 的格式 */
function toLoaded(stored: Map<MonthKey, StoredMonth>, settingsJson: unknown): Loaded {
  const months: Record<MonthKey, MonthDoc> = {};
  for (const [key, m] of stored) months[key] = { days: parseAll(m.days), reviews: parseAll(m.reviews) };
  let settings: Record<string, unknown> = {};
  if (typeof settingsJson === 'string') {
    try {
      const v: unknown = JSON.parse(settingsJson);
      if (isRecord(v)) settings = v;
    } catch { /* 壞掉的設定當成沒有，用預設 */ }
  }
  return { data: { ...joinMonths(months) }, settings };
}

const stringifyAll = (o: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)]));

/** 要寫進去的欄位：內容變了的寫新的，這次沒有的刪掉 */
function patchOf(before: Record<string, string>, after: Record<string, string>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(after)) if (before[k] !== v) patch[k] = v;
  for (const k of Object.keys(before)) if (!(k in after)) patch[k] = deleteField();
  return patch;
}

export function firestoreBackend(db: Firestore, uid: string): StorageBackend {
  const settingsRef = doc(db, 'users', uid, 'meta', 'settings');
  const monthsRef = collection(db, 'users', uid, 'months');
  /** 上次讀到或寫入的每個月份，用來算出這次只要改哪幾天 */
  let known = new Map<MonthKey, StoredMonth>();

  return {
    labels: {
      saved: '已同步到雲端',
      local: '連不到雲端，先存在這台裝置',
      error: '同步失敗，下次變更時會再試',
    },

    async load() {
      // 離線時 Firestore 會改讀這台裝置上的快取
      const [settingsSnap, monthsSnap] = await Promise.all([getDoc(settingsRef), getDocs(monthsRef)]);
      known = new Map(monthsSnap.docs.map(d => [d.id, storedOf(d.data())]));
      return toLoaded(known, settingsSnap.data()?.json);
    },

    subscribe(onChange) {
      // 月份與設定各自監聽，兩邊都收到過一次之後，任一邊變了就交出整份。
      // 這台裝置自己還沒送到雲端的寫入（hasPendingWrites）不算別的裝置的變更，略過
      let stored: Map<MonthKey, StoredMonth> | null = null;
      let settingsJson: unknown;
      let gotSettings = false;
      const emit = () => { if (stored && gotSettings) onChange(toLoaded(stored, settingsJson)); };
      const offMonths = onSnapshot(monthsRef, snap => {
        if (snap.metadata.hasPendingWrites) return;
        stored = new Map(snap.docs.map(d => [d.id, storedOf(d.data())]));
        known = new Map(stored);
        emit();
      }, () => { /* 斷線時 Firestore 會自己重連 */ });
      const offSettings = onSnapshot(settingsRef, snap => {
        if (snap.metadata.hasPendingWrites) return;
        settingsJson = snap.data()?.json;
        gotSettings = true;
        emit();
      }, () => {});
      return () => { offMonths(); offSettings(); };
    },

    saveSettings: settings => setDoc(settingsRef, { json: JSON.stringify(settings) }),

    async saveData(changed) {
      const batch = writeBatch(db);
      const next = new Map(known);
      for (const [key, month] of Object.entries(changed)) {
        const ref = doc(monthsRef, key);
        if (!month) {
          batch.delete(ref);
          next.delete(key);
          continue;
        }
        const before = known.get(key) ?? { days: {}, reviews: {} };
        const after: StoredMonth = { days: stringifyAll(month.days), reviews: stringifyAll(month.reviews) };
        // 空的 map 用 merge 寫進去會把整個欄位換成空的，所以沒變動的那一類不寫
        const patch: Record<string, unknown> = {};
        const days = patchOf(before.days, after.days);
        const reviews = patchOf(before.reviews, after.reviews);
        if (Object.keys(days).length) patch.days = days;
        if (Object.keys(reviews).length) patch.reviews = reviews;
        if (Object.keys(patch).length) batch.set(ref, patch, { merge: true });
        next.set(key, after);
      }
      await batch.commit();
      known = next;
    },
  };
}
