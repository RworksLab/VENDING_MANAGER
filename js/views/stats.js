// =============================================================
// 経営ページ  #stats（仕様書 10章・13-6）
// 本日の収支、直近7日間、累計、商品別・自販機別ランキング
// =============================================================
import { REGIONS, machinesIn, fmtMoney, findRegion } from '../config.js';
import { balance, regionOpen, rateOf } from '../money.js';
import { findLocation } from '../config.js';
import { upkeepOf, upkeepDueToday } from '../sim.js';
import { drinkSVG, machineSVG } from '../render/art.js';
import { ill, icon } from '../icons.js';
import { esc, num, yen, dateKey } from '../util.js';
import { pageHead, regionChip } from './parts.js';
import { getState } from '../state.js';
import { achievementList, claimAchievement, chapterList, claimChapter } from '../rewards.js';
import { toast } from '../ui.js';
import { se } from '../audio.js';
import { coin } from '../icons.js';

function week(s, rid = 'jp') {
  let map;
  if (rid === 'jp') { map = Object.fromEntries(s.dailyHistory.map((d) => [d.date, d])); map[s.today.date] = s.today; }
  else map = s.regions?.[rid]?.days || {};
  const m = (v) => (rid === 'jp' ? num(v) : fmtMoney(rid, v).replace(/\.\d+$/, ''));
  const days = Array.from({ length: 7 }, (_, i) => {
    const t = Date.now() - (6 - i) * 864e5;
    const d = map[dateKey(t)] || {};
    const sales = d.sales || 0;
    return { label: i === 6 ? '今日' : `${new Date(t).getDate()}日`, sales, profit: sales - (d.cost || 0) - (d.upkeep || 0) };
  });
  const max = Math.max(1, ...days.map((d) => d.sales));
  return `<div class="week" role="img" aria-label="直近7日間の売上">${days.map((d, i) => `
    <div class="wk ${i === 6 ? 'today' : ''}"><span class="wk-v">${d.sales ? m(d.sales) : ''}</span>
      <span class="wk-bar"><i style="height:${Math.max(3, Math.round((d.sales / max) * 100))}%"></i></span><small>${d.label}</small></div>`).join('')}
  </div>`;
}

// 総資産：円と海外のお金を今日のレートで合わせたもの（海外に進出しているときだけ）
function worthOf(s) {
  // 総資産：円と海外のお金を今日のレートで合わせたもの（海外に進出しているときだけ）
  const abroad = REGIONS.filter((r) => r.id !== 'jp' && regionOpen(s, r.id));
  const worth = s.money + abroad.reduce((a, r) => a + balance(s, r.id) * rateOf(r.id), 0);
  return abroad.length ? `<section class="wcard worth">
      <small>総資産（今日のレートで円に換算）</small><b>${yen(Math.floor(worth))}</b>
      <span class="worth-rows"><span>${coin()}円 ${yen(s.money)}</span>${abroad.map((r) => `<span>${ill(r.icon, 'wr-ic')}${fmtMoney(r.id, balance(s, r.id))}<small>≈${yen(Math.floor(balance(s, r.id) * rateOf(r.id)))}</small></span>`).join('')}</span>
    </section>` : '';
}

export function render(s) {
  const rid = regionOpen(s, s.region || 'jp') ? s.region || 'jp' : 'jp';
  return rid === 'jp' ? renderJapan(s) : renderAbroad(s, rid);
}

