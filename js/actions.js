// =============================================================
// 在庫の操作（仕入れ・補充・回収）。すべて検証してから update() で反映する。
// 倉庫は「商品ID@版(rev)」ごとのロットで管理する。商品を編集すると版が上がり、
// 編集前に仕入れた在庫は旧仕様のロットとして別に残る（仕様書 3-4）。
// =============================================================
import { update, getState, snapshotOf } from './state.js';
import { MACHINE_MODELS, capOf, LOCATIONS, SHOP, BALANCE, upgradeOf, upgradeCost, findLocation, patternUnlocked, findRegion, machinesIn, fmtMoney, scaled, DONATIONS, PATTERNS, ACHIEVEMENTS, shipFeeFor } from './config.js';
import { addRegionStat, balance, spend, earn, ridOf, unlockedIn, regionSales, regionBox, regionOpen, allJapanOpen, rateOf } from './money.js';
import { makeMachine, addNotice } from './state.js';
import { clone, dateKey } from './util.js';
import { salePrice, factorsAt } from './events.js';

export const lotKey = (snap) => `${snap.productId}@${snap.rev}`;
export const slotCap = (m) => capOf(m);
const HISTORY_MAX = 300;

/** 地域の倉庫（日本は s.warehouse、海外は s.regions[rid].stock）。st は update の中の状態 */
export const whOf = (st, rid = 'jp') => (rid === 'jp' ? st.warehouse : (regionBox(st, rid).stock ||= {}));
const whRead = (s, rid) => (rid === 'jp' ? s.warehouse : s.regions?.[rid]?.stock || {});

/** 倉庫のロット一覧（数量 > 0） */
export function lots(s = getState(), rid = 'jp') {
  return Object.entries(whRead(s, rid)).filter(([, w]) => w.qty > 0).map(([key, w]) => ({ key, ...w }));
}

export const lotQty = (s, key, rid = 'jp') => whRead(s, rid)[key]?.qty || 0;

/**
 * 仕入れ単価（その地域のお金）。日本は円の単価（セール中は割引）。
 * 海外は円の単価をその日のレートで現地のお金にする（円高だと高く、円安だと安い）
 */
export function unitPrice(s, p, rid = 'jp', at = Date.now()) {
  if (rid === 'jp') return salePrice(s, p.unitCost, at);
  const v = p.unitCost * factorsAt(s, at, rid).cost / rateOf(rid, at);
  return Math.max(0.01, Math.round(v * 100) / 100);
}
const money2 = (v) => Math.round(v * 100) / 100;

/**
 * 仕入れ。cart = [{ productId, qty }]、rid：どこの倉庫に仕入れるか。お金が足りなければ何もしない。
 * 海外は送料（本数に応じた上乗せ）がかかる。戻り値: { ok, total, fee, reason }
 */
export function purchase(cart, rid = 'jp') {
  const s = getState(), R = findRegion(rid);
  const lines = cart
    .map(({ productId, qty }) => ({ p: s.products.find((x) => x.id === productId), qty: Math.floor(qty) }))
    .filter((l) => l.p && l.qty > 0);
  if (!lines.length) return { ok: false, reason: 'empty' };
  const qty = lines.reduce((a, l) => a + l.qty, 0);
  if (R.buyMax && qty > R.buyMax) return { ok: false, reason: 'max' };
  const price = (p) => unitPrice(s, p, rid);
  const goods = money2(lines.reduce((a, l) => a + price(l.p) * l.qty, 0));
  const fee = shipFeeFor(R, qty), total = money2(goods + fee);
  if (total > balance(s, rid)) return { ok: false, reason: 'money', total };

  update((st) => {
    const now = Date.now(), wh = whOf(st, rid);
    spend(st, rid, total);
    if (rid === 'jp') st.stats.totalCost = (st.stats.totalCost || 0) + total;
    else { const b = regionBox(st, rid); b.totalCost = money2((b.totalCost || 0) + total); addRegionStat(st, rid, dateKey(), 'cost', total); }
    for (const { p, qty } of lines) {
      const prod = st.products.find((x) => x.id === p.id);
      const snap = snapshotOf(prod);
      const key = lotKey(snap);
      const unit = price(prod);
      const lot = wh[key] || (wh[key] = { qty: 0, snap, unitCost: rid === 'jp' ? prod.unitCost : unit });
      lot.qty += qty;
      if (rid !== 'jp') continue;
      st.today.cost = (st.today.cost || 0) + unit * qty;
      st.purchaseHistory.unshift({ at: now, productId: prod.id, name: prod.name, qty, unitCost: unit, total: unit * qty });
    }
    st.purchaseHistory.length = Math.min(st.purchaseHistory.length, HISTORY_MAX);
  });
  return { ok: true, total, fee };
}

