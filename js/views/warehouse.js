// =============================================================
// 倉庫・仕入れ画面（仕様書 5章）：在庫 / 仕入れ / 履歴
// =============================================================
import { getState, machineSummary } from '../state.js';
import { purchase, lots, unitPrice } from '../actions.js';
import { findRegion, machinesIn, fmtMoney, shipFeeFor } from '../config.js';
import { regionOpen, rateOf, rateMood, balance } from '../money.js';
import { factorsAt } from '../events.js';
import { drinkSVG, machineSVG } from '../render/art.js';
import { icon, ill } from '../icons.js';
import { esc, num, yen, fmtDateTime } from '../util.js';
import { toast, openSheet, closeSheet, scrollPos, scrollToY, confirmDialog } from '../ui.js';
import { pageHead, regionChip } from './parts.js';
import { se } from '../audio.js';

// 倉庫は地域ごと（日本は円、海外は現地のお金で仕入れる）。カートも地域ごとに持つ
const ui = { tab: 'stock', rid: 'jp', cart: {}, carts: {} };
const useRegion = (s) => {
  const rid = regionOpen(s, s.region || 'jp') ? s.region || 'jp' : 'jp';
  if (rid !== ui.rid) { ui.carts[ui.rid] = ui.cart; ui.cart = ui.carts[rid] || {}; ui.rid = rid; }
  return rid;
};
// 補充画面の「倉庫で仕入れる」から来たら仕入れタブを開く
document.addEventListener('click', (e) => { if (e.target.closest('[data-buy-link]')) ui.tab = 'buy'; });
const money = (v) => fmtMoney(ui.rid, v);
const BUY_MAX = 999;   // 1品あたりの購入数の上限（3桁）

const unitOf = (s, p) => unitPrice(s, p, ui.rid);   // 日本はセール中の割引、海外はその日のレートで現地のお金に
const goodsTotal = (s) => Math.round(Object.entries(ui.cart).reduce((a, [id, q]) => { const p = s.products.find((x) => x.id === id); return a + (p ? unitOf(s, p) : 0) * q; }, 0) * 100) / 100;
const cartFee = () => shipFeeFor(findRegion(ui.rid), cartQty());
const cartTotal = (s) => Math.round((goodsTotal(s) + cartFee()) * 100) / 100;
const cartQty = () => Object.values(ui.cart).reduce((a, b) => a + b, 0);

function stockTab(s) {
  const list = lots(s, ui.rid);
  const rows = list.map((l) => {
    const p = s.products.find((x) => x.id === l.snap.productId);
    const old = !p || p.rev !== l.snap.rev;
    return `<div class="wh-row">
      <span class="wh-art">${drinkSVG(l.snap)}</span>
      <span class="wh-main"><b>${esc(l.snap.name)}${old ? '<em class="tag">旧仕様</em>' : ''}</b><small>仕入れ単価 ${money(l.unitCost)}</small></span>
      <span class="wh-qty">${num(l.qty)}<em>本</em></span>
    </div>`;
  }).join('');
  const machines = machinesIn(s, ui.rid).map((m) => {   // この地域の自販機
    const x = machineSummary(m);
    return `<a class="wh-mach" href="#refill-${m.id}">
      <span class="wh-mach-art">${machineSVG(m, { compact: true })}</span>
      <span><b>${esc(m.name)}</b><small>在庫 ${num(x.stock)} / ${num(x.capacity)}</small></span>
      <span class="wh-mach-go">${icon('refill')}補充</span>
    </a>`;
  }).join('');
  return `
    ${list.length ? `<section class="wcard"><div class="wh-list">${rows}</div></section>`
      : `<section class="wcard wh-empty">${ill('box')}<b>倉庫は空です</b><button class="btn primary" data-tab="buy">${icon('plus')}仕入れる</button></section>`}
    ${machines ? `<h2 class="sec-ttl">自販機へ補充</h2><div class="wh-machs">${machines}</div>` : ''}`;
}

