import { html, render as paint } from 'lit-html';
import { CLOSE } from './components/icons';
import { TOURS, type TourId, type TourStep } from './config/tour';

// 導覽：一步一步框出畫面上的區塊，旁邊一張卡片說明怎麼用。按「導覽」就從第一步開始，想看幾次都可以。
// 用原生 <dialog> 的 showModal：焦點留在卡片裡，Esc 可以關掉，關掉後焦點回到按下的按鈕。
// 框是另外畫在上層的，不改到底下的畫面，所以每分鐘的重畫不會影響它。

const GAP = 12; // 卡片和框之間、框和視窗邊緣之間的距離（px）

const dialog = document.createElement('dialog');
dialog.className = 'tour';
dialog.setAttribute('aria-labelledby', 'tour-title');
dialog.setAttribute('aria-describedby', 'tour-text');
document.body.append(dialog);

let steps: TourStep[] = [];
let index = 0;
/** 開始導覽前的捲動位置與按下的按鈕，結束時放回去 */
let back: { y: number; from: HTMLElement } | null = null;

/** 這一步要框的區塊：依序找第一個看得到的 */
const targetOf = (s: TourStep): HTMLElement | undefined =>
  s.at.map(sel => document.querySelector<HTMLElement>(`#main ${sel}`)).find((el): el is HTMLElement => !!el && el.getClientRects().length > 0);

/** 把框與卡片放到目前這一步的位置。卡片優先放在框的下面，放不下放上面，都放不下就貼在視窗底部 */
function place(): void {
  const el = dialog.open ? targetOf(steps[index]) : undefined;
  const spot = dialog.querySelector<HTMLElement>('.tour-spot');
  const card = dialog.querySelector<HTMLElement>('.tour-card');
  if (!el || !spot || !card) return;
  const r = el.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const top = Math.max(r.top - 6, 4);
  const bottom = Math.min(r.bottom + 6, vh - 4);
  const left = Math.max(r.left - 6, 4);
  const right = Math.min(r.right + 6, vw - 4);
  spot.style.cssText = `top: ${top}px; left: ${left}px; width: ${Math.max(right - left, 0)}px; height: ${Math.max(bottom - top, 0)}px`;
  const h = card.offsetHeight;
  const y = bottom + GAP + h <= vh - GAP ? bottom + GAP : top - GAP - h >= GAP ? top - GAP - h : vh - GAP - h;
  const x = Math.min(Math.max(left, GAP), vw - GAP - card.offsetWidth);
  card.style.cssText = `top: ${Math.max(y, GAP)}px; left: ${Math.max(x, GAP)}px`;
}

/** 捲到這一步的區塊：放得下就連同卡片一起露出來，太高的從它的頂端開始看 */
function scrollToStep(): void {
  const el = targetOf(steps[index]);
  const card = dialog.querySelector<HTMLElement>('.tour-card');
  if (!el || !card) return;
  const r = el.getBoundingClientRect();
  const room = window.innerHeight - r.height - card.offsetHeight - GAP * 3;
  window.scrollBy({ top: r.top - Math.max(room / 2, GAP * 2), behavior: 'instant' });
}

function show(): void {
  const s = steps[index];
  const last = index === steps.length - 1;
  paint(
    html`<div class="tour-spot" aria-hidden="true"></div>
      <div class="tour-card">
        <div aria-live="polite" aria-atomic="true">
          <p class="tour-count"><span class="sr-only">導覽，第 </span>${index + 1}<span aria-hidden="true"> / </span><span class="sr-only"> 步，共 </span>${steps.length}<span class="sr-only"> 步</span></p>
          <h2 id="tour-title">${s.title}</h2>
          <p id="tour-text">${s.text}</p>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-primary" data-tour-go="next">${last ? '完成' : '下一步'}</button>
          <button type="button" class="btn" data-tour-go="prev" ?hidden=${index === 0}>上一步</button>
        </div>
        <button type="button" class="btn icon-btn icon-quiet is-danger tour-close" data-tour-go="close" aria-label="關閉導覽" title="關閉">${CLOSE}</button>
      </div>`,
    dialog,
  );
  scrollToStep();
  place();
}

function go(to: number): void {
  if (to < 0) return;
  if (to >= steps.length) return dialog.close();
  index = to;
  show();
  // 回到第一步時「上一步」會收起來，焦點改放到「下一步」
  if (!dialog.contains(document.activeElement) || document.activeElement === dialog) {
    dialog.querySelector<HTMLElement>('[data-tour-go="next"]')?.focus({ preventScroll: true });
  }
}

/** 從第一步開始導覽。不在畫面上的區塊跳過 */
export function startTour(id: TourId, from: HTMLElement): void {
  steps = TOURS[id].filter(targetOf);
  if (!steps.length || dialog.open) return;
  back = { y: window.scrollY, from };
  index = 0;
  dialog.showModal();
  show();
  dialog.querySelector<HTMLElement>('[data-tour-go="next"]')?.focus({ preventScroll: true });
}

dialog.addEventListener('click', e => {
  const act = (e.target as HTMLElement).closest<HTMLElement>('[data-tour-go]')?.dataset.tourGo;
  if (act === 'next') go(index + 1);
  else if (act === 'prev') go(index - 1);
  else if (act === 'close') dialog.close();
});

dialog.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight' && index < steps.length - 1) go(index + 1);
  else if (e.key === 'ArrowLeft') go(index - 1);
});

dialog.addEventListener('close', () => {
  if (!back) return;
  const { y, from } = back;
  back = null;
  if (!from.isConnected) return;
  from.focus({ preventScroll: true });
  window.scrollTo({ top: y, behavior: 'instant' });
});

// 畫面捲動、改變大小或重畫後，框跟著區塊走。用瀏覽器的上一頁換頁時直接關掉
window.addEventListener('scroll', place, { passive: true });
window.addEventListener('resize', place);
new ResizeObserver(place).observe(document.body);
window.addEventListener('hashchange', () => {
  back = null;
  dialog.close();
});
