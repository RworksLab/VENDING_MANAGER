// =============================================================
// 起動・ルーティング・タブ
// 画面は location.hash で切り替える（#home, #machines, #machine-<id> …）
// =============================================================
import {
  createInitialState, migrate, touchClock, replaceState, update, subscribe, getState, setCommitHandler, addNotice,
} from './state.js';
import { loadBest, persist } from './storage.js';
import * as home from './views/home.js';
import * as machines from './views/machines.js';
import * as products from './views/products.js';
import * as more from './views/more.js';
import * as productEdit from './views/productEdit.js';
import * as warehouse from './views/warehouse.js';
import * as refillPage from './views/refill.js';
import * as arrangePage from './views/arrange.js';
import * as pricePage from './views/price.js';
import { initPreview } from './preview.js';
import * as contrib from './views/contrib.js';
import * as shop from './views/shop.js';
import * as stats from './views/stats.js';
import { preloadImages, collectGarbage } from './images.js';
import { runSimulation } from './sim.js';
import { factorsAt, dayInfo, visibleEvents, resolveEvents, recordSeen } from './events.js';
import * as eventsPage from './views/events.js';
import { SIM, fmtMoney, regionOf, findRegion, REGIONS, APP_VERSION } from './config.js';
import { balance, regionOpen, allJapanOpen } from './money.js';
import { dateKey, yen, num, esc } from './util.js';
import { coin, ill } from './icons.js';
import { sceneSVG, timeOfDay, groundColor } from './render/art.js';
import { closeSheet, openSheet, toast, scrollPos, scrollToY, trackAppHeight } from './ui.js';
import { registerSW, systemNotify, setBadge } from './notify.js';
import { initAudio, se } from './audio.js';
import { initCoach } from './coach.js';
import { noticeNewAchievements, noticeSupport, compensationFor, claimCompensation, markLogin } from './rewards.js';
import { initUpdateCheck } from './update.js';

const TABS = [
  { id: 'home', label: 'ホーム', icon: 'home' },
  { id: 'machines', label: '自販機', icon: 'machine' },
  { id: 'products', label: '商品開発', icon: 'cup' },
  { id: 'warehouse', label: '倉庫', icon: 'warehouse' },
  { id: 'shop', label: 'ショップ', icon: 'cart' },
];

