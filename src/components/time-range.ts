import { html, type TemplateResult } from 'lit-html';
import { isNextDay } from '../lib/time';

/**
 * 時鐘上的時間。一天的分界點不是 00:00 時，過了午夜的時間（例如 01:30）後面加一個小小的「隔天」，
 * 和手機時鐘對得起來，又看得出是這一天的尾巴
 */
export const clock = (t: string): TemplateResult =>
  html`${t}${isNextDay(t) ? html`<span class="next-day">隔天</span>` : ''}`;

/** 時鐘上的時間寫成文字（沒辦法放標記的地方，例如 aria 屬性與 title），過了午夜的加「（隔天）」 */
export const clockText = (t: string): string => `${t}${isNextDay(t) ? '（隔天）' : ''}`;

/** 09:00–10:30。螢幕閱讀器會讀成「09:00 到 10:30」，視覺上顯示破折號 */
export const timeRange = (a: string, b: string) =>
  html`${clock(a)}<span class="sr-only">到</span><span aria-hidden="true">–</span>${clock(b)}`;
