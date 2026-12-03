// =============================================================
// ショップ・自販機の購入・設置場所の変更・設備強化（仕様書 7章・8章・13-5）
// すべて別ページ：#shop / #buy-machine / #move-<id> / #upgrade-<id>
// =============================================================
import { getState, update, machineSummary } from '../state.js';
import { MACHINE_COLORS, PATTERNS, patternUnlocked, MACHINE_MODELS, LOCATIONS, BALANCE, TRAFFIC_WORD, UPGRADES, upgradeCost, findLocation, SHOP, UPKEEP, REGIONS, findRegion, fmtMoney, machinesIn, scaled, DONATIONS, unlockText } from '../config.js';
import { balance, ridOf, unlockedIn, regionOpen, rateOf, rateHistory, rateMood } from '../money.js';
import {
  canUnlock, unlockLocation, buyMachine, relocate, buyUpgrade, repaintMachine, machinePriceAt, relocateCost, nextMachineBody,
  upgradeCostFor, repaintCostFor, canOpenRegion, openRegion, exchange, nextDonation,
} from '../actions.js';
import { upkeepOf } from '../sim.js';

import { machineSVG } from '../render/art.js';
import { icon, ill } from '../icons.js';
import { esc, yen } from '../util.js';
import { toast, confirmDialog, openSheet, closeSheet } from '../ui.js';
import { pageHead, locPill, regionChip } from './parts.js';
import { startTour } from '../coach.js';
import { se } from '../audio.js';

const locLine = (l) => `<span class="loc-info"><small>人通り ${TRAFFIC_WORD[l.traffic]}・維持費 ${fmtMoney(ridOf(l.id), l.upkeepPerDay)}/日</small><small>相性：${esc(l.likes)}</small></span>`;

// ---------- ショップ ----------
// ---------- ショップ：自販機の購入＋4つの入口（強化・エリア解放・地域貢献・海外進出） ----------
const locItem = (s, l) => {
  const rid = ridOf(l.id), open = unlockedIn(s, rid).includes(l.id);
  const c = canUnlock(s, l.id);
  return `<li class="shop-loc ${open ? 'open' : ''}">
    <span class="sl-name">${ill('pin')}<b>${esc(l.name)}</b></span>
    ${locLine(l)}
    ${open ? `<em class="tag green-t">${icon('check')}解放済み</em>`
      : `<button class="buy-btn" data-unlock="${l.id}" ${c.ok ? '' : 'disabled'}>${c.ok ? `解放 ${unlockText(l)}` : `${icon('lock')}${unlockText(l)}`}</button>
         ${c.ok ? '' : `<small class="sl-req">${esc(c.reason)}</small>`}`}
  </li>`;
};
const upTotal = (m) => Object.values(m.upgrades).reduce((a, b) => a + b, 0);
const UP_MAX = () => UPGRADES.reduce((a, u) => a + u.maxLevel, 0);

export function renderShop(s) {
  const rid = s.region || 'jp', R = findRegion(rid);
  const fm = (v) => fmtMoney(rid, v);
  const ms = machinesIn(s, rid), opens = unlockedIn(s, rid);
  const full = ms.length >= BALANCE.maxMachines;
  const cheapest = Math.min(...opens.map((id) => machinePriceAt(id)));
  const hero = `<section class="wcard shop-hero">
    <span class="sh-art">${machineSVG({ name: '', modelId: 'standard', color: MACHINE_COLORS[0].hex, upgrades: {}, slots: Array.from({ length: MACHINE_MODELS.standard.slots }, () => ({ item: null, stock: 0, price: 0 })) }, { compact: true })}</span>
    <span class="sh-main">
      <b class="sh-ttl">自販機を購入</b>
      <span class="sh-count">${Array.from({ length: BALANCE.maxMachines }, (_, i) => `<i class="${i < ms.length ? 'on' : ''}"></i>`).join('')}<small>${ms.length}/${BALANCE.maxMachines}台</small></span>
      <span class="sh-price">${full ? '上限まで所有しています' : `${fm(cheapest)}〜<small>本体＋設置費用</small>`}</span>
    </span>
    ${full ? '<button class="buy-btn sh-btn" disabled>上限です</button>' : '<a class="buy-btn sh-btn" href="#buy-machine">購入する</a>'}
  </section>`;
  // 入口のボタン。sub は今の状況、badge は「今できることがある」印
  const lv = ms.reduce((a, m) => a + upTotal(m), 0);
  const canArea = R.locations.some((l) => canUnlock(s, l.id).ok);
  const next = nextDonation(s, rid);
  const tile = (href, ic, name, sub, badge = false) => `<a class="shop-tile" href="${href}">${ic}<span><b>${name}</b><small>${sub}</small></span>${badge ? '<i class="tile-dot"></i>' : ''}</a>`;
  return `${pageHead({ title: 'ショップ', ic: 'cart', right: regionChip(s) })}
  ${hero}
  <div class="shop-tiles">
    ${tile('#upgrades', ill('chart'), '自販機強化', ms.length ? `合計 Lv${lv}` : '自販機なし')}
    ${tile('#areas', ill('pin'), 'エリア解放', `${opens.length}/${R.locations.length} 解放`, canArea)}
    ${tile('#contrib', ill('star'), '地域貢献', next ? `次：${esc(next.name)}` : 'すべて協力済み')}
  </div>
  ${abroadSection(s, rid)}`;
}

