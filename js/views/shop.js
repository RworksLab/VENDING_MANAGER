// =============================================================
// ショップ・自販機の購入・設置場所の変更・設備強化（仕様書 7章・8章・13-5）
// すべて別ページ：#shop / #buy-machine / #move-<id> / #upgrade-<id>
// =============================================================
import { getState, machineSummary } from '../state.js';
import { MACHINE_COLORS, MACHINE_MODELS, LOCATIONS, BALANCE, TRAFFIC_WORD, UPGRADES, upgradeCost, findLocation, SHOP, UPKEEP } from '../config.js';
import {
  canUnlock, unlockLocation, buyMachine, relocate, buyUpgrade, repaintMachine, machinePriceAt, relocateCost, nextMachineBody,
} from '../actions.js';
import { upkeepOf } from '../sim.js';

import { machineSVG } from '../render/art.js';
import { icon, ill } from '../icons.js';
import { esc, yen } from '../util.js';
import { toast, confirmDialog } from '../ui.js';
import { pageHead, locPill } from './parts.js';
import { se } from '../audio.js';

const locLine = (l) => `<span class="loc-info"><small>人通り ${TRAFFIC_WORD[l.traffic]}・維持費 ${yen(l.upkeepPerDay)}/日</small><small>相性：${esc(l.likes)}</small></span>`;

// ---------- ショップ ----------
export function renderShop(s) {
  const full = s.machines.length >= BALANCE.maxMachines;
  const cheapest = Math.min(...s.unlockedLocations.map((id) => machinePriceAt(id)));
  const locItem = (l) => {
    const open = s.unlockedLocations.includes(l.id);
    const c = canUnlock(s, l.id);
    return `<li class="shop-loc ${open ? 'open' : ''}">
      <span class="sl-name">${ill('pin')}<b>${esc(l.name)}</b></span>
      ${locLine(l)}
      ${open ? `<em class="tag green-t">${icon('check')}解放済み</em>`
        : `<button class="buy-btn" data-unlock="${l.id}" ${c.ok ? '' : 'disabled'}>${c.ok ? `解放 ${yen(l.unlockCost)}` : `${icon('lock')}${yen(l.unlockCost)}`}</button>
           ${c.ok ? '' : `<small class="sl-req">${esc(c.reason)}</small>`}`}
    </li>`;
  };
  // まだ解放していない場所だけを並べ、解放済みの場所は折りたたむ
  const opened = LOCATIONS.filter((l) => s.unlockedLocations.includes(l.id));
  const closed = LOCATIONS.filter((l) => !s.unlockedLocations.includes(l.id));
  const openedFold = `<details class="loc-fold"${closed.length ? '' : ''}>
      <summary>${closed.length ? `解放済みの場所（${opened.length}）` : `すべての場所を解放済み（${opened.length}/${LOCATIONS.length}）`}${icon('back', 'chev')}</summary>
      <ul class="shop-locs">${opened.map(locItem).join('')}</ul>
    </details>`;
  const locSection = `<section class="wcard">
    <h2 class="wtitle">${ill('pin')}設置場所</h2>
    ${closed.length ? `<ul class="shop-locs">${closed.map(locItem).join('')}</ul>` : ''}
    ${openedFold}
  </section>`;
  const totalMax = UPGRADES.reduce((a, u) => a + u.maxLevel, 0);
  const machines = s.machines.map((m) => {
    const total = Object.values(m.upgrades).reduce((a, b) => a + b, 0);
    return `<a class="shop-mach" href="#upgrade-${m.id}"><span class="sm-art">${machineSVG(m, { compact: true })}</span>
      <span class="sm-main"><b>${esc(m.name)}<small>${esc(findLocation(m.locationId).name)}</small></b>
        <span class="sm-lv"><span class="bar"><i style="width:${(total / totalMax) * 100}%"></i></span><small>Lv ${total}/${totalMax}</small></span></span>
      <span class="sm-go">強化</span></a>`;
  }).join('');

  return `${pageHead({ title: 'ショップ', ic: 'cart' })}
  <section class="wcard shop-hero">
    <span class="sh-art">${machineSVG({ name: '', modelId: 'standard', color: MACHINE_COLORS[0].hex, upgrades: {}, slots: Array.from({ length: MACHINE_MODELS.standard.slots }, () => ({ item: null, stock: 0, price: 0 })) }, { compact: true })}</span>
    <span class="sh-main">
      <b class="sh-ttl">自販機を購入</b>
      <span class="sh-count">${Array.from({ length: BALANCE.maxMachines }, (_, i) => `<i class="${i < s.machines.length ? 'on' : ''}"></i>`).join('')}<small>${s.machines.length}/${BALANCE.maxMachines}台</small></span>
      <span class="sh-price">${full ? '上限まで所有しています' : `${yen(cheapest)}〜<small>本体＋設置費用</small>`}</span>
    </span>
    ${full ? '<button class="buy-btn sh-btn" disabled>上限です</button>' : '<a class="buy-btn sh-btn" href="#buy-machine">購入する</a>'}
  </section>
  ${closed.length ? locSection : ''}
  <h2 class="sec-ttl">設備強化</h2>
  <section class="wcard shop-machs">${machines}</section>
  ${closed.length ? '' : locSection}`;
}

