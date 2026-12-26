import { html, type TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { activeTypes, markClass, typeLabel } from '../lib/kinds';
import { TODO_MAX } from '../lib/store';
import { todosFor } from '../lib/todos';
import { PLUS } from './view-head';

/**
 * 待辦事項：外觀和今日達標一樣一列一項，但是手動勾選完成。名稱照類別上色，類別的名稱寫在後面。
 * 沒做完的有「移到隔天」，每一項都能刪除。下面是新增的表單：文字與類別（可以不分類）
 */
export function todoList(dk: string): TemplateResult {
  const list = todosFor(dk);
  return html`<section class="sec" id="todos">
    <h2 id="todo-title">待辦事項</h2>
    <p class="hint" id="todo-note">做完自己勾，會在今日產出與進度記一行。沒做完的可以移到隔天。</p>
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
              <button type="button" class="btn-link" data-todo-del=${t.id}>刪除<span class="sr-only">：${t.text}</span></button>
            </span>
          </li>`)}
        </ul>`
      : html`<p class="hint">這一天還沒有待辦事項。</p>`}
    <form class="todo-form" id="todo-form" aria-label="新增待辦事項">
      <div class="insert-fields">
        <label class="field-label todo-text-field" for="todo-text">要做的事<input type="text" id="todo-text" maxlength=${TODO_MAX} autocomplete="off"
          placeholder="例如 寫第三章" aria-describedby="todo-msg"></label>
        <label class="field-label" for="todo-type">類別<select id="todo-type">
          <option value="">不分類</option>
          ${activeTypes().map(t => html`<option value=${t.id}>${t.label}</option>`)}
        </select></label>
      </div>
      <div class="actions"><button type="submit" class="btn btn-quiet btn-add">${PLUS}新增</button></div>
      <p class="form-msg" id="todo-msg" role="status"></p>
    </form>
  </section>`;
}