// ---------- 海外進出・両替（ショップの下の別枠） ----------
//  日本：進出権の購入、または進出中の国への切り替え
//  海外：その国のお金と円の両替（よく使うので、ここで直接できる）
function abroadSection(s, rid) {
  if (rid !== 'jp') return `<h2 class="sec-ttl">${ill(findRegion(rid).icon, 'sec-ic')}両替</h2>${exchangeCard(s, rid)}
    <button class="btn ghost wide gd-open" data-guide>${icon('star')}${esc(findRegion(rid).name)}の遊び方を見る</button>`;
  const cards = REGIONS.filter((r) => r.id !== 'jp').map((r) => {
    if (regionOpen(s, r.id)) {
      return `<button class="wcard abroad-card open" data-region="${r.id}">${ill(r.icon, 'ab-flag')}<span class="ab-main"><b>${esc(r.name)}に進出中</b><small>所持金 ${fmtMoney(r.id, balance(s, r.id))}・両替は${esc(r.name)}のショップで</small></span><span class="sm-go">切り替え</span></button>`;
    }
    const c = canOpenRegion(s, r.id);
    return `<section class="wcard abroad-card">
      ${ill(r.icon, 'ab-flag')}
      <span class="ab-main"><b>${esc(r.name)}進出権</b><small>${esc(r.name)}の街で、エリアを解放しながら自販機を増やしていけます。売上は${r.unit}で貯まり、円とはその日のレートで両替します。</small></span>
      <button class="buy-btn ab-btn" data-open-region="${r.id}" ${c.ok ? '' : 'disabled'}>${yen(r.unlockYen)}で買う</button>
      ${c.ok ? '' : `<small class="sl-req">${esc(c.reason)}</small>`}
    </section>`;
  }).join('');
  return `<h2 class="sec-ttl">海外進出</h2>${cards}`;
}

// ---------- 自販機強化の一覧  #upgrades ----------
export function renderUpgrades(s) {
  const rid = s.region || 'jp';
  const ms = machinesIn(s, rid);
  const rows = ms.map((m) => `<a class="shop-mach" href="#upgrade-${m.id}"><span class="sm-art">${machineSVG(m, { compact: true })}</span>
      <span class="sm-main"><b>${esc(m.name)}<small>${esc(findLocation(m.locationId).name)}</small></b>
        <span class="sm-lv"><span class="bar"><i style="width:${(upTotal(m) / UP_MAX()) * 100}%"></i></span><small>Lv ${upTotal(m)}/${UP_MAX()}</small></span></span>
      <span class="sm-go">強化</span></a>`).join('');
  return `${pageHead({ title: '自販機強化', ic: 'chart', back: '#shop', right: regionChip(s) })}
  ${ms.length ? `<section class="wcard shop-machs">${rows}</section>` : '<p class="empty">自販機がありません。ショップで購入しましょう。</p>'}`;
}

// ---------- エリア解放  #areas ----------
export function renderAreas(s) {
  const rid = s.region || 'jp', R = findRegion(rid);
  const opens = unlockedIn(s, rid);
  const closed = R.locations.filter((l) => !opens.includes(l.id));
  const opened = R.locations.filter((l) => opens.includes(l.id));
  return `${pageHead({ title: 'エリア解放', ic: 'pin', back: '#shop', right: regionChip(s) })}
  ${closed.length ? `<section class="wcard"><h2 class="wtitle">${ill('pin')}まだ解放していない場所</h2><ul class="shop-locs">${closed.map((l) => locItem(s, l)).join('')}</ul></section>`
    : `<p class="ovs-lead">${esc(R.name)}の場所はすべて解放しました。</p>`}
  <section class="wcard"><h2 class="wtitle">${ill('pin')}解放済みの場所（${opened.length}/${R.locations.length}）</h2><ul class="shop-locs">${opened.map((l) => locItem(s, l)).join('')}</ul></section>`;
}
export const mountAreas = (el) => mountShop(el);

