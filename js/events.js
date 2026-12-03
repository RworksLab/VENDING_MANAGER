// =============================================================
// イベント・天候（仕様書 11章）
// 日付とセーブごとの seed から決まるので、同じ日は何度開いても同じ内容になり、
// 先の予定もカレンダーに出せる（予告の日数は各イベントの announce）。
// =============================================================
import { EVENT_TABLES, GENRES, findLocation, findGenre, findRegion, regionOf } from './config.js';
import { dateKey } from './util.js';

// ---------- 再現できる乱数 ----------
function rng(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pickWeighted = (r, entries) => {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [k, w] of entries) { if ((x -= w) < 0) return k; }
  return entries[entries.length - 1][0];
};

const toDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (key, n) => dateKey(toDate(key).getTime() + n * 864e5);
const mmdd = (key) => key.slice(5);
const inRange = (md, from, to) => (from <= to ? md >= from && md <= to : md >= from || md <= to);
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);

// ---------- 1日分を作る（地域ごと。rid：'jp' | 'hi'） ----------
const T = (rid) => EVENT_TABLES[rid] || EVENT_TABLES.jp;
const sd = (seed, rid) => (rid === 'jp' ? `${seed}` : `${seed}|${rid}`);   // 日本は今までと同じ乱数
function weatherOf(seed, key, rid) {
  const r = rng(`${sd(seed, rid)}|w|${key}`);
  const id = pickWeighted(r, Object.entries(T(rid).byMonth[toDate(key).getMonth()]));
  return { id, ...T(rid).weather[id] };
}

// その日に始まるランダムイベント
function startsOn(seed, key, rid) {
  const r = rng(`${sd(seed, rid)}|e|${key}`);
  const out = [];
  const RANDOM = T(rid).random, LOCS = findRegion(rid).locations;
  const pool = RANDOM.map((e) => [e.id, e.weight]);
  if (r() < T(rid).chance.first) out.push(pickWeighted(r, pool));
  if (r() < T(rid).chance.second) {
    const id = pickWeighted(r, pool.filter(([k]) => !out.includes(k)));
    out.push(id);
  }
  return out.map((id) => {
    const def = RANDOM.find((e) => e.id === id);
    const fx = JSON.parse(JSON.stringify(def.effects));
    let target = '';
    if (fx.pick === 'genre') { const g = GENRES[Math.floor(r() * GENRES.length)]; fx.genre = { [g.id]: fx.value }; target = g.name; }
    if (fx.pick === 'location') { const l = LOCS[Math.floor(r() * LOCS.length)]; fx.sales = { [l.id]: fx.value }; target = l.name; }
    if (fx.pick === 'product') { fx.drink = fx.value; fx.drinkR = r(); }   // どの商品かは、その時の商品一覧から決める（resolveEvents）
    delete fx.pick; delete fx.value;
    return { ...def, effects: fx, target, start: key, end: addDays(key, def.days - 1) };
  });
}

const MAX_DAYS = Math.max(...Object.values(EVENT_TABLES).flatMap((t) => t.random.map((e) => e.days)));
const cache = new Map();

/** その日の天候とイベント（予告の有無に関係なくすべて） */
export function dayInfo(seed, key, rid = 'jp') {
  const ck = `${seed}|${rid}|${key}`;
  if (cache.has(ck)) return cache.get(ck);
  const md = mmdd(key);
  const annual = T(rid).annual.filter((e) => inRange(md, e.from, e.to)).map((e) => {
    // 期間の初日を求める（予告の判定用）
    let start = key;
    for (let i = 1; i < 40 && inRange(mmdd(addDays(key, -i)), e.from, e.to); i++) start = addDays(key, -i);
    let end = key;
    for (let i = 1; i < 40 && inRange(mmdd(addDays(key, i)), e.from, e.to); i++) end = addDays(key, i);
    return { ...e, start, end, annual: true };
  });
  const random = [];
  for (let k = 0; k < MAX_DAYS; k++) {
    for (const ev of startsOn(seed, addDays(key, -k), rid)) if (ev.days > k) random.push(ev);
  }
  const info = { date: key, rid, weather: weatherOf(seed, key, rid), events: [...annual, ...random] };
  cache.set(ck, info);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return info;
}

/** today から見て予告済み（または開催中）のイベントだけ */
export const ANNOUNCE_DAYS = 7;   // イベントは1週間前から予定に出す
export function visibleEvents(info, today) {
  return info.events.filter((e) => e.start <= today || daysBetween(today, e.start) <= ANNOUNCE_DAYS);
}

// ---------- 効果をまとめる ----------
const mul = (maps, key) => maps.reduce((a, m) => a * (m?.all ?? 1) * (key ? m?.[key] ?? 1 : 1), 1);

/** 「SNSでバズり」の対象の商品。イベントが始まった日までに作られた商品から選ぶ（あとで商品を増やしても変わらない） */
export function drinkOf(s, e) {
  const until = toDate(e.start).getTime() + 12 * 3600000;   // 開始日の終わりまで
  const list = (s.products || []).filter((p) => (p.createdAt || 0) < until).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || (a.id < b.id ? -1 : 1));
  return list.length ? list[Math.floor(e.effects.drinkR * list.length)] : null;
}
/** 表示用：商品が対象のイベントに、対象の商品名を入れる */
export function resolveEvents(s, list) {
  return list.map((e) => {
    if (!e.effects.drink) return e;
    const p = drinkOf(s, e);
    return { ...e, target: p ? p.name : '', effects: { ...e.effects, drinkName: p ? p.name : '' } };
  });
}

/** その商品が今バズっている地域（なければ空） */
export function buzzRegions(s, p, at = Date.now()) {
  return Object.keys(EVENT_TABLES).filter((rid) => (rid === 'jp' || s.regions?.[rid]?.open) && factorsAt(s, at, rid).buzz(p.id));
}

