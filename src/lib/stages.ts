import type { Habit, ReviewQuestion, Stage, TypeDef } from '../types';
import { newId } from './blocks';

// 浮動事項先後階段、回顧問題、類型與習慣的純運算：新增、調整順序。不碰儲存。誰在用見 settings-draft.ts 的 stageUsers。
// 順序就是在清單裡的位置，畫面上寫 1 到 n，所以不會有重複或跳號。

/** 在最後面新增一個階段，回傳它 */
export function addStage(stages: Stage[]): Stage {
  const s = { id: newId(), label: `階段 ${stages.length + 1}` };
  stages.push(s);
  return s;
}

/** 在最前面新增一個回顧問題（新增鈕在清單上方，新的一題就在它下面），回傳它。題目先放一句佔位的話，之後再改 */
export function addQuestion(questions: ReviewQuestion[]): ReviewQuestion {
  const q = { id: newId(), text: `新的問題 ${questions.length + 1}` };
  questions.unshift(q);
  return q;
}

/** 在最前面新增一個類型，回傳它。先不上色、不算習慣，可以插入成任務、列在本週卡片，之後再改 */
export function addType(types: TypeDef[]): TypeDef {
  let n = types.length + 1;
  while (types.some(t => t.label === `新類型 ${n}`)) n++;
  const t: TypeDef = { id: newId(), label: `新類型 ${n}`, color: 'none', task: true, week: true };
  types.unshift(t);
  return t;
}

/** 在最前面新增一個習慣，回傳它。每週目標先放 3 天，之後再改 */
export function addHabit(habits: Habit[]): Habit {
  let n = habits.length + 1;
  while (habits.some(h => h.name === `新習慣 ${n}`)) n++;
  const h: Habit = { id: newId(), name: `新習慣 ${n}`, target: 3, detail: '' };
  habits.unshift(h);
  return h;
}

/** 把第 from 個項目移到第 to 個位置（都從 0 開始），其他跟著順移。直接改傳進來的陣列。階段、回顧問題與習慣共用 */
export function moveStage<T>(stages: T[], from: number, to: number): void {
  if (from < 0 || from >= stages.length) return;
  const [s] = stages.splice(from, 1);
  stages.splice(Math.min(Math.max(to, 0), stages.length), 0, s);
}