export function mountShop(el) {
  el.querySelectorAll('[data-unlock]').forEach((b) => b.addEventListener('click', async () => {
    const l = findLocation(b.dataset.unlock);
    if (!(await confirmDialog({ title: `${l.name}を解放しますか？`, body: `${yen(l.unlockCost)} を支払います。解放すると自販機を設置できるようになります。`, ok: '解放する' }))) return;
    if (unlockLocation(l.id)) { se('success'); toast(`${l.name}を解放しました`); } else se('error');
  }));
}

// ---------- 設置場所を選ぶ（購入・移設で共用） ----------
function locPicker(s, { exclude, costOf }) {
  return s.unlockedLocations.filter((id) => id !== exclude).map((id) => {
    const l = findLocation(id);
    const cost = costOf(id);
    const short = cost > s.money;
    return `<button class="pick-loc" data-loc="${id}" ${short ? 'disabled' : ''}>
      <span class="sl-name">${ill('pin')}<b>${esc(l.name)}</b></span>
      ${locLine(l)}
      <span class="pick-cost ${short ? 'warn-t' : ''}">${yen(cost)}${short ? '<small>所持金不足</small>' : ''}</span>
    </button>`;
  }).join('') || '<p class="empty">選べる設置場所がありません。ショップで新しい場所を解放してください。</p>';
}

// 購入画面で選んでいる色（画面を離れても次に開いたとき同じ色）
let buyColor = MACHINE_COLORS[0].hex;
const previewSVG = (color) => machineSVG({ name: '新しい自販機', modelId: 'standard', color, upgrades: {},
  slots: Array.from({ length: MACHINE_MODELS.standard.slots }, () => ({ item: null, stock: 0, price: 0 })) });

export function renderBuyMachine(s) {
  const full = s.machines.length >= BALANCE.maxMachines;
  const named = MACHINE_COLORS.find((c) => c.hex === buyColor);
  return `${pageHead({ title: '自販機を購入', ic: 'machine', back: '#shop' })}
  <div class="op-page">
    ${full ? '<p class="note">所有できる上限に達しています</p>' : `<section class="wcard buy-color">
      <div class="bc-preview" id="bc-preview">${previewSVG(buyColor)}</div>
      <div class="bc-side"><h2 class="wtitle">本体の色<small id="bc-name">${named ? named.name : 'オリジナル'}</small></h2>
        <div class="swatches" id="bc-swatches">${MACHINE_COLORS.map((c) => `<button type="button" class="sw" style="--c:${c.hex}" data-color="${c.hex}" data-name="${c.name}" aria-pressed="${c.hex === buyColor}" aria-label="${c.name}"></button>`).join('')}
          <label class="sw custom" aria-label="自由に選ぶ"><input type="color" id="bc-custom" value="${buyColor}"><span>＋</span></label></div></div>
    </section>
    <p class="ar-help">設置する場所を選んでください（本体 ${yen(nextMachineBody(s))} ＋ 設置費用）</p>
    <div class="pick-list">${locPicker(s, { costOf: machinePriceAt })}</div>`}
  </div>`;
}

export function mountBuyMachine(el) {
  const pick = (hex, name) => {
    buyColor = hex;
    el.querySelector('#bc-preview').innerHTML = previewSVG(hex);
    el.querySelector('#bc-name').textContent = name;
    el.querySelectorAll('#bc-swatches [data-color]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === hex)));
  };
  el.querySelectorAll('#bc-swatches [data-color]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.color, b.dataset.name)));
  el.querySelector('#bc-custom')?.addEventListener('input', (e) => pick(e.target.value, 'オリジナル'));
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', async () => {
    const l = findLocation(b.dataset.loc);
    const cost = machinePriceAt(l.id);
    if (!(await confirmDialog({ title: `${l.name}に設置しますか？`, body: `${yen(cost)}（本体＋設置費用）を支払います。設置後は倉庫から商品を補充してください。`, ok: '購入する' }))) return;
    const id = buyMachine(l.id, buyColor);
    if (id) { se('success'); location.hash = `#machine-${id}`; toast('自販機を設置しました'); } else se('error');
  }));
}

