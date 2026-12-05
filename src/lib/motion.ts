// 畫面動態的共用工具。使用者要求減少動態時都不播放。

/** 減少動態的設定，隨時可能被使用者切換，所以每次都重新查 */
export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 輸入有錯時讓欄位左右輕搖一下，看得出是哪一格錯了。錯誤原因照樣寫在訊息區，搖晃只是輔助。
 * 連續填錯時先拿掉 class 再加回去，動畫才會重播。
 */
export function shake(el: HTMLElement): void {
  if (reducedMotion()) return;
  el.classList.remove('is-shaking');
  void el.offsetWidth;
  el.classList.add('is-shaking');
  el.addEventListener('animationend', () => el.classList.remove('is-shaking'), { once: true });
}