// ---------- 海外進出  #abroad ----------
export function renderAbroad(s) {
  const cards = REGIONS.filter((r) => r.id !== 'jp').map((r) => {
    if (!regionOpen(s, r.id)) {
      const c = canOpenRegion(s, r.id);
      return `<section class="wcard abroad-card">
        ${ill(r.icon, 'ab-flag')}
        <span class="ab-main"><b>${esc(r.name)}進出権</b><small>${esc(r.name)}の街で、エリアを解放しながら自販機を増やしていけます。売上は${r.unit}で貯まり、円とはその日のレートで両替します。</small></span>
        <button class="buy-btn ab-btn" data-open-region="${r.id}" ${c.ok ? '' : 'disabled'}>${yen(r.unlockYen)}で買う</button>
        ${c.ok ? '' : `<small class="sl-req">${esc(c.reason)}</small>`}
      </section>`;
    }
    return `<section class="wcard abroad-card open">${ill(r.icon, 'ab-flag')}<span class="ab-main"><b>${esc(r.name)}に進出中</b><small>所持金 ${fmtMoney(r.id, balance(s, r.id))}</small></span>
        ${(s.region || 'jp') === r.id ? '<em class="tag green-t">表示中</em>' : `<button class="sm-go" data-region="${r.id}">切り替え</button>`}</section>
      ${exchangeCard(s, r.id)}`;
  }).join('');
  return `${pageHead({ title: '海外進出', ic: 'pin', back: '#shop' })}
  <p class="ovs-lead">海外に進出すると、その国の街でもエリアを解放しながら自販機を増やせます。日本と海外の切り替えは、ホームのマップの下やショップの上でできます。</p>
  ${cards}`;
}
export const mountAbroad = (el) => mountShop(el);