/**
 * 補充。plan = [{ slot, key, qty }]。
 * 空きスロットには key のロットを陳列し、陳列中のスロットには同じロットのみ追加できる。
 * 収納上限・倉庫の在庫を超える分は切り詰める。戻り値: 補充した本数
 */
/** 実績用：補充した日の連続記録と、全台満タンにした日 */
function trackRefill(st) {
  const today = dateKey();
  const r = st.stats.refill ||= { last: null, streak: 0, best: 0 };
  if (r.last !== today) {
    const y = new Date(); y.setDate(y.getDate() - 1);
    r.streak = r.last === dateKey(y.getTime()) ? r.streak + 1 : 1;
    r.last = today;
    r.best = Math.max(r.best, r.streak);
  }
  const full = st.machines.length && st.machines.every((m) => m.slots.every((sl) => sl.item && sl.stock >= slotCap(m)));
  const f = st.stats.fullDays ||= { last: null, count: 0 };
  if (full && f.last !== today) { f.last = today; f.count += 1; }
}

/** 実績用：使ったことのある本体の色 */
const trackColor = (st, color) => { st.stats.colorsUsed ||= []; if (color && !st.stats.colorsUsed.includes(color)) st.stats.colorsUsed.push(color); };

export function refill(machineId, plan) {
  let moved = 0;
  update((st) => {
    const m = st.machines.find((x) => x.id === machineId);
    if (!m) return;
    const cap = slotCap(m);
    const wh = whOf(st, ridOf(m.locationId));                       // 海外の自販機は現地の倉庫から補充する
    for (const { slot, key, qty } of plan) {
      const sl = m.slots[slot];
      const lot = wh[key];
      if (!sl || !lot || qty <= 0) continue;
      if (sl.item && lotKey(sl.item) !== key) continue;            // 別の商品は入れられない
      const n = Math.min(Math.floor(qty), cap - (sl.item ? sl.stock : 0), lot.qty);
      if (n <= 0) continue;
      if (!sl.item) {                                               // 空きスロットに陳列
        sl.item = clone(lot.snap);
        sl.stock = 0;
        const base = st.products.find((p) => p.id === lot.snap.productId)?.price ?? lot.snap.price ?? 130;
        const r = findRegion(ridOf(m.locationId));
        sl.price = r.dec ? Math.round(Math.round(base * r.scale / r.priceStep) * r.priceStep * 100) / 100 : base;   // 海外はその地域のお金に直す
      }
      sl.stock += n;
      lot.qty -= n;
      moved += n;
    }
    pruneWarehouse(st);
    if (moved) trackRefill(st);
  });
  return moved;
}

/** 回収。plan = [{ slot, qty, clear }]。clear で在庫 0 のスロットを空きにする。戻り値: 回収した本数 */
export function recall(machineId, plan) {
  let moved = 0;
  update((st) => {
    const m = st.machines.find((x) => x.id === machineId);
    if (!m) return;
    for (const { slot, qty, clear } of plan) {
      const sl = m.slots[slot];
      if (!sl?.item) continue;
      const n = Math.min(Math.floor(qty || 0), sl.stock);
      if (n > 0) {
        const key = lotKey(sl.item);
        const wh = whOf(st, ridOf(m.locationId));                   // 海外の自販機からは現地の倉庫へ戻す
        const lot = wh[key] || (wh[key] = { qty: 0, snap: clone(sl.item), unitCost: sl.item.unitCost });
        lot.qty += n;
        sl.stock -= n;
        moved += n;
      }
      if (clear && sl.stock === 0) { sl.item = null; sl.price = 0; }
    }
  });
  return moved;
}

