import { html, type TemplateResult } from 'lit-html';

/**
 * 完成的記號：畫面上是打勾，報讀器念「完成」。習慣、任務、每週目標的完成都用這個，用詞才會一致。
 * 打勾是符號不是顏色，不只靠顏色區分。
 */
export const checkMark = (): TemplateResult => html`<span aria-hidden="true">✓</span><span class="sr-only">完成</span>`;

/** 沒做完的記號：畫面上是叉，報讀器念「沒做完」。只用在已經沒機會補的項目（時間過了沒開始、過了就寢沒做滿） */
export const crossMark = (): TemplateResult => html`<span aria-hidden="true">✗</span><span class="sr-only">沒做完</span>`;