/** 30日のレートの折れ線（点線は基準レート） */
function fxSpark(rid) {
  const R = findRegion(rid), h = rateHistory(rid, 30);
  const lo = Math.min(...h, R.rate) * 0.995, hi = Math.max(...h, R.rate) * 1.005;
  const W = 300, H = 56, x = (i) => (i / (h.length - 1)) * W, y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const d = h.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const up = h[h.length - 1] >= h[h.length - 2];
  return `<svg class="fx-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 ${y(R.rate)}H${W}" stroke="#aab4c7" stroke-width="1.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
    <path d="${d}" fill="none" stroke="${up ? '#e0592b' : '#3d8ef5'}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
const rateLabel = (rid, v = rateOf(rid)) => `1${findRegion(rid).unit} = ${v.toFixed(2)}円`;

/** 海外のショップ：両替 */
function exchangeCard(s, rid) {
  const R = findRegion(rid), r = rateOf(rid), mood = rateMood(rid);
  const yday = rateHistory(rid, 2)[0], chg = (r / yday - 1) * 100;
  const w = balance(s, rid);
  return `<section class="wcard fx-card">
    <div class="fx-rate">
      <span class="fx-now"><small>今日のレート</small><b>${rateLabel(rid, r)}</b>
        <span class="fx-chg ${chg >= 0 ? 'up' : 'down'}">前日比 ${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%</span></span>
      <em class="fx-mood ${mood.word === '円安' ? 'weak' : mood.word === '円高' ? 'strong' : ''}">${mood.word}</em>
    </div>
    ${fxSpark(rid)}
    <small class="fx-note">点線は基準（${rateLabel(rid, R.rate)}）。円高のときに${R.unit}を買い、円安のときに円へ戻すと得をします</small>
    <div class="fx-btns">
      <button class="btn ghost" data-fx="to" ${s.money > 0 ? '' : 'disabled'}>円 → ${R.unit}</button>
      <button class="btn ghost" data-fx="from" ${w > 0 ? '' : 'disabled'}>${R.unit} → 円</button>
    </div>
  </section>`;
}

/** 両替のシート：金額をボタンで選ぶ */
function openExchange(rid, dir) {
  const R = findRegion(rid), s = getState();
  const from = dir === 'to' ? 'jp' : rid, to = dir === 'to' ? rid : 'jp';
  const have = balance(s, from);
  const opts = dir === 'to'
    ? [50000, 100000, 500000, 1000000].filter((v) => v <= have).concat(have > 0 ? [have] : [])
    : [0.25, 0.5, 1].map((p) => Math.floor(have * p * 100) / 100).filter((v) => v > 0);
  const uniq = [...new Set(opts)];
  const r = rateOf(rid);
  const fee = R.fxFee || 0;
  const conv = (v) => (dir === 'to' ? Math.floor((v * (1 - fee) / r) * 100) / 100 : Math.floor(v * r * (1 - fee)));
  openSheet(`<h2 class="sheet-title">${dir === 'to' ? `円を${R.unit}に両替` : `${R.unit}を円に両替`}</h2>
    <p class="muted small">今日のレート：${rateLabel(rid, r)}・手数料 ${Math.round(fee * 100)}%　手持ち ${fmtMoney(from, have)}</p>
    <div class="fx-opts">${uniq.map((v, i) => `<button class="fx-opt" data-amt="${v}"><b>${fmtMoney(from, v)}</b><small>→ ${fmtMoney(to, conv(v))}</small>${i === uniq.length - 1 && dir === 'from' ? '<em>全部</em>' : dir === 'to' && v === have ? '<em>全部</em>' : ''}</button>`).join('')}</div>`, {
    onMount(sheet) {
      sheet.querySelectorAll('[data-amt]').forEach((b) => b.addEventListener('click', () => {
        const got = exchange(from, to, Number(b.dataset.amt));
        closeSheet();
        if (got) { se('buy'); toast(`${fmtMoney(to, got)} になりました`); } else se('error');
      }));
    },
  });
}

export function mountShop(el) {
  el.querySelector('[data-guide]')?.addEventListener('click', () => startTour('hawaii'));
  el.querySelectorAll('[data-fx]').forEach((b) => b.addEventListener('click', () => openExchange(getState().region, b.dataset.fx)));
  el.querySelectorAll('[data-open-region]').forEach((b) => b.addEventListener('click', async () => {
    const r = findRegion(b.dataset.openRegion);
    if (!(await confirmDialog({ title: `${r.name}進出権を買いますか？`, body: `${yen(r.unlockYen)} を支払います。${r.name}の最初のエリアが使えるようになります。`, ok: '買う' }))) return;
    if (openRegion(r.id)) { se('success'); update((st) => { st.region = r.id; }); startTour('hawaii'); } else se('error');
  }));
  el.querySelectorAll('[data-unlock]').forEach((b) => b.addEventListener('click', async () => {
    const l = findLocation(b.dataset.unlock);
    if (!(await confirmDialog({ title: `${l.name}を解放しますか？`, body: `${unlockText(l)} を支払います。解放すると自販機を設置できるようになります。`, ok: '解放する' }))) return;
    if (unlockLocation(l.id)) { se('success'); toast(`${l.name}を解放しました`); } else se('error');
  }));
}

// ---------- 設置場所を選ぶ（購入・移設で共用） ----------
function locPicker(s, { exclude, costOf, rid = s.region || 'jp' }) {
  return unlockedIn(s, rid).filter((id) => id !== exclude).map((id) => {
    const l = findLocation(id);
    const cost = costOf(id);
    const short = cost > balance(s, rid);
    return `<button class="pick-loc" data-loc="${id}" ${short ? 'disabled' : ''}>
      <span class="sl-name">${ill('pin')}<b>${esc(l.name)}</b></span>
      ${locLine(l)}
      <span class="pick-cost ${short ? 'warn-t' : ''}">${fmtMoney(rid, cost)}${short ? '<small>所持金不足</small>' : ''}</span>
    </button>`;
  }).join('') || '<p class="empty">選べる設置場所がありません。ショップで新しい場所を解放してください。</p>';
}

// 購入画面で選んでいる色（画面を離れても次に開いたとき同じ色）
// 柄の選択肢（章クリアで使えるようになる）
const patternPicker = (s, cur, attr) => `<div class="pat-row">
    <button type="button" class="pat" ${attr}="" aria-pressed="${!cur}">柄なし</button>
    ${PATTERNS.filter((p) => patternUnlocked(s, p.id)).map((p) => `<button type="button" class="pat pat-${p.id}" ${attr}="${p.id}" aria-pressed="${cur === p.id}">${p.name}</button>`).join('')}
    ${(() => { const n = PATTERNS.filter((p) => !patternUnlocked(s, p.id)).length; return n ? `<span class="pat locked">${icon('lock')}ほかに${n}種類<small>章のクリア・地域貢献で</small></span>` : ''; })()}
  </div>`;

let buyColor = MACHINE_COLORS[0].hex, buyPattern = null;
const previewSVG = (color, pattern = buyPattern) => machineSVG({ name: '新しい自販機', modelId: 'standard', color, pattern, upgrades: {},
  slots: Array.from({ length: MACHINE_MODELS.standard.slots }, () => ({ item: null, stock: 0, price: 0 })) });

export function renderBuyMachine(s) {
  const full = machinesIn(s, s.region || 'jp').length >= BALANCE.maxMachines;
  const named = MACHINE_COLORS.find((c) => c.hex === buyColor);
  return `${pageHead({ title: '自販機を購入', ic: 'machine', back: '#shop' })}
  <div class="op-page">
    ${full ? '<p class="note">所有できる上限に達しています</p>' : `<section class="wcard buy-color">
      <div class="bc-preview" id="bc-preview">${previewSVG(buyColor)}</div>
      <div class="bc-side"><h2 class="wtitle">本体の色<small id="bc-name">${named ? named.name : 'オリジナル'}</small></h2>
        <div class="swatches" id="bc-swatches">${MACHINE_COLORS.map((c) => `<button type="button" class="sw" style="--c:${c.hex}" data-color="${c.hex}" data-name="${c.name}" aria-pressed="${c.hex === buyColor}" aria-label="${c.name}"></button>`).join('')}
          <label class="sw custom" aria-label="自由に選ぶ"><input type="color" id="bc-custom" value="${buyColor}"><span>＋</span></label></div>
        <h3 class="lbl pat-lbl">柄</h3>${patternPicker(s, buyPattern, 'data-bpat')}</div>
    </section>
    <p class="ar-help">設置する場所を選んでください（本体 ${fmtMoney(s.region || 'jp', nextMachineBody(s))} ＋ 設置費用）</p>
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
  el.querySelectorAll('[data-bpat]').forEach((b) => b.addEventListener('click', () => {
    buyPattern = b.dataset.bpat || null;
    el.querySelector('#bc-preview').innerHTML = previewSVG(buyColor);
    el.querySelectorAll('[data-bpat]').forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.bpat || null) === buyPattern)));
  }));
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', async () => {
    const l = findLocation(b.dataset.loc);
    const cost = machinePriceAt(l.id);
    if (!(await confirmDialog({ title: `${l.name}に設置しますか？`, body: `${fmtMoney(ridOf(l.id), cost)}（本体＋設置費用）を支払います。設置後は倉庫から商品を補充してください。`, ok: '購入する' }))) return;
    const id = buyMachine(l.id, buyColor, buyPattern);
    if (id) { se('success'); location.hash = `#machine-${id}`; toast('自販機を設置しました'); } else se('error');
  }));
}