/** その時刻に効く倍率をまとめた関数群 */
export function factorsAt(s, at = Date.now(), rid = 'jp') {
  const info = dayInfo(s.events?.seed ?? 0, dateKey(at), rid);
  const all = [info.weather.effects, ...info.events.map((e) => e.effects)];
  const pick = (k) => all.map((e) => e[k]).filter(Boolean);
  const num = (k) => all.reduce((a, e) => a * (e[k] ?? 1), 1);
  const plain = (maps, key) => maps.reduce((a, m) => a * (m[key] ?? 1), 1);
  // 特定の商品が話題（SNSでバズり）：その商品の人気が新発売のように100になる
  const drinks = new Set();
  for (const e of info.events) {
    const p = e.effects.drink && drinkOf(s, e);
    if (p) drinks.add(p.id);
  }
  return {
    info,
    buzz: (pid) => drinks.has(pid),   // SNSでバズり中（この地域で人気が100になる）
    traffic: (loc) => mul(pick('traffic'), loc),
    evening: (loc) => mul(pick('evening'), loc),
    sales: (loc) => plain(pick('sales'), loc),
    genre: (g) => plain(pick('genre'), g),
    temp: (t) => plain(pick('temp'), t),
    ecash: num('ecash'),
    elec: num('elec'),
    cost: num('cost'),
  };
}

/** 仕入れ単価の倍率（仕入れ応援セール） */
export const costRate = (s, at = Date.now()) => factorsAt(s, at, 'jp').cost;   // 仕入れは日本の倉庫
export const salePrice = (s, unitCost, at = Date.now()) => Math.round(unitCost * costRate(s, at));

// ---------- 表示用 ----------
const x = (v) => `×${Math.round(v * 100) / 100}`;
const locName = (id) => (id === 'all' ? '全エリア' : findLocation(id).name);

/** 効果を読める文に */
export function describe(fx) {
  const out = [];
  Object.entries(fx.traffic || {}).forEach(([k, v]) => v !== 1 && out.push({ up: v > 1, text: `${locName(k)}の人通り ${x(v)}` }));
  Object.entries(fx.evening || {}).forEach(([k, v]) => out.push({ up: v > 1, text: `18〜22時 ${locName(k)} ${x(v)}` }));
  Object.entries(fx.genre || {}).forEach(([k, v]) => out.push({ up: v > 1, text: `${findGenre(k).name}の需要 ${x(v)}` }));
  Object.entries(fx.temp || {}).forEach(([k, v]) => out.push({ up: v > 1, text: `${k === 'hot' ? 'HOT' : 'COLD'}の需要 ${x(v)}` }));
  Object.entries(fx.sales || {}).forEach(([k, v]) => out.push({ up: v > 1, text: `${locName(k)}の売上 ${x(v)}` }));
  if (fx.drink && fx.drinkName) out.push({ up: true, text: `${fx.drinkName}の人気が100に` });
  if (fx.ecash) out.push({ up: true, text: `電子マネー対応機の売れ行き ${x(fx.ecash)}` });
  if (fx.elec) out.push({ up: true, text: `電気代 ${Math.round((1 - fx.elec) * 100)}%オフ` });
  if (fx.cost) out.push({ up: true, text: `仕入れ単価 ${Math.round((1 - fx.cost) * 100)}%オフ` });
  return out;
}

/** その場所に効く今日の要素（自販機詳細の表示用） */
export function effectsForLocation(s, locId, at = Date.now()) {
  const f = factorsAt(s, at, regionOf(locId).id);
  const today = dateKey(at);
  const evs = resolveEvents(s, visibleEvents(f.info, today)).filter((e) => {
    const fx = e.effects;
    return fx.drinkName || fx.traffic?.[locId] || fx.traffic?.all || fx.evening?.[locId] || fx.evening?.all || fx.sales?.[locId] || fx.genre || fx.temp || fx.ecash || fx.elec || fx.cost;
  });
  return { weather: f.info.weather, events: evs, traffic: f.traffic(locId) * f.sales(locId) };
}

// ---------- イベント一覧（図鑑） ----------
/**
 * 起きたイベントを記録する（update の中で呼ぶ）。前回記録した日の翌日から今日まで、開いている地域ごとにさかのぼる。
 * st.events.seen = { jp: { イベントID: 初めて起きた日 }, hi: {...} }
 */
export function recordSeen(st, open) {
  const today = st.today.date || dateKey();
  const seen = (st.events.seen ||= {}), until = (st.events.seenUntil ||= {});
  for (const rid of open) {
    const box = (seen[rid] ||= {});
    const startAt = rid === 'jp' ? st.clock?.createdAt : st.regions?.[rid]?.openedAt;
    let key = until[rid] ? addDays(until[rid], 1) : dateKey(startAt || Date.now());
    if (daysBetween(key, today) > 400) key = addDays(today, -400);
    for (; key <= today; key = addDays(key, 1)) {
      for (const e of dayInfo(st.events.seed ?? 0, key, rid).events) if (!box[e.id]) box[e.id] = key;
    }
    until[rid] = today;
  }
}

/** 一覧用の効果の文（場所・ジャンル・商品が毎回変わるものは「どこか1つ」と書く） */
export function catalogEffects(def) {
  const fx = def.effects;
  if (fx.pick === 'location') return [{ up: fx.value > 1, text: `どこか1つのエリアの売上 ${x(fx.value)}` }];
  if (fx.pick === 'genre') return [{ up: fx.value > 1, text: `どれか1つのジャンルの需要 ${x(fx.value)}` }];
  if (fx.pick === 'product') return [{ up: true, text: 'どれか1つの商品の人気が100に' }];
  return describe(fx);
}
