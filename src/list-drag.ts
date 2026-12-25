// 清單的拖曳排序：按住一列的把手上下拖，其他列讓出位置，放開才真的改順序。滑鼠、觸控、手寫筆都用指標事件。
// 拖動途中只用 transform 移動畫面上的列，不改資料也不重畫，放開時才通知外面（onDrop）改草稿並重畫。
// 把手只給指標用（aria-hidden），鍵盤與閱讀器用每一列原本的順序選單。

interface ListDrag {
  pointerId: number;
  /** 拖的是哪一份清單：[data-drag-list] 的值，例如 stages */
  list: string;
  row: HTMLElement;
  rows: HTMLElement[];
  from: number;
  to: number;
  y: number;
  /** 被拖的列加上列距的高度，其他列讓位時移動這麼多 */
  step: number;
  /** 每一列原本的中線，用來判斷拖到第幾個位置 */
  mids: number[];
}

let drag: ListDrag | null = null;

/** 拖到哪個位置：被拖的列的中線越過了幾個別列的中線 */
function targetOf(d: ListDrag, dy: number): number {
  const mid = d.mids[d.from] + dy;
  let to = d.from;
  d.mids.forEach((m, i) => {
    if (i < d.from && mid < m) to = Math.min(to, i);
    if (i > d.from && mid > m) to = Math.max(to, i);
  });
  return to;
}

/** 依目前拖到的位置移動各列：被拖的跟著指標，夾在中間的往反方向讓出一格 */
function layout(d: ListDrag, dy: number): void {
  d.rows.forEach((r, i) => {
    if (i === d.from) return;
    const shift = d.from < d.to && i > d.from && i <= d.to ? -d.step : d.to < d.from && i >= d.to && i < d.from ? d.step : 0;
    r.style.transform = shift ? `translateY(${shift}px)` : '';
  });
  d.row.style.transform = `translateY(${dy}px)`;
}

function finish(drop: boolean, onDrop: OnDrop): void {
  const d = drag;
  if (!d) return;
  drag = null;
  // 先拿掉讓位的轉場再清 transform，重畫後各列直接停在新位置，不會再滑一次
  d.row.parentElement?.classList.remove('is-sorting');
  d.row.classList.remove('is-dragging');
  d.rows.forEach(r => (r.style.transform = ''));
  if (drop && d.to !== d.from) onDrop(d.from, d.to, d.list);
}

/** 放開時呼叫：原本第幾列、新的第幾列、哪一份清單（[data-drag-list] 的值） */
type OnDrop = (from: number, to: number, list: string) => void;

/**
 * root 裡按住 [data-drag-grip] 開始拖它所在的列（清單的直接子元素）。
 * 放開時 onDrop(原本第幾列, 新的第幾列, 清單)，前兩者相同（沒移動）就不呼叫。
 */
export function initListDrag(root: HTMLElement, onDrop: OnDrop): void {
  root.addEventListener('pointerdown', e => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const grip = (e.target as HTMLElement).closest<HTMLElement>('[data-drag-grip]');
    const list = grip?.closest<HTMLElement>('[data-drag-list]');
    if (!grip || !list) return;
    const rows = Array.from(list.children) as HTMLElement[];
    const row = rows.find(r => r.contains(grip));
    if (!row || rows.length < 2) return;
    e.preventDefault();
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {
      /* 沒抓到也能拖 */
    }
    const rects = rows.map(r => r.getBoundingClientRect());
    const from = rows.indexOf(row);
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    drag = {
      pointerId: e.pointerId,
      list: list.dataset.dragList ?? '',
      row,
      rows,
      from,
      to: from,
      y: e.clientY,
      step: rects[from].height + gap,
      mids: rects.map(r => r.top + r.height / 2),
    };
    list.classList.add('is-sorting');
    row.classList.add('is-dragging');
  });

  root.addEventListener('pointermove', e => {
    const d = drag;
    if (!d || e.pointerId !== d.pointerId) return;
    const dy = e.clientY - d.y;
    d.to = targetOf(d, dy);
    layout(d, dy);
  });

  root.addEventListener('pointerup', e => {
    if (drag && e.pointerId === drag.pointerId) finish(true, onDrop);
  });
  root.addEventListener('pointercancel', e => {
    if (drag && e.pointerId === drag.pointerId) finish(false, onDrop);
  });
}