// 海外の経営（その地域のお金で）
function renderAbroad(s, rid) {
  const R = findRegion(rid), b = s.regions?.[rid] || {};
  const m = (v) => fmtMoney(rid, v);
  const t = b.days?.[s.today.date] || { sales: 0, units: 0, cost: 0, upkeep: 0 };
  const todayProfit = t.sales - t.cost - t.upkeep;
  const profit = (b.totalSales || 0) - (b.totalCost || 0) - (b.totalUpkeep || 0);
  const ms = machinesIn(s, rid);
  const upDay = ms.reduce((a, x) => a + upkeepOf(x).total, 0);
  const due = b.upkeepDue?.date === s.today.date ? b.upkeepDue.amount : 0;
  const prods = s.products.filter((p) => p.abroad?.[rid]?.sold).sort((a, c) => c.abroad[rid].revenue - a.abroad[rid].revenue).slice(0, 5);
  const machs = [...ms].sort((a, c) => c.totalSales - a.totalSales);
  const rank = (i) => `<span class="rk rk${i + 1}">${i + 1}</span>`;
  return `${pageHead({ title: '経営', ic: 'chart', back: '#home', right: regionChip(s) })}
  <div class="op-page">
    ${worthOf(s)}
    <section class="wcard">
      <h2 class="wtitle">${ill(R.icon)}${esc(R.name)} 本日の収支</h2>
      <div class="pl">
        <div><small>売上</small><b>${m(t.sales)}</b></div>
        <div><small>仕入れ・送料</small><b>−${m(t.cost)}</b></div>
        <div><small>維持費</small><b>−${m(t.upkeep)}</b></div>
        <div class="pl-total"><small>利益</small><b class="${todayProfit < 0 ? 'warn-t' : 'ok-t'}">${m(todayProfit)}</b></div>
      </div>
      <p class="muted small">維持費は毎日0時に前日分をまとめて支払います（全${ms.length}台で1日 約${m(upDay)}）。今日の分：${m(due)}（明日支払い）</p>
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('bars')}直近7日間の売上</h2>
      ${week(s, rid)}
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('star')}累計</h2>
      <ul class="rows">
        <li><span>売上</span><b>${m(b.totalSales || 0)}</b></li>
        <li><span>販売本数</span><b>${num(b.totalUnits || 0)}本</b></li>
        <li><span>仕入れ・送料</span><b>−${m(b.totalCost || 0)}</b></li>
        <li><span>維持費</span><b>−${m(b.totalUpkeep || 0)}</b></li>
        <li><span>営業利益</span><b class="${profit < 0 ? 'warn-t' : 'ok-t'}">${m(profit)}</b></li>
        <li><span>設備投資（自販機・場所・強化）</span><b>${m(b.totalInvest || 0)}</b></li>
        <li><span>進出権</span><b>${yen(R.unlockYen)}</b></li>
      </ul>
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('cup')}商品別 売上ランキング</h2>
      ${prods.length ? `<ol class="rank">${prods.map((p, i) => `<li>${rank(i)}<span class="rk-art">${drinkSVG(p)}</span>
        <span class="rk-main"><b>${esc(p.name)}</b><small>${num(p.abroad[rid].sold)}本</small></span><b>${m(p.abroad[rid].revenue)}</b></li>`).join('')}</ol>`
        : '<p class="muted small">まだ販売がありません</p>'}
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('machine')}自販機別 売上ランキング</h2>
      ${machs.length ? `<ol class="rank">${machs.map((x, i) => `<li>${rank(i)}<span class="rk-art mach">${machineSVG(x, { compact: true })}</span>
        <span class="rk-main"><b>${esc(x.name)}</b><small>${esc(findLocation(x.locationId).name)}・${num(x.totalUnits)}本</small></span><b>${m(x.totalSales)}</b></li>`).join('')}</ol>`
        : '<p class="muted small">まだ自販機がありません</p>'}
    </section>
    ${achievementsSection(s)}
  </div>`;
}