// 仕入れ：3列の商品グリッド → 「カート」で追加 → カート画面で数量を調整して購入
// 上の「全商品一括」で全商品の本数をまとめて変えられる（全商品が同じ本数のときはその数を表示）
const commonQty = (s) => { const qs = s.products.map((p) => ui.cart[p.id] || 0); return qs.every((q) => q === qs[0]) ? qs[0] : null; };
function bulkBar(s) {
  const n = commonQty(s);
  return `<section class="wcard bulk">
      <span class="bulk-ttl">全商品一括</span>
      <div class="mini-step" data-bulk>
        <button type="button" data-bd="-1" aria-label="全商品を1本ずつ減らす" ${n === 0 ? 'disabled' : ''}>−</button>
        <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" value="${n ?? ''}" placeholder="−" aria-label="全商品の本数">
        <button type="button" data-bd="1" aria-label="全商品を1本ずつ増やす" ${n !== null && n >= BUY_MAX ? 'disabled' : ''}>＋</button>
      </div>
    </section>`;
}
function buyTab(s) {
  if (!s.products.length) return `<section class="wcard wh-empty">${ill('cup')}<b>商品がありません</b><a class="btn primary" href="#product-new">${icon('flask')}商品を開発する</a></section>`;
  // 商品ごとの在庫（倉庫は旧仕様の在庫もまとめて数える）
  const inWh = (p) => lots(s, ui.rid).filter((w) => w.snap?.productId === p.id).reduce((a, w) => a + (w.qty || 0), 0);
  const cards = s.products.map((p) => {
    const q = ui.cart[p.id] || 0;
    const wh = inWh(p);
    return `<div class="bcard ${q ? 'in' : ''}">
      <span class="bcard-art ${p.temp}">${drinkSVG(p)}<span class="bcard-wh ${wh ? '' : 'zero'}" title="倉庫の在庫">${ill('warehouse')}${num(wh)}</span></span>
      <b class="bcard-name">${esc(p.name)}</b>
      <span class="bcard-cost">${ui.rid === 'jp' && unitOf(s, p) < p.unitCost ? `<s>${yen(p.unitCost)}</s>` : ''}${money(unitOf(s, p))}<small>/本</small></span>
      <div class="mini-step" data-card="${p.id}">
        <button type="button" data-d="-1" aria-label="${esc(p.name)}を1本減らす" ${q ? '' : 'disabled'}>−</button>
        <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" value="${q}" aria-label="${esc(p.name)}の本数">
        <button type="button" data-d="1" aria-label="${esc(p.name)}を1本増やす" ${q >= BUY_MAX ? 'disabled' : ''}>＋</button>
      </div>
    </div>`;
  }).join('');
  const cr = factorsAt(s, Date.now(), ui.rid).cost;   // 仕入れ応援セール（地域ごと）
  const sale = cr < 1 ? `<p class="sale-banner">仕入れ応援セール中！ 仕入れ単価 ${Math.round((1 - cr) * 100)}%オフ</p>` : '';
  return `${sale}${bulkBar(s)}<div class="bgrid">${cards}</div>${cartBar(s)}`;
}

function cartBar(s) {
  const n = Object.keys(ui.cart).length;
  if (!n) return '<div id="cart-bar"></div>';
  const total = cartTotal(s);
  return `<div class="cart-space" id="cart-bar"><button class="cart-bar" data-cart>
    <span class="cart-ic">${icon('cart')}<i>${n}</i></span>
    <span><small>カート ${n}品・${num(cartQty())}本</small><b class="${total > balance(s, ui.rid) ? 'warn-t' : ''}">${money(total)}</b></span>
    <em>カートを見る ›</em>
  </button></div>`;
}

