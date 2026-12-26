import { html, type TemplateResult } from 'lit-html';
import { PLUS_ICON, TRASH } from './icons';
import { live } from 'lit-html/directives/live.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { activeTypes, markClass, typeLabel } from '../lib/kinds';
import { TODO_MAX } from '../lib/store';
import { todosFor } from '../lib/todos';

/**
 * 待辦事項：外觀和今日達標一樣一列一項，但是手動勾選完成。名稱照類別上色，類別的名稱寫在後面。
 * 沒做完的有「移到隔天」，每一項都能刪除。說明只寫一行勾了會怎樣，其餘導覽講過、按鈕上看得到。
 * 新增的表單放在清單上面：文字、類別（可以不分類）與「+」排成一列，打完按 Enter 或「+」就加進清單
 */
export function todoList(dk: string): TemplateResult {
  const list = todosFor(dk);
  return html`<section class="sec" id="todos">
    <h2 id="todo-title">待辦事項</h2>
    <p class="hint" id="todo-note">勾了會在今日產出與進度記一行。</p>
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
          ${repeat(list, t => t.id, t => html`<li class="habit todo ${t.done ? 'is-done' : ''}">
            <label class="check-label">
              <input type="checkbox" data-todo=${t.id} .checked=${live(!!t.done)}>
              <span class="todo-name"><span class="mark-text ${t.type ? markClass(t.type) : ''}">${t.text}</span>${t.type
                ? html`<span class="todo-type">${typeLabel(t.type)}</span>`
                : ''}</span>
            </label>
            <span class="todo-actions">
              ${t.done ? '' : html`<button type="button" class="btn-link" data-todo-move=${t.id}>移到隔天<span class="sr-only">：${t.text}</span></button>`}
              <button type="button" class="btn icon-btn icon-quiet is-danger" data-todo-del=${t.id} title="刪除"><span class="sr-only">刪除：${t.text}</span>${TRASH}</button>
            </span>
          </li>`)}
        </ul>`
      : html`<p class="hint">這一天還沒有待辦事項。</p>`}
  </section>`;
}