/** まとめて満タン：陳列中のスロットを、同じロットの倉庫在庫で上限まで補充する計画を作る */
export function planFillAll(s, m) {
  const cap = slotCap(m);
  const left = {};
  return m.slots.map((sl, i) => {
    if (!sl.item) return null;
    const key = lotKey(sl.item);
    left[key] ??= lotQty(s, key, ridOf(m.locationId));
    const n = Math.min(cap - sl.stock, left[key]);
    left[key] -= n;
    return n > 0 ? { slot: i, key, qty: n } : null;
  }).filter(Boolean);
}

function pruneWarehouse(st) {
  for (const wh of [st.warehouse, ...Object.values(st.regions || {}).map((b) => b.stock || {})]) {
    for (const [k, w] of Object.entries(wh)) if (w.qty <= 0) delete wh[k];
  }
}

/** 陳列の並び替え：2つのスロットの中身（商品・在庫・価格）を入れ替える（仕様書 6-4） */
export function swapSlots(machineId, a, b) {
  if (a === b) return;
  update((st) => {
    const m = st.machines.find((x) => x.id === machineId);
    if (!m || !m.slots[a] || !m.slots[b]) return;
    [m.slots[a], m.slots[b]] = [m.slots[b], m.slots[a]];
  });
}

// ---------- 経営（STEP5） ----------
/** 次に買う自販機の値段（本体＋設置費用）。本体は持っている台数で変わる */
// ---------- 金額（その地域のお金） ----------
/** 次の1台の本体価格（その地域の台数で決まる） */
export const nextMachineBody = (s = getState(), rid = s.region || 'jp') =>
  scaled(rid, SHOP.machinePrices[Math.min(machinesIn(s, rid).length, SHOP.machinePrices.length - 1)]);
export const machinePriceAt = (locationId, s = getState()) => nextMachineBody(s, ridOf(locationId)) + findLocation(locationId).installCost;
export const relocateCost = (locationId) => {
  const rid = ridOf(locationId), v = findLocation(locationId).installCost * SHOP.relocateRate;
  return rid === 'jp' ? Math.round(v / 100) * 100 : Math.round(v);
};
export const upgradeCostFor = (m, upId, lv) => scaled(ridOf(m.locationId), upgradeCost(upId, lv));
export const repaintCostFor = (m) => scaled(ridOf(m.locationId), SHOP.repaintCost);

/** 設置場所の解放条件。戻り値 { ok, reason } */
export function canUnlock(s, locId) {
  const loc = findLocation(locId), rid = ridOf(locId);
  if (unlockedIn(s, rid).includes(locId)) return { ok: false, reason: '解放済み' };
  if (regionSales(s, rid) < loc.requiredSales) return { ok: false, reason: `累計売上 ${fmtMoney(rid, loc.requiredSales)} で解放` };
  if (balance(s, rid) < loc.unlockCost) return { ok: false, reason: '所持金が足りません' };
  return { ok: true };
}

export function unlockLocation(locId) {
  const s = getState();
  if (!canUnlock(s, locId).ok) return false;
  const loc = findLocation(locId), rid = ridOf(locId);
  update((st) => {
    spend(st, rid, loc.unlockCost);
    (rid === 'jp' ? st.unlockedLocations : regionBox(st, rid).unlocked).push(locId);
    if (rid === 'jp') st.stats.totalInvest = (st.stats.totalInvest || 0) + loc.unlockCost;
    else { const b = regionBox(st, rid); b.totalInvest = money2((b.totalInvest || 0) + loc.unlockCost); }
    addNotice(st, `新しい設置場所「${loc.name}」を解放しました`);
  });
  return true;
}

