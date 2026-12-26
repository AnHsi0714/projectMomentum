import type { BlockType, Todo } from '../types';
import { newId } from './blocks';
import { typeLabel } from './kinds';
import { data, save, TODO_MAX } from './store';
import { addDays, dkey, parseKey } from './time';

// 待辦事項：掛在某一天，手動勾選完成。勾了在那天的「今日產出與進度」記一行，取消勾選就拿掉那一行。
// 沒做完的可以移到隔天，排在隔天清單的最後。

export const todosFor = (dk: string): Todo[] => data.todos[dk] ?? [];

/** 勾完時寫進筆記的那一行，例如「✓ 寫第三章（深度工作）」 */
export const noteLine = (t: Todo): string => `✓ ${t.text}${t.type ? `（${typeLabel(t.type)}）` : ''}`;

function setList(dk: string, list: Todo[]): void {
  if (list.length) data.todos[dk] = list;
  else delete data.todos[dk];
}

/** 新增一項，排在最後。文字前後的空白拿掉，超過上限的截掉；空白的不新增，回傳 null */
export function addTodo(dk: string, text: string, type: BlockType | ''): Todo | null {
  const clean = text.trim().slice(0, TODO_MAX);
  if (!clean) return null;
  const t: Todo = { id: newId(), text: clean };
  if (type) t.type = type;
  setList(dk, [...todosFor(dk), t]);
  save();
  return t;
}

/** 筆記加上一行：原本有字而且沒有換行結尾的，先換行 */
function appendLine(note: string, line: string): string {
  if (!note) return line;
  return `${note}${note.endsWith('\n') ? '' : '\n'}${line}`;
}

/** 筆記拿掉最後一個完全相同的那一行；找不到（例如自己改過）就不動 */
function removeLine(note: string, line: string): string {
  const lines = note.split('\n');
  const at = lines.lastIndexOf(line);
  if (at < 0) return note;
  lines.splice(at, 1);
  return lines.join('\n');
}

/** 勾選或取消勾選完成，同時在那天的筆記記上或拿掉一行 */
export function setTodoDone(dk: string, id: string, done: boolean): void {
  const t = todosFor(dk).find(x => x.id === id);
  if (!t || !!t.done === done) return;
  if (done) t.done = true;
  else delete t.done;
  const note = data.notes[dk] ?? '';
  const next = done ? appendLine(note, noteLine(t)) : removeLine(note, noteLine(t));
  if (next) data.notes[dk] = next;
  else delete data.notes[dk];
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

/** 刪掉一項。已經記進筆記的那一行留著，當成做過的紀錄 */
export function removeTodo(dk: string, id: string): void {
  setList(dk, todosFor(dk).filter(x => x.id !== id));
  save();
}