// 同じ送料で買える本数の上限（次に送料が上がる手前）
const feeEdge = (R, n) => (!R.shipFee ? Infinity : n <= R.shipBase ? R.shipBase : R.shipBase + Math.ceil((n - R.shipBase) / R.shipStep) * R.shipStep);
function cartBody(s) {
  const lines = Object.entries(ui.cart).map(([id, q]) => ({ p: s.products.find((x) => x.id === id), q })).filter((l) => l.p);
  if (!lines.length) return `<h2 class="sheet-title">カート</h2><p class="empty">カートは空です</p>`;
  const total = cartTotal(s), have = balance(s, ui.rid), short = total > have, fee = cartFee();
  const R = findRegion(ui.rid), over = R.buyMax && cartQty() > R.buyMax;
  const edge = Math.min(R.buyMax || Infinity, feeEdge(R, cartQty()));
  const note = over ? `1回に仕入れられるのは${num(R.buyMax)}本までです` : short ? '所持金が足りません'
    : fee && edge > cartQty() ? `あと${num(edge - cartQty())}本まで同じ送料` : `購入後 ${money(have - total)}`;
  return `<h2 class="sheet-title">${ui.rid === 'jp' ? '' : ill(R.icon, 'sec-ic')}${ui.rid === 'jp' ? '' : esc(R.name)}カート</h2>
    <div class="cart-list">${lines.map(({ p, q }) => `
      <div class="cart-row">
        <span class="wh-art">${drinkSVG(p)}</span>
        <span class="wh-main"><b>${esc(p.name)}</b><small>${money(unitOf(s, p))} / 本</small></span>
        <span class="cart-sub">${money(unitOf(s, p) * q)}</span>
        <div class="stepper" data-buy="${p.id}">
          <button type="button" class="st-btn" data-d="-1" aria-label="減らす">−</button>
          <input class="st-inp" type="number" inputmode="numeric" min="0" max="${BUY_MAX}" value="${q}" aria-label="購入数">
          <button type="button" class="st-btn" data-d="1" aria-label="増やす">＋</button>
          <button type="button" class="st-max" data-d="10">+10</button>
          <button type="button" class="st-del" data-del="${p.id}" aria-label="カートから削除">${icon('trash')}</button>
        </div>
      </div>`).join('')}
    </div>
    ${fee ? `<div class="cart-fee"><span>商品 ${money(goodsTotal(s))}</span><span>送料 ${money(fee)}</span></div>` : ''}
    <div class="rf-foot">
      <span><small>合計 ${num(cartQty())}本${R.buyMax ? ` / ${num(R.buyMax)}本` : ''}・${note}</small><b class="${short || over ? 'warn-t' : ''}">${money(total)}</b></span>
      <button class="btn primary" data-buy-go ${!total || short || over ? 'disabled' : ''}>購入する</button>
    </div>`;
}

function openCart(onChange) {
  let sheet;
  const draw = () => { sheet.querySelector('.cart-body').innerHTML = cartBody(getState()); };
  const setQty = (id, v) => {
    const q = Math.max(0, Math.min(BUY_MAX, Math.floor(Number(v) || 0)));
    if (q) ui.cart[id] = q; else delete ui.cart[id];
  };
  openSheet('<div class="cart-body"></div>', {
    onMount(el) {
      sheet = el;
      draw();
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.del) { delete ui.cart[b.dataset.del]; draw(); onChange(); return; }
        const box = b.closest('[data-buy]');
        if (box && b.dataset.d) { const id = box.dataset.buy; setQty(id, (ui.cart[id] || 0) + Number(b.dataset.d)); draw(); onChange(); return; }
        if ('buyGo' in b.dataset) {
          // 購入で画面が描き直されるため、先に表示を在庫タブへ切り替えておく
          const saved = ui.cart;
          ui.cart = {}; ui.tab = 'stock';
          const r = purchase(Object.entries(saved).map(([productId, qty]) => ({ productId, qty })), ui.rid);
          if (r.ok) { se('buy'); closeSheet(); toast(`${money(r.total)} で仕入れました`); }
          else { se('error'); ui.cart = saved; ui.tab = 'buy'; draw(); toast(r.reason === 'money' ? '所持金が足りません' : r.reason === 'max' ? `1回に仕入れられるのは${num(findRegion(ui.rid).buyMax)}本までです` : '数量を入力してください'); }
        }
      });
      el.addEventListener('change', (e) => {
        const box = e.target.closest('[data-buy]');
        if (box) { setQty(box.dataset.buy, e.target.value); draw(); onChange(); }
      });
    },
  });
}

function historyTab(s) {
  if (!s.purchaseHistory.length) return `<section class="wcard wh-empty">${ill('box')}<b>仕入れ履歴はまだありません</b></section>`;
  return `<section class="wcard"><ul class="hist">${s.purchaseHistory.map((h) => `
    <li><time>${fmtDateTime(h.at)}</time><span><b>${esc(h.name)}</b><small>${yen(h.unitCost)} × ${num(h.qty)}本</small></span><b>−${yen(h.total)}</b></li>`).join('')}</ul></section>`;
}

// 海外の仕入れ画面の上に出す今日のレート（円高だと仕入れが高い）
function rateNote(s) {
  if (ui.rid === 'jp') return '';
  const R = findRegion(ui.rid), mood = rateMood(ui.rid), r = rateOf(ui.rid);
  const tone = mood.word === '円安' ? 'ok-t' : mood.word === '円高' ? 'warn-t' : '';
  const say = mood.word === '円安' ? '仕入れが安い日' : mood.word === '円高' ? '仕入れが高い日' : 'ふつうの日';
  return `<section class="wcard rate-note">${ill(R.icon, 'sec-ic')}<span><small>今日のレート 1${esc(R.unit || 'ドル')} = ${yen(Math.round(r * 100) / 100)}</small><b class="${tone}">${mood.word}・${say}</b></span>
    <em>送料 ${money(R.shipFee)}〜</em></section>`;
}