/** 自販機を購入して設置。戻り値：新しい自販機のID（失敗時 null） */
export function buyMachine(locId, color, pattern = null) {
  const s = getState();
  const rid = ridOf(locId);
  const cost = machinePriceAt(locId);
  if (!unlockedIn(s, rid).includes(locId) || machinesIn(s, rid).length >= BALANCE.maxMachines || balance(s, rid) < cost) return null;
  let id = null;
  update((st) => {
    const n = machinesIn(st, rid).length + 1;
    const m = makeMachine({ name: rid === 'jp' ? `${n}号機` : `${findRegion(rid).name}${n}号機`, locationId: locId, modelId: 'standard', color });
    if (pattern && patternUnlocked(st, pattern)) m.pattern = pattern;
    trackColor(st, color);
    if (st.tutorial?.step && st.tutorial.step !== 'done') m.open = false;   // チュートリアル中は「営業開始」まで止めておく
    st.machines.push(m);
    spend(st, rid, cost);
    if (rid === 'jp') st.stats.totalInvest = (st.stats.totalInvest || 0) + cost;
    else { const b = regionBox(st, rid); b.totalInvest = money2((b.totalInvest || 0) + cost); }
    addNotice(st, `${m.name}を${findLocation(locId).name}に設置しました`, { target: `#machine-${m.id}` });
    id = m.id;
  });
  return id;
}

export function relocate(machineId, locId) {
  const s = getState();
  const cost = relocateCost(locId);
  const m = s.machines.find((x) => x.id === machineId);
  const rid = ridOf(locId);
  if (!m || m.locationId === locId || ridOf(m.locationId) !== rid || !unlockedIn(s, rid).includes(locId) || balance(s, rid) < cost) return false;
  update((st) => {
    const mm = st.machines.find((x) => x.id === machineId);
    mm.locationId = locId;
    spend(st, rid, cost);
    if (rid === 'jp') st.stats.totalInvest = (st.stats.totalInvest || 0) + cost;
    else { const b = regionBox(st, rid); b.totalInvest = money2((b.totalInvest || 0) + cost); }
    addNotice(st, `${mm.name}を${findLocation(locId).name}へ移設しました`);
  });
  return true;
}

/** 本体の色を塗り替える（有料） */
export function repaintMachine(machineId, color, pattern = null) {
  const s = getState();
  const m = s.machines.find((x) => x.id === machineId);
  if (!m) return false;
  const rid = ridOf(m.locationId), cost = repaintCostFor(m);
  if (!color || (m.color === color && (m.pattern || null) === pattern) || balance(s, rid) < cost || !patternUnlocked(s, pattern)) return false;
  update((st) => {
    const mm = st.machines.find((x) => x.id === machineId);
    mm.color = color;
    mm.pattern = pattern;
    trackColor(st, color);
    spend(st, rid, cost);
  });
  return true;
}

export function buyUpgrade(machineId, upId) {
  const s = getState();
  const m = s.machines.find((x) => x.id === machineId);
  const lv = m?.upgrades[upId] ?? 0;
  const u = upgradeOf(upId);
  if (!m || lv >= u.maxLevel) return false;
  const rid = ridOf(m.locationId), cost = upgradeCostFor(m, upId, lv);
  if (balance(s, rid) < cost) return false;
  update((st) => {
    const mm = st.machines.find((x) => x.id === machineId);
    mm.upgrades[upId] = lv + 1;
    spend(st, rid, cost);
    if (rid === 'jp') st.stats.totalInvest = (st.stats.totalInvest || 0) + cost;
    else { const b = regionBox(st, rid); b.totalInvest = money2((b.totalInvest || 0) + cost); }
  });
  return true;
}

// ---------- 地域貢献 ----------
/** その地域で次に寄付できるプロジェクト（上から順に開く） */
export const nextDonation = (s, rid) => DONATIONS.filter((d) => d.region === rid).find((d) => !(s.donations || []).includes(d.id));
/** 寄付する：お礼に柄がもらえる */
export function donate(id) {
  const s = getState();
  const d = DONATIONS.find((x) => x.id === id);
  if (!d || nextDonation(s, d.region)?.id !== id || balance(s, d.region) < d.cost) return null;
  const p = PATTERNS.find((x) => x.id === d.pattern);
  update((st) => {
    spend(st, d.region, d.cost);
    (st.donations ||= []).push(d.id);
    addNotice(st, `「${d.name}」にご協力ありがとうございます！ お礼に柄「${p.name}」が使えるようになりました`, { target: '#contrib' });
  });
  return p;
}