export function renderMove(s, id) {
  const m = s.machines.find((x) => x.id === id);
  if (!m) return '<p class="empty">自販機が見つかりません</p>';
  return `${pageHead({ title: '設置場所の変更', ic: 'machine', back: `#machine-${id}`, right: locPill(`${m.name}・${findLocation(m.locationId).name}`) })}
  <div class="op-page">
    <p class="ar-help">移設先を選んでください（移設費用は設置費用の${Math.round(SHOP.relocateRate * 100)}%）。在庫と並びはそのまま移ります。</p>
    <div class="pick-list">${locPicker(s, { exclude: m.locationId, costOf: relocateCost, rid: ridOf(m.locationId) })}</div>
  </div>`;
}

export function mountMove(el, s, id) {
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', async () => {
    const l = findLocation(b.dataset.loc);
    if (!(await confirmDialog({ title: `${l.name}へ移設しますか？`, body: `${fmtMoney(ridOf(l.id), relocateCost(l.id))} を支払います。`, ok: '移設する' }))) return;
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
const paint = { id: null, color: null, pattern: null };

export function renderUpgrade(s, id) {
  const m = s.machines.find((x) => x.id === id);
  if (!m) return '<p class="empty">自販機が見つかりません</p>';
  if (paint.id !== id) { paint.id = id; paint.color = m.color; paint.pattern = m.pattern || null; }
  const rid = ridOf(m.locationId), fm = (v) => fmtMoney(rid, v);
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
    const cost = max ? 0 : upgradeCostFor(m, u.id, lv), short = !max && cost > balance(s, rid);
    const L = UP_LOOK[u.id];
    return `<div class="up-card ${max ? 'max' : ''}" style="--c:${L.c};--bg:${L.bg}">
      ${rec === u.id && !max ? '<em class="up-rec">おすすめ</em>' : ''}
      <div class="up-top"><span class="up-ictile">${upIcon(u.id)}</span><span class="up-lv">Lv<b>${lv}</b>/${u.maxLevel}</span></div>
      <b class="up-name">${u.name}</b>
      <span class="up-what">${u.unit}</span>
      <span class="up-num">${effectWord(u, lv)}${max ? '' : `<i>→</i><b>${effectText(u, lv + 1)}</b>`}</span>
      <span class="up-meter">${Array.from({ length: u.maxLevel }, (_, k) => `<i class="${lv > k ? 'on' : lv === k && !max ? 'next' : ''}"></i>`).join('')}</span>
      <button class="buy-btn up-buy" data-up="${u.id}" ${max || short ? 'disabled' : ''}>${max ? 'MAX' : short ? `あと${fm(cost - balance(s, rid))}` : `${fm(cost)}で強化`}</button>
    </div>`;
  }).join('');
  const named = MACHINE_COLORS.find((c) => c.hex === paint.color);
  const same = paint.color === m.color && paint.pattern === (m.pattern || null), pcost = repaintCostFor(m), pshort = pcost > balance(s, rid);
  return `${pageHead({ title: '設備強化', ic: 'machine', back: `#machine-${id}`, right: locPill(`${m.name}・${findLocation(m.locationId).name}`) })}
  <div class="op-page">
    <section class="wcard up-sum">
      <span class="up-sum-art" id="up-art">${machineSVG({ ...m, color: paint.color, pattern: paint.pattern })}</span>
      <span class="up-sum-main">
        <small>強化レベル</small>
        <b class="up-sum-lv">${sum.upgradeLv}<small> / ${total}</small></b>
        <span class="up-sum-bar"><i style="width:${(sum.upgradeLv / total) * 100}%"></i></span>
        <span class="up-chips">${chips || '<small class="muted">まだ強化していません</small>'}</span>
        <small class="muted">維持費 ${fm(up.total)}/日</small>
      </span>
    </section>
    <div class="up-grid">${cards}</div>
    <p class="muted small up-note">強化1レベルごとに、維持費が1日 ${fm(scaled(rid, UPKEEP.maintenancePerLevel))} 増えます</p>
    <h2 class="sec-ttl">本体の色・柄を変える</h2>
    <section class="wcard up-paint">
      <span class="up-paint-art">${machineSVG({ ...m, color: paint.color, pattern: paint.pattern }, { compact: true })}</span>
      <div class="up-paint-side">
      <div class="up-paint-head"><b>${named ? named.name : 'オリジナル'}${paint.pattern ? `・${PATTERNS.find((p) => p.id === paint.pattern).name}` : ''}</b>${same ? '<small>いまの色</small>' : ''}</div>
      <div class="swatches" id="up-swatches">${MACHINE_COLORS.map((c) => `<button type="button" class="sw" style="--c:${c.hex}" data-color="${c.hex}" aria-pressed="${c.hex === paint.color}" aria-label="${c.name}"></button>`).join('')}
        <label class="sw custom" aria-label="自由に選ぶ"><input type="color" id="up-custom" value="${paint.color || '#4aa8f0'}"><span>＋</span></label></div>
      </div>
      <div class="up-paint-pat"><h3 class="lbl pat-lbl">柄</h3>${patternPicker(s, paint.pattern, 'data-upat')}</div>
      <button class="btn primary up-paint-go" data-paint ${same || pshort ? 'disabled' : ''}>${same ? '色か柄を選んでください' : pshort ? `あと${fm(pcost - balance(s, rid))}` : `${fm(pcost)}で塗り替える`}</button>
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
  el.querySelectorAll('[data-upat]').forEach((b) => b.addEventListener('click', () => { paint.pattern = b.dataset.upat || null; pick(paint.color); }));
  el.querySelector('[data-paint]')?.addEventListener('click', () => {
    if (repaintMachine(id, paint.color, paint.pattern)) { se('success'); toast('塗り替えました'); } else se('error');
  });
}

