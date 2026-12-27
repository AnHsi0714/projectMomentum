import type { BlockType, Todo } from '../types';
import { newId } from './blocks';
import { data, save, TODO_MAX } from './store';
import { addDays, dkey, parseKey } from './time';

// 待辦事項：掛在某一天，手動勾選完成。勾完的列在那天的「今日產出與進度」上面，每次畫面更新時從這裡算，不寫進筆記。
// 沒做完的可以移到隔天，排在隔天清單的最後。

export const todosFor = (dk: string): Todo[] => data.todos[dk] ?? [];

/** 那天勾完的待辦，依清單的順序 */
export const doneTodos = (dk: string): Todo[] => todosFor(dk).filter(t => t.done);

function setList(dk: string, list: Todo[]): void {
  if (list.length) data.todos[dk] = list;
  else delete data.todos[dk];
}

/** 文字前後的空白拿掉，超過上限的截掉 */
const cleanText = (text: string): string => text.trim().slice(0, TODO_MAX);

/** 新增一項，排在最後。空白的不新增，回傳 null */
export function addTodo(dk: string, text: string, type: BlockType | ''): Todo | null {
  const clean = cleanText(text);
  if (!clean) return null;
  const t: Todo = { id: newId(), text: clean };
  if (type) t.type = type;
  setList(dk, [...todosFor(dk), t]);
  save();
  return t;
}

/** 改一項的文字與類別，勾選與位置不變。找不到或文字空白的不改，回傳 null */
export function editTodo(dk: string, id: string, text: string, type: BlockType | ''): Todo | null {
  const t = todosFor(dk).find(x => x.id === id);
  const clean = cleanText(text);
  if (!t || !clean) return null;
  t.text = clean;
  if (type) t.type = type;
  else delete t.type;
  save();
  return t;
}

/** 勾選或取消勾選完成 */
export function setTodoDone(dk: string, id: string, done: boolean): void {
  const t = todosFor(dk).find(x => x.id === id);
  if (!t || !!t.done === done) return;
  if (done) t.done = true;
  else delete t.done;
  save();
}

/** 沒做完的移到隔天，排在最後。回傳隔天的日期；找不到或已經完成的不移，回傳 null */
export function moveTodo(dk: string, id: string): string | null {
  const t = todosFor(dk).find(x => x.id === id);
  if (!t || t.done) return null;
  const next = dkey(addDays(parseKey(dk), 1));
  setList(dk, todosFor(dk).filter(x => x !== t));
  setList(next, [...todosFor(next), t]);
  save();
  return next;
}

/** 刪掉一項。勾完的刪掉後也不再列在今日產出與進度 */
export function removeTodo(dk: string, id: string): void {
  setList(dk, todosFor(dk).filter(x => x.id !== id));
  save();
}