export function render(s) {
  const rid = useRegion(s);
  const total = lots(s, rid).reduce((a, l) => a + l.qty, 0);
  const tabs = [['stock', '在庫'], ['buy', '仕入れ']];
  if (ui.tab !== 'buy') ui.tab = 'stock';
  return `${pageHead({ title: '倉庫', ic: 'warehouse', right: `${regionChip(s)}<span class="loc-pill">${ill('box')}${num(total)}本</span>` })}
  <div class="seg page-seg" role="tablist">${tabs.map(([id, t]) => `<button class="opt" data-tab="${id}" role="tab" aria-selected="${ui.tab === id}" aria-pressed="${ui.tab === id}">${t}</button>`).join('')}</div>
  <div id="wh-body">${ui.tab === 'buy' ? rateNote(s) + buyTab(s) : stockTab(s)}</div>`;
}

export function mount(el) {
  const redraw = () => { const y = scrollPos(); el.innerHTML = render(getState()); mount(el); scrollToY(y); };
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { ui.tab = b.dataset.tab; redraw(); }));
  const body = el.querySelector('#wh-body');   // 描画のたびに作り直される要素にだけ委譲する
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const card = b.closest('[data-card]');
    if (card) { setCard(card.dataset.card, (ui.cart[card.dataset.card] || 0) + Number(b.dataset.d)); return; }
    if (b.dataset.bd) {
      const st = getState(), cur = commonQty(st);
      // 本数がそろっていないときは、＋で一番多い商品に、−で一番少ない商品にそろえる
      const qs = st.products.map((p) => ui.cart[p.id] || 0);
      const base = cur ?? (Number(b.dataset.bd) > 0 ? Math.max(...qs) : Math.min(...qs) + 1);
      setAll(cur === null && Number(b.dataset.bd) > 0 ? base : base + Number(b.dataset.bd));
      return;
    }
    if ('cart' in b.dataset) openCart(redraw);
  });
  // 数字入力：3桁までの半角数字だけ受け付け、入力のたびにカートへ反映（フォーカスは保ったまま）
  body.addEventListener('input', (e) => {
    if (e.target.closest('[data-bulk]')) { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 3); if (e.target.value !== '') setAll(e.target.value); return; }
    const card = e.target.closest('[data-card]');
    if (!card) return;
    e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
    setCard(card.dataset.card, e.target.value, { keepInput: true });
  });
  body.addEventListener('focusin', (e) => { if (e.target.matches('.mini-step input')) e.target.select(); });
  body.addEventListener('focusout', (e) => {
    if (e.target.closest('[data-bulk]')) { syncBulk(true); return; }
    const card = e.target.closest('[data-card]');
    if (card) e.target.value = ui.cart[card.dataset.card] || 0;
  });

  // 全商品を同じ本数にする
  function setAll(v) {
    const q = Math.max(0, Math.min(BUY_MAX, Math.floor(Number(v) || 0)));
    getState().products.forEach((p) => setCard(p.id, q));
  }
  // 一括欄の表示をカートに合わせる（入力中は数字を書き換えない）
  function syncBulk(force = false) {
    const box = body.querySelector('[data-bulk]');
    if (!box) return;
    const inp = box.querySelector('input'), n = commonQty(getState());
    if (force || document.activeElement !== inp) inp.value = n ?? '';
    box.querySelector('[data-bd="-1"]').disabled = n === 0;
    box.querySelector('[data-bd="1"]').disabled = n !== null && n >= BUY_MAX;
  }
  function setCard(id, v, { keepInput = false } = {}) {
    const q = Math.max(0, Math.min(BUY_MAX, Math.floor(Number(v) || 0)));
    if (q) ui.cart[id] = q; else delete ui.cart[id];
    const box = body.querySelector(`[data-card="${id}"]`);
    const cardEl = box.closest('.bcard');
    if (!keepInput) box.querySelector('input').value = q;
    box.querySelector('[data-d="-1"]').disabled = !q;
    box.querySelector('[data-d="1"]').disabled = q >= BUY_MAX;
    cardEl.classList.toggle('in', !!q);
    body.querySelector('#cart-bar').outerHTML = cartBar(getState());
    syncBulk();
  }
}