// ---------- 海外進出 ----------
/** 実績の第1章をすべて達成したか */
const chapter1Done = (s) => ACHIEVEMENTS.filter((x) => x.chapter === 1).every((x) => (x.value(s) || 0) >= x.goal);

/** 海外進出権を買う条件 */
export function canOpenRegion(s, rid) {
  const r = findRegion(rid);
  if (regionOpen(s, rid)) return { ok: false, reason: '進出済み' };
  if (!allJapanOpen(s)) return { ok: false, reason: '日本の設置場所をすべて解放すると買えます' };
  if (!(s.achievements?.chapterClaimed || []).includes(1) && !chapter1Done(s)) return { ok: false, reason: '実績の第1章をクリアすると買えます' };
  if (s.money < r.unlockYen) return { ok: false, reason: '所持金が足りません' };
  return { ok: true };
}
/** 海外進出権を買う：その地域の最初のエリアが使えるようになる */
export function openRegion(rid) {
  const s = getState();
  if (!canOpenRegion(s, rid).ok) return false;
  const r = findRegion(rid);
  update((st) => {
    st.money -= r.unlockYen;
    st.stats.totalInvest = (st.stats.totalInvest || 0) + r.unlockYen;
    const b = regionBox(st, rid);
    b.open = true;
    b.openedAt = Date.now();   // イベント一覧は進出した日から数える
    if (!b.unlocked.includes(r.startLoc)) b.unlocked.push(r.startLoc);
    addNotice(st, `${r.name}に進出しました！ 円を${r.unit}に両替して自販機を置きましょう`, { type: 'location', target: '#shop' });
  });
  return true;
}
/**
 * 両替。from の地域のお金 amount を、今日のレートで to の地域のお金にする。受け取った額を返す
 * （日本↔海外のみ）
 */
export function exchange(from, to, amount) {
  const s = getState();
  const a = Math.min(balance(s, from), amount);
  if (a <= 0 || from === to) return 0;
  const fee = findRegion(from === 'jp' ? to : from).fxFee || 0;   // 両替手数料
  const yen = a * rateOf(from) * (1 - fee);
  const got = to === 'jp' ? Math.floor(yen) : Math.floor((yen / rateOf(to)) * 100) / 100;
  if (got <= 0) return 0;
  update((st) => {
    spend(st, from, a);
    earn(st, to, got);
    addNotice(st, `${fmtMoney(from, a)} を ${fmtMoney(to, got)} に両替しました`);
  });
  return got;
}

/** 自販機の営業を始める */
export function openMachine(id) {
  update((st) => { const m = st.machines.find((x) => x.id === id); if (m) m.open = true; });
}

/** チュートリアルの「初めての販売」：在庫のある枠から1本売る */
export function tutorialSale() {
  let r = null;
  update((st) => {
    const m = st.machines.find((x) => x.open && x.slots.some((sl) => sl.item && sl.stock > 0));
    if (!m) return;
    const sl = m.slots.find((x) => x.item && x.stock > 0);
    sl.stock -= 1;
    const yenAmt = sl.price;
    m.totalSales += yenAmt; m.totalUnits += 1;
    st.money += yenAmt;
    st.stats.totalSales += yenAmt; st.stats.totalUnits += 1;
    st.today.sales += yenAmt; st.today.units += 1;
    const bm = st.today.byMachine[m.id] || (st.today.byMachine[m.id] = { sales: 0, units: 0 });
    bm.sales += yenAmt; bm.units += 1;
    const p = st.products.find((x) => x.id === sl.item.productId);
    if (p) { p.sold += 1; p.revenue += yenAmt; }
    st.salesLog.unshift({ at: Date.now(), machineId: m.id, units: 1, sales: yenAmt });
    r = { name: sl.item.name, units: 1, sales: yenAmt, machineId: m.id };
  });
  return r;
}