function renderJapan(s) {
  const t = s.today;
  const todayProfit = t.sales - (t.cost || 0) - (t.upkeep || 0);
  const st = s.stats;
  const profit = st.totalSales - (st.totalCost || 0) - (st.totalUpkeep || 0);
  const upDay = machinesIn(s, 'jp').reduce((a, m) => a + upkeepOf(m).total, 0);   // 経営ページの数字は日本のもの

  const prods = [...s.products].filter((p) => p.revenue).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const machs = [...machinesIn(s, 'jp')].sort((a, b) => b.totalSales - a.totalSales);
  const rank = (i) => `<span class="rk rk${i + 1}">${i + 1}</span>`;

  const worthCard = worthOf(s);
  return `${pageHead({ title: '経営', ic: 'chart', back: '#home', right: regionChip(s) })}
  <div class="op-page">
    ${worthCard}
    <section class="wcard">
      <h2 class="wtitle">${ill('barsBlue')}本日の収支</h2>
      <div class="pl">
        <div><small>売上</small><b>${yen(t.sales)}</b></div>
        <div><small>仕入れ</small><b>−${yen(t.cost || 0)}</b></div>
        <div><small>維持費</small><b>−${yen(t.upkeep || 0)}</b></div>
        <div class="pl-total"><small>利益</small><b class="${todayProfit < 0 ? 'warn-t' : 'ok-t'}">${yen(todayProfit)}</b></div>
      </div>
      <p class="muted small">維持費は毎日0時に前日分をまとめて支払います（全${machinesIn(s, 'jp').length}台で1日 約${yen(upDay)}）。今日の分：${yen(upkeepDueToday(s))}（明日支払い）</p>
    </section>
    ${achievementsSection(s)}
    <section class="wcard">
      <h2 class="wtitle">${ill('bars')}直近7日間の売上</h2>
      ${week(s)}
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('star')}累計</h2>
      <ul class="rows">
        <li><span>売上</span><b>${yen(st.totalSales)}</b></li>
        <li><span>販売本数</span><b>${num(st.totalUnits)}本</b></li>
        <li><span>仕入れ原価</span><b>−${yen(st.totalCost || 0)}</b></li>
        <li><span>維持費</span><b>−${yen(st.totalUpkeep || 0)}</b></li>
        <li><span>営業利益</span><b class="${profit < 0 ? 'warn-t' : 'ok-t'}">${yen(profit)}</b></li>
        <li><span>設備投資（自販機・場所・強化）</span><b>${yen(st.totalInvest || 0)}</b></li>
        <li><span>営業日数</span><b>${s.dailyHistory.length + 1}日目</b></li>
      </ul>
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('cup')}商品別 売上ランキング</h2>
      ${prods.length ? `<ol class="rank">${prods.map((p, i) => `<li>${rank(i)}<span class="rk-art">${drinkSVG(p)}</span>
        <span class="rk-main"><b>${esc(p.name)}</b><small>${num(p.sold - Object.values(p.abroad || {}).reduce((a, x) => a + x.sold, 0))}本</small></span><b>${yen(p.revenue)}</b></li>`).join('')}</ol>`
        : '<p class="muted small">まだ販売がありません</p>'}
    </section>
    <section class="wcard">
      <h2 class="wtitle">${ill('machine')}自販機別 売上ランキング</h2>
      <ol class="rank">${machs.map((m, i) => `<li>${rank(i)}<span class="rk-art mach">${machineSVG(m, { compact: true })}</span>
        <span class="rk-main"><b>${esc(m.name)}</b><small>${esc(findLocation(m.locationId).name)}・${num(m.totalUnits)}本</small></span><b>${yen(m.totalSales)}</b></li>`).join('')}</ol>
    </section>
  </div>`;
}

// ---------- 実績と報酬 ----------
const fmtA = (x, v) => (x.unit === '円' ? yen(v) : `${num(v)}${x.unit}`);
const achRow = (x, cur = 0) => `<li class="ach ${x.done ? 'done' : ''} ${x.claimed ? 'claimed' : ''}">
      <span class="ach-ic">${x.done ? ill('star') : ill('lock')}</span>
      <span class="ach-main"><b>${cur && x.chapter !== cur ? `<em class="ach-ch">第${x.chapter}章</em>` : ''}${esc(x.name)}</b><small>${esc(x.desc || `${fmtA(x, x.goal)}を達成`)}</small>
        ${x.done ? '' : `<span class="bar thin"><i style="width:${Math.round((x.value / x.goal) * 100)}%"></i></span><small class="ach-prog">${fmtA(x, x.value)} / ${fmtA(x, x.goal)}</small>`}</span>
      ${x.claimed ? '<em class="ach-got">受取済</em>'
        : x.done ? `<button class="btn primary ach-btn" data-claim="${x.id}">${coin()}${yen(x.reward)}</button>`
          : `<span class="ach-rw">${coin()}${yen(x.reward)}</span>`}
    </li>`;