export function renderMove(s, id) {
  const m = s.machines.find((x) => x.id === id);
  if (!m) return '<p class="empty">自販機が見つかりません</p>';
  return `${pageHead({ title: '設置場所の変更', ic: 'machine', back: `#machine-${id}`, right: locPill(`${m.name}・${findLocation(m.locationId).name}`) })}
  <div class="op-page">
    <p class="ar-help">移設先を選んでください（移設費用は設置費用の${Math.round(SHOP.relocateRate * 100)}%）。在庫と並びはそのまま移ります。</p>
    <div class="pick-list">${locPicker(s, { exclude: m.locationId, costOf: relocateCost })}</div>
  </div>`;
}

export function mountMove(el, s, id) {
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', async () => {
    const l = findLocation(b.dataset.loc);
    if (!(await confirmDialog({ title: `${l.name}へ移設しますか？`, body: `${yen(relocateCost(l.id))} を支払います。`, ok: '移設する' }))) return;
    if (relocate(id, l.id)) { se('success'); location.hash = `#machine-${id}`; toast(`${l.name}へ移設しました`); } else se('error');
  }));
}

// ---------- 設備強化 ----------
const effectText = (u, lv) => {
  if (u.id === 'capacity') return `+${lv * u.per}本`;
  return `${u.id === 'cooling' || u.id === 'security' ? '−' : '+'}${Math.round(lv * u.per * 100)}%`;
};

