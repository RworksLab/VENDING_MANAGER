// =============================================================
// イベントカレンダー  #events（仕様書 11-9）
// 今日の天気とイベント（効果つき）、7日先までの予定（予告されたものだけ）
// =============================================================
import { SCALE_NAME, EVENT_TABLES, findRegion } from '../config.js';
import { dayInfo, visibleEvents, resolveEvents, describe, daysBetween, catalogEffects } from '../events.js';
import { weatherIcon, ill } from '../icons.js';
import { esc, dateKey } from '../util.js';
import { pageHead, regionChip } from './parts.js';

const WD = ['日', '月', '火', '水', '木', '金', '土'];
const md = (key) => { const [, m, d] = key.split('-').map(Number); return `${m}/${d}`; };
const wd = (key) => { const [y, m, d] = key.split('-').map(Number); return WD[new Date(y, m - 1, d).getDay()]; };
const effList = (fx) => describe(fx).map((e) => `<li class="${e.up ? 'up' : 'down'}">${e.up ? '▲' : '▼'} ${esc(e.text)}</li>`).join('');

function eventCard(e, today) {
  const period = e.start === e.end ? '' : `${md(e.start)}〜${md(e.end)}`;
  const left = daysBetween(today, e.end);
  return `<article class="ev-card ${e.scale}">
    <div class="ev-top"><span class="ev-scale">${SCALE_NAME[e.scale]}</span><span class="ev-kind">${esc(e.kind)}</span>
      ${period ? `<span class="ev-period">${period}${left > 0 ? `（あと${left}日）` : '（最終日）'}</span>` : ''}</div>
    <b class="ev-name">${esc(e.name)}${e.target ? `<small>：${esc(e.target)}</small>` : ''}</b>
    <ul class="ev-fx">${effList(e.effects)}</ul>
  </article>`;
}

// ---------- イベント一覧（起きたものは効果つき、まだのものは？？？） ----------
const mdj = (v) => { const [m, d] = v.split('-').map(Number); return `${m}/${d}`; };
function catalogRow(def, first) {
  const period = def.from ? (def.from === def.to ? `毎年 ${mdj(def.from)}` : `毎年 ${mdj(def.from)}〜${mdj(def.to)}`) : `${def.days}日間`;
  if (!first) {
    return `<article class="ev-card cat unseen"><div class="ev-top"><span class="ev-scale">${SCALE_NAME[def.scale]}</span><span class="ev-kind">${esc(def.kind)}</span><span class="ev-period">${def.from ? period : ''}</span></div>
      <b class="ev-name">？？？</b><p class="cat-hint">まだ起きていません</p></article>`;
  }
  const fx = catalogEffects(def).map((e) => `<li class="${e.up ? 'up' : 'down'}">${e.up ? '▲' : '▼'} ${esc(e.text)}</li>`).join('');
  return `<article class="ev-card cat ${def.scale}"><div class="ev-top"><span class="ev-scale">${SCALE_NAME[def.scale]}</span><span class="ev-kind">${esc(def.kind)}</span><span class="ev-period">${period}</span></div>
    <b class="ev-name">${esc(def.name)}</b><ul class="ev-fx">${fx}</ul><p class="cat-hint">はじめて起きた日 ${md(first)}</p></article>`;
}
function listTab(s, rid) {
  const T = EVENT_TABLES[rid], seen = s.events.seen?.[rid] || {};
  const order = { large: 0, medium: 1, small: 2 };
  const sortDefs = (a) => [...a].sort((x, y) => (!!seen[y.id] - !!seen[x.id]) || order[x.scale] - order[y.scale]);
  const all = [...T.annual, ...T.random], got = all.filter((d) => seen[d.id]).length;
  return `<section class="wcard cat-sum first">${ill('calendar', 'sec-ic')}<span><small>${esc(findRegion(rid).name)}のイベント</small><b>${got} / ${all.length} 種類</b></span>
      <span class="bar"><i style="width:${(got / all.length) * 100}%"></i></span></section>
    <h2 class="sec-ttl">毎年のイベント</h2>${sortDefs(T.annual).map((d) => catalogRow(d, seen[d.id])).join('')}
    <h2 class="sec-ttl">ときどき起きるイベント</h2>${sortDefs(T.random).map((d) => catalogRow(d, seen[d.id])).join('')}`;
}

// イベント一覧のページ  #event-list
export function renderList(s) {
  return `${pageHead({ title: 'イベント一覧', ic: 'calendar', back: '#events', right: regionChip(s) })}
  <div class="op-page">${listTab(s, s.region || 'jp')}</div>`;
}

export function render(s) {
  return `${pageHead({ title: 'イベント', ic: 'calendar', back: '#home', right: regionChip(s) })}
  ${planTab(s)}`;
}

function planTab(s) {
  const seed = s.events.seed;
  const rid = s.region || 'jp';
  const today = s.today.date || dateKey();
  const info = dayInfo(seed, today, rid);
  const todays = resolveEvents(s, visibleEvents(info, today));
  const wxFx = effList(info.weather.effects);
  const upcoming = Array.from({ length: 7 }, (_, i) => {
    const key = dateKey(new Date(today.replace(/-/g, '/')).getTime() + (i + 1) * 864e5);
    const d = dayInfo(seed, key, rid);
    const evs = resolveEvents(s, visibleEvents(d, today));   // その日に開催中のものはすべて（続いているイベントも毎日出す）
    return `<li class="up-day">
      <span class="ud-date"><b>${md(key)}</b><small class="${['日', '土'].includes(wd(key)) ? 'we' : ''}">${wd(key)}</small></span>
      <span class="ud-wx">${weatherIcon(d.weather.id)}<small>${esc(d.weather.name)}</small></span>
      <span class="ud-evs">${evs.length ? evs.map((e) => `<em class="chip-ev ${e.scale}">${esc(e.name)}${e.target ? `：${esc(e.target)}` : ''}${e.start < key ? '（開催中）' : ''}</em>`).join('') : '<small class="muted">予定なし</small>'}</span>
    </li>`;
  }).join('');

  return `<div class="op-page">
    <section class="wcard today-ev">
      <div class="te-head">
        <span class="te-date"><b>${md(today)}</b><small>${wd(today)}曜日</small></span>
        <span class="te-wx">${weatherIcon(info.weather.id, 'big')}<b>${esc(info.weather.name)}</b></span>
      </div>
      ${wxFx ? `<ul class="ev-fx wx-fx">${wxFx}</ul>` : '<p class="muted small">天気による影響はありません</p>'}
    </section>
    <h2 class="sec-ttl sec-row">本日のイベント<a class="sec-link" href="#event-list">イベント一覧 ›</a></h2>
    ${todays.length ? todays.map((e) => eventCard(e, today)).join('') : `<section class="wcard wh-empty">${ill('calendar')}<b>本日のイベントはありません</b></section>`}
    <h2 class="sec-ttl">今後の予定</h2>
    <section class="wcard"><ul class="up-list">${upcoming}</ul></section>
    <p class="muted small">イベントは1週間先まで表示されます。</p>
  </div>`;
}
