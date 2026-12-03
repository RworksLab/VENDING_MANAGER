// 画面共通の部品
import { icon, ill } from '../icons.js';
import { esc } from '../util.js';
import { REGIONS } from '../config.js';
import { regionOpen } from '../money.js';

/**
 * 画面見出し。タブのトップ画面は大きすぎない文字だけの見出し、
 * 下の階層の画面は「‹ 戻る」＋見出し。ic は互換のため受け取るが表示しない
 */
export function pageHead({ title, back, right = '' }) {
  return `<div class="phead ${back ? 'sub' : 'top'}">
    ${back ? `<a class="back-btn" href="${back}" aria-label="戻る">${icon('back')}</a>` : ''}
    <h1 class="ph-title">${esc(title)}</h1>
    ${right ? `<div class="phead-right">${right}</div>` : ''}
  </div>`;
}

export const locPill = (name) => `<span class="loc-pill">${icon('pin')}${esc(name)}</span>`;

/** 色付きの大きな操作ボタン。locked は準備中 */
export const bigBtn = ({ color, ic, label, href, locked }) => locked
  ? `<button class="bbtn ${color}" disabled><span class="bbtn-ic">${icon(ic)}</span>${label}<em>${icon('lock')}</em></button>`
  : `<a class="bbtn ${color}" href="${href}"><span class="bbtn-ic">${icon(ic)}</span>${label}</a>`;

/** 地域の切り替え（海外に進出しているときだけ出す）。押すと app.js が s.region を変える */
export function regionTabs(s, cls = '') {
  const open = REGIONS.filter((r) => regionOpen(s, r.id));
  if (open.length < 2) return '';
  const cur = s.region || 'jp';
  return `<div class="region-tabs ${cls}" role="tablist">${open.map((r) => `<button type="button" role="tab" data-region="${r.id}" aria-selected="${cur === r.id}">${ill(r.icon, 'rt-ic')}${esc(r.name)}</button>`).join('')}</div>`;
}

/** 見出しの右に置く地域の切り替えボタン（押すたびに次の国へ）。進出していなければ出さない */
export function regionChip(s) {
  const open = REGIONS.filter((r) => regionOpen(s, r.id));
  if (open.length < 2) return '';
  const cur = open.find((r) => r.id === (s.region || 'jp')) || open[0];
  const next = open[(open.indexOf(cur) + 1) % open.length];
  return `<button type="button" class="loc-pill region-chip" data-region="${next.id}" aria-label="${esc(next.name)}に切り替える">${ill(cur.icon)}${esc(cur.name)}<span class="rc-swap">${icon('swap')}</span></button>`;
}

/** マップ横の縦並びの地域切り替え（海外に進出しているときだけ出す） */
export function regionRail(s, { iconOnly = false } = {}) {
  const open = REGIONS.filter((r) => regionOpen(s, r.id));
  if (open.length < 2) return '';
  const cur = s.region || 'jp';
  return `<div class="region-rail ${iconOnly ? 'icon-only' : ''}" role="tablist" aria-label="地域">${open.map((r) => `<button type="button" role="tab" data-region="${r.id}" aria-selected="${cur === r.id}" aria-label="${esc(r.name)}">${ill(r.icon, 'rr-ic')}${iconOnly ? '' : `<small>${esc(r.name)}</small>`}</button>`).join('')}</div>`;
}