// 強化ごとのアイコン（線画）と色
const UP_LOOK = {
  ecash:    { c: '#3d8ef5', bg: '#e3f1ff', d: 'M3 7h18v11H3zM3 10.5h18M6.5 15h4' },
  capacity: { c: '#e08a2b', bg: '#fff0de', d: 'M3.5 8 12 4l8.5 4v9L12 21l-8.5-4zM3.5 8 12 12l8.5-4M12 12v9' },
  cooling:  { c: '#22a6c9', bg: '#dff6fb', d: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5' },
  speed:    { c: '#f0a400', bg: '#fff5d6', d: 'M13 2 4 14h7l-1 8 9-12h-7z' },
  security: { c: '#3fae5a', bg: '#e3f6e7', d: 'M12 2.5 4 5.5v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10v-6zM8.5 12l2.5 2.5 4.5-5' },
  ad:       { c: '#ef5f8f', bg: '#ffe6ef', d: 'M3 10v4h3l7 4V6l-7 4zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11' },
};
const upIcon = (id) => `<svg viewBox="0 0 24 24" class="up-ic" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${UP_LOOK[id].d}"/></svg>`;
const effectWord = (u, lv) => (lv ? effectText(u, lv) : '±0');

// 塗り替えで選んでいる色（画面ごと）
const paint = { id: null, color: null };

export function renderUpgrade(s, id) {
  const m = s.machines.find((x) => x.id === id);
  if (!m) return '<p class="empty">自販機が見つかりません</p>';
  if (paint.id !== id) { paint.id = id; paint.color = m.color; }
  const up = upkeepOf(m);
  const sum = machineSummary(m);
  const total = UPGRADES.reduce((a, u) => a + u.maxLevel, 0);
  // おすすめ：売り切れがあれば大容量、止まっていれば防犯
  const rec = sum.soldOut ? 'capacity' : m.down ? 'security' : null;
  // 効果のまとめ（売れ行きは電子マネーと高速販売の掛け算）
  const lvOf = (k) => m.upgrades[k] || 0, per = (k) => UPGRADES.find((u) => u.id === k).per;
  const sales = Math.round(((1 + lvOf('ecash') * per('ecash')) * (1 + lvOf('speed') * per('speed')) - 1) * 100);
  const chips = [
    sales && ['ecash', `売れ行き +${sales}%`],
    ...UPGRADES.filter((u) => u.id !== 'ecash' && u.id !== 'speed' && lvOf(u.id)).map((u) => [u.id, `${u.unit} ${effectText(u, lvOf(u.id))}`]),
  ].filter(Boolean).map(([k, t]) => `<span class="up-chip" style="--c:${UP_LOOK[k].c};--bg:${UP_LOOK[k].bg}">${t}</span>`).join('');
  const cards = UPGRADES.map((u) => {
    const lv = m.upgrades[u.id] || 0, max = lv >= u.maxLevel;
    const cost = max ? 0 : upgradeCost(u.id, lv), short = !max && cost > s.money;
    const L = UP_LOOK[u.id];
    return `<div class="up-card ${max ? 'max' : ''}" style="--c:${L.c};--bg:${L.bg}">
      ${rec === u.id && !max ? '<em class="up-rec">おすすめ</em>' : ''}
      <div class="up-top"><span class="up-ictile">${upIcon(u.id)}</span><span class="up-lv">Lv<b>${lv}</b>/${u.maxLevel}</span></div>
      <b class="up-name">${u.name}</b>
      <span class="up-what">${u.unit}</span>
      <span class="up-num">${effectWord(u, lv)}${max ? '' : `<i>→</i><b>${effectText(u, lv + 1)}</b>`}</span>
      <span class="up-meter">${Array.from({ length: u.maxLevel }, (_, k) => `<i class="${lv > k ? 'on' : lv === k && !max ? 'next' : ''}"></i>`).join('')}</span>
      <button class="buy-btn up-buy" data-up="${u.id}" ${max || short ? 'disabled' : ''}>${max ? 'MAX' : short ? `あと${yen(cost - s.money)}` : `${yen(cost)}で強化`}</button>
    </div>`;
  }).join('');
  const named = MACHINE_COLORS.find((c) => c.hex === paint.color);
  const same = paint.color === m.color, pshort = SHOP.repaintCost > s.money;
  return `${pageHead({ title: '設備強化', ic: 'machine', back: `#machine-${id}`, right: locPill(`${m.name}・${findLocation(m.locationId).name}`) })}
  <div class="op-page">
    <section class="wcard up-sum">
      <span class="up-sum-art" id="up-art">${machineSVG({ ...m, color: paint.color })}</span>
      <span class="up-sum-main">
        <small>強化レベル</small>
        <b class="up-sum-lv">${sum.upgradeLv}<small> / ${total}</small></b>
        <span class="up-sum-bar"><i style="width:${(sum.upgradeLv / total) * 100}%"></i></span>
        <span class="up-chips">${chips || '<small class="muted">まだ強化していません</small>'}</span>
        <small class="muted">維持費 ${yen(up.total)}/日</small>
      </span>
    </section>
    <div class="up-grid">${cards}</div>
    <p class="muted small up-note">強化1レベルごとに、維持費が1日 ${yen(UPKEEP.maintenancePerLevel)} 増えます</p>
    <h2 class="sec-ttl">本体の色を変える</h2>
    <section class="wcard up-paint">
      <span class="up-paint-art">${machineSVG({ ...m, color: paint.color }, { compact: true })}</span>
      <div class="up-paint-side">
      <div class="up-paint-head"><b>${named ? named.name : 'オリジナル'}</b>${same ? '<small>いまの色</small>' : ''}</div>
      <div class="swatches" id="up-swatches">${MACHINE_COLORS.map((c) => `<button type="button" class="sw" style="--c:${c.hex}" data-color="${c.hex}" aria-pressed="${c.hex === paint.color}" aria-label="${c.name}"></button>`).join('')}
        <label class="sw custom" aria-label="自由に選ぶ"><input type="color" id="up-custom" value="${paint.color || '#4aa8f0'}"><span>＋</span></label></div>
      </div>
      <button class="btn primary up-paint-go" data-paint ${same || pshort ? 'disabled' : ''}>${same ? '色を選んでください' : pshort ? `あと${yen(SHOP.repaintCost - s.money)}` : `${yen(SHOP.repaintCost)}で塗り替える`}</button>
    </section>
  </div>`;
}

export function mountUpgrade(el, s, id) {
  el.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => {
    if (buyUpgrade(id, b.dataset.up)) { se('success'); toast('強化しました'); } else se('error');
  }));
  const rerender = () => { el.innerHTML = renderUpgrade(getState(), id); mountUpgrade(el, getState(), id); };
  const pick = (hex) => { paint.color = hex; const y = document.getElementById('scroller')?.scrollTop; rerender(); if (y != null) document.getElementById('scroller').scrollTop = y; };
  el.querySelectorAll('#up-swatches [data-color]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.color)));
  el.querySelector('#up-custom')?.addEventListener('change', (e) => pick(e.target.value));
  el.querySelector('[data-paint]')?.addEventListener('click', () => {
    if (repaintMachine(id, paint.color)) { se('success'); toast('塗り替えました'); } else se('error');
  });
}

