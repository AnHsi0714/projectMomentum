import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './cloud-config';
import { firestoreBackend } from './storage/firestore';
import type { StorageBackend } from './storage/types';

// 雲端帳號：用 Google 帳號登入。只在有 Firebase 設定時由 main.ts 動態載入，沒設定的版本不會下載這些程式

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// 資料在這台裝置上留一份快取：離線也能讀寫，連上網路後自動同步；開好幾個分頁共用同一份
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

/** 等登入狀態確定（重新整理後會自動登入上次的帳號）。沒登入回傳 null */
export const currentUser = (): Promise<User | null> =>
  auth.authStateReady().then(() => auth.currentUser);

/**
 * 用 Google 登入。先開彈出視窗；瀏覽器擋掉或不支援彈出視窗時改成整頁跳轉，回來後 currentUser 會拿到帳號。
 * 使用者自己關掉視窗時丟出 'cancelled'
 */
export async function signIn(): Promise<User> {
  const provider = new GoogleAuthProvider();
  try {
    return (await signInWithPopup(auth, provider)).user;
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw new Error('cancelled');
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return new Promise(() => {}); // 整頁跳轉，不會回到這裡
    }
    throw e;
  }
}

export const signOutNow = (): Promise<void> => signOut(auth);

export const backendFor = (user: User): StorageBackend => firestoreBackend(db, user.uid);

/** 雲端狀態變了（例如在別的分頁登出）時通知 */
export const onUserChange = (fn: (user: User | null) => void): (() => void) => onAuthStateChanged(auth, fn);
