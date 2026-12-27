import { html, type TemplateResult } from 'lit-html';
import { PENCIL, PLUS_ICON, TRASH } from './icons';
import { live } from 'lit-html/directives/live.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { activeTypes, markClass, typeLabel } from '../lib/kinds';
import { TODO_MAX } from '../lib/store';
import { doneTodos, todosFor } from '../lib/todos';
import { state } from '../state';
import type { BlockType, Todo } from '../types';

/** 類別選單：不分類加上可用的類別。編輯時目前的類別已經刪掉的話，照樣列出來，不會被悄悄改掉 */
function typeOptions(current: BlockType | '' = ''): TemplateResult {
  const types = activeTypes();
  const gone = current && !types.some(t => t.id === current);
  return html`<option value="" ?selected=${!current}>不分類</option>
    ${types.map(t => html`<option value=${t.id} ?selected=${t.id === current}>${t.label}</option>`)}
    ${gone ? html`<option value=${current} selected>${typeLabel(current)}</option>` : ''}`;
}

/** 編輯中的那一項：文字、類別、儲存與取消，排法和新增的表單一樣。儲存是主要按鈕、取消是次要按鈕，和調整時間表的確認、取消一樣。按 Esc 等於取消 */
function editRow(t: Todo): TemplateResult {
  return html`<li class="habit todo is-editing">
    <form class="todo-form todo-edit" id="todo-edit-form" data-id=${t.id} aria-label="編輯待辦事項：${t.text}">
      <label class="field-label todo-text-field" for="todo-edit-text">要做的事<input type="text" id="todo-edit-text" maxlength=${TODO_MAX}
        autocomplete="off" .value=${live(t.text)} aria-describedby="todo-edit-msg"></label>
      <label class="field-label" for="todo-edit-type">類別<select id="todo-edit-type">${typeOptions(t.type)}</select></label>
      <span class="todo-edit-actions">
        <button type="submit" class="btn btn-primary">儲存</button>
        <button type="button" class="btn" data-todo-cancel=${t.id}>取消</button>
      </span>
      <p class="form-msg" id="todo-edit-msg" role="status"></p>
    </form>
  </li>`;
}

/**
 * 待辦事項：外觀和今日達標一樣一列一項，但是手動勾選完成。名稱照類別上色，類別的名稱寫在後面。
 * 沒做完的有「移到隔天」，每一項都能編輯（鉛筆）與刪除（垃圾桶）。說明只寫一行勾了會怎樣，其餘導覽講過、按鈕上看得到。
 * 新增的表單放在清單上面：文字、類別（可以不分類）與「+」排成一列，打完按 Enter 或「+」就加進清單。
 * 編輯時那一列換成同樣的表單，一次只編輯一項
 */
export function todoList(dk: string): TemplateResult {
  const list = todosFor(dk);
  const editing = state.todoEdit?.dk === dk ? state.todoEdit.id : null;
  return html`<section class="sec" id="todos">
    <h2 id="todo-title">待辦事項</h2>
    <p class="hint" id="todo-note">勾了會列在今日產出與進度。</p>
    <form class="todo-form" id="todo-form" aria-label="新增待辦事項">
      <label class="field-label todo-text-field" for="todo-text">要做的事<input type="text" id="todo-text" maxlength=${TODO_MAX} autocomplete="off"
        placeholder="例如 寫第三章" aria-describedby="todo-msg"></label>
      <label class="field-label" for="todo-type">類別<select id="todo-type">
        <option value="">不分類</option>
        ${activeTypes().map(t => html`<option value=${t.id}>${t.label}</option>`)}
      </select></label>
      <button type="submit" class="btn icon-btn" aria-label="新增待辦事項">${PLUS_ICON}</button>
      <p class="form-msg" id="todo-msg" role="status"></p>
    </form>
    ${list.length
      ? html`<ul class="habits todos" role="list" aria-labelledby="todo-title">
          ${repeat(list, t => t.id, t => t.id === editing ? editRow(t) : html`<li class="habit todo ${t.done ? 'is-done' : ''}">
            <label class="check-label">
              <input type="checkbox" data-todo=${t.id} .checked=${live(!!t.done)}>
              <span class="todo-name"><span class="mark-text ${t.type ? markClass(t.type) : ''}">${t.text}</span>${t.type
                ? html`<span class="todo-type">${typeLabel(t.type)}</span>`
                : ''}</span>
            </label>
            <span class="todo-actions">
              ${t.done ? '' : html`<button type="button" class="btn-link" data-todo-move=${t.id}>移到隔天<span class="sr-only">：${t.text}</span></button>`}
              <button type="button" class="btn icon-btn icon-quiet is-edit" data-todo-edit=${t.id} title="編輯"><span class="sr-only">編輯：${t.text}</span>${PENCIL}</button>
              <button type="button" class="btn icon-btn icon-quiet is-danger" data-todo-del=${t.id} title="刪除"><span class="sr-only">刪除：${t.text}</span>${TRASH}</button>
            </span>
          </li>`)}
        </ul>`
      : html`<p class="hint">這一天還沒有待辦事項。</p>`}
  </section>`;
}

/**
 * 今日產出與進度上面的「勾完的待辦」：每次重畫時從待辦算出來，不寫進筆記，改了、取消勾選、刪掉都馬上跟著變。
 * 一項一行，前面是勾，類別寫在後面。沒有勾完的就不顯示
 */
export function doneList(dk: string): TemplateResult | '' {
  const done = doneTodos(dk);
  if (!done.length) return '';
  return html`<ul class="done-list" role="list" aria-label="勾完的待辦">
    ${done.map(t => html`<li><span class="done-tick" aria-hidden="true">✓</span><span class="todo-name"><span class="mark-text ${t.type ? markClass(t.type) : ''}">${t.text}</span>${t.type
      ? html`<span class="todo-type">${typeLabel(t.type)}</span>`
      : ''}</span></li>`)}
  </ul>`;
}