const chHead = (c, open = false, badge = 0) => `<${c.locked ? 'div' : `button type="button" data-ch="${c.no}" aria-expanded="${open}"`} class="ch-head ${c.locked ? 'locked' : 'fold'} ${open ? 'open' : ''}">
    <span class="ch-no">第${c.no}章${badge ? `<i class="badge">${badge}</i>` : ''}${c.locked ? '' : `<span class="ch-chev">${icon('back')}</span>`}</span>
    <b>${c.locked ? `${icon('lock')}` : ''}${esc(c.title)}</b>
    ${c.locked ? `<small>第${c.no - 1}章をすべて達成すると始まります（${c.total}個）</small>`
      : `<span class="ch-prog"><span class="bar thin"><i style="width:${Math.round((c.done / c.total) * 100)}%"></i></span><small>${c.done}/${c.total}</small></span>`}
    <span class="ch-rw">${icon('star')}クリア報酬：自販機の柄「${esc(c.reward.name)}」${c.rewardClaimed ? '<em>受取済</em>' : ''}</span>
  </${c.locked ? 'div' : 'button'}>`;
// 章をクリアしたときの報酬（限定カラー）
const chClear = (c) => `<div class="ch-clear">
    <span class="ch-clear-art">${machineSVG({ name: '', modelId: 'standard', color: '#4aa8f0', pattern: c.reward.id, upgrades: {}, slots: Array.from({ length: 8 }, () => ({ item: null, stock: 0, price: 0 })) }, { compact: true })}</span>
    <span class="ch-clear-main"><small>第${c.no}章クリア！</small><b>自販機の柄「${esc(c.reward.name)}」</b><small>購入・塗り替えで選べるようになります</small></span>
    <button class="btn primary ch-clear-btn" data-claim-ch="${c.no}">受け取る</button>
  </div>`;
// 章ごとに折りたたむ。はじめは今の章と、受け取れる報酬がある章だけ開く
let openCh = null;
function achievementsSection(s) {
  const { chapters, current } = chapterList(s);
  const list = achievementList(s);
  const order = (x) => (x.done && !x.claimed ? 0 : !x.done ? 1 : 2);
  const sort = (arr) => [...arr].sort((a, b) => order(a) - order(b) || b.value / b.goal - a.value / a.goal);
  const ready = (c) => c.items.filter((x) => x.done && !x.claimed).length;
  openCh ||= new Set(chapters.filter((c) => !c.locked && (c.no === current.no || ready(c))).map((c) => c.no));
  const body = chapters.map((c) => {
    const open = !c.locked && openCh.has(c.no);
    return `${chHead(c, open, open ? 0 : ready(c))}${open ? `<ul class="ach-list">${sort(c.items).map((x) => achRow(x)).join('')}</ul>` : ''}`;
  }).join('');
  const clears = chapters.filter((c) => c.cleared && !c.rewardClaimed);
  const badge = list.filter((x) => x.done && !x.claimed).length + clears.length;
  return `<section class="wcard" id="ach">
    <h2 class="wtitle">${ill('star')}実績と報酬${badge ? `<i class="badge">${badge}</i>` : ''}</h2>
    ${clears.map(chClear).join('')}
    ${body}
  </section>`;
}

export function mount(el) {
  el.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => {
    const amt = claimAchievement(b.dataset.claim);
    if (amt) { se('buy'); toast(`報酬 ${yen(amt)} を受け取りました`); }
  }));
  el.querySelectorAll('[data-claim-ch]').forEach((b) => b.addEventListener('click', () => {
    const c = claimChapter(Number(b.dataset.claimCh));
    if (c) { se('success'); toast(`柄「${c.name}」を受け取りました`); }
  }));
  el.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => {
    const no = Number(b.dataset.ch);
    if (openCh.has(no)) openCh.delete(no); else openCh.add(no);
    el.querySelector('#ach').outerHTML = achievementsSection(getState());
    mount(el);
  }));
}