// ルート名 → { tab, view }
function resolve(hash) {
  const h = hash.replace(/^#/, '') || 'home';
  if (h === 'product-new') return { tab: 'products', html: (s) => productEdit.render(s, 'new'), mount: (el, s) => productEdit.mount(el, s, 'new') };
  if (h.startsWith('product-edit-')) {
    const id = h.slice(13);
    return { tab: 'products', html: (s) => productEdit.render(s, id), mount: (el, s) => productEdit.mount(el, s, id) };
  }
  if (h.startsWith('machine-')) return { tab: 'machines', html: (s) => machines.renderDetail(s, h.slice(8)), mount: (el) => machines.mountDetail(el) };
  // 自販機の操作ページ（補充・回収／並び替え／価格変更）
  for (const [prefix, mod] of [['refill-', refillPage], ['arrange-', arrangePage], ['price-', pricePage],
    ['move-', { render: shop.renderMove, mount: shop.mountMove }], ['upgrade-', { render: shop.renderUpgrade, mount: shop.mountUpgrade }]]) {
    if (h.startsWith(prefix)) {
      const id = h.slice(prefix.length);
      return { tab: 'machines', html: (s) => mod.render(s, id), mount: (el, s) => mod.mount(el, s, id) };
    }
  }
  switch (h) {
    case 'machines': return { tab: 'machines', html: machines.renderList };
    case 'products': return { tab: 'products', html: products.render, mount: products.mount };
    case 'warehouse': return { tab: 'warehouse', html: warehouse.render, mount: warehouse.mount };
    // ショップは自販機に、経営・イベントはホームに統合
    case 'shop': return { tab: 'shop', html: shop.renderShop, mount: shop.mountShop };
    case 'buy-machine': return { tab: 'shop', html: shop.renderBuyMachine, mount: shop.mountBuyMachine };
    case 'contrib': return { tab: 'shop', html: contrib.render, mount: contrib.mount };
    case 'upgrades': return { tab: 'shop', html: shop.renderUpgrades };
    case 'areas': return { tab: 'shop', html: shop.renderAreas, mount: shop.mountAreas };
    case 'abroad': return { tab: 'shop', html: shop.renderAbroad, mount: shop.mountAbroad };
    case 'stats': return { tab: 'home', html: stats.render, mount: (el) => stats.mount(el) };
    case 'events': return { tab: 'home', html: eventsPage.render };
    case 'event-list': return { tab: 'home', html: eventsPage.renderList };
    case 'more': case 'settings': return { tab: 'home', html: more.renderSettings, mount: more.mountSettings };
    case 'notices': return { tab: 'home', html: more.renderNotices, mount: more.mountNotices };
    default: return { tab: 'home', html: home.render, mount: home.mount };
  }
}

const view = document.getElementById('view');
let lastHash = null;
let navStack = [];
const scrollMemo = {};   // 画面ごとの、離れたときのスクロール位置
let restoreY = null;     // 前の画面に戻ったときに復元する位置

function render() {
  const s = getState();
  if (!s) return;
  const r = resolve(location.hash);
  // 街並みの背景は自販機詳細だけ。他の画面は無地
  const m = location.hash.startsWith('#machine-') && s.machines.find((x) => `#machine-${x.id}` === location.hash);
  renderBackdrop(m ? m.locationId : null, factorsAt(s, Date.now(), m ? regionOf(m.locationId).id : 'jp').info.weather.id);
  const same = lastHash === location.hash;
  const y = scrollPos();
  renderHud(s);
  view.innerHTML = r.html(s);
  r.mount?.(view, s);
  document.querySelectorAll('.tabbar a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === r.tab ? 'page' : 'false'));
  scrollToY(same ? y : (restoreY ?? 0));
  restoreY = null;
  lastHash = location.hash;
  alignGround();
}

// 背景の地面（viewBox の y=470）を、自販機が立つ位置（.stage の下端）にそろえる
function alignGround() {
  const bg = document.getElementById('bg');
  const stage = view.querySelector('.stage');
  const k = Math.max(innerWidth / 900, 1);
  const ground = 560 - 90 * k;
  // 自販機は歩道（縁石より少し手前）に立つように、縁石を自販機の足もとより 22px 上に置く
  const top = stage ? stage.getBoundingClientRect().bottom + scrollPos() - 22 - ground : 0;
  bg.style.top = `${Math.round(top)}px`;
}
addEventListener('resize', alignGround);

function renderTabs() {
  document.querySelector('.tabbar').innerHTML = TABS.map((t) => `
    <a href="#${t.id}" data-tab="${t.id}">${ill(t.icon)}<span>${t.label}</span></a>`).join('');
}

// 背景の街並み（設置場所・時間帯が変わったときだけ描き直す）
let bgKey = '';
function renderBackdrop(locationId, weather) {
  const tod = timeOfDay();
  const key = locationId ? `${locationId}/${tod}/${weather}` : '';
  document.body.dataset.tod = tod;
  document.body.classList.toggle('scene-on', !!locationId);
  if (locationId) document.body.style.setProperty('--ground', groundColor(locationId, tod)); else document.body.style.removeProperty('--ground');
  if (key === bgKey) return;
  bgKey = key;
  document.getElementById('bg').innerHTML = locationId ? sceneSVG(locationId, tod, weather) : '';
}

// ヘッダー：左にアプリタイトル、右に所持金（未読のお知らせはホームの「設定」ボタンに件数を出す）
// 所持金は見ている地域のお金。倉庫・商品開発は日本の円で払うので円を出す
function renderHud(s) {
  const h = location.hash || '#home';
  // 自販機の画面は、その自販機の地域のお金を出す
  const mm = h.match(/^#(?:machine|upgrade|refill|price|move|arrange)-(.+)$/);
  const mach = mm && s.machines.find((x) => x.id === mm[1]);
  const rid = mach ? regionOf(mach.locationId).id : /^#(products|product)/.test(h) ? 'jp' : (s.region || 'jp');
  const r = findRegion(rid), v = balance(s, rid);
  document.getElementById('hud').innerHTML = `
    <a class="hud-title" href="#home">${ill('machine')}<span>自販機マネジャー</span></a>
    <div class="hud-right"><div class="hud-money ${v < 0 ? 'minus' : ''} ${rid === 'jp' ? '' : 'abroad'}">${rid === 'jp' ? coin() : ill(r.icon, 'hud-flag')}<b>${fmtMoney(rid, v).replace(/^−?\D/, (x) => (x.startsWith('−') ? '−' : ''))}</b><small>${r.unit}</small></div>
    <a class="hud-gear" href="#settings" aria-label="設定">${ill('gear')}</a></div>`;
}

async function boot() {
  renderTabs();
  setCommitHandler(persist);
  let s = null;
  try { s = migrate(await loadBest()); } catch { s = null; }
  if (!s) s = createInitialState();
  touchClock(s);
  collectGarbage(s);
  replaceState(s);
  subscribe(render);
  subscribe(watchNotices);
  render();
  watchNotices(getState());
  registerSW();
  initAudio();
  trackAppHeight();
  initUpdateCheck();
  document.body.classList.add('ready');
  // ラベル画像は本体の後から読み込み、揃ったら描き直す
  preloadImages(s).then((got) => got && render());
  tick({ welcome: true });
  initCoach(subscribe);
  showCompensation();                              // すでに遊んでいた人への補填（一度だけ）
  showAnnounce();                                  // 大型アップデートのお知らせ（一度だけ）
  subscribe(() => setTimeout(() => { markLogin(); noticeNewAchievements(); noticeSupport(); }, 0));   // 累計ログインは日付が変わったときも数える   // 実績（端末通知のみ）・救済のお知らせ
  markLogin();
  noticeNewAchievements();                            // 操作しながら進むチュートリアル
  initPreview();                                      // 確認用の公開だけに出るメニュー
  setInterval(() => tick(), 60 * 1000);   // 開いている間も1分ごとに販売を進める
}

// ---------- 通知（新しいお知らせを端末通知・トースト・バッジへ） ----------
const lastIds = {};
const IMPORTANT = new Set(['soldOut', 'trouble', 'location']);
// お知らせ一覧（notices）と端末通知用（alerts）の新着を、端末の通知・トーストに回す
function watchNotices(s) {
  const nf = s.notifications || {};
  const enabled = (n) => nf.enabled !== false && nf[n.type] !== false;
  for (const key of ['notices', 'alerts']) {
    const list = s[key] || [];
    if (!(key in lastIds)) { lastIds[key] = list[0]?.id ?? ''; continue; }
    const fresh = [];
    for (const n of list) { if (n.id === lastIds[key]) break; fresh.push(n); }
    if (!fresh.length) continue;
    lastIds[key] = list[0].id;
    fresh.filter(enabled).reverse().forEach((n) => {
      if (document.hidden) systemNotify(n);
      else if (IMPORTANT.has(n.type)) { se('notice'); toast(n.text); }
    });
  }
  setBadge(s.notices.filter((n) => !n.read).length);   // アプリのバッジはお知らせ一覧の未読だけ
}

// ---------- 販売処理の実行 ----------
function tick({ welcome = false } = {}) {
  const r = runSimulation();
  announceDay();
  if (!r.ticks) return;
  if (welcome && r.to - r.from >= SIM.welcomeBackMinutes * 60000 && r.units) showWelcome(r);
  else flashGains(r.gains);
}

// 日付が変わったら、その日の天気とイベントをお知らせに出す
function announceDay() {
  const s = getState();
  const open = REGIONS.filter((r) => regionOpen(s, r.id)).map((r) => r.id);
  if (open.some((rid) => s.events.seenUntil?.[rid] !== s.today.date)) update((st) => recordSeen(st, open));   // イベント一覧
  if (s.events.noticedDate === s.today.date) return;
  const list = REGIONS.filter((r) => regionOpen(s, r.id)).map((r) => {
    const info = dayInfo(s.events.seed, s.today.date, r.id);
    const evs = resolveEvents(s, visibleEvents(info, s.today.date)).map((e) => (e.target ? `${e.name}（${e.target}）` : e.name));
    return `${r.id === 'jp' ? '' : `【${r.name}】`}今日の天気は${info.weather.name}。${evs.length ? `イベント：${evs.join('・')}` : 'イベントはありません'}`;
  });
  update((st) => {
    st.events.noticedDate = st.today.date;
    list.forEach((t) => addNotice(st, t, { type: 'events', target: '#events' }));
  });
}

function showWelcome(r) {
  const mins = Math.round((r.to - r.from) / 60000);
  const span = mins >= 60 ? `${Math.floor(mins / 60)}時間${mins % 60 ? `${mins % 60}分` : ''}` : `${mins}分`;
  openSheet(`<div class="welcome">
    ${coin('wb-coin')}
    <h2 class="sheet-title">おかえりなさい</h2>
    <p class="muted">留守にしていた ${span} の売上です</p>
    <div class="wb-nums"><div><small>売上</small><b>+${yen(r.sales)}</b></div><div><small>販売本数</small><b>${num(r.units)}<em>本</em></b></div></div>
    ${Object.entries(r.abroad || {}).map(([rid, v]) => `<p class="wb-abroad">${ill(findRegion(rid).icon, 'wb-ic')} ${findRegion(rid).name}の売上 <b>${fmtMoney(rid, v, { sign: true })}</b></p>`).join('')}
    ${r.soldOut.length ? `<div class="wb-out"><b>売り切れ</b>${r.soldOut.slice(0, 6).map((x) => `<span>${esc(x)}</span>`).join('')}${r.soldOut.length > 6 ? `<span>ほか${r.soldOut.length - 6}件</span>` : ''}</div>` : ''}
    <button class="btn primary wide" data-close>OK</button></div>`);
  se('welcome');
}

// 大型アップデートのお知らせ（バージョン2.0.0・一度だけ。チュートリアル中は出さない）
const ANNOUNCE_ID = 'v2-hawaii';
function showAnnounce(force = false) {
  const s = getState();
  if (!s || document.querySelector('.popup-wrap')) return;
  if (!force && ((s.tutorial?.step && s.tutorial.step !== 'done') || (s.seenAnnounce || []).includes(ANNOUNCE_ID))) return;
  const seen = () => update((st) => { st.seenAnnounce = [...(st.seenAnnounce || []), ANNOUNCE_ID]; });
  const ready = allJapanOpen(s);
  const wrap = document.createElement('div');
  wrap.className = 'popup-wrap';
  wrap.innerHTML = `<div class="popup" role="dialog" aria-modal="true" aria-labelledby="an-title"><button type="button" class="popup-x" aria-label="閉じる">×</button><div class="announce">
    <div class="an-hero">${sceneSVG('waikiki', 'day', 'sunny').replace('class="scene-bg"', 'class="an-scene"').replace('viewBox="0 0 900 560" preserveAspectRatio="xMidYMax slice"', 'viewBox="0 120 900 360" preserveAspectRatio="xMidYMid slice"')}
      <span class="an-badge">${ill('hawaii', 'an-ic')}</span></div>
    <small class="an-ver">バージョン ${APP_VERSION}　大型アップデート</small>
    <h2 class="an-title" id="an-title">ハワイ登場！</h2>
    <p class="an-lead">日本を飛び出して、ハワイの街でも自販機経営ができるようになりました。</p>
    <ul class="an-list">
      <li>${ill('hawaii', 'an-li')}<span><b>ハワイに進出</b><small>日本の全エリア解放と実績の第1章クリアで、ショップに「ハワイ進出権」が出ます</small></span></li>
      <li>${coin('an-li')}<span><b>ドルと為替</b><small>ハワイの売上はドル。円とはその日のレートで両替できます</small></span></li>
      <li>${ill('cup', 'an-li')}<span><b>商品の人気</b><small>新発売ブーム・再ブーム・今週の流行で売れ行きが変わります</small></span></li>
      <li>${ill('star', 'an-li')}<span><b>実績の第2章と自販機の柄</b><small>章のクリアや地域貢献で、自販機の柄が集まります</small></span></li>
      <li>${ill('calendar', 'an-li')}<span><b>イベントがもっと多彩に</b><small>種類が増え、商品がSNSでバズることも。1週間先の予定とイベント一覧も見られます</small></span></li>
    </ul>
    <button class="btn primary wide" id="an-go">${ready ? 'ショップでハワイを見る' : 'はじめる'}</button></div></div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  const close = (go) => { seen(); wrap.classList.remove('show'); setTimeout(() => wrap.remove(), 200); if (go && ready) location.hash = '#shop'; };
  wrap.querySelector('#an-go').addEventListener('click', () => close(true));
  wrap.querySelector('.popup-x').addEventListener('click', () => close(false));
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(false); });
  se('welcome');
}


// すでに遊んでいた人への補填（一度だけ）
function showCompensation() {
  const c = compensationFor();
  if (!c) return;
  openSheet(`<div class="welcome">
    ${coin('wb-coin')}
    <h2 class="sheet-title">バランス調整のお詫び</h2>
    <p class="muted">遊びやすさを見直すため、自販機や設置場所の値段・売れるスピードを変更しました。前の値段で購入していた分の差額と、お詫びをお届けします。</p>
    <div class="wb-nums"><div><small>差額の払い戻し</small><b>+${yen(c.refund)}</b></div><div><small>お詫び</small><b>+${yen(c.bonus)}</b></div></div>
    <button class="btn primary wide" id="comp-get">${yen(c.total)} を受け取る</button></div>`, {
    onMount(sheet) {
      const get = () => { if (claimCompensation()) { se('buy'); toast(`${yen(c.total)} を受け取りました`); } closeSheet(); };
      sheet.querySelector('#comp-get').addEventListener('click', get);
      sheet.querySelector('.sheet-x')?.addEventListener('click', get);
    },
  });
}

// マップのピンから「+¥」を浮かび上がらせる
function flashGains(gains) {
  if (location.hash.startsWith('#home') || !location.hash) {
    if (Object.values(gains).some((v) => v > 0)) se('coin');
  }
  Object.entries(gains).forEach(([id, v]) => {
    const pin = document.querySelector(`.pin[href="#machine-${id}"]`);
    if (!pin || !v) return;
    const g = document.createElement('span');
    g.className = 'gain';
    const m = getState().machines.find((x) => x.id === id);
    g.textContent = fmtMoney(m ? regionOf(m.locationId).id : 'jp', v, { sign: true });
    pin.appendChild(g);
    setTimeout(() => g.remove(), 2200);
  });
}

// 画面の行き来を覚えておき、左上の「戻る」で直前の画面に戻す
// （下のタブで移動したら履歴はそこから数え直す。同じ画面に戻ってきたらその先は捨てる）
const TAB_IDS = TABS.map((t) => t.id);

function trackNav() {
  const h = location.hash || '#home';
  if (TAB_IDS.includes(h.slice(1))) {
    // タブの画面に、その先の画面から戻ってきたときもスクロール位置を復元する
    if (navStack.length > 1 && navStack[0] === h) restoreY = scrollMemo[h] ?? null;
    navStack = [h];
    return;
  }
  const i = navStack.lastIndexOf(h);
  if (i >= 0 && i < navStack.length - 1) restoreY = scrollMemo[h] ?? null;   // 前の画面に戻った
  navStack = i >= 0 ? navStack.slice(0, i + 1) : [...navStack, h];
}
trackNav();
// 地域の切り替え（日本・ハワイ）
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-region]');
  if (!t || t.dataset.region === getState().region) return;
  update((st) => { st.region = t.dataset.region; });
  se('tap');
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('.back-btn');
  if (!b || navStack.length < 2) return;   // 履歴がなければ各画面の既定の戻り先へ
  e.preventDefault();
  location.hash = navStack[navStack.length - 2];
});

// お知らせの「大型アップデート」をタップしたら、ポップアップをもう一度出す（画面はそのまま）
addEventListener('hashchange', (e) => {
  if (location.hash !== '#announce') return;
  e.stopImmediatePropagation();
  history.replaceState(null, '', lastHash || '#home');
  showAnnounce(true);
});
addEventListener('hashchange', () => { if (lastHash) scrollMemo[lastHash] = scrollPos(); trackNav(); closeSheet(); render(); });

// アプリに戻ってきたときに日付の切り替えを反映（STEP4 でここに放置分の販売処理を追加）
document.addEventListener('visibilitychange', () => {
  const s = getState();
  if (document.visibilityState !== 'visible' || !s) return;
  if (s.today.date !== dateKey()) update(touchClock);
  tick({ welcome: true });
});

boot();
