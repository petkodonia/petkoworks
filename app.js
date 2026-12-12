/* ============================================================================
 * 펫코도니아 크루 업무 그룹웨어 · 프론트엔드 (SPA)
 * - 해시 라우터 26개 화면 + 인수인계
 * - 백엔드: Apps Script 웹앱 (/exec), 이름+PIN 로그인
 * ==========================================================================*/
'use strict';

var state = { token: '', user: null, date: todayStr(), me: null };

/* ------------------------------ utils ------------------------------ */
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function nowHM() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function addDays(s, n) {
  var p = s.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function weekdayKo(s) {
  if (!s) return '';
  var p = s.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  return ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
}
function monthOf(s) { return String(s || '').substring(0, 7); }
function daysInMonth(m) { var p = m.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
function minutes(t) { if (!t) return 0; var p = String(t).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
function hhmm(m) { m = Math.max(0, Math.round(m)); return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); }
function dateKo(s) { return s ? (+s.substring(5, 7)) + '월 ' + (+s.substring(8, 10)) + '일(' + weekdayKo(s) + ')' : ''; }
function nf(n) { return (n === null || n === undefined || n === '') ? '-' : n; }
function initial(name) { return (name || '?').substring(0, 1); }

/* v1.6.9 — 강아지 실사진 아바타.
 * 사진(사진URL)이 있으면 <img>로, 없으면(체리·모모 등) 이름 첫 글자로 폴백한다.
 * 사진이 깨져도 첫 글자가 아래에 깔려 있어 그대로 보인다.
 * dog = {이름, 사진URL} / opt = {w,h,r,bg,fg,cls} */
function dogAva(dog, opt) {
  opt = opt || {};
  var w = opt.w || 34, h = opt.h || w, r = (opt.r === undefined ? 10 : opt.r);
  var name = (dog && dog.이름) || '', url = dog && dog.사진URL;
  var base = 'width:' + w + 'px;height:' + h + 'px;border-radius:' + r + 'px;flex:0 0 ' + w + 'px';
  var cls = 'avatar' + (opt.cls ? ' ' + opt.cls : '');
  if (url) {
    return '<div class="' + cls + ' ph" style="' + base + '">' +
      '<span style="font-size:' + Math.max(11, Math.round(w * 0.36)) + 'px">' + esc(initial(name)) + '</span>' +
      '<img src="' + esc(url) + '" alt="' + esc(name) + '" loading="lazy" onerror="this.remove()"></div>';
  }
  if (opt.bg) base += ';background:' + opt.bg + ';color:' + (opt.fg || '#fff');
  return '<div class="' + cls + '" style="' + base + '">' + esc(initial(name)) + '</div>';
}
function money(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

function toast(msg, ms) {
  var t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._tm);
  t._tm = setTimeout(function () { t.hidden = true; }, ms || 2400);
}
function modal(html, cls) {
  var root = $('#modalRoot');
  root.innerHTML = '<div class="modal-bg" data-close="1"><div class="modal' + (cls ? ' ' + cls : '') + '">' + html + '</div></div>';
  root.querySelector('.modal-bg').addEventListener('click', function (e) {
    if (e.target.getAttribute('data-close')) closeModal();
  });
  return root.querySelector('.modal');
}
function closeModal() { $('#modalRoot').innerHTML = ''; }

/* ------------------------------ api ------------------------------ */
function apiUrl() {
  var q = new URLSearchParams(location.search).get('api');
  if (q) { localStorage.setItem('petko_api', q); }
  return (window.PETKO_API || localStorage.getItem('petko_api') || '').trim();
}
function setApiUrl(u) { localStorage.setItem('petko_api', (u || '').trim()); }

function ApiError(code, message) { this.code = code; this.message = message; }

/* v1.7.18 — 채팅·알림 요청이 진행 중이면 미리 데우기(prefetch)를 잠시 멈춘다.
 *  (첫 시작에 prefetch 10여 건이 채팅 요청을 뒤로 밀어내 "챗팅딜레이"로 느껴지던 원인) */
var API_URGENT = 0;
function apiIsUrgent(action) {
  var a = String(action || '');
  return a.indexOf('chat_') === 0 || a === 'notif_center';
}

function api(action, params) {
  var url = apiUrl();
  if (!url) return Promise.reject(new ApiError('no_api', '웹앱 주소가 설정되지 않았습니다.'));
  var urgent = apiIsUrgent(action);
  if (urgent) API_URGENT++;
  function release() { if (urgent && API_URGENT > 0) API_URGENT--; }
  var body = Object.assign({ action: action, token: state.token }, params || {});
  /* v1.6.1 — Apps Script 동시 호출·일시 오류(네트워크/5xx)는 한 번 더 시도한다. */
  function v161Fetch(tries) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    }).then(function (r) {
      if (!r.ok && tries > 0) throw new Error('HTTP ' + r.status);
      return r.json();
    }).catch(function (e) {
      if (tries <= 0) throw e;
      return new Promise(function (res) { setTimeout(res, 900); }).then(function () { return v161Fetch(tries - 1); });
    });
  }
  return v161Fetch(2).then(function (j) {
    release();
    if (!j.ok) {
      var PUBLIC = ['guardian', 'salon_consent', 'salon_consent_save'];
      if (['expired', 'bad_token', 'no_token'].indexOf(j.code) >= 0 && PUBLIC.indexOf(action) < 0) { signOut(true); }
      throw new ApiError(j.code, j.error || '오류가 발생했습니다.');
    }
    state.token = state.token || '';
    /* v1.5.1 — 쓰기 액션이면 화면 캐시를 전부 버려서 다음 그리기가 새 값을 바로 보여준다. */
    if (WRITE_ACTIONS[action]) cacheBust('');
    return j.data;
  }, function (e) { release(); throw e; });
}

function guard(promise) {
  return promise.catch(function (e) {
    if (e instanceof ApiError) {
      if (e.code === 'no_api') { renderSetup(); return null; }
      toast(e.message);
    } else {
      toast('연결 실패: ' + e.message);
    }
    throw e;
  }).catch(function (e) { console.warn(e); return null; });
}

/* ------------------------------ v1.5.1 즉시 렌더 캐시 (Stale-While-Revalidate) ------------------------------
 * 탭을 누르면 localStorage/메모리에 있는 지난 데이터를 "즉시(0ms)" 그리고,
 * 백그라운드에서 최신을 받아 값이 바뀌었을 때만 다시 그린다. 스피너로 화면을 막지 않는다. */
var MEM = {};
var CACHE_VER = 'v151_1';
var CACHE_MAX_AGE = 1000 * 60 * 60 * 6;   // 6시간 지난 값은 그리지 않는다

/** 쓰기(저장·결제·상태변경) 액션 — 성공하면 화면 캐시를 비운다. */
var WRITE_ACTIONS = {
  cart_add: 1, cart_update: 1, cart_pay: 1, cart_cancel: 1, service_use: 1, service_today: 1,
  pickdrop_assign: 1, pickdrop_auto: 1, pickdrop_complete: 1, pickdrop_note: 1, pickdrop_reopen: 1, pickdrop_geo_save: 1,
  pickdrop_service: 1, notice_read: 1,
  salon_book: 1, salon_status: 1, salon_record_save: 1, salon_consent_save: 1, salon_remind: 1,
  issue_save: 1, issue_review: 1, stock_move: 1, inventory_save: 1,
  master_save: 1, master_delete: 1, settings_save: 1, price_save: 1,
  body_save: 1, session_check: 1, admit: 1, media_save: 1, media_review: 1, media_upload: 1, media_approve: 1,
  media_feedback: 1, photogenic_set: 1, report_save: 1, report_approve: 1, report_send: 1,
  leave_new: 1, leave_confirm: 1, leave_assign: 1, leave_substitute_answer: 1,
  supply_save: 1, supply_review: 1, resign_save: 1, resign_review: 1, briefing_save: 1,
  dog_save: 1, owner_save: 1, staff_save: 1, shift_save: 1, shift_batch: 1, board_role: 1, board_assign: 1,
  task_toggle: 1, form_save: 1, form_review: 1, close_confirm: 1, close_save: 1, attendance_mark: 1,
  assign_save: 1, training_save: 1, handover_save: 1, onboarding_save: 1, peer_save: 1, company_save: 1,
  narrative_save: 1, voc_save: 1, quote_save: 1, quote_pay: 1, eval_period_set: 1, eval_discipline: 1
};

function cacheUser() {
  return String((state.user && (state.user.staff_id || state.user.이름)) || 'anon');
}
function cacheKey(action, params) {
  return 'pk' + CACHE_VER + ':' + cacheUser() + ':' + action + ':' + JSON.stringify(params || {});
}
function cacheRead(key) {
  if (MEM[key]) return MEM[key];
  try {
    var raw = localStorage.getItem(key);
    if (!raw) return null;
    var o = JSON.parse(raw);
    if (!o || o.v === undefined || o.v === null) return null;
    if (o.t && (Date.now() - o.t) > CACHE_MAX_AGE) { localStorage.removeItem(key); return null; }
    MEM[key] = o;
    return o;
  } catch (e) { return null; }
}
function cacheWrite(key, v) {
  var o = { t: Date.now(), v: v };
  MEM[key] = o;
  try {
    localStorage.setItem(key, JSON.stringify(o));
  } catch (e) {
    /* 용량 초과 — 이전 캐시를 비우고 한 번 더 */
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('pk') === 0) localStorage.removeItem(k);
      });
      MEM = {};
      localStorage.setItem(key, JSON.stringify(o));
    } catch (e2) { }
  }
}
function sameJson(a, b) {
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
}

/* 같은 요청이 이미 진행 중이면 그 약속을 재사용한다(중복 호출 제거). */
var INFLIGHT = {};
function apiOnce(action, params) {
  var key = cacheKey(action, params);
  if (INFLIGHT[key]) return INFLIGHT[key];
  var p = api(action, params).then(function (d) { delete INFLIGHT[key]; return d; }, function (e) { delete INFLIGHT[key]; throw e; });
  INFLIGHT[key] = p;
  return p;
}
function cacheBust(prefix) {
  Object.keys(MEM).forEach(function (k) { if (!prefix || k.indexOf(prefix) >= 0) delete MEM[k]; });
  try {
    Object.keys(localStorage).forEach(function (k) {
      if (k.indexOf('pk') === 0 && (!prefix || k.indexOf(prefix) >= 0)) localStorage.removeItem(k);
    });
  } catch (e) { }
}

/** 액션 이름이 들어간 캐시를 모두 버린다(쓰기 직후 화면 갱신용). */
function cacheBustAction(action) { cacheBust(':' + action + ':'); }

/**
 * swr(action, params, apply, opts)
 *  - 캐시가 있으면 apply(데이터, {cached:true}) 를 동기(0ms)로 먼저 호출
 *  - 이어서 api() 로 최신을 받아 바뀐 경우에만 apply(데이터, {cached:false})
 */
function swr(action, params, apply, opts) {
  opts = opts || {};
  var key = cacheKey(action, params);
  var hit = opts.noStore ? null : cacheRead(key);
  var painted = false;
  if (hit) {
    try { apply(hit.v, { cached: true, age: Date.now() - (hit.t || 0) }); painted = true; }
    catch (e) { console.warn('cache paint', e); painted = false; }
  }
  var p = apiOnce(action, params).then(function (d) {
    if (!d) return d;
    if (!opts.noStore) cacheWrite(key, d);
    if (painted && sameJson(hit.v, d) && !opts.forcePaint) return d;
    try { apply(d, { cached: false, age: 0 }); } catch (e2) { console.error(e2); }
    return d;
  });
  p.catch(function (e) {
    if (e instanceof ApiError) {
      if (e.code === 'no_api') { renderSetup(); return; }
      toast(e.message);
    } else if (e) {
      toast('연결 실패: ' + (e.message || e));
    }
  });
  return p;
}

/** 로그인 직후 주요 탭을 조용히 데워 둔다 — 다음 탭 클릭이 0ms 가 되도록. */
var PREFETCHED = '';
function prefetchCore() {
  /* v1.7.14 — 서약 게이트 전에는 화면을 미리 받지 않는다. */
  if (!state.token || !state.user || state.user.ndaSigned === false) return;
  /* v1.7.18 — 채팅 중에는 데우기를 하지 않는다(채팅 첫 로딩이 먼저다). */
  if ((location.hash || '').indexOf('#/chat') === 0) { PREFETCHED = ''; return; }
  /* 같은 사용자·같은 날짜에 두 번 돌지 않는다(탭 이동마다 재요청 방지). */
  var sig = cacheUser() + '|' + state.date;
  if (PREFETCHED === sig) return;
  PREFETCHED = sig;
  var exec = !!state.user.canExec;
  var dept = '유치원';
  try { dept = localStorage.getItem('petko_dept') || '유치원'; } catch (e) { }
  /* 지시 #19833 — 로그인 직후 유휴 시간에 이 화면들을 데워 둔다. 메뉴를 누르면 SWR 캐시로 0ms 표시. */
  var core = [
    ['board', { date: state.date }],
    ['admit', { date: state.date }],
    ['dogs', { q: '' }],
    ['media_board', { date: state.date, dept: dept }],
    ['pickdrop_map', { date: state.date }],
    ['cart_get', { status: '미결제' }],
    ['owners', { q: '' }]
  ];
  var list = exec
    ? [['exec_home', { date: state.date }], ['inventory', {}], ['salon_board', { date: state.date }]].concat(core)
    : core;
  /* v1.7.0 — 첫 화면(역할별 홈)이 쓰는 데이터도 함께 데운다. */
  list = list.concat([['handover', { date: state.date }]]);
  if (exec || (state.user && state.user.canLead)) list.push(['form_status', { date: state.date }]);
  var i = 0;
  var later = (typeof setTimeout === 'function') ? setTimeout : function (fn) { fn(); };
  function one(it) {
    var key = cacheKey(it[0], it[1]);
    var hit = cacheRead(key);
    if (hit && (Date.now() - (hit.t || 0)) < 45000) return;
    apiOnce(it[0], it[1]).then(function (d) {
      if (d) cacheWrite(key, d);
    }).catch(function () { });
  }
  function next() {
    if (i >= list.length) return;
    /* v1.7.18 — 채팅·알림 요청이 도는 동안은 비켜 준다. */
    if (API_URGENT > 0) { later(next, 700); return; }
    var a = list[i++];
    var b = list[i]; if (b) i++;
    one(a);
    if (b) { later(function () { one(b); }, 180); }
    later(next, 320);
  }
  /* 첫 화면(경영총괄/보드)이 먼저 그려진 뒤에 데운다 — 로그인 직후 체감을 방해하지 않게. */
  if (typeof requestIdleCallback === 'function') requestIdleCallback(function () { later(next, 200); }, { timeout: 2500 });
  else later(next, 900);
}

/** 경영총괄 계정이면 경영총괄 홈, 아니면 크루 보드로 들어간다. */
function defaultRouteForUser(user) {
  /* v1.7.0 — 직군·역할별 첫 화면: 경영 #/exec · 메디컬 #/medical-home · 팀장 #/lead · 크루 #/home */
  return v170HomeHash(user);
}

/* ------------------------------ auth ------------------------------ */
function signOut(silent) {
  state.token = ''; state.user = null; state.me = null;
  localStorage.removeItem('petko_token');
  /* v1.8.0 — APK 백그라운드 알림도 같이 정리(토큰을 남겨 두면 남의 알림이 올 수 있다). */
  pkNativeClearSession();
  try { localStorage.removeItem('pk_alert_seen'); PKALERT.seen = {}; PKALERT.primed = false; } catch (eS) { }
  try { cacheBust(''); } catch (e) { }
  location.hash = '#/login';
  if (!silent) toast('로그아웃되었습니다.');
}

function saveToken(t) { state.token = t; localStorage.setItem('petko_token', t); }

function boot() {
  if (new URLSearchParams(location.search).has('demo')) { hideBoot(); viewLogin(); return; }
  if (/^#\/(quote|guardian|consent|pay)\//.test(location.hash || '')) { hideBoot(); route(); return; }
  var saved = localStorage.getItem('petko_token');
  if (!apiUrl()) { renderSetup(); return; }
  if (!saved) { location.hash = '#/login'; route(); hideBoot(); return; }
  state.token = saved;
  api('me', {}).then(function (d) {
    state.user = d.user; state.me = d;
    pkNativeSession();
    hideBoot();
    if (!location.hash || location.hash === '#' || location.hash === '#/' || location.hash === '#/login') {
      location.hash = defaultRouteForUser(state.user);
    }
    route();
    prefetchCore();
  }).catch(function (e) {
    hideBoot();
    if (e.code === 'no_api') renderSetup();
    else { localStorage.removeItem('petko_token'); state.token = ''; location.hash = '#/login'; route(); }
  });
}
function hideBoot() { var b = $('#boot'); if (b) b.style.display = 'none'; }

function renderSetup() {
  hideBoot();
  $('#hdr').hidden = true; $('#side').hidden = true; $('#tabs').hidden = true;
  var v = $('#view'); v.hidden = false;
  v.innerHTML = '<div class="card" style="max-width:460px;margin:60px auto">' +
    '<div class="card-t"><span class="dot"></span>웹앱 주소 설정</div>' +
    '<p class="muted" style="margin-top:0">Apps Script 웹앱 <b>/exec</b> 주소를 넣어 주세요. 이 기기에만 저장됩니다.</p>' +
    '<label class="f"><input id="apiIn" type="text" placeholder="https://script.google.com/macros/s/.../exec" value="' + esc(localStorage.getItem('petko_api') || '') + '"></label>' +
    '<button class="btn primary block" id="apiSave">주소 저장</button></div>';
  $('#apiSave').onclick = function () {
    var u = $('#apiIn').value.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(u)) { toast('…/exec 주소를 정확히 넣어 주세요.'); return; }
    setApiUrl(u); location.href = location.pathname + location.search + '#/login'; location.reload();
  };
}

/* ------------------------------ shell ------------------------------ */
function showShell(on) {
  $('#hdr').hidden = !on; $('#tabs').hidden = !on;
  $('#side').hidden = !on;
  $('#view').hidden = false;
}

function paintShell(user) {
  if (!user) return;
  /* v1.7.6 — 모바일 1줄: 날짜는 '12/10(목)', 직책은 괄호 안 호칭을 떼어 짧게(지시 #21065). */
  var shortRole = String(user.호칭 || user.이름 || '').replace(/\([^)]*\)/g, '').trim() || String(user.이름 || '');
  $('#hdrName').textContent = shortRole;
  $('#hdrName').setAttribute('title', user.호칭 || user.이름 || '');
  var dk = dateKo(state.date);                       /* '12월 10일(목)' */
  var dm = String(dk || '').match(/^(\d+)월\s*(\d+)일(.*)$/);
  $('#hdrDate').textContent = dm ? (dm[1] + '/' + dm[2] + (dm[3] || '')) : dk;
  $('#hdrDate').setAttribute('title', dk);
  var eg = $('#sideExec');
  if (eg) eg.style.display = user.canExec ? '' : 'none';
  /* v1.7.3 — 사이드바 3단(대·중·소) 메뉴를 이 사용자 기준으로 그린다. */
  v173NavRender(user);
  /* v1.7.0 — 첫 탭·사이드바 홈을 직군별 첫 화면으로 */
  var homeHash = v170HomeHash(user);
  var hk = v170Role(user);
  /* v1.7.19 — 하단 메뉴바: 직무별 기본값 + 본인이 고른 탭(첫 탭·더보기 고정).
   *  경영지원은 영상피드·케어노트를 빼고 결재·근무·채팅·AI 로 채운다. */
  v1719TabsPaint(user);
  v1719PullSoon();
  var sh = $('#sideHome');
  if (sh) {
    sh.setAttribute('href', homeHash);
    sh.setAttribute('data-nav', hk === 'exec' ? 'exec' : (hk === 'lead' ? 'lead' : (hk === 'medical' ? 'medhome' : 'home')));
    sh.innerHTML = hk === 'exec' ? '🏠 경영총괄 홈' : (hk === 'lead' ? '🏠 팀장 홈' : (hk === 'medical' ? '🏠 메디컬 홈' : '🏠 내 홈'));
    sh.setAttribute('data-exec', hk === 'exec' ? '1' : '');
  }
  $$('#side a').forEach(function (a) {
    var lead = a.getAttribute('data-lead'), admin = a.getAttribute('data-admin'), photo = a.getAttribute('data-photo');
    var master = a.getAttribute('data-master'), exec = a.getAttribute('data-exec');
    a.style.display = (lead && !user.canLead) || (admin && !user.canAdmin) || (photo && !user.canPhoto) ||
      (master && !user.canMaster) || (exec && !user.canExec) ? 'none' : '';
  });
  /* v1.7.3 — 권한 없는 잎 · 빈 중분류 · 빈 대분류 정리 */
  v173NavPrune();
}

function setNav(key) {
  $$('[data-nav]').forEach(function (a) {
    a.classList.toggle('on', a.getAttribute('data-nav') === key || a.getAttribute('data-nav2') === key);
  });
}

/* ------------------------------ v1.7.14 사내 비밀유지 서약(NDA) 게이트 ------------------------------
 * 최초 1회: 로그인 직후 「사내 업무내용 유출 금지 및 비밀유지 서약서」를 전면에 띄우고
 *   동의 체크 + 전자서명(캔버스 또는 성명 확인)을 받는다. 서명은 서버(보안서약 탭)에 남고,
 *   이후 로그인부터는 게이트가 뜨지 않는다(state.user.ndaSigned).
 * 서약 본문이 바뀌면 NDA_DOC.version 과 CONFIG.NDA_VERSION 을 함께 올린다(구 서명자는 다시 서명).
 */
var NDA_DOC = {
  version: '1.0',
  title: '사내 업무내용 유출 금지 및 비밀유지 서약서',
  org: '주식회사 게코도니아 · 펫코도니아 토탈케어센터',
  intro: '본인은 주식회사 게코도니아(펫코도니아 토탈케어센터)의 구성원으로서, 재직 중과 퇴직 후에도 아래 사항을 준수할 것을 서약합니다.',
  items: [
    ['비밀유지의 범위',
     '업무상 알게 된 다음 정보를 업무상 비밀로 하며 재직 중은 물론 퇴직 후에도 누설하지 않습니다. 사내 운영 정보(근무표·인사·급여·평가·매출·거래처·계약 조건), 그룹웨어(펫코웍스·펫코포탈·펫코노트)의 화면과 자료, 보호자 및 반려견의 개인정보(연락처·주소·출입정보·건강·진료·촬영물), 진료·훈련·미용·재무·영업비밀과 미공개 사업 계획'],
    ['금지 행위',
     '위 정보를 무단으로 촬영·화면 캡처·복제·전송·게시하거나 외부에 유출하지 않고, 제3자에게 제공하지 않습니다. SNS·블로그·커뮤니티·메신저 게시도 포함합니다.'],
    ['업무 목적 외 사용 금지',
     '업무 수행에 필요한 범위에서만 사용하며, 승인 없이 개인 기기나 개인 클라우드·외부 저장소에 보관하지 않습니다.'],
    ['자료의 반납과 삭제',
     '퇴직 시 보유한 자료와 파일을 지체 없이 반납하거나 삭제하고, 그 사실을 회사에 확인합니다.'],
    ['예외',
     '법령에 따라 수사기관 등이 요구하는 경우와 회사의 사전 서면 승인을 받은 경우는 예외로 합니다.'],
    ['위반 시 책임',
     '위반 시 관련 법령(부정경쟁방지 및 영업비밀보호법, 개인정보 보호법)과 취업규칙에 따른 징계·손해배상 책임을 집니다.'],
    ['서약의 효력',
     '본 서약은 재직 기간과 퇴직 후에도 유효하며, 아래 전자서명으로 서약 사실을 확인합니다.']
  ]
};

function ndaGateNeeded() {
  return !!(state.token && state.user && state.user.ndaSigned === false);
}

function ndaGateHtml() {
  var u = state.user || {};
  var who = String(u.이름 || '') + ((u.팀 || u.파트) ? ' · ' + (u.팀 || u.파트) : '');
  return '<div class="nda-gate" id="ndaGate" role="dialog" aria-modal="true" aria-labelledby="ndaTitle">' +
    '<div class="nda-sheet">' +
    '<div class="nda-head"><div class="nda-org">' + esc(NDA_DOC.org) + '</div>' +
    '<h1 id="ndaTitle">' + esc(NDA_DOC.title) + '</h1>' +
    '<div class="nda-who">' + esc(who) + '<span class="nda-ver">v' + esc(NDA_DOC.version) + '</span></div></div>' +
    '<div class="nda-body"><div class="nda-intro">' + esc(NDA_DOC.intro) + '</div>' +
    '<ol class="nda-list">' + NDA_DOC.items.map(function (it) {
      return '<li><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></li>';
    }).join('') + '</ol>' +
    '<div class="nda-note">서명은 최초 1회만 받으며, 서명일시·서약버전과 함께 보안서약 기록에 보관됩니다. 서명하지 않으면 앱을 사용할 수 없습니다.</div></div>' +
    '<div class="nda-sign">' +
    '<label class="nda-agree"><input type="checkbox" id="ndaAgree"><span>위 서약 내용을 읽고 이해했으며, 이에 동의합니다.</span></label>' +
    '<div class="nda-canvas-wrap"><canvas id="ndaPad" height="150"></canvas>' +
    '<div class="nda-ph" id="ndaPh">여기에 서명해 주세요 (손가락 또는 마우스)</div>' +
    '<button class="btn sm ghost nda-clear" id="ndaClear" type="button">지우기</button></div>' +
    '<div class="nda-row"><label class="f" style="flex:1"><span class="l">성명 확인 (서명 대신 입력해도 됩니다)</span>' +
    '<input id="ndaName" type="text" value="' + esc(u.이름 || '') + '" autocomplete="off"></label>' +
    '<button class="btn primary nda-submit" id="ndaGo" type="button">서명하고 시작하기</button></div>' +
    '<div class="nda-err" id="ndaErr"></div>' +
    '<button class="btn sm ghost nda-out" id="ndaOut" type="button">다른 계정으로 로그인</button>' +
    '</div></div></div>';
}

function ndaGateShow() {
  if (!ndaGateNeeded()) { ndaGateHide(); return; }
  if ($('#ndaGate')) return;
  showShell(false);
  var host = document.createElement('div');
  host.innerHTML = ndaGateHtml();
  document.body.appendChild(host.firstChild);
  document.body.classList.add('nda-lock');
  ndaBindPad();
}

function ndaGateHide() {
  var g = $('#ndaGate');
  if (g && g.parentNode) g.parentNode.removeChild(g);
  document.body.classList.remove('nda-lock');
}

/** 서명 캔버스 — 포인터/터치, 지우기. 캔버스에 잉크가 있으면 캔버스 서명으로 제출한다. */
function ndaBindPad() {
  var cv = $('#ndaPad');
  if (!cv) return;
  var h = 150;
  var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  var w = cv.clientWidth || cv.parentNode.clientWidth || 520;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.height = h + 'px';
  var ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1F1F1F';
  var drawing = false, last = null, ink = false;
  cv._ndaInk = function () { return ink; };

  function pos(e) {
    var r = cv.getBoundingClientRect();
    var t = (e.touches && e.touches.length) ? e.touches[0] : ((e.changedTouches && e.changedTouches.length) ? e.changedTouches[0] : e);
    return { x: t.clientX - r.left, y: t.clientY - r.top };
  }
  function down(e) { e.preventDefault(); drawing = true; last = pos(e); }
  function move(e) {
    if (!drawing) return;
    e.preventDefault();
    var p = pos(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p; ink = true;
    var ph = $('#ndaPh'); if (ph) ph.style.display = 'none';
  }
  function up(e) { if (e && e.cancelable) e.preventDefault(); drawing = false; last = null; }
  cv.addEventListener('mousedown', down);
  cv.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  cv.addEventListener('touchstart', down, { passive: false });
  cv.addEventListener('touchmove', move, { passive: false });
  cv.addEventListener('touchend', up);
  cv.addEventListener('touchcancel', up);
  var clr = $('#ndaClear');
  if (clr) clr.onclick = function () {
    ctx.clearRect(0, 0, w, h); ink = false;
    var ph = $('#ndaPh'); if (ph) ph.style.display = '';
  };
  var go = $('#ndaGo');
  if (go) go.onclick = ndaSubmit;
  var out = $('#ndaOut');
  if (out) out.onclick = function () { signOut(); };
}

/** 서명 이미지 — 시트 셀(50,000자) 안에 들어가도록 흰 배경 위에 다시 그려 PNG/JPEG 로 줄인다. */
function ndaExport(cv) {
  var w = cv.clientWidth || 520, h = 150, maxW = 560;
  var s = Math.min(1, maxW / w);
  var t = document.createElement('canvas');
  t.width = Math.max(120, Math.round(w * s));
  t.height = Math.max(60, Math.round(h * s));
  var c = t.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, t.width, t.height);
  c.drawImage(cv, 0, 0, t.width, t.height);
  var url = t.toDataURL('image/png');
  if (url.length > 40000) url = t.toDataURL('image/jpeg', 0.7);
  return url;
}

function ndaSubmit() {
  var err = function (m) { var e = $('#ndaErr'); if (e) e.textContent = m; };
  var ag = $('#ndaAgree');
  if (!ag || !ag.checked) { err('서약 내용에 동의해 주세요.'); return; }
  var cv = $('#ndaPad'), ink = !!(cv && cv._ndaInk && cv._ndaInk());
  var typed = (($('#ndaName') || {}).value || '').trim();
  var me = (state.user && state.user.이름) || '';
  var payload;
  if (ink) {
    payload = { version: NDA_DOC.version, agree: 'Y', sign_type: 'canvas', signature: ndaExport(cv), name: typed };
  } else if (typed && typed === me) {
    payload = { version: NDA_DOC.version, agree: 'Y', sign_type: 'name', name: typed, signature: '' };
  } else {
    err('서명란에 서명하거나, 성명을 정확히 입력해 주세요.');
    return;
  }
  var btn = $('#ndaGo');
  if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
  err('');
  api('nda_save', payload).then(function (d) {
    if (!d || !d.서명완료) throw new ApiError('save_failed', '서약 저장에 실패했습니다.');
    state.user.ndaSigned = true;
    state.user.서약일시 = d.서약일시 || '';
    ndaGateHide();
    toast('서약서 서명이 완료되었습니다. 감사합니다.');
    route();
    prefetchCore();
  }).catch(function (e) {
    if (btn) { btn.disabled = false; btn.textContent = '서명하고 시작하기'; }
    err((e && e.message) ? e.message : '서약 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  });
}

/* 경영진 — 경영지원 홈 카드(요약) */
function ndaAdminLoad() {
  var box = $('#ndaAdmin');
  if (!box) return;
  api('nda_report', {}).then(function (d) {
    if (!d || !$('#ndaAdmin')) return;
    var miss = (d.목록 || []).filter(function (x) { return !x.서명완료; });
    box.innerHTML = '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>보안 · 비밀유지 서약' +
      '<span class="chip ' + (d.미서명 ? 'warn' : 'ok') + '" style="margin-left:auto">서명 ' + d.서명 + '/' + d.전체 + '</span></div>' +
      '<div class="muted small" style="margin-bottom:8px">서약서 v' + esc(d.서약버전) + ' · 최초 로그인 시 1회 서명 · 서명 전에는 앱 이용이 잠깁니다.</div>' +
      (miss.length
        ? '<div class="row" style="gap:6px;flex-wrap:wrap">' + miss.map(function (x) {
            return '<a class="chip warn" href="#/staff/' + esc(x.staff_id) + '">' + esc(x.이름) + (x.팀 || x.파트 ? ' · ' + esc(x.팀 || x.파트) : '') + '</a>';
          }).join('') + '</div>'
        : '<span class="chip ok">전 구성원 서명 완료</span>') +
      '<div class="row" style="margin-top:10px"><a class="btn sm" href="#/security">전체 현황 · 서약서 본문</a></div></div>';
  }).catch(function () { });
}

/* 경영진 — 전체 현황(#/security) */
function viewSecurity() {
  var v = $('#view');
  var u = state.user || {};
  if (!(u.canAdmin || u.canExec)) {
    v.innerHTML = pageHead('보안 · 비밀유지 서약', '권한이 없습니다') +
      '<div class="empty">경영지원 · 센터장 · 대표 · 대표원장만 볼 수 있습니다.</div>';
    return;
  }
  v.innerHTML = pageHead('보안 · 비밀유지 서약', '전 구성원 서명 현황 · 서약서 v' + NDA_DOC.version,
    '<button class="btn sm" id="secReload">새로고침</button>') + '<div id="secBody" class="empty">불러오는 중…</div>';
  var rl = $('#secReload');
  if (rl) rl.onclick = function () { cacheBustAction('nda_report'); viewSecurity(); };
  api('nda_report', {}).then(function (d) {
    if (!d || !$('#secBody')) return;
    var rows = d.목록 || [];
    var h = '<div class="grid g3">' + stat('전체', d.전체 + '명') + stat('서명 완료', d.서명 + '명') +
      stat('미서명', d.미서명 + '명', d.미서명 > 0) + '</div>' +
      '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>직원별 서명 현황' +
      '<span class="muted small" style="margin-left:auto">서약서 v' + esc(d.서약버전) + '</span></div>' +
      '<div class="sec-list">' + rows.map(function (x) {
        return '<a class="sec-row" href="#/staff/' + esc(x.staff_id) + '">' +
          '<span class="nm">' + esc(x.이름) + '</span>' +
          '<span class="mt">' + esc((x.팀 || x.파트 || '-') + ' · ' + (x.역할 || '-')) + '</span>' +
          (x.서명완료 ? '<span class="chip ok">완료</span>' : '<span class="chip warn">미서명</span>') +
          '<span class="dt">' + esc(x.서약일시 ? String(x.서약일시).substring(5, 16) : '-') + '</span></a>';
      }).join('') + '</div></div>' +
      '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>서약서 본문 (v' + esc(NDA_DOC.version) + ')</div>' +
      '<div class="muted small" style="margin-bottom:4px">' + esc(NDA_DOC.intro) + '</div>' +
      '<ol class="nda-list nda-list-read">' + NDA_DOC.items.map(function (it) {
        return '<li><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></li>';
      }).join('') + '</ol></div>';
    $('#secBody').outerHTML = h;
  }).catch(function () { });
}

/* ------------------------------ router ------------------------------ */
var routes = [
  [/^#?\/?login$/, viewLogin, 'login'],
  [/^#\/exec\/?$/, viewExec, 'exec'],
  [/^#\/ceo\/?$/, viewExec, 'exec'],
  [/^#\/salon\/stats\/?$/, viewSalonStats, 'salon'],
  [/^#\/salon\/?$/, viewSalon, 'salon'],
  [/^#\/cart\/?$/, viewCart, 'cart'],
  [/^#\/inventory\/?$/, viewInventory, 'inventory'],
  [/^#\/master(?:\?[^]*)?\/?$/, viewMaster, 'master'],
  [/^#\/guardian\/([^/]+)\/?$/, viewGuardianPublic, 'public'],
  [/^#\/consent\/([^/]+)\/?$/, viewConsentPublic, 'public'],
  [/^#\/pay\/([^/]+)\/?$/, viewPay, 'billing'],
  [/^#\/pickdrop\/?$/, viewPickdrop, 'pickdrop'],
  [/^#\/admit\/?$/, viewAdmit, 'admit'],
  [/^#\/home\/?$/, viewHome, 'home'],
  [/^#\/lead\/?$/, viewLead, 'lead'],
  [/^#\/medical-home\/?$/, viewMedicalHome, 'medhome'],
  [/^#\/training\/guide\/?$/, viewTrainingGuide, 'tguide'],
  [/^#\/board\/assign\/?$/, viewBoardAssign, 'board'],
  [/^#\/board\/?$/, viewBoard, 'board'],
  [/^#\/today\/checkin\/?$/, viewCheckin, 'checkin'],
  [/^#\/dogs\/new(?:\?owner=([^&]+))?\/?$/, function (m) { viewDogForm('', m || ''); }, 'dogs'],
  [/^#\/dogs\/([^/]+)\/edit\/?$/, function (id) { viewDogForm(id); }, 'dogs'],
  [/^#\/dogs\/([^/]+)\/?$/, viewDog, 'dogs'],
  [/^#\/dogs\/?$/, viewDogs, 'dogs'],
  [/^#\/owners\/new\/?$/, function () { viewOwnerForm(''); }, 'dogs'],
  [/^#\/owners\/([^/]+)\/edit\/?$/, function (id) { viewOwnerForm(id); }, 'dogs'],
  [/^#\/owners\/([^/]+)\/?$/, viewOwner, 'dogs'],
  [/^#\/owners\/?$/, viewOwners, 'dogs'],
  [/^#\/org\/?$/, viewOrg, 'org'],
  [/^#\/eval\/analysis\/?$/, viewEvalAnalysis, 'eval'],
  [/^#\/eval\/?$/, viewEval, 'eval'],
  [/^#\/onboarding\/?$/, viewOnboarding, 'onboarding'],
  [/^#\/hrcase\/?$/, viewHrcase, 'hrcase'],
  [/^#\/resign\/?$/, viewResign, 'resign'],
  [/^#\/supplies\/?$/, viewSupplies, 'supplies'],
  [/^#\/staff\/([^/]+)\/?$/, viewStaffCard, 'org'],
  [/^#\/billing\/?$/, function (m) { viewBilling('quote'); }, 'billing'],
  [/^#\/billing\/price\/?$/, function () { viewBilling('price'); }, 'billing'],
  [/^#\/quote\/([^/]+)\/?$/, function (id) { viewQuote(id); }, 'public'],
  [/^#\/bodycheck\/([^/]+)\/?$/, viewBodyForm, 'bodycheck'],
  [/^#\/bodycheck\/?$/, viewBodyList, 'bodycheck'],
  [/^#\/report\/([^/]+)\/?$/, viewReport, 'form'],
  [/^#\/media\/review\/?$/, viewMediaReview, 'review'],
  [/^#\/media\/board\/?$/, viewMediaBoard, 'media'],
  [/^#\/photogenic\/?$/, viewPhotogenic, 'photogenic'],
  [/^#\/shift\/edit\/?$/, viewShiftEdit, 'shiftedit'],
  [/^#\/shift\/me\/?$/, viewShiftMe, 'shiftme'],
  [/^#\/schedule\/?$/, viewSchedule, 'schedule'],
  [/^#\/shift\/?$/, viewShift, 'shift'],
  [/^#\/leave\/new\/?$/, viewLeaveNew, 'leave'],
  [/^#\/leave\/substitute\/?$/, viewLeaveSub, 'sub'],
  [/^#\/leave\/check\/?$/, viewLeaveCheck, 'lcheck'],
  [/^#\/attendance\/?$/, viewAttendance, 'att'],
  [/^#\/assign\/me\/?$/, viewAssignMe, 'assignme'],
  [/^#\/assign\/?$/, viewAssign, 'assign'],
  [/^#\/training\/([^/]+)\/?$/, viewTraining, 'assign'],
  [/^#\/report-form\/status\/?$/, viewFormStatus, 'fstatus'],
  [/^#\/report-form\/close\/?$/, viewFormClose, 'close'],
  [/^#\/carenote\/?$/, viewCareNote, 'carenote'],
  [/^#\/report-form\/?$/, viewForm, 'form'],
  [/^#\/me\/?$/, viewTasks, 'tasks'],
  [/^#\/tasks\/?$/, viewTasks, 'tasks'],
  [/^#\/admin\/?$/, viewAdmin, 'admin'],
  [/^#\/security\/?$/, viewSecurity, 'admin'],
  [/^#\/ai\/?$/, viewAi, 'ai'],
  [/^#\/handover\/?$/, viewHandover, 'handover'],
  [/^#\/more\/?$/, viewMore, 'more']
];

function route() {
  /* v1.7.14 — 사내 비밀유지 서약 미서명 계정은 게이트를 통과하기 전까지 앱 화면을 열지 않는다. */
  if (ndaGateNeeded()) { ndaGateShow(); return; }
  /* v1.6.0 — 픽드랍 라이브맵을 벗어나면 20초 갱신을 멈춘다. */
  if (typeof PD !== 'undefined' && PD.poll && (location.hash || '').indexOf('#/pickdrop') !== 0) pdPollStop();
  var hash = location.hash || '';
  if (!hash || hash === '#' || hash === '#/' || hash.indexOf('#/') !== 0) {
    hash = defaultRouteForUser(state.user);
    location.hash = hash;
  }
  /* v1.6.12 — 촬영 전체화면에서 다른 화면으로 나가면 카메라를 끄고 원래 셸로 돌린다. */
  if (hash.indexOf('#/capture') !== 0 && document.body.classList.contains('cap-live')) {
    try { capTeardown(); } catch (e) { document.body.classList.remove('cap-live', 'cap-recording'); }
  }
  /* v1.7.10 — 근무배치 가로보기에서 다른 화면으로 나가면 세로 화면으로 되돌린다. */
  if (hash.indexOf('#/schedule') !== 0 && document.body.classList.contains('sch-land')) {
    document.body.classList.remove('sch-land');
    if (typeof SCH !== 'undefined') SCH.land = false;
  }
  for (var i = 0; i < routes.length; i++) {
    var m = hash.match(routes[i][0]);
    if (m) {
      if (routes[i][2] !== 'login' && routes[i][2] !== 'public') {
        if (!state.token) { location.hash = '#/login'; return; }
        showShell(true);
        paintShell(state.user);
        setNav(routes[i][2]);
        v173NavActive(routes[i][2]);
      }
      try { routes[i][1].apply(null, m.slice(1)); }
      catch (e) { console.error(e); $('#view').innerHTML = '<div class="card">화면을 그리지 못했습니다: ' + esc(e.message) + '</div>'; }
      window.scrollTo(0, 0);
      $('#side').classList.remove('open');
      try { v161FabSync(); } catch (eF) { }
      try { v1715AiSync(); } catch (eAi) { }
      return;
    }
  }
  location.hash = defaultRouteForUser(state.user);
}

/* ------------------------------ shared ui ------------------------------ */
function stat(k, v, alert) {
  return '<div class="stat' + (alert ? ' alert' : '') + '"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';
}
function pageHead(title, sub, right) {
  return '<div class="page-h"><div><h1>' + esc(title) + '</h1>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>' +
    '<div class="right">' + (right || '') + '</div></div>';
}
function dateNav(id, date) {
  return '<div class="row" id="' + id + '" data-date="' + date + '">' +
    '<button class="btn sm" data-act="date" data-d="-1">◀</button>' +
    '<span class="chip pink">' + esc(dateKo(date)) + '</span>' +
    '<button class="btn sm" data-act="date" data-d="1">▶</button>' +
    '<button class="btn sm ghost" data-act="date" data-d="0">오늘</button></div>';
}
function bindDateNav(id, rerender) {
  var box = $('#' + id);
  if (!box) return;
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act="date"]');
    if (!b) return;
    var d = b.getAttribute('data-d');
    state.date = d === '0' ? todayStr() : addDays(box.getAttribute('data-date'), +d);
    rerender();
  });
}


/* ------------------------------ 말풍선 · 피드백 · ⭐ UI ------------------------------ */
var COMMENT_MAX = 90;

/* 담당 선생님 말풍선 — 보호자에게 보이는 코멘트(내부피드백은 절대 여기로 오지 않는다). */
function bubble(opt) {
  opt = opt || {};
  if (!opt.코멘트) return '';
  var who = opt.이름 || opt.코멘트작성자 || '담당 선생님';
  var cls = 'tb' + (opt.small ? ' sm' : '') + (opt.pink ? ' pink' : '') + (opt.compact ? ' tb-compact' : '');
  return '<div class="' + cls + '">' +
    '<div class="tb-av">' + esc(initial(who)) + '</div>' +
    '<div class="tb-main"><div class="tb-who"><b>' + esc(who) + '</b>' +
      (opt.배지 ? '<span class="tb-badge">' + esc(opt.배지) + '</span>' : '') +
      (opt.slotLabel ? '<span class="tb-slot">' + esc(opt.slotLabel) + (opt.날짜 ? ' · ' + esc(dateKo(opt.날짜)) : '') + '</span>' : '') +
    '</div><div class="tb-bubble">' + esc(opt.코멘트) + '</div></div></div>';
}

/* 내부 피드백 — 팀장·대표가 촬영 선생님에게 주는 기록(보호자 비노출). */
function feedbackBox(o) {
  if (!o || !o.내부피드백) return '';
  return '<div class="fb"><div class="fb-av">' + esc(initial(o.피드백작성자 || '관리')) + '</div>' +
    '<div class="fb-main"><div class="fb-h">선생님 피드백 · ' + esc(o.피드백작성자 || '팀장') +
      '<span class="fb-tag">내부 전용</span></div>' + esc(o.내부피드백) +
      (o.피드백시각 ? '<div class="muted" style="font-size:10.5px;margin-top:3px">' + esc(o.피드백시각) + '</div>' : '') +
    '</div></div>';
}

function starToggle(id, checked, canPhotogenic) {
  return '<div class="star-row' + (checked ? ' on' : '') + (canPhotogenic ? '' : ' disabled') + '">' +
    '<label><input type="checkbox" id="' + esc(id) + '"' + (checked ? ' checked' : '') + (canPhotogenic ? '' : ' disabled') + '> ⭐ 포토제닉 추천</label>' +
    '<span class="star-hint' + (canPhotogenic ? '' : ' bad') + '">' +
      (canPhotogenic ? 'SNS 게시 후보함(#/photogenic)으로 모입니다.' : '촬영동의·SNS동의가 모두 Y인 개체만 지정할 수 있습니다.') +
    '</span></div>';
}

function readStar(id, was) {
  var el = $('#' + id);
  if (!el) return '';
  if (el.checked) return 'Y';
  return was === 'Y' ? 'N' : '';
}

/* 팀장·대표 → 촬영 선생님 내부 피드백 작성 */
function feedbackModal(mediaId, cur, dogName, rerender) {
  var m = modal('<h3>선생님 피드백 · 내부 전용</h3>' +
    '<div class="small muted" style="margin-bottom:8px">' + esc(dogName || '') +
    ' 촬영 선생님에게만 보입니다. <b>보호자 화면·타임라인에는 표시되지 않습니다.</b> 개인 인사카드의 코칭 이력에도 남습니다.</div>' +
    '<textarea class="fb-input" id="fbIn" maxlength="400" rows="4" placeholder="칭찬 · 코칭 · 보완 요청">' + esc(cur || '') + '</textarea>' +
    '<div class="foot"><button class="btn primary block" id="fbGo">피드백 저장</button></div>' +
    '<button class="btn ghost block" data-close="1" style="margin-top:8px">닫기</button>');
  m.querySelector('#fbGo').onclick = function () {
    var body = m.querySelector('#fbIn').value.trim();
    if (!body) { toast('피드백 내용을 입력해 주세요.'); return; }
    api('media_feedback', { media_id: mediaId, 내부피드백: body })
      .then(function (r) { if (r) { toast('피드백 저장 · 선생님께 전달'); closeModal(); if (rerender) rerender(); } })
      .catch(function () {});
  };
  m.querySelector('[data-close]').onclick = closeModal;
}

/* ------------------------------ media 자동 보정 ------------------------------ */
/* 사진: 중앙 크롭(1:1 / 4:5) + 자동 밝기 보정. 영상: 파이프라인(자동크롭·음소거·밝기보정) 기록. */
function processImage(file, opts) {
  opts = opts || {};
  var ratio = opts.ratio || '4:5';           // '1:1' | '4:5' | '원본'
  var maxSide = opts.max || 900;
  var quality = opts.quality || 0.82;
  var target = opts.target || 0.56;
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      try {
        var aspect = ratio === '1:1' ? 1 : ratio === '4:5' ? 0.8 : img.width / img.height;
        var sw, sh, sx, sy;
        if (img.width / img.height > aspect) { sh = img.height; sw = sh * aspect; sx = (img.width - sw) / 2; sy = 0; }
        else { sw = img.width; sh = sw / aspect; sx = 0; sy = (img.height - sh) / 2; }
        var scale = Math.min(1, maxSide / Math.max(sw, sh));
        var dw = Math.round(sw * scale), dh = Math.round(sh * scale);
        var c = document.createElement('canvas');
        c.width = dw; c.height = dh;
        var ctx = c.getContext('2d');
        // 밝기 측정(축소 샘플)
        var probe = document.createElement('canvas');
        probe.width = 40; probe.height = Math.max(1, Math.round(40 * dh / dw));
        probe.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, probe.width, probe.height);
        var d = probe.getContext('2d').getImageData(0, 0, probe.width, probe.height).data;
        var sum = 0, n = 0;
        for (var i = 0; i < d.length; i += 4) { sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; n++; }
        var avg = n ? sum / n : 0.5;
        var gain = Math.max(0.75, Math.min(1.9, target / Math.max(0.12, avg)));
        var pct = Math.round((gain - 1) * 100);
        ctx.filter = 'brightness(' + gain.toFixed(2) + ') saturate(1.03) contrast(1.02)';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
        ctx.filter = 'none';
        var dataUrl = c.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(url);
        resolve({ dataUrl: dataUrl, ratio: ratio, brightness: (pct > 0 ? '+' : '') + pct + '%',
                  gain: gain, w: dw, h: dh, bytes: Math.round(dataUrl.length * 0.75) });
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했습니다.')); };
    img.src = url;
  });
}

function videoPipeline(file) {
  return {
    name: file ? file.name : '', bytes: file ? file.size : 0,
    steps: ['자동 크롭', '자동 음소거', '밝기 보정'], flags: { 자동크롭: true, 자동음소거: true, 밝기보정: true, 비율: '9:16' }
  };
}

function pipelineChips(steps) {
  return '<div class="row" style="gap:6px;margin:6px 0">' + steps.map(function (s) {
    return '<span class="chip ok">' + esc(s) + '</span>';
  }).join('') + '</div>';
}

/* ------------------------------ login ------------------------------ */
function viewLogin() {
  var demo = new URLSearchParams(location.search).has('demo');
  showShell(false);
  var v = $('#view');
  v.innerHTML = '<div class="login"><div class="login-box">' +
    '<div class="login-mark">PETKODONIA</div>' +
    '<div class="login-sub">크루 업무 그룹웨어 · ISLAND FOR ALL PET.</div>' +
    '<label class="f"><span class="l">이름</span><input id="lgName" type="text" placeholder="이름을 입력하세요" autocomplete="username"></label>' +
    '<label class="f"><span class="l">PIN (4자리)</span><input id="lgPin" type="text" inputmode="numeric" maxlength="4" placeholder="••••" autocomplete="current-password"></label>' +
    '<div class="login-err" id="lgErr"></div>' +
    '<button class="btn primary block" id="lgGo" style="margin-top:8px">로그인</button>' +
    (demo ? '<div class="chip warn" style="margin-top:10px">미리보기 모드 · 실제 로그인은 배포 후</div>' : '') +
    '<div class="muted" style="margin-top:14px;text-align:center">PIN을 잊었다면 경영지원(내선)에 문의하세요.</div>' +
    '<div style="text-align:center;margin-top:14px"><a class="muted" href="#" id="lgApi">웹앱 주소 설정</a></div>' +
    '</div></div>';
  var go = function () {
    if (demo) { $('#lgErr').textContent = '미리보기 모드입니다. (배포 후 실제 로그인)'; return; }
    var name = $('#lgName').value.trim(), pin = $('#lgPin').value.trim();
    if (!name || !pin) { $('#lgErr').textContent = '이름과 PIN을 입력해 주세요.'; return; }
    $('#lgGo').disabled = true;
    api('login', { name: name, pin: pin }).then(function (d) {
      saveToken(d.token);
      state.user = d.user;
      /* v1.8.0 — 로그인 직후 APK 에 세션을 넘겨 백그라운드 알림을 켜 둔다. */
      pkNativeSession();
      state.date = todayStr();
      $('#lgErr').textContent = '';
      /* v1.7.14 — 서약 미서명이면 route() 가 게이트를 띄운다. */
      /* v1.5.1 — me 를 기다리지 않고 바로 들어간다(첫 화면 4초 단축). me 는 뒤에서 채운다. */
      location.hash = defaultRouteForUser(state.user);
      route();
      prefetchCore();
      apiOnce('me', {}).then(function (me) {
        state.me = me;
        /* v1.7.14 — ndaSigned 등 로그인 때 받은 값을 me 가 덮어써 잃지 않게 병합한다. */
        if (me && me.user) state.user = Object.assign({}, state.user, me.user);
      }).catch(function () { });
    }).catch(function (e) {
      $('#lgGo').disabled = false;
      $('#lgErr').textContent = e.message || '로그인에 실패했습니다.';
    });
  };
  $('#lgGo').onclick = go;
  $('#lgPin').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  $('#lgName').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#lgPin').focus(); });
  $('#lgApi').onclick = function (e) { e.preventDefault(); renderSetup(); };
}

/* ------------------------------ 0. 경영총괄 홈 (exec) ------------------------------ */
function execKpi(label, value, sub, alert, href) {
  var inner = '<div class="k">' + esc(label) + '</div><div class="v">' + esc(value) + '</div>' +
    (sub ? '<div class="muted small">' + esc(sub) + '</div>' : '');
  var cls = 'stat' + (alert ? ' alert' : '');
  return href ? '<a class="' + cls + '" href="' + esc(href) + '" style="display:block;text-decoration:none">' + inner + '</a>'
              : '<div class="' + cls + '">' + inner + '</div>';
}

function execPaint(d, meta) {
  if (!d || !d.date) return;
  var box = $('#exRoot');
  if (!box) return;
  var s = d.매출 || {}, u = d.미결제 || {}, o = d.운영 || {}, p = d.대기 || {}, st = d.재고 || {}, br = d.브리핑 || {};
  var de = o.등원 || {}, sa = o.펫살롱 || {}, is = o.이슈 || {}, md = o.영상 || {}, mb = o.멍바디 || {}, rp = o.보고 || {};
  var html = '';

  /* 1) 오늘 매출 · 미결제 */
  html += '<div class="grid g4" style="margin-bottom:12px">' +
    execKpi('오늘 실결제', money(s.실결제) + '원', '정가 ' + money(s.정가) + ' · 할인 ' + money(s.할인), false, '#/cart') +
    execKpi('결제 건수', s.건수 + '건', (s.수단 && s.수단.length) ? s.수단.map(function (x) { return x.수단 + ' ' + money(x.금액); }).join(' · ') : '오늘 결제 없음', false, '#/pay') +
    execKpi('미결제', money(u.합계) + '원', u.건수 + '건 · 보호자 ' + u.보호자수 + '명' + (u.가장오래된 ? ' · ' + u.가장오래된 + '부터' : ''), u.건수 > 0, '#/cart') +
    execKpi('결재·확인 대기', p.총 + '건', (p.항목 || []).map(function (x) { return x.label + ' ' + x.n; }).join(' · ') || '대기 없음', p.총 > 0) +
    '</div>';

  /* 2) 당일 운영 */
  html += '<div class="card"><div class="card-t"><span class="dot"></span>오늘 운영' +
    '<span class="chip' + (meta && meta.cached ? '' : ' ok') + '" style="margin-left:auto">' + (meta && meta.cached ? '캐시 · 즉시' : '실시간') + '</span></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap">' +
    '<a class="chip ok" href="#/admit">🐶 등원견 배치 ' + de.예정 + '마리</a>' +
    '<a class="chip ok" href="#/today/checkin">등원 ' + de.입실 + '/' + de.예정 + '</a>' +
    '<a class="chip" href="#/today/checkin">유치원 ' + de.유치원 + ' · 호텔 ' + de.호텔 + '</a>' +
    (de.미등원 ? '<span class="chip warn">미등원 ' + de.미등원 + '</span>' : '') +
    (de.지연 ? '<span class="chip warn">지연 ' + de.지연 + '</span>' : '') +
    '<a class="chip ' + (sa.남음 ? 'warn' : '') + '" href="#/salon">펫살롱 ' + sa.완료 + '/' + sa.건수 + (sa.남음 ? ' · 남음 ' + sa.남음 : '') + (sa.노쇼 ? ' · 노쇼 ' + sa.노쇼 : '') + '</a>' +
    '<a class="chip ' + (is.높음 ? 'bad' : (is.열림 ? 'warn' : 'ok')) + '" href="#/dogs">이슈 ' + (is.열림 + is.확인) + (is.높음 ? ' (높음 ' + is.높음 + ')' : '') + '</a>' +
    '<a class="chip ' + (md.미승인 ? 'warn' : 'ok') + '" href="#/media/review">영상 미승인 ' + md.미승인 + '</a>' +
    '<a class="chip ' + (md.미촬영 ? 'warn' : '') + '" href="#/media/board">영상피드 누락 ' + md.미촬영 + '</a>' +
    (mb['오늘'] === false ? '<a class="chip" href="#/bodycheck">멍바디 — 매주 금요일</a>'
      : '<a class="chip ' + (mb.미체크 ? 'warn' : 'ok') + '" href="#/bodycheck">멍바디 ' + mb.미체크 + '/' + mb.대상 + '</a>') +
    '<a class="chip ' + (rp.미제출 ? 'warn' : 'ok') + '" href="#/report-form/status">보고 미제출 ' + rp.미제출 + '/' + rp.대상 + '</a>' +
    '</div></div>';

  /* 3) 결재 대기 + 재고 */
  html += '<div class="grid g2" style="margin-top:12px">';
  html += '<div class="card"><div class="card-t"><span class="dot"></span>결재·확인 대기 <span class="muted">' + p.총 + '건</span></div>' +
    ((p.항목 || []).length ? '<div class="row" style="gap:6px;flex-wrap:wrap">' + p.항목.map(function (x) {
      return '<a class="chip warn" href="' + esc(x.hash) + '">' + esc(x.label) + ' ' + x.n + '</a>';
    }).join('') + '</div>' : '<div class="muted small">대기 중인 결재가 없습니다.</div>') + '</div>';
  html += '<div class="card"><div class="card-t"><span class="dot"></span>재고 부족·위험 <span class="muted">' + (st.부족 + st.위험) + '건</span></div>' +
    ((st.품목 || []).length ? '<div class="row" style="gap:6px;flex-wrap:wrap">' + st.품목.map(function (x) {
      return '<a class="chip ' + (x.상태 === '위험' ? 'bad' : 'warn') + '" href="#/inventory">' + esc(x.품목명) + ' ' + x.현재고 + '/' + x.안전재고 + '</a>';
    }).join('') + '</div>' : '<div class="muted small">부족 품목이 없습니다. 재고액 ' + money(st.총재고액) + '원</div>') + '</div>';
  html += '</div>';

  /* 4) 일일업무계획 */
  html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot" style="background:' + (br.완료 ? '#2E7D32' : '#B26A00') + '"></span>일일업무계획' +
    '<span class="chip ' + (br.완료 ? 'ok' : 'warn') + '" style="margin-left:auto">' +
    (br.완료 ? '완료 · ' + esc(br.작성자 || '') + ' ' + esc(String(br.완료시각 || '').substring(11, 16)) : (br.지연 ? '기준 ' + esc(br.기준시각) + ' 지남' : '기준 ' + esc(br.기준시각 || '07:40'))) + '</span></div>' +
    '<div class="muted small" style="margin-bottom:6px">' + esc(br.요약 || '자동 요약 없음') + '</div>' +
    (br.본문 ? '<div style="white-space:pre-wrap;line-height:1.55;font-size:14px;max-height:190px;overflow:auto">' + esc(br.본문) + '</div>'
             : '<div class="muted" style="color:#C80808;font-weight:700">일일업무계획 미확정 — 근무 시작 전 반드시 확정하세요. <a href="#/board">근무표</a>에서 작성합니다.</div>') +
    '</div>';

  /* 5) 바로가기 */
  html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>바로가기</div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap">' + (d.바로가기 || []).filter(function (x) {
      if (x.hash === '#/master') return !!(state.user && state.user.canMaster);
      if (x.hash === '#/leave/check' || x.hash === '#/report-form/close') return !!(state.user && state.user.canLead) || !!(state.user && state.user.canAdmin);
      return true;
    }).map(function (x) {
      return '<a class="btn sm" href="' + esc(x.hash) + '">' + esc(x.icon) + ' ' + esc(x.label) +
        (x.badge ? ' <span class="chip mini">' + esc(x.badge) + '</span>' : '') + '</a>';
    }).join('') + '</div></div>';

  box.innerHTML = html;
  window._exec = d;
}

function viewExec() {
  if (!(state.user && state.user.canExec)) {
    $('#view').innerHTML = pageHead('경영총괄', '권한이 없습니다') +
      '<div class="empty">이 화면은 <b>경영지원 · 센터장 · 대표 · 대표원장</b> 전용입니다.</div>';
    return;
  }
  var v = $('#view');
  v.innerHTML = pageHead('경영총괄', dateKo(state.date) + ' · 오늘 매출·운영·결재를 한 화면에',
    dateNav('exDate', state.date) +
    '<button class="btn sm v1719-ebtn" id="exEdit" data-hl-edit="exec">⚙️ 홈 편집</button>' +
    '<button class="btn sm" id="exReload">새로고침</button>') +
    v1719Body('exec');          /* v1.7.19 — 내가 켜고 끈 블록만, 내가 정한 순서로 */
  bindDateNav('exDate', viewExec);
  v1719Mount('exec');
  var rl = $('#exReload');
  if (rl) rl.onclick = function () { cacheBustAction('exec_home'); viewExec(); toast('새로 불러왔습니다'); };
  swr('exec_home', { date: state.date }, execPaint);
  /* v1.7.0 — 팀장 미처리 · 출퇴근 · 보고 · 대표 보고 일일보고 */
  v170ExecLoad();
  v161AttBoardExec();
}

/* ------------------------------ 1. 타임라인 보드 ------------------------------ */
var TEAM_ORDER = ['1팀', '2팀', '3팀', '운영', '메디컬', '스타일샵', '행정팀', '별도', '경영'];
var LEAD_ROLES = ['팀장', '실장', '센터장', '대표', '대표원장', '경영지원'];
var SHIFT_CODES = ['케F', '케M', '케O', '책O', '책M', '운O', '운M', '메O', '메N', '메B', '메M', '메Q', '메S', '미용', '지원', '교육', '휴', '연차', '병가', '공가', '동원'];
var OFF_CODES = ['휴', '연차', '병가', '공가', '동원', '교육'];

/* ---- 현장 플레이어 제외 (2026-12-09 사용자 지시) ----
 * 임원·총괄(지은석·천성욱·장진희·김영상)과 사무 부문(경영·경영지원·마케팅·운영기획)은
 * 현장 보드 타임라인과 배정 후보(근무표·대체·등원견·픽드랍)에서 뺀다.
 * 경영총괄 화면·조직도·GPS 출퇴근·인사평가·일일업무계획 작성 권한은 그대로 둔다. */
var FIELD_OUT_IDS = { S001: 1, S002: 1, S012: 1, S018: 1 };
var FIELD_OUT_PARTS = { '경영지원': 1, '마케팅': 1, '운영기획': 1 };
var FIELD_OUT_TEAMS = { '경영': 1, '경영지원': 1, '운영': 1, '콘텐츠기획': 1 };
function fieldOutStaff(x) {
  if (!x) return false;
  if (FIELD_OUT_IDS[x.staff_id]) return true;
  if (x.역할 === '대표원장' || x.역할 === '대표' || x.역할 === '센터장') return true;
  if (FIELD_OUT_PARTS[x.파트]) return true;
  if (FIELD_OUT_TEAMS[x.팀] || FIELD_OUT_TEAMS[x.기본팀]) return true;
  return false;
}
function fieldStaff(list) { return (list || []).filter(function (x) { return !fieldOutStaff(x); }); }

function isLeadRole(r) { return LEAD_ROLES.indexOf(String(r || '')) >= 0; }
function teamOf(st) { return st.팀 || st.파트 || '기타'; }
function groupByTeam(list) {
  var map = {}, keys = [];
  list.forEach(function (st) {
    var t = teamOf(st);
    if (!map[t]) { map[t] = []; keys.push(t); }
    map[t].push(st);
  });
  keys.sort(function (a, b) {
    var ia = TEAM_ORDER.indexOf(a), ib = TEAM_ORDER.indexOf(b);
    if (ia < 0) ia = 99; if (ib < 0) ib = 99;
    return ia - ib || (a < b ? -1 : 1);
  });
  return keys.map(function (t) {
    var members = map[t].slice().sort(function (x, y) {
      var lx = isLeadRole(x.역할) ? 0 : 1, ly = isLeadRole(y.역할) ? 0 : 1;
      return lx - ly || (x.이름 < y.이름 ? -1 : 1);
    });
    return { team: t, members: members };
  });
}

function viewBoard() {
  var v = $('#view');
  v.innerHTML = pageHead('타임라인 보드', '오늘 누가 어느 아이를 맡고 있는지 한 화면에',
    '<a class="btn sm primary" href="#/admit" style="margin-right:6px">🐶 등원견 배치</a>' + dateNav('bDate', state.date)) +
    '<div id="bBrief"></div>' +
    '<div id="bChalk"></div>' +
    '<div id="bLeave"></div>' +
    '<div id="bStats" class="grid g4" style="margin-bottom:12px"></div>' +
    '<div id="bDuty"></div><div id="bMed"></div><div id="bBody"><div class="empty">불러오는 중…</div></div>';
  bindDateNav('bDate', viewBoard);
  swr('board', { date: state.date }, function (d) {
    if (!d) return;
    boardPaint(d);
  });
}


/* ---- 일일업무계획 ---- */
function briefAutoLines(a) {
  var out = [];
  a = a || {};
  if (a.등원) {
    out.push('■ 등원 ' + (a.등원.입실 + a.등원.예정) + '마리 (유치원 ' + a.등원.유치원 + ' / 호텔 ' + a.등원.호텔 + ')');
    if ((a.등원.명단 || []).length) {
      out.push('  ' + a.등원.명단.map(function (x) {
        return x.이름 + ' ' + (x.입실 || x.예정 || '') + '(' + x.사업부 + ')';
      }).join(', '));
    }
    if (a.등원.예정) out.push('  미입실 ' + a.등원.예정 + '마리 — 도착 확인');
  }
  if ((a.투약 || []).length) {
    out.push('■ 투약: ' + a.투약.map(function (m) {
      return m.이름 + ' ' + (m.약물명 || '약물') + (m.용량 ? ' ' + m.용량 : '') + (m.시간 ? ' ' + m.시간 : '');
    }).join(', '));
  }
  if (a.멍바디 && a.멍바디['오늘'] !== false) out.push('■ 멍바디 대상 ' + a.멍바디.대상 + ' · 미체크 ' + a.멍바디.미체크);
  (a.멍바디 && a.멍바디.주의 || []).forEach(function (w) { out.push('  주의 ' + w.이름 + ' · ' + w.판정); });
  if ((a.휴무 || []).length) out.push('■ 휴무·연차: ' + a.휴무.map(function (o) { return o.이름 + '(' + o.코드 + ')'; }).join(', '));
  if ((a.대체 || []).length) out.push('■ 대체근무: ' + a.대체.map(function (o) { return o.이름 + ' → ' + (o.대체자 || '미정'); }).join(', '));
  if ((a.미배정 || []).length) out.push('■ 미배정 ' + a.미배정.length + '건: ' + a.미배정.map(function (m) { return (m.이름 || m.유형) + ' ' + (m.start || ''); }).join(', '));
  if (a.보고) out.push('■ 업무보고 미제출 ' + a.보고.미제출 + '/' + a.보고.대상);
  return out.join('\n');
}

function briefCardHtml(d) {
  var br = d.briefing || {}, a = br.auto || {}, b = br.briefing || null;
  var done = !!br.완료;
  var stamp = done ? ('확정 · ' + esc(b.작성자 || '') + ' ' + esc(tsLabel(b.완료시각))) : ('미확정 — 확정 필요 · 기준 ' + esc(br.기준시각 || '07:40'));
  var chips = [];
  if (a.등원) {
    chips.push('<span class="chip">등원 ' + (a.등원.입실 + a.등원.예정) + ' · 유치원 ' + a.등원.유치원 + ' / 호텔 ' + a.등원.호텔 + '</span>');
    if (a.등원.예정) chips.push('<span class="chip warn">미입실 ' + a.등원.예정 + '</span>');
  }
  (a.투약 || []).forEach(function (m) { chips.push('<span class="chip bad">💊 ' + esc(m.이름) + ' ' + esc(m.시간 || '') + '</span>'); });
  if (a.멍바디 && a.멍바디['오늘'] !== false) chips.push('<span class="chip ' + (a.멍바디.미체크 ? 'warn' : 'ok') + '">멍바디 미체크 ' + a.멍바디.미체크 + '/' + a.멍바디.대상 + '</span>');
  else if (a.멍바디) chips.push('<span class="chip">멍바디 — 매주 금요일</span>');
  (a.멍바디 && a.멍바디.주의 || []).forEach(function (w) { chips.push('<span class="chip bad">' + esc(w.이름) + ' ' + esc(w.판정) + '</span>'); });
  (a.휴무 || []).forEach(function (o) { chips.push('<span class="chip">휴무 ' + esc(o.이름) + '(' + esc(o.코드) + ')</span>'); });
  (a.대체 || []).forEach(function (o) { chips.push('<span class="chip">대체 ' + esc(o.이름) + '→' + esc(o.대체자 || '미정') + '</span>'); });
  (a.미배정 || []).forEach(function (m) { chips.push('<span class="chip bad">미배정 ' + esc(m.이름 || m.유형) + ' ' + esc(m.start || '') + '</span>'); });

  var h = '<div class="card" style="margin-bottom:12px;border-color:' + (done ? '#BFE3C8' : '#F3D9A4') + '">' +
    '<div class="card-t"><span class="dot" style="background:' + (done ? '#2E7D32' : '#B26A00') + '"></span>일일업무계획' +
    '<span class="chip ' + (done ? 'ok' : 'warn') + '" style="margin-left:auto">' + stamp + '</span></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + chips.join('') + '</div>' +
    '<div style="white-space:pre-wrap;line-height:1.55;font-size:14px;' + (done ? '' : 'color:var(--idle)') + '">' +
    (b && b.본문 ? esc(b.본문) : '<b style="color:#C80808">일일업무계획 미확정 — 근무 시작 전 반드시 확정하세요.</b>') + '</div>';
  if (d.canLead) {
    h += '<details style="margin-top:8px"' + (done ? '' : ' open') + '>' +
      '<summary class="small" style="cursor:pointer">일일업무계획 작성 · 확정</summary>' +
      '<label class="f" style="margin-top:6px"><span class="l">일일업무계획 메모</span>' +
      '<textarea id="brBody" rows="3" placeholder="오늘 등원·투약·주의 개체·인력 배치 전달사항">' + esc((b && b.본문) || '') + '</textarea></label>' +
      '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">' +
      '<button class="btn sm" id="brAuto">자동 요약 불러오기</button>' +
      '<button class="btn sm" id="brSave">저장</button>' +
      '<button class="btn sm primary" id="brDone">일일업무계획 확정</button></div>' +
      '<div id="brTrain" class="v170-brtrain"></div></details>';
  }
  return h + '</div>';
}

function txt2(v, a, b) { return String(v || '').substring(a, b); }
/* 시각 표시 — 구글 시트가 날짜 셀로 바꿔 버린 값(일련번호)까지 'MM-DD HH:MM'으로 읽는다. */
function tsLabel(v) {
  var s = String(v || '');
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    var dt = new Date(Math.round((parseFloat(s) - 25569) * 86400000));
    if (!isNaN(dt.getTime())) {
      return pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate()) + ' ' +
        pad2(dt.getUTCHours()) + ':' + pad2(dt.getUTCMinutes());
    }
  }
  return s.substring(5, 16);
}

function bindBrief(d) {
  var body = $('#brBody');
  if (!body) return;
  var auto = $('#brAuto'), save = $('#brSave'), done = $('#brDone');
  if (auto) auto.onclick = function () {
    body.value = briefAutoLines((d.briefing || {}).auto || {});
  };
  if (save) save.onclick = function () { briefSend(body.value, 'save'); };
  if (done) done.onclick = function () { briefSend(body.value, 'complete'); };
  /* v1.7.0 — 일일업무계획 모달의 오늘의 훈련 지정 */
  if (typeof v170BriefTrainBind === 'function') v170BriefTrainBind();
  function briefSend(text, op) {
    if (op === 'complete' && !String(text || '').trim()) { toast('일일업무계획 내용을 먼저 입력해 주세요 — 확정은 내용이 있어야 됩니다.'); return; }
    api('briefing_save', { date: d.date, body: text, op: op }).then(function (r) {
      if (!r) return;
      toast(op === 'complete' ? '일일업무계획 확정 · 크루 홈에 노출' : '일일업무계획 저장');
      var merged = Object.assign({}, window._board, { briefing: r });
      window._board = merged;
      $('#bBrief').innerHTML = briefCardHtml(merged);
      bindBrief(merged);
    }).catch(function (e) { toast(e.message || '저장 실패'); });
  }
}

/* ---- 근무표 6역할 (화이트보드 실물과 같은 요약 스트립) ---- */
function chalkStripHtml(d) {
  var c = d.칠판;
  if (!c) return '';
  var cyc = c.순환 || {};
  var done = c.확정 === '확정';
  var h = '<div class="chalk card' + (done ? ' chalk-done' : '') + '">' +
    '<div class="card-t"><span class="dot" style="background:#1F1F1F"></span>근무표' +
    (cyc.순환 ? '<span class="chip" title="화·수·목 밀어내기">화·수·목 <b>' + esc(cyc.순환) + '</b>' +
      (cyc.앞팀 ? ' ' + esc(cyc.앞팀) + ' 08:00 / ' + esc(cyc.뒤팀) + ' 12:00 합류' : '') + '</span>' : '') +
    '<span class="chip ' + (done ? 'ok' : 'warn') + '" style="margin-left:auto">' + esc(c.확정) + '</span>' +
    (c.canEdit ? '<button class="btn sm" id="chalkConfirm">' + (done ? '확정 해제' : '확정') + '</button>' : '') +
    '</div><div class="chalk-grid">';
  chalkRoleList(d).forEach(function (r) {
    var items = chalkItemsFor(d, r.역할);
    var lst = CHALK_STATE[chalkKeyOf(d, r.역할)];
    var local = !!lst;
    var tag = local ? '<span class="chip warn tiny">' + (lst.running ? '저장 중' : '확인 필요') + '</span>'
      : (r.저장 ? '<span class="chip ok tiny">저장</span>' : (r.비움 ? '<span class="chip tiny">비움</span>' : '<span class="chip tiny">자동</span>'));
    h += '<div class="chalk-card' + (r.저장 || local ? ' saved' : '') + '" data-role="' + esc(r.역할) + '">' +
      '<div class="chalk-h"><span>' + esc(r.아이콘) + ' ' + esc(chalkName(r.역할)) + '</span>' + tag +
      (c.canEdit ? '<button class="chalk-add" data-role="' + esc(r.역할) + '" title="배정">＋</button>' : '') + '</div>' +
      '<div class="chalk-hint">' + esc(chalkHint(r.역할, r.안내)) + '</div>' +
      '<div class="chalk-people">' + ((items || []).length ? (function () {
        var all = items, shown = all.slice(0, 6);
        var out = shown.map(function (i) {
          var cls = /보조|동행/.test(i.구분) ? ' sub' : (/당번/.test(i.구분) ? ' duty' : '');
          return '<span class="chalk-chip' + cls + '"' + (i.코드 ? ' title="' + esc(i.코드 + ' ' + (i.시작 || '') + '~' + (i.종료 || '')) + '"' : '') + '>' +
            esc(i.이름 || chalkDisp(i, d)) + ((i.구분 && !isSplitRole(r.역할)) ? '<i>' + esc(i.구분) + '</i>' : '') + '</span>';
        }).join('');
        if (all.length > shown.length) out += '<span class="chalk-chip more">+' + (all.length - shown.length) + '</span>';
        return out;
      })() : '<span class="muted small">' + (r.역할 === '전체근무'
        ? (chalkHasPM(d) ? '오후합류 미배정 — 오후 출근조를 배정하세요' : '오후 합류 없음 — 전원 오전 출근')
        : '미배정') + '</span>') + '</div></div>';
  });
  h += '</div>';
  var att = c.근태 || {};
  h += '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center">';
  if (cyc.제외팀) h += '<span class="chip tiny">화·수·목 제외 ' + esc(cyc.제외팀) + '</span>';
  if (att.출근 || att.퇴근) {
    h += '<span class="chip tiny' + (att.지각 ? ' warn' : '') + '">근태 출근 ' + att.출근 + ' · 퇴근 ' + att.퇴근 +
      (att.지각 ? ' · 지각 ' + att.지각 : '') + '</span>';
  }
  h += '<span class="muted small">' + (c.canEdit
    ? '오픈(오전 출근조)과 전체근무(오후 출근조)는 같은 사람을 넣을 수 없습니다 · ＋ 로 배정·수정'
    : '날짜별 실제 근무 기록') + '</span>';
  return h + '</div></div>';
}

function bindChalk(d) {
  var c = d.칠판;
  if (!c) return;
  $$('.chalk-add').forEach(function (b) {
    b.onclick = function () { chalkRoleModal(d, b.getAttribute('data-role')); };
  });
  var cf = $('#chalkConfirm');
  if (cf) cf.onclick = function () {
    api('board_role', { date: d.date, op: 'confirm', on: c.확정 === '확정' ? '0' : '1' }).then(function (r) {
      if (!r) return;
      toast(r.확정 === '확정' ? '근무표 확정 · ' + d.date : '확정 해제 · ' + d.date);
      window._board = Object.assign({}, window._board, { 칠판: r });
      chalkRepaint();
    }).catch(function (e) { toast(e.message || '실패'); });
  };
}

function chalkRepaint() {
  var d = window._board || {};
  if ($('#bChalk')) { $('#bChalk').innerHTML = chalkStripHtml(d); bindChalk(d); }
}

/* ================= 업무담당 배정 — 0ms 즉시 반응(낙관적 UI) =================
 * 인원 배정 팝업은 서버(board_role) 응답을 기다리지 않는다. 체크하는 순간 팝업 체크·칸반 칩·
 * 타임테이블이 바뀌고, 저장은 백그라운드에서 순차 처리된다. 실패한 항목만 되돌리고 토스트로 알린다.
 * 저장 규칙: 그 역할을 처음 편집할 때 보이는 전원을 함께 저장한다(자동 제안 → 저장 확정). */
var CHALK_STATE = {};
var CHALK_SHOWALL = {};
var CHALK_MODAL = null;

function chalkKeyOf(d, role) { return ((d && d.date) || '') + '|' + role; }

function chalkRoleOf(d, role) {
  var list = ((d.칠판 || {}).roles) || [];
  if (CHALK_SPLIT[role]) {
    var def = CHALK_SPLIT[role], br = null;
    for (var j = 0; j < list.length; j++) if (list[j].역할 === def.base) br = list[j];
    if (!br) return { 역할: role, items: [], 안내: def.안내, 아이콘: def.아이콘 };
    var filt = [];
    (br.items || []).forEach(function (x) {
      if (chalkSkipStaff(x)) return;
      if (x.자동 ? def.구분 !== '오픈' : (x.구분 || '') !== def.구분) return;
      filt.push(x.자동 ? { staff_id: x.staff_id, 이름: staffDisp(x, d), 구분: x.구분, 코드: x.코드, 시작: x.시작, 종료: x.종료, 자동: true } : x);
    });
    return { 역할: role, 아이콘: def.아이콘, 안내: def.안내, items: filt, 저장: !!filt.length, 비움: br.비움 };
  }
  for (var i = 0; i < list.length; i++) {
    if (list[i].역할 !== role) continue;
    if (role === '병원') {
      return { 역할: role, 아이콘: list[i].아이콘, 안내: list[i].안내, 저장: list[i].저장, 비움: list[i].비움,
        items: (list[i].items || []).filter(function (x) { return !chalkSkipStaff(x); })
          .map(function (x) { return chalkItemDisp(x, d); }) };
    }
    var r1 = list[i];
    return { 역할: r1.역할, 아이콘: r1.아이콘, 안내: r1.안내, 저장: r1.저장, 비움: r1.비움,
      items: (r1.items || []).filter(function (x) { return !chalkSkipStaff(x); })
        .map(function (x) { return chalkItemDisp(x, d); }) };
  }
  return { 역할: role, items: [], 안내: '' };
}

function chalkCrewSort(list) {
  list.sort(function (a, b) {
    var ia = TEAM_ORDER.indexOf(a.팀), ib = TEAM_ORDER.indexOf(b.팀);
    if (ia < 0) ia = 80; if (ib < 0) ib = 80;
    var sa = a.시작 ? minutes(a.시작) : 9999, sb = b.시작 ? minutes(b.시작) : 9999;
    return ia - ib || sa - sb || (a.이름 < b.이름 ? -1 : 1);
  });
  return list;
}

/** 그 날짜의 담당조원 — 근무표 우선, 근무표가 없으면 근무요일로 추정한다. */
function chalkCrew(d) {
  d = d || window._board || {};
  var all = d.allStaff || [], on = d.staff || [], list = [], off = [], rest = [], mode = '근무표';
  var onIds = {}, offIds = {};
  if (on.length) {
    on.forEach(function (s) {
      onIds[s.staff_id] = 1;
      list.push({ staff_id: s.staff_id, 이름: s.이름, 호칭: s.호칭, 표시: staffDisp(s, d), 파트: s.파트, 팀: s.팀, 직급군: s.직급군,
        코드: s.코드, 시작: s.시작, 종료: s.종료, 추정: false });
    });
  } else {
    mode = '요일';
    var dow = weekdayKo(d.date || '');
    all.forEach(function (s) {
      var wd = String(s.근무요일 || '').replace(/[\s,·]/g, '');
      if (wd && wd.indexOf(dow) < 0) return;
      list.push({ staff_id: s.staff_id, 이름: s.이름, 호칭: s.호칭, 표시: staffDisp(s, d), 파트: s.파트, 팀: s.팀, 직급군: s.직급군,
        코드: '', 시작: '', 종료: '', 기본근무: s.기본근무, 추정: true });
    });
  }
  (d.offDuty || []).forEach(function (o) {
    offIds[o.staff_id] = 1;
    off.push({ staff_id: o.staff_id, 이름: o.이름, 파트: o.파트, 팀: o.팀, 직급군: o.직급군, 코드: o.코드, 휴무: true });
  });
  all.forEach(function (s) {
    if (onIds[s.staff_id] || offIds[s.staff_id]) return;
    rest.push({ staff_id: s.staff_id, 이름: s.이름, 파트: s.파트, 팀: s.팀, 직급군: s.직급군, 코드: '', 기본근무: s.기본근무 });
  });
  list = fieldStaff(list); off = fieldStaff(off); rest = fieldStaff(rest);
  chalkCrewSort(list); chalkCrewSort(off); chalkCrewSort(rest);
  var byId = {};
  list.forEach(function (x) { byId[x.staff_id] = x; });
  off.forEach(function (x) { byId[x.staff_id] = byId[x.staff_id] || x; });
  rest.forEach(function (x) { byId[x.staff_id] = byId[x.staff_id] || x; });
  return { mode: mode, list: list, off: off, rest: rest, byId: byId };
}

function chalkStateOf(d, role) {
  var key = chalkKeyOf(d, role);
  if (CHALK_STATE[key]) return CHALK_STATE[key];
  var r = chalkRoleOf(d, role);
  var st = { items: {}, saved: {}, base: {}, running: false, dirty: false, last: null, failed: 0 };
  (r.items || []).forEach(function (x) {
    st.items[x.staff_id] = { staff_id: x.staff_id, 이름: x.이름, 구분: x.구분 || '' };
    st.base[x.staff_id] = true;
    if (!x.자동) st.saved[x.staff_id] = true;
  });
  CHALK_STATE[key] = st;
  return st;
}

/** 화면 표시용 — 저장 중 로컬 상태가 있으면 그것, 없으면 서버 값. */
function chalkItemsFor(d, role) {
  var st = CHALK_STATE[chalkKeyOf(d, role)];
  if (!st) return chalkRoleOf(d, role).items || [];
  var crew = chalkCrew(d), out = [];
  Object.keys(st.items).forEach(function (sid) {
    var it = st.items[sid], c = crew.byId[sid] || {};
    out.push({ staff_id: sid, 이름: c.표시 || it.이름 || c.이름, 구분: it.구분 || '', 자동: false,
      코드: c.코드 || '', 시작: c.시작 || '', 종료: c.종료 || '' });
  });
  return chalkCrewSort(out);
}

/** 그 사람이 그 날 이미 맡은 다른 역할 목록. */
function chalkOtherRoles(d, role, sid) {
  var out = [];
  chalkRoleList(d).forEach(function (r) {
    if (r.역할 === role) return;
    var items = chalkItemsFor(d, r.역할);
    for (var i = 0; i < items.length; i++) if (items[i].staff_id === sid) { out.push(chalkName(r.역할)); break; }
  });
  return out;
}

/* --- 체크 즉시 반영 + 백그라운드 저장 --- */
function chalkToggle(d, role, sid, name, on) {
  var st = chalkStateOf(d, role);
  if (on) {
    var why = chalkShiftConflict(d, role, sid);
    if (why) { toast(why); chalkModalSync(d, role); return; }
    if (st.items[sid]) return;
    st.items[sid] = { staff_id: sid, 이름: name, 구분: '' };
  } else {
    if (!st.items[sid]) return;
    delete st.items[sid];
  }
  chalkRepaint();
  if (typeof boardBodyRepaint === 'function') boardBodyRepaint();
  chalkModalSync(d, role);
  chalkFlush(d, role);
}

function chalkFlush(d, role) {
  var st = chalkStateOf(d, role);
  if (st.running) { st.dirty = true; return; }
  var ops = [];
  Object.keys(st.items).forEach(function (sid) { if (!st.saved[sid]) ops.push(['add', sid]); });
  Object.keys(st.saved).forEach(function (sid) { if (!st.items[sid]) ops.push(['remove', sid]); });
  if (!ops.length) { chalkModalSync(d, role); return; }
  st.running = true; st.dirty = false; st.failed = 0;
  chalkModalSync(d, role);
  var i = 0;
  function step() {
    if (i >= ops.length) return finish();
    var op = ops[i][0], sid = ops[i][1];
    i++;
    var p = { date: d.date, '역할': saveRoleOf(role), staff_id: sid, op: op };
    if (saveGuOf(role)) p['구분'] = saveGuOf(role);
    api('board_role', p).then(function (res) {
      if (op === 'add') st.saved[sid] = true; else delete st.saved[sid];
      if (res) st.last = res;
      step();
    }).catch(function (e) {
      st.failed++;
      var crew = chalkCrew(d);
      if (op === 'add') {
        /* 자동 제안이었던 사람은 원래대로 되살리고, 새로 체크한 사람만 지운다. */
        if (st.base[sid]) st.items[sid] = st.items[sid] || { staff_id: sid, 이름: (crew.byId[sid] || {}).이름 || sid, 구분: '' };
        else delete st.items[sid];
      } else {
        st.items[sid] = { staff_id: sid, 이름: (crew.byId[sid] || {}).이름 || sid, 구분: '' };
      }
      toast((e && e.message ? e.message : '저장 실패') + ' — 해당 항목만 되돌렸습니다');
      step();
    });
  }
  function finish() {
    st.running = false;
    if (st.dirty) { st.dirty = false; return chalkFlush(d, role); }
    if (!st.failed && st.last) {
      window._board = Object.assign({}, window._board, { '칠판': st.last });
      delete CHALK_STATE[chalkKeyOf(d, role)];
    }
    chalkRepaint();
    if (typeof boardBodyRepaint === 'function') boardBodyRepaint();
    chalkModalSync(d, role);
  }
  step();
}

function cmRow(x, checked, roles, block) {
  var meta = [(x.팀 || x.파트 || ''), (x.직급군 || '')].filter(Boolean).join(' · ');
  var time = x.코드 ? (x.코드 + ' ' + (x.시작 || '') + (x.종료 ? '~' + x.종료 : '')) : (x.휴무 ? (x.코드 || '휴무') : (x.기본근무 || ''));
  var lock = !!block && !checked;
  return '<label class="cm-row' + (checked ? ' on' : '') + (block ? ' cm-block' : '') + '" data-sid="' + esc(x.staff_id) + '"' + (block ? ' title="' + esc(block) + '"' : '') + '>' +
    '<input type="checkbox" class="cm-ck" data-sid="' + esc(x.staff_id) + '" data-name="' + esc(x.이름) + '"' + (checked ? ' checked' : '') + (lock ? ' disabled' : '') + '>' +
    '<span class="cm-name">' + esc(x.표시 || x.이름) + '</span>' +
    '<span class="cm-meta">' + esc(meta) + '</span>' +
    '<span class="cm-time">' + esc(time) + '</span>' +
    (block ? '<span class="cm-block-tag">' + esc(block) + '</span>' : '') +
    (roles && roles.length ? '<span class="cm-roles">' + esc(roles.join('·')) + '</span>' : '') +
    '</label>';
}

function chalkModalSync(d, role) {
  if (!CHALK_MODAL || CHALK_MODAL.role !== role || CHALK_MODAL.date !== d.date) return;
  var st = CHALK_STATE[chalkKeyOf(d, role)];
  var set = {};
  if (st) { set = st.items; }
  else { (chalkRoleOf(d, role).items || []).forEach(function (x) { set[x.staff_id] = x; }); }
  $$('#cmList .cm-ck').forEach(function (ck) {
    var sid = ck.getAttribute('data-sid');
    var on = !!set[sid];
    if (ck.checked !== on) ck.checked = on;
    var row = ck.closest('.cm-row');
    if (row) row.classList.toggle('on', on);
  });
  var s = $('#cmState');
  if (!s) return;
  if (!st) { s.textContent = '저장됨'; return; }
  s.textContent = st.running ? '저장 중…' : (st.failed ? '일부 저장 실패 · 다시 체크해 주세요' : (Object.keys(st.saved).length ? '저장됨' : '아직 저장 전'));
}

/** 업무담당 배정 팝업 — 그 날짜의 담당조원 체크리스트(서버 응답을 기다리지 않는다). */
function chalkRoleModal(d, role) {
  var r = chalkRoleOf(d, role);
  var crew = chalkCrew(d);
  function roleBlock(x) {
    var st0 = chalkStartMin(x.시작);
    if (st0 === null) return '';
    if (role === '오픈' && st0 >= CHALK_PM_MIN) return '오후 출근조 — 오픈 불가';
    if (role === '전체근무' && st0 < CHALK_PM_MIN) return '오전 출근조 — 전체근무 제외';
    return '';
  }
  CHALK_MODAL = { date: d.date, role: role };
  if (CHALK_SHOWALL[role] === undefined) CHALK_SHOWALL[role] = false;
  var h = '<h3>' + esc(r.아이콘 || '') + ' ' + esc(chalkName(role)) + ' · ' + esc(d.date) + '(' + esc(d.요일 || weekdayKo(d.date)) + ')</h3>' +
    '<div class="cm-head"><span class="muted small" id="cmMode"></span><span style="flex:1"></span>' +
    '<button class="btn sm ghost" id="cmAll">' + (CHALK_SHOWALL[role] ? '기본만' : '전체 보기') + '</button></div>' +
    '<div class="cm-list" id="cmList"></div>' +
    '<div class="cm-note">' + esc(chalkHint(role, r.안내)) +
    ((role === '오픈' || role === '전체근무') ? ' · <b>오전 출근조와 오후 출근조는 같은 사람을 넣을 수 없습니다.</b>' : '') +
    ' · 배정은 이 날짜에만 쌓입니다 · 퇴사·퇴사예정자는 목록에서 제외됩니다.</div>' +
    '<div class="foot"><span class="cm-state" id="cmState"></span><button class="btn primary" id="cmDone">완료</button></div>';
  var m = modal(h);
  m.querySelector('#cmDone').onclick = closeModal;
  m.querySelector('#cmAll').onclick = function () {
    CHALK_SHOWALL[role] = !CHALK_SHOWALL[role];
    this.textContent = CHALK_SHOWALL[role] ? '기본만' : '전체 보기';
    cmPaint();
  };
  m.querySelector('#cmList').addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'INPUT' || t.type !== 'checkbox') return;
    chalkToggle(d, role, t.getAttribute('data-sid'), t.getAttribute('data-name') || '', !!t.checked);
  });
  function cmPaint() {
    var box = m.querySelector('#cmList');
    if (!box) return;
    var st2 = CHALK_STATE[chalkKeyOf(d, role)];
    var set = {};
    if (st2) set = st2.items;
    else (chalkRoleOf(d, role).items || []).forEach(function (x) { set[x.staff_id] = x; });
    var html = '';
    if (!crew.list.length) html += '<div class="empty">' + (crew.mode === '근무표' ? '이 날짜 근무표에 근무자가 없습니다.' : '이 날짜 근무요일에 해당하는 크루가 없습니다.') + '</div>';
    var isHospital = (role === '병원' || isSplitRole(role));
    html += crew.list.filter(function (x) { return !(isHospital && chalkSkipStaff(x)); }).map(function (x) {
      return cmRow(x, !!set[x.staff_id], chalkOtherRoles(d, role, x.staff_id), roleBlock(x));
    }).join('');
    if (CHALK_SHOWALL[role]) {
      var extra = crew.off.concat(crew.rest);
      html += '<div class="cm-sec">휴무·미근무 ' + extra.length + '명</div>';
      html += extra.length ? extra.map(function (x) { return cmRow(x, !!set[x.staff_id], chalkOtherRoles(d, role, x.staff_id)); }).join('') : '<div class="muted small">없음</div>';
    }
    box.innerHTML = html;
    var mode = m.querySelector('#cmMode');
    if (mode) mode.innerHTML = (crew.mode === '근무표' ? '근무표 기준 담당조원' : '근무표 없음 · 근무요일 기준') +
      ' <b>' + crew.list.length + '</b>명';
    chalkModalSync(d, role);
  }
  cmPaint();
}

/* ---- 오늘 연차·대체·대기 (v1.6.10) — 날짜마다 다시 계산한다 ----
 * 사용자 지시(2026-12-09): 당일 근무자(대체 투입 포함)·연차 사용자는 대기 명단에 들어가면 안 된다.
 * 연차대기 = 그날 케어 1·2·3팀 중 실제로 일하지도, 연차·휴가도 아닌 사람(대체 투입 가능).
 * 월차대기 = 그중 이번 달 월차를 아직 쓰지 않은 사람. */
var ROSTER = null, ROSTER_ASKED = false, LEAVE_ROWS = null, LEAVE_ASKED = false;
function rosterFetch() {
  api('staff_list', {}).then(function (r) {
    var m = {};
    ((r && r.staff) || []).forEach(function (s) { m[s.staff_id] = s; });
    ROSTER = m; leaveRepaint();
  }).catch(function () { ROSTER = {}; });
}
function leaveFetch() {
  api('leave_list', {}).then(function (r) {
    LEAVE_ROWS = (r && r.leaves) || []; leaveRepaint();
  }).catch(function () { LEAVE_ROWS = []; });
}
function leaveRepaint() {
  if ($('#bLeave') && window._board) $('#bLeave').innerHTML = leaveStripHtml(window._board);
}
function leaveCalc(d) {
  d = d || {};
  var c = d.칠판 || {}, l = c.휴가 || {};
  var date = String(d.date || c.date || '');
  var on = {}, used = {}, sub = {};
  fieldStaff(d.staff).forEach(function (s) { on[s.staff_id] = 1; });        // 당일 근무(대체 투입 포함)
  (l.사용 || []).forEach(function (x) { used[x.staff_id] = 1; });            // 연차·휴가 사용
  (l.대체 || []).forEach(function (x) { sub[x.staff_id] = 1; });             // 대체 투입자
  (d.offDuty || []).forEach(function (o) {
    if (/^(연차|병가|공가|동원|교육)$/.test(String(o.코드 || ''))) used[o.staff_id] = 1;
  });
  var pool = (d.allStaff || []).filter(function (s) {
    if (fieldOutStaff(s)) return false;
    if (['1팀', '2팀', '3팀'].indexOf(String(s.팀 || '')) < 0) return false;   // 케어 1·2·3팀만
    if (on[s.staff_id] || sub[s.staff_id] || used[s.staff_id]) return false;
    var r = ROSTER && ROSTER[s.staff_id];
    if (r) {
      if (r.상태 && r.상태 !== '재직' && r.상태 !== '승인') return false;
      if (r.퇴사예정일) return false;                                        // 곧 나가는 사람은 대기 아님
    }
    return true;
  });
  function rank(a, b) {
    var ia = TEAM_ORDER.indexOf(a.팀), ib = TEAM_ORDER.indexOf(b.팀);
    if (ia < 0) ia = 80; if (ib < 0) ib = 80;
    return ia - ib || (a.이름 < b.이름 ? -1 : 1);
  }
  pool.sort(rank);
  var mon = date.substring(0, 7), 월차사용 = {};
  (LEAVE_ROWS || []).forEach(function (r) {
    if (String(r.유형 || '') !== '월차') return;
    var s1 = String(r.시작일 || '').substring(0, 7), s2 = String(r.종료일 || r.시작일 || '').substring(0, 7);
    if (mon && s1 !== mon && s2 !== mon) return;
    월차사용[r.staff_id] = 1;
  });
  var 월차 = pool.filter(function (s) { return !월차사용[s.staff_id]; });
  return { 사용: l.사용 || [], 대체: l.대체 || [], 대기: pool, 월차: 월차 };
}

function leaveStripHtml(d) {
  var c = (d && d.칠판) || {}, l = c.휴가 || {};
  if (d && d.canLead && !ROSTER_ASKED) { ROSTER_ASKED = true; rosterFetch(); }
  if (!LEAVE_ASKED) { LEAVE_ASKED = true; leaveFetch(); }
  /* 퇴사예정자까지 빼야 명단이 맞는다 — 직원 상태를 받기 전에는 이름을 먼저 보여 주지 않는다. */
  if (d && d.canLead && !ROSTER) {
    return '<div class="card" style="margin-bottom:12px;border-color:#F3C6D2">' +
      '<div class="card-t"><span class="dot" style="background:#E51B54"></span>연차·대체·대기' +
      '<span class="chip" style="margin-left:auto">' + esc(c.요일 || d.weekday || '') + '</span></div>' +
      '<div class="muted small">대기 명단 계산 중…</div></div>';
  }
  var v = leaveCalc(d);
  var 사용 = v.사용, 대체 = v.대체, 대기 = v.대기, 월차 = v.월차;
  if (!사용.length && !대체.length && !대기.length && !월차.length) return '';
  function nm(x) { return esc(x.이름 || x.staff_id || ''); }
  function list(arr) { return arr.length ? arr.map(nm).join(', ') : '없음'; }
  var h = '<div class="card" style="margin-bottom:12px;border-color:#F3C6D2">' +
    '<div class="card-t"><span class="dot" style="background:#E51B54"></span>연차·대체·대기' +
    '<span class="chip" style="margin-left:auto">' + esc(c.요일 || (d && d.weekday) || '') + '</span></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap">' +
    사용.map(function (x) { return '<span class="chip bad">연차 사용 ' + nm(x) + '</span>'; }).join('') +
    대체.map(function (x) { return '<span class="chip ok">대체 ' + nm(x) + '</span>'; }).join('') +
    '</div>';
  h += '<div class="small" style="margin-top:6px"><b>연차대기 ' + 대기.length + '명</b> · ' + list(대기) + '</div>';
  h += '<div class="small" style="margin-top:2px"><b>월차대기 ' + 월차.length + '명</b> · ' + list(월차) + '</div>';
  h += '<div class="muted small" style="margin-top:4px">당일 근무·대체 투입·연차 사용 인원은 대기 명단에서 빠집니다(날짜마다 다시 계산).</div>';
  return h + '</div>';
}

/* 업무보고 대상 — 2026-12-10 부터는 서버가 계산한 정해진 명단(팀장급·박종관·최은세 [+마케팅])을
 * 그대로 쓴다. 근무표 근무자 전체가 분모가 아니다. */
function reportCounts(d) {
  var s = (d && d.summary) || {};
  if (typeof s.보고대상 === 'number') return { 대상: s.보고대상, 미제출: s.보고미제출 || 0 };
  var exec = (d.staff || []).filter(function (x) { return !!FIELD_OUT_IDS[x.staff_id]; }).length;
  var 대상 = Math.max(0, (d.staff || []).length - exec);
  return { 대상: 대상, 미제출: Math.min(대상, s.보고미제출 || 0) };
}

function boardPaint(d) {
  window._board = d;
  /* v1.6.12 — 응답이 늦게 와 화면을 떠난 뒤(캐시→실시간) 그리면 대상이 없다. 조용히 건너뛴다. */
  if (!$('#bStats')) return;
  if ($('#bBrief')) { $('#bBrief').innerHTML = briefCardHtml(d); bindBrief(d); }
  if ($('#bChalk')) { $('#bChalk').innerHTML = chalkStripHtml(d); bindChalk(d); }
  if ($('#bLeave')) $('#bLeave').innerHTML = leaveStripHtml(d);
  var s = d.summary;
  $('#bStats').innerHTML =
    stat('등원 예정', s.등원예정) + stat('입실', s.입실) + stat('미배정 블록', s.미배정블록, s.미배정블록 > 0) +
    stat('지연', s.지연, s.지연 > 0) + (bodyToday(s) ? stat('멍바디 미체크', s.멍바디미체크, s.멍바디미체크 > 0)
      : stat('멍바디', '매주 금요일', false)) +
    stat('승인대기', s.승인대기, s.승인대기 > 0) + stat('보고 미제출', reportCounts(d).미제출, reportCounts(d).미제출 > 0) + stat('연차', s.연차);

  // 오늘 근무 N명 · 휴무/연차 M명 (경영·경영지원·마케팅은 보드에서 뺀다)
  var off = fieldStaff(d.offDuty || []);
  var dh = '<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">' +
    '<span class="chip ok">오늘 근무 ' + fieldStaff(d.staff).length + '명</span>' +
    '<span class="chip warn">휴무·연차 ' + off.length + '명</span>';
  off.forEach(function (o) {
    dh += '<span class="chip" style="cursor:default">' + esc(o.이름) + ' <b style="font-weight:700">' + esc(o.코드) + '</b></span>';
  });
  dh += '<span style="flex:1"></span>';
  dh += '<div class="seg" id="bViewSeg">' +
    '<button class="seg-b' + (BOARD_VIEW === 'timeline' ? ' on' : '') + '" data-bv="timeline">타임테이블</button>' +
    '<button class="seg-b' + (BOARD_VIEW === 'grid' ? ' on' : '') + '" data-bv="grid">보드</button></div>';
  if (d.canLead) dh += '<button class="btn sm primary" id="bDutyEdit">근무 편성 편집</button>';
  dh += '</div>';
  $('#bDuty').innerHTML = dh;
  var be = $('#bDutyEdit');
  if (be) be.onclick = function () { dutyEditMode = !dutyEditMode; boardPaint(window._board); };
  $$('#bViewSeg .seg-b').forEach(function (b) {
    b.onclick = function () {
      BOARD_VIEW = b.getAttribute('data-bv');
      try { localStorage.setItem('petko_board_view', BOARD_VIEW); } catch (e) { }
      boardPaint(window._board);
    };
  });

  // 투약 카드
  var meds = d.투약 || [];
  $('#bMed').innerHTML = meds.length
    ? '<div class="card" style="border-color:#F3BFBF;background:#FDECEC;margin-bottom:12px"><div class="card-t" style="color:#C80808"><span class="dot" style="background:#C80808"></span>💊 오늘 투약 ' + meds.length + '명 — 급여 전 확인</div>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap">' + meds.map(function (m) {
        return '<a class="chip bad" href="#/dogs/' + esc(m.dog_id) + '">' + esc(m.이름) + ' · ' + esc(m.약물명 || '약물') +
          (m.투약용량 ? ' ' + esc(m.투약용량) : '') + (m.투약시간 ? ' (' + esc(m.투약시간) + ')' : '') + (m.투약보관 ? ' · ' + esc(m.투약보관) : '') + '</a>';
      }).join('') + '</div></div>'
    : '';

  if (dutyEditMode) { renderDutyEdit(d); return; }
  boardBodyPaint(d);
}

/* ---- 보드 본문(타임테이블 / 칸반 보드) — 배정 직후에도 이 함수로만 다시 그린다 ---- */
var BOARD_VIEW = (function () { try { return localStorage.getItem('petko_board_view') || 'timeline'; } catch (e) { return 'timeline'; } })();

function boardBodyPaint(d) {
  var body = $('#bBody');
  if (!body) return;
  d = d || window._board || {};
  body.innerHTML = (BOARD_VIEW === 'timeline') ? boardTimelineHtml(d) : boardHtml(d);
  (BOARD_VIEW === 'timeline') ? bindTimeline(d) : bindBoard(d);
}

function boardBodyRepaint() {
  if (dutyEditMode) return;
  if (!$('#bBody') || !window._board) return;
  boardBodyPaint(window._board);
}

/* ================= 타임테이블 보드 (07:30~21:30) =================
 * 행 = 오늘 근무자, 가로축 = 시간. 출근~퇴근 바 위에 근무표 역할과 시간대별 업무 블록을
 * 색으로 올린다. 블록/빈 칸을 누르면 바로 그 자리에서 담당을 바꾼다(팝업은 0ms). */
var TT_START = 450, TT_END = 1290;   // 07:30 ~ 21:30
var TT_PPM = 1.15;                    // 1분당 픽셀
var TT_ROLE_ANCHOR = { '병원오픈': 540, '병원마감': 1200, '오픈': 450, '오픈픽업': 510, '병원': 540, '전체근무': 720, '마감': 1230, '마감픽업': 1275 };
var TT_ROLE_COLOR = { '병원오픈': '#8E0B2B', '병원마감': '#A8163A', '병원': '#8E0B2B', '오픈': '#C98A00', '오픈픽업': '#2B4C7E', '전체근무': '#4F4F4F', '마감': '#6A4C93', '마감픽업': '#2B4C7E' };

/* ---- 근무표 역할 표시 — 병원은 '병원 오픈 · 병원 마감'으로 나눠 보여준다 ----
 * 저장은 백엔드 규격을 그대로 쓴다: 역할='병원' + 구분='오픈'/'마감'.
 * (백엔드 CHALK_ROLES 6역할에 '병원오픈/병원마감'을 새로 넣지 않고도 화면에서 분리) */
var CHALK_SPLIT = {
  '병원오픈': { base: '병원', 구분: '오픈', 아이콘: '🏥', 안내: '병원 오픈 담당' },
  '병원마감': { base: '병원', 구분: '마감', 아이콘: '🌡️', 안내: '병원 마감 담당' }
};
function isSplitRole(role) { return !!CHALK_SPLIT[role]; }
function saveRoleOf(role) { return CHALK_SPLIT[role] ? CHALK_SPLIT[role].base : role; }
function saveGuOf(role) { return CHALK_SPLIT[role] ? CHALK_SPLIT[role].구분 : ''; }

/* v1.7.1 — 화면에 보이는 역할 이름·설명. 저장 키(오픈픽업·전체근무·마감픽업)는 그대로 둔다.
 * 오픈 = 오전 출근조(08:00) · 전체근무 = 오후합류해 업무 전반을 맡는 오후 출근조 — 같은 사람을 양쪽에 넣을 수 없다. */
var CHALK_NAME = { '오픈픽업': '등원운행', '마감픽업': '하원운행' };
var CHALK_HINT = {
  '병원오픈': '병원 오픈 담당',
  '병원마감': '병원 마감 담당',
  '오픈': '오전 출근조 (08:00 · 오후 전체근무와 중복 배정 금지)',
  '오픈픽업': '오전 픽업',
  '전체근무': '오후합류 (12시~마감)',
  '마감': '',
  '마감픽업': '오후·저녁 드랍'
};
function chalkName(role) { return CHALK_NAME[role] || role || ''; }
function chalkHint(role, fallback) { return CHALK_HINT.hasOwnProperty(role) ? CHALK_HINT[role] : (fallback || ''); }
/** 11:00 이후 출근 = 오후 출근조. (케M 12:00 · 책M 11:40) */
var CHALK_PM_MIN = 660;
function chalkStartMin(t) { var m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; }
/** 오전 출근조(오픈) ↔ 오후 출근조(전체근무) 중복 금지 — 막아야 하면 사유 문구를 돌려준다. */
function chalkShiftConflict(d, role, sid) {
  var c = chalkCrew(d).byId[sid] || {};
  var st = chalkStartMin(c.시작);
  if (st === null) return '';
  if (role === '오픈' && st >= CHALK_PM_MIN) return '오후 출근조(' + (c.시작 || '12:00') + ')는 오픈(오전 출근조)에 넣을 수 없습니다 — 오전조·오후조는 겹치지 않습니다.';
  if (role === '전체근무' && st < CHALK_PM_MIN) return '오전 출근조(' + (c.시작 || '08:00') + ')는 전체근무(오후 출근조)에 넣을 수 없습니다 — 오전조·오후조는 겹치지 않습니다.';
  return '';
}
/** 오후 합류가 있는 날인지 — 없으면 빈 전체근무는 미배정이 아니다. */
function chalkHasPM(d) {
  var staff = ((d || window._board || {}).staff) || [], hit = false;
  staff.forEach(function (s) {
    if (['케어', '픽드랍', '시설/총무'].indexOf(String(s.파트 || '')) < 0) return;
    var m = chalkStartMin(s.시작);
    if (m !== null && m >= CHALK_PM_MIN) hit = true;
  });
  return hit;
}
/** 빈 역할 수 — 오후 합류가 없는 날의 전체근무는 빈 역할로 세지 않는다. */
function chalkEmptyRoles(d) {
  var ch = (d || {}).칠판 || {}, pm = chalkHasPM(d), n = 0;
  (ch.roles || []).forEach(function (r) {
    if ((r.items || []).length) return;
    if (r.역할 === '전체근무' && !pm) return;
    n++;
  });
  return n;
}
/* 대표원장(장진희)·임원·사무 부문은 현장 역할 후보에서 뺀다 (2026-12-09 사용자 지시). */
function chalkSkipStaff(x) { return fieldOutStaff(x) || (x && (x.staff_id === 'S012' || x.이름 === '장진희')); }

/** 화면에 그릴 근무표 역할 목록 — 병원 하나를 병원오픈·병원마감 둘로 펼친다. */
function chalkRoleList(d) {
  var out = [];
  (((d || {}).칠판 || {}).roles || []).forEach(function (r) {
    if (r.역할 !== '병원') { out.push(r); return; }
    ['병원오픈', '병원마감'].forEach(function (vr) {
      var def = CHALK_SPLIT[vr];
      var has = (r.items || []).filter(function (x) { return !chalkSkipStaff(x) && (x.자동 || (x.구분 || '') === def.구분); }).length;
      out.push({ 역할: vr, 아이콘: def.아이콘, 안내: def.안내, 저장: !!has, 비움: false, items: [] });
    });
  });
  return out;
}

/* ---- 동명이인 이름 표시 — 호칭의 괄호(예: 은빈(수의))를 붙여 구분한다 ---- */
var NAME_IDX = null;
function nameIndex(d) {
  var board = d || window._board || {};
  if (NAME_IDX && NAME_IDX._for === board) return NAME_IDX;
  var byId = {}, count = {};
  ((board.allStaff || []).concat(board.staff || [])).forEach(function (s) {
    if (!s || !s.staff_id) return;
    if (!byId[s.staff_id]) {
      byId[s.staff_id] = { 이름: s.이름, 호칭: s.호칭 || '' };
      count[s.이름] = (count[s.이름] || 0) + 1;
    } else if (s.호칭 && !byId[s.staff_id].호칭) {
      byId[s.staff_id].호칭 = s.호칭;
    }
  });
  NAME_IDX = { _for: board, byId: byId, count: count };
  return NAME_IDX;
}
function staffDisp(s, d) {
  s = s || {};
  var idx = nameIndex(d);
  var rec = idx.byId[s.staff_id] || {};
  var n = s.이름 || rec.이름 || '';
  if (!n || idx.count[n] <= 1) return n;
  var m = String(s.호칭 || rec.호칭 || '').match(/\(([^)]+)\)/);
  return m ? n + '(' + m[1] + ')' : n;
}

/* 근무표 칩의 이름 — staff_id 가 있으면 직원 탭의 성 포함 풀네임을 쓴다.
 * 동명이인(김은빈 S005/S028)은 호칭 괄호로 구분해 '김은빈(수의)'까지 보여 준다. */
function chalkDisp(i, d) {
  i = i || {};
  var idx = nameIndex(d);
  var rec = idx.byId[i.staff_id] || {};
  var n = rec.이름 || i.이름 || '';
  if (!n) return '';
  var cnt = idx.count[n] || 1;
  if (cnt <= 1) return n;
  var m = String(rec.호칭 || i.호칭 || '').match(/\(([^)]+)\)/);
  if (m) return n + '(' + m[1] + ')';
  var own = String(i.이름 || '');
  if (own && own !== n && own.indexOf(n) === 0) return own;
  return n;
}
function chalkItemDisp(x, d) {
  return { staff_id: x.staff_id, 이름: chalkDisp(x, d), 구분: x.구분 || '', 순서: x.순서,
    자동: x.자동, 코드: x.코드, 시작: x.시작, 종료: x.종료 };
}

function ttX(min) { return Math.max(0, (min - TT_START)) * TT_PPM; }
function ttW(min) { return Math.max(16, min * TT_PPM); }

function boardTimelineHtml(d) {
  d = d || {};
  var crew = chalkCrew(d);
  var totalW = ttX(TT_END);
  var head = '<div class="tt-axis" style="width:' + totalW + 'px">';
  for (var m = TT_START; m <= TT_END; m += 60) {
    head += '<span class="tt-tick" style="left:' + ttX(m) + 'px">' + pad2(Math.floor(m / 60)) + ':' + pad2(m % 60) + '</span>';
  }
  head += '</div>';
  var roleMap = {};
  chalkRoleList(d).forEach(function (r) {
    (chalkItemsFor(d, r.역할) || []).forEach(function (it) {
      (roleMap[it.staff_id] = roleMap[it.staff_id] || []).push({ 역할: r.역할, 아이콘: r.아이콘 || '', 구분: it.구분 || '' });
    });
  });
  var body = '';
  groupByTeam(crew.list).forEach(function (g) {
    body += '<div class="tt-team">' + esc(g.team) + ' <span class="tt-dim">· ' + g.members.length + '명</span></div>';
    g.members.forEach(function (st) {
      body += ttRowHtml(d, st, roleMap[st.staff_id] || [], totalW);
    });
  });
  if (!crew.list.length) body = '<div class="empty">이 날짜 근무표에 근무자가 없습니다. 근무 편성에서 먼저 등록해 주세요.</div>';
  var legend = '<div class="tt-legend"><span><i style="background:#C80808"></i>케어</span><span><i style="background:#E51B54"></i>훈련</span>' +
    '<span><i style="background:#2E86AB"></i>아쿠아</span><span><i style="background:#6A4C93"></i>재활</span>' +
    '<span><i style="background:#B5651D"></i>살롱</span><span><i style="background:#8E0B2B"></i>진료</span>' +
    '<span class="tt-dim">역할 배지는 근무표 역할(시작 기준) · 오픈(오전 출근조)과 전체근무(오후 출근조)는 겹치지 않습니다</span></div>';
  return '<div class="tt-wrap"><div class="tt-scroll">' +
    '<div class="tt-pin">' + head + '</div>' + body + '</div></div>' + legend +
    '<div class="muted small" style="margin-top:6px">' + (crew.mode === '근무표' ? '근무표 기준' : '근무표 없음 · 근무요일 기준') +
    ((state.user && state.user.canLead) ? ' · 블록이나 빈 칸을 누르면 담당을 바로 바꿉니다.' : ' · 열람 전용(편성 변경은 팀장 이상)') + '</div>';
}

function ttRowHtml(d, st, roles, totalW) {
  var s = st.시작 ? minutes(st.시작) : null, e = st.종료 ? minutes(st.종료) : null;
  var bar = '';
  if (s !== null && e !== null && e > s) {
    bar = '<div class="tt-bar" style="left:' + ttX(s) + 'px;width:' + ttW(e - s) + 'px" title="' + esc(st.코드 + ' ' + st.시작 + '~' + st.종료) + '"></div>';
  }
  var blocks = (d.blocks || []).filter(function (b) { return b.staff_id === st.staff_id; }).map(function (b) {
    var bs = minutes(b.start), be2 = Math.max(minutes(b.end), bs + 10);
    var color = b.상태 === '지연' ? '#C80808' : (b.상태 === '미배정' ? '#9B9B9B' : typeColor(b.유형));
    var cls = 'tt-blk' + (b.상태 === '완료' ? ' done' : '') + (b.충돌여부 === 'Y' ? ' warn' : '');
    return '<div class="' + cls + '" data-block="' + esc(b.block_id) + '" style="left:' + ttX(bs) + 'px;width:' + ttW(be2 - bs) + 'px;background:' + color + '"' +
      ' title="' + esc((b.dog || b.유형) + ' ' + b.start + '~' + b.end + ' · ' + b.상태) + '">' +
      (b.투약 ? '💊' : '') + esc(b.dog || b.유형) + '</div>';
  }).join('');
  var roleChips = roles.map(function (r, i) {
    var anchor = TT_ROLE_ANCHOR[r.역할];
    if (anchor === undefined) anchor = (s !== null ? s : TT_START);
    if (s !== null && anchor < s) anchor = s;
    return '<span class="tt-role" style="left:' + ttX(anchor) + 'px;top:' + (2 + (i % 3) * 15) + 'px;background:' + (TT_ROLE_COLOR[r.역할] || '#4F4F4F') + '"' +
      ' title="' + esc('근무표 역할 · ' + chalkName(r.역할) + (r.구분 && !isSplitRole(r.역할) ? ' ' + r.구분 : '') + ' (시간 미지정)') + '">' + esc(r.아이콘) + esc(chalkName(r.역할)) + '</span>';
  }).join('');
  var empty = '';
  for (var h = 480; h < 1260; h += 120) {
    empty += '<div class="tt-slot" data-staff="' + esc(st.staff_id) + '" data-min="' + h + '" style="left:' + ttX(h) + 'px;width:' + ttW(120) + 'px"></div>';
  }
  return '<div class="tt-row" data-staff="' + esc(st.staff_id) + '">' +
    '<div class="tt-who"><b>' + esc(staffDisp(st, d)) + '</b>' +
    '<span class="tt-dim">' + esc(st.팀 || st.파트 || '') + ' · ' + esc(st.코드 || '-') + (st.시작 ? ' ' + esc(st.시작) + '~' + esc(st.종료) : '') + '</span></div>' +
    '<div class="tt-lane" style="width:' + totalW + 'px" data-staff="' + esc(st.staff_id) + '">' +
    bar + empty + blocks + roleChips + '</div></div>';
}

function bindTimeline(d) {
  $$('.tt-lane').forEach(function (lane) {
    lane.addEventListener('click', function (e) {
      var b = e.target.closest('[data-block]');
      var cur = window._board || d;
      if (b) {
        var id = b.getAttribute('data-block');
        var blk = (cur.blocks || []).filter(function (x) { return x.block_id === id; })[0];
        if (blk) blockModal(blk, cur);
        return;
      }
      var lane_ = e.currentTarget;
      var staffId = lane_.getAttribute('data-staff');
      var rect = lane_.getBoundingClientRect();
      var px = e.clientX - rect.left;
      var min = Math.max(TT_START, Math.min(TT_END, Math.round(TT_START + px / TT_PPM / 15) * 15));
      ttSlotSheet(cur, staffId, min);
    });
  });
}

/** 빈 칸을 눌렀을 때 — 그 시간에 배정할 역할을 고르고 바로 담당 체크 팝업으로 간다. */
function ttSlotSheet(d, staffId, min) {
  var who = (chalkCrew(d).byId[staffId] || {}).이름 || staffId;
  var hhmm = pad2(Math.floor(min / 60)) + ':' + pad2(min % 60);
  var roles = ['병원오픈', '병원마감', '오픈', '오픈픽업', '전체근무', '마감', '마감픽업'];
  var h = '<h3>' + esc(hhmm) + ' · ' + esc(who) + '</h3>' +
    '<div class="muted small" style="margin-bottom:10px">근무표 역할을 골라 담당을 배정합니다. 오픈(오전 출근조)과 전체근무(오후 출근조)는 겹치지 않습니다.</div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap">' +
    roles.map(function (r) {
      return '<button class="btn sm" data-role="' + esc(r) + '">' + esc((TT_ICON[r] || '') + ' ' + chalkName(r)) + '</button>';
    }).join('') + '</div>' +
    '<div class="cm-note">시간대별 업무(픽업·집중·재활훈련·영상피드)는 <a href="#/training-plan">집중·재활훈련</a>, 직원 교대 휴게는 <a href="#/break">직원 휴게</a>에서 넣습니다.</div>' +
    '<div class="foot"><button class="btn ghost" id="ttX">닫기</button></div>';
  var m = modal(h);
  m.querySelector('#ttX').onclick = closeModal;
  $$('[data-role]', m).forEach(function (b) {
    b.onclick = function () { closeModal(); chalkRoleModal(d, b.getAttribute('data-role')); };
  });
}
var TT_ICON = { '병원오픈': '🏥', '병원마감': '🌡️', '병원': '🏥', '오픈': '🔑', '오픈픽업': '🚐', '전체근무': '👥', '마감': '🔒', '마감픽업': '🌙' };

var dutyEditMode = false;
var dutyPick = '';

function renderDutyEdit(d) {
  var teams = {};
  (d.allStaff || []).forEach(function (st) { var t = teamOf(st); (teams[t] = teams[t] || []); });
  TEAM_ORDER.forEach(function (t) { teams[t] = teams[t] || []; });
  (d.staff || []).forEach(function (st) { teams[teamOf(st)] = teams[teamOf(st)] || []; });
  var keys = Object.keys(teams).sort(function (a, b) {
    var ia = TEAM_ORDER.indexOf(a), ib = TEAM_ORDER.indexOf(b);
    if (ia < 0) ia = 99; if (ib < 0) ib = 99;
    return ia - ib || (a < b ? -1 : 1);
  });
  var onIds = {};
  (d.staff || []).forEach(function (st) { onIds[st.staff_id] = st; });
  var offIds = {};
  (d.offDuty || []).forEach(function (st) { offIds[st.staff_id] = st; });
  var all = d.allStaff || [];

  var html = '<div class="range-note" style="margin-bottom:10px">직원 칩을 조별 구역으로 <b>끌어다 놓으면</b> 근무표에 바로 반영됩니다. 휴무·연차 구역으로 옮기면 휴무 처리됩니다. (모바일: 칩 탭 → 구역 탭)</div>';
  html += '<div class="grid g3" style="align-items:start">';
  keys.forEach(function (t) {
    html += dutyZone(t, t, all.filter(function (st) { return teamOf(st) === t; }), onIds, offIds);
  });
  html += dutyZone('off', '휴무·연차', all.filter(function (st) { return offIds[st.staff_id]; }), onIds, offIds);
  html += '</div>';
  html += '<div class="muted small" style="margin-top:10px">근무표에 없는 인원을 조로 옮기면 코드 <b>지원</b>으로 출근 처리됩니다. 코드는 칩의 선택상자에서 변경할 수 있습니다.</div>';
  $('#bBody').innerHTML = html;
  bindDutyEdit(d);
}

function dutyZone(key, label, list, onIds, offIds) {
  var isOff = key === 'off';
  var h = '<div class="duty-zone" data-zone="' + esc(key) + '" data-kind="' + (isOff ? 'off' : 'team') + '">' +
    '<div class="duty-zone-h">' + esc(label) + ' <span class="muted">' + list.length + '명</span></div><div class="duty-zone-b">';
  list.sort(function (a, b) { return (isLeadRole(a.역할) ? 0 : 1) - (isLeadRole(b.역할) ? 0 : 1) || (a.이름 < b.이름 ? -1 : 1); });
  if (!list.length) h += '<div class="muted small">비어 있음</div>';
  list.forEach(function (st) {
    var on = onIds[st.staff_id], off = offIds[st.staff_id];
    var code = on ? on.코드 : (off ? off.코드 : '휴');
    h += '<div class="duty-chip' + (isLeadRole(st.역할) ? ' lead' : '') + '" draggable="true" data-sid="' + esc(st.staff_id) + '">' +
      '<div class="row" style="gap:6px"><b>' + esc(st.표시 || st.이름) + '</b>' +
      '<span class="who-tag">' + esc(st.직급군 || (isLeadRole(st.역할) ? '팀장급' : '일반사원')) + '</span>' +
      '<span class="muted small" style="margin-left:auto">' + esc(st.파트) + '</span></div>' +
      '<select class="duty-code" data-sid="' + esc(st.staff_id) + '">' + optHtml(SHIFT_CODES, code) + '</select></div>';
  });
  return h + '</div></div>';
}

function bindDutyEdit(d) {
  var zones = $$('.duty-zone');
  $$('.duty-chip').forEach(function (chip) {
    chip.addEventListener('dragstart', function (e) {
      e.dataTransfer.setData('text/plain', chip.getAttribute('data-sid'));
      e.dataTransfer.effectAllowed = 'move';
    });
    chip.addEventListener('click', function (e) {
      if (e.target.tagName === 'SELECT') return;
      dutyPick = dutyPick === chip.getAttribute('data-sid') ? '' : chip.getAttribute('data-sid');
      $$('.duty-chip').forEach(function (c) { c.classList.toggle('picked', c.getAttribute('data-sid') === dutyPick); });
    });
  });
  zones.forEach(function (z) {
    z.addEventListener('dragover', function (e) { e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', function () { z.classList.remove('over'); });
    z.addEventListener('drop', function (e) {
      e.preventDefault(); z.classList.remove('over');
      var sid = e.dataTransfer.getData('text/plain');
      if (sid) dutyMove(sid, z.getAttribute('data-zone'), z.getAttribute('data-kind'));
    });
    z.addEventListener('click', function (e) {
      if (e.target.closest('.duty-chip') || !dutyPick) return;
      dutyMove(dutyPick, z.getAttribute('data-zone'), z.getAttribute('data-kind'));
      dutyPick = '';
    });
  });
  $$('.duty-code').forEach(function (sel) {
    sel.addEventListener('change', function () {
      var sid = sel.getAttribute('data-sid');
      var code = sel.value;
      var isOff = OFF_CODES.indexOf(code) >= 0;
      var chip = sel.closest('.duty-chip');
      if (chip) { chip.classList.add('saving'); }
      api('board_duty', { date: d.date, staff_id: sid, op: isOff ? 'off' : 'on', code: code })
        .then(function (r) { if (r) { toast('근무코드 ' + code); boardPaint(r); } })
        .catch(function (e) { if (chip) chip.classList.remove('saving'); toast(e && e.message ? e.message : '변경 실패'); });
    });
  });
}

function dutyMove(sid, zone, kind) {
  var d = window._board || {};
  var p = { date: d.date, staff_id: sid, op: kind === 'off' ? 'off' : 'team' };
  if (kind === 'off') { p.code = '휴'; p.team = ''; }
  else p.team = zone;
  /* 화면 먼저 — 칩을 대상 구역으로 바로 옮긴다. */
  var chip = null, chips = $$('.duty-chip');
  for (var i = 0; i < chips.length; i++) if (chips[i].getAttribute('data-sid') === sid) chip = chips[i];
  var target = null, zones = $$('.duty-zone');
  for (var z = 0; z < zones.length; z++) if (zones[z].getAttribute('data-zone') === zone) target = zones[z].querySelector('.duty-zone-b');
  var before = chip ? { parent: chip.parentNode, next: chip.nextSibling } : null;
  if (chip && target) {
    chip.classList.add('saving');
    var sel = chip.querySelector('.duty-code');
    if (sel && kind === 'off') sel.value = '휴';
    target.insertBefore(chip, target.firstChild);
  }
  api('board_duty', p).then(function (r) {
    if (!r) return;
    var who = ((d.allStaff || []).filter(function (x) { return x.staff_id === sid; })[0] || {}).이름 || sid;
    toast(who + ' → ' + (kind === 'off' ? '휴무' : zone));
    boardPaint(r);
  }).catch(function (e) {
    if (before && chip) { before.parent.insertBefore(chip, before.next); chip.classList.remove('saving'); }
    toast((e && e.message ? e.message : '변경에 실패했습니다.') + ' — 되돌렸습니다');
  });
}

function boardHtml(d) {
  var H0 = 8, H1 = 20, cols = H1 - H0;
  var head = '<div class="board-head"><div>크루</div>';
  for (var h = H0; h < H1; h++) head += '<div>' + h + '</div>';
  head += '</div>';
  var rows2 = '';
  groupByTeam(fieldStaff(d.staff)).forEach(function (g) {
    rows2 += '<div class="board-team">' + esc(g.team) + ' <span style="font-weight:400;color:var(--idle)">· ' + g.members.length + '명</span></div>';
    g.members.forEach(function (st) {
      rows2 += '<div class="board-row"><div class="board-who"><b>' + esc(staffDisp(st, d)) +
        ' <span class="who-tag">' + esc(st.직급군 || (isLeadRole(st.역할) ? '팀장급' : '일반사원')) + '</span>' +
        /* v1.6.8 — 오늘 출근(GPS) 상태를 근무자 행에 그대로 보여 준다 */
        (st.출근 ? ' <span class="chip ' + (st.출근상태 === '지각' ? 'warn' : st.출근상태 === '반경외' ? 'bad' : 'ok') + ' mini">출근 ' + esc(st.출근) + (st.출근상태 && st.출근상태 !== '정상' ? ' ' + esc(st.출근상태) : '') + '</span>' : '') +
        '</b>' +
        '<span class="muted">' + esc(st.코드) + ' ' + esc(st.시작 || '') + '~' + esc(st.종료 || '') + '</span></div>';
      for (var hh = H0; hh < H1; hh++) {
        rows2 += '<div class="board-cell" data-hour="' + hh + '" data-staff="' + esc(st.staff_id) + '"></div>';
      }
      rows2 += '</div>';
    });
  });
  if (!fieldStaff(d.staff).length) rows2 = '<div class="empty">오늘 출근 인원이 근무표에 없습니다.</div>';
  var html = '<div class="board-wrap"><div class="board">' + head + rows2 + '</div></div>';
  // 모바일: 시간순 리스트
  var byHour = {};
  d.blocks.forEach(function (b) {
    var h = Math.max(H0, Math.min(H1 - 1, Math.floor(minutes(b.start) / 60)));
    (byHour[h] = byHour[h] || []).push(b);
  });
  var mHtml = '';
  Object.keys(byHour).map(Number).sort(function (a, b) { return a - b; }).forEach(function (h) {
    mHtml += '<div class="m-hour">' + h + ':00</div>';
    byHour[h].forEach(function (b) {
      var color = b.상태 === '지연' ? 'var(--bad)' : b.상태 === '미배정' ? '#9b9b9b' : typeColor(b.유형);
      mHtml += '<div class="m-blk" data-block="' + esc(b.block_id) + '"><span class="bar" style="background:' + color + '"></span>' +
        '<div><div class="t">' + (b.투약 ? '💊 ' : '') + esc(b.dog || b.유형) + ' · ' + esc(b.유형) + '</div>' +
        '<div class="muted">' + esc(b.start) + '~' + esc(b.end) + ' · ' + esc(b.상태) + (b.staff_id ? '' : ' · 미배정') + '</div></div></div>';
    });
  });
  html += '<div class="mobile-blocks">' + (mHtml || '<div class="empty">오늘 배정된 블록이 없습니다.</div>') + '</div>';
  html += '<div class="legend"><span><i style="background:#C80808"></i>케어</span>' +
    '<span><i style="background:#E51B54"></i>훈련</span><span><i style="background:#2B4C7E"></i>이동</span>' +
    '<span><i style="background:#0E7C66"></i>멍바디</span><span><i style="background:#9b9b9b"></i>미배정</span>' +
    '<span><i style="background:#C80808"></i>지연</span><span>💊 투약 개체</span></div>';
  return html;
}

function typeColor(t) {
  return ({ '훈련': '#E51B54', '케어': '#C80808', '멍바디': '#0E7C66', '이동': '#2B4C7E', '아쿠아': '#2E86AB',
    '재활': '#6A4C93', '살롱': '#B5651D', '진료': '#8E0B2B', '리포트': '#4F4F4F', '영상': '#A0522D',
    '등원': '#C80808', '하원': '#7A7A7A', '인계': '#4F4F4F', '휴식': '#9B9B9B' })[t] || '#C80808';
}

function bindBoard(d) {
  var cells = {};
  $$('.board-cell').forEach(function (c) { cells[c.getAttribute('data-staff') + '|' + c.getAttribute('data-hour')] = c; });
  d.blocks.forEach(function (b) {
    var s = minutes(b.start), e = minutes(b.end);
    var h = Math.floor(s / 60);
    var cell = cells[b.staff_id + '|' + h];
    if (!cell) return;
    var colW = 100 / 12;
    var left = ((s - h * 60) / 60) * 100;
    var width = Math.max(8, ((e - s) / 60) * 100);
    var cls = 'blk' + (b.상태 === '완료' ? ' done' : '') + (b.상태 === '지연' ? ' late' : '') +
      (b.상태 === '미배정' ? ' unassigned' : '') + (b.충돌여부 === 'Y' ? ' warn' : '');
    var bg = b.상태 === '지연' ? 'var(--bad)' : (b.상태 === '미배정' ? '' : typeColor(b.유형));
    var el = document.createElement('div');
    el.className = cls;
    el.style.left = Math.min(left, 88) + '%';
    el.style.width = 'calc(' + Math.min(width, 100 - left) + '% - 2px)';
    if (bg) el.style.background = bg;
    el.setAttribute('data-block', b.block_id);
    el.setAttribute('draggable', 'true');
    el.innerHTML = '<div class="d">' + (b.투약 ? '💊 ' : '') + esc(b.dog || b.유형) + '</div><div>' + esc(b.유형) + ' ' + esc(b.start) + '</div>';
    el.addEventListener('dragstart', function (e) {
      e.dataTransfer.setData('text/plain', b.block_id);
      e.dataTransfer.effectAllowed = 'move';
      el.classList.add('dragging');
    });
    el.addEventListener('dragend', function () { el.classList.remove('dragging'); });
    cell.appendChild(el);
  });

  // 블록 드래그 앤 드롭 → 다른 크루 행·시간대로 재배정(화면 즉시 + 백그라운드 저장)
  var body = $('#bBody');
  if (body && !body._bBound) {
    body._bBound = true;
    body.addEventListener('dragover', function (e) {
      var c = e.target.closest('.board-cell');
      if (c) { e.preventDefault(); c.classList.add('drop-hint'); }
    });
    body.addEventListener('dragleave', function (e) {
      var c = e.target.closest('.board-cell');
      if (c) c.classList.remove('drop-hint');
    });
    body.addEventListener('drop', function (e) {
      var cell = e.target.closest('.board-cell');
      if (!cell) return;
      e.preventDefault();
      $$('.board-cell').forEach(function (x) { x.classList.remove('drop-hint'); });
      var cur = window._board || {};
      var id = e.dataTransfer.getData('text/plain');
      var b = (cur.blocks || []).filter(function (x) { return x.block_id === id; })[0];
      if (!b) return;
      var hour = +cell.getAttribute('data-hour'), staffId = cell.getAttribute('data-staff');
      var rect = cell.getBoundingClientRect();
      var frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      var mins = Math.min(55, Math.round(frac * 60 / 5) * 5);
      var start = pad2(hour) + ':' + pad2(mins);
      var dur = Math.max(10, minutes(b.end) - minutes(b.start));
      var endM = hour * 60 + mins + dur;
      var end = pad2(Math.floor(endM / 60)) + ':' + pad2(endM % 60);
      moveBlockDrag(b, staffId, start, end);
    });
    body.addEventListener('click', function (e) {
      var t = e.target.closest('[data-block]');
      if (!t) return;
      var cur = window._board || {};
      var id = t.getAttribute('data-block');
      var b = (cur.blocks || []).filter(function (x) { return x.block_id === id; })[0];
      if (b) blockModal(b, cur);
    });
  }
}

/** 블록 이동 — 로컬 반영은 즉시, 저장은 백그라운드. 실패하면 원래 자리로 돌린다. */
function moveBlockDrag(b, staffId, start, end, reason) {
  var prev = { staff_id: b.staff_id, start: b.start, end: b.end };
  b.staff_id = staffId; b.start = start; b.end = end;
  boardBodyRepaint();
  api('board_assign', { block_id: b.block_id, staff_id: staffId, start: start, end: end, reason: reason || '' })
    .then(function (r) {
      if (!r) return;
      if (r.start) { b.start = r.start; b.end = r.end; }
      b.staff_id = staffId;
      boardBodyRepaint();
      toast('이동 완료 · ' + r.start + '~' + r.end + (r.warnings && r.warnings.length ? ' (경고 ' + r.warnings.length + ')' : ''));
    }).catch(function (e) {
      if (e.code === 'need_reason') {
        b.staff_id = prev.staff_id; b.start = prev.start; b.end = prev.end;
        boardBodyRepaint();
        askReason(b, '경고가 있어 사유가 필요합니다.', function (txt2) { moveBlockDrag(b, staffId, start, end, txt2); });
        return;
      }
      b.staff_id = prev.staff_id; b.start = prev.start; b.end = prev.end;
      boardBodyRepaint();
      toast((e.message || '이동에 실패했습니다.') + ' — 되돌렸습니다');
    });
}
function askReason(b, msg, cb) {
  var m = modal('<h3>이동 사유</h3><div class="muted small">' + esc(b.dog || b.유형) + ' 블록 이동 · ' + esc(msg) + '</div>' +
    '<label class="f"><span class="l">사유</span><input id="rsnIn" type="text" placeholder="예: 오후 케어 부하 조정"></label>' +
    '<button class="btn primary block" id="rsnGo">이동</button>');
  m.querySelector('#rsnGo').onclick = function () {
    var t = m.querySelector('#rsnIn').value.trim();
    if (!t) { toast('사유를 입력해 주세요.'); return; }
    closeModal(); cb(t);
  };
}

function blockModal(b, d) {
  var who = fieldStaff(d.staff).map(function (s) { return { id: s.staff_id, n: s.표시 || s.이름 }; });
  var html = '<h3>' + esc(b.dog || b.유형) + ' · ' + esc(b.유형) + '</h3>' +
    '<div class="kv"><div class="k">시간</div><div>' + esc(b.start) + '~' + esc(b.end) + '</div>' +
    '<div class="k">상태</div><div>' + esc(b.상태) + '</div>' +
    '<div class="k">출처</div><div>' + esc(b.출처 || '-') + '</div>' +
    '<div class="k">메모</div><div>' + esc(b.note || '-') + '</div>' +
    (b.충돌여부 === 'Y' ? '<div class="k">충돌</div><div style="color:#C80808">' + esc(b.충돌사유) + '</div>' : '') + '</div><div class="dotline"></div>';
  if (state.user && state.user.canLead) {
    html += '<label class="f"><span class="l">담당 크루 재배정</span><select id="bkStaff">' +
      who.map(function (w) { return '<option value="' + esc(w.id) + '"' + (w.id === b.staff_id ? ' selected' : '') + '>' + esc(w.n) + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="f"><span class="l">사유 (경고 시 필수)</span><input id="bkReason" type="text" placeholder="예: 부하 조정"></label>' +
      '<button class="btn primary block" id="bkGo">재배정</button>';
  } else {
    html += '<div class="muted">재배정은 팀장·실장·센터장만 할 수 있습니다.</div>';
  }
  html += '<div class="foot"><button class="btn ghost block" data-close="1">닫기</button></div>';
  var m = modal(html);
  m.querySelector('[data-close]').onclick = closeModal;
  var go = m.querySelector('#bkGo');
  if (go) go.onclick = function () {
    reassignBlock(b, m.querySelector('#bkStaff').value, m.querySelector('#bkReason').value, d);
  };
}

/** 재배정 — 팝업을 바로 닫고 화면에 먼저 반영한 뒤 백그라운드로 저장한다. */
function reassignBlock(b, staffId, reason, d) {
  d = d || window._board || {};
  var prev = b.staff_id;
  var target = (d.staff || []).filter(function (s) { return s.staff_id === staffId; })[0] || {};
  b.staff_id = staffId;
  closeModal();
  boardBodyRepaint();
  api('board_assign', { block_id: b.block_id, staff_id: staffId, reason: reason || '' }).then(function (r) {
    if (!r) return;
    if (r.start) { b.start = r.start; b.end = r.end; }
    boardBodyRepaint();
    toast((target.이름 ? target.이름 + ' 재배정' : '재배정 완료') + (r.warnings && r.warnings.length ? ' · 경고 ' + r.warnings.length + '건' : ''));
  }).catch(function (e) {
    if (e.code === 'need_reason') {
      b.staff_id = prev;
      boardBodyRepaint();
      askReason(b, '경고가 있어 사유가 필요합니다.', function (txt2) { reassignBlock(b, staffId, txt2, d); });
      return;
    }
    b.staff_id = prev;
    boardBodyRepaint();
    toast((e.message || '재배정에 실패했습니다.') + ' — 되돌렸습니다');
  });
}

/* 3. 재배정 전용 화면 */
function viewBoardAssign() {
  var v = $('#view');
  v.innerHTML = pageHead('블록 재배정', '미배정·지연 블록을 크루에게 배정', dateNav('baDate', state.date)) + '<div id="baBody" class="empty">불러오는 중…</div>';
  bindDateNav('baDate', viewBoardAssign);
  swr('board', { date: state.date }, function (d) {
    if (!d) return;
    var targets = d.blocks.filter(function (b) { return b.상태 === '미배정' || b.상태 === '지연' || !b.staff_id; });
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>미배정·지연 ' + targets.length + '건</div>';
    if (!targets.length) html += '<div class="empty">처리할 블록이 없습니다.</div>';
    targets.forEach(function (b) {
      html += '<div class="list-item">' + dogAva({ 이름: b.dog || b.유형, 사진URL: b.사진URL }, { bg: typeColor(b.유형) }) +
        '<div style="flex:1"><div><b>' + esc(b.dog || b.유형) + '</b> · ' + esc(b.유형) + '</div>' +
        '<div class="muted">' + esc(b.start) + '~' + esc(b.end) + ' · ' + esc(b.상태) + '</div></div>' +
        '<button class="btn sm" data-assign="' + esc(b.block_id) + '">배정</button></div>';
    });
    html += '</div>';
    $('#baBody').innerHTML = html;
    $('#baBody').className = '';
    $('#baBody').addEventListener('click', function (e) {
      var t = e.target.closest('[data-assign]');
      if (!t) return;
      var b = d.blocks.filter(function (x) { return x.block_id === t.getAttribute('data-assign'); })[0];
      blockModal(b, d);
    });
  });
}

/* 4. 등원/퇴원 체크 */
function viewCheckin() {
  var v = $('#view');
  v.innerHTML = pageHead('등원·퇴원 체크', '실제 입실·퇴원 시각을 기록',
    '<a class="btn sm" href="#/admit" style="margin-right:6px">🐶 등원견 배치</a>' + dateNav('ckDate', state.date)) +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
    '<span class="chip">오늘 예정 <b id="ckN">-</b>마리</span>' +
    '<a class="chip" href="#/admit">등원 견을 아직 안 정했으면 → 등원견 배치</a></div>' +
    '<div id="ckBody" class="empty">불러오는 중…</div>';
  bindDateNav('ckDate', viewCheckin);
  api('sessions', { date: state.date }).then(function (d) {
    if (!d) return;
    if ($('#ckN')) $('#ckN').textContent = d.sessions.filter(function (x) { return x.상태 !== '취소'; }).length;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>오늘 세션 ' + d.sessions.length + '건</div>';
    d.sessions.forEach(function (s) {
      var badge = s.상태 === '입실' ? 'ok' : s.상태 === '퇴원' ? '' : s.상태 === '미등원' ? 'bad' : 'warn';
      html += '<div class="list-item">' + dogAva(s) +
        '<div style="flex:1"><div><b>' + esc(s.이름) + '</b> <span class="muted">' + esc(s.견종) + ' · ' + esc(s.사업부) + '</span></div>' +
        '<div class="muted">예정 ' + esc(s.예정등원 || '-') + ' / 입실 ' + esc(s.실제입실 || '-') +
        ' · 하원 ' + esc(s.예정하원 || '-') + ' / 퇴원 ' + esc(s.실제퇴원 || '-') + '</div>' +
        (s.지연사유 ? '<div class="small" style="color:#C80808">지연: ' + esc(s.지연사유) + '</div>' : '') + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">' +
        '<span class="chip ' + badge + '">' + esc(s.상태) + '</span>' +
        '<div class="row" style="gap:4px">' +
        '<button class="btn sm" data-in="' + esc(s.session_id) + '">입실</button>' +
        '<button class="btn sm" data-out="' + esc(s.session_id) + '">퇴원</button></div></div></div>';
    });
    html += '</div>';
    $('#ckBody').outerHTML = html;
    $('#view').addEventListener('click', function (e) {
      var i = e.target.closest('[data-in]'), o = e.target.closest('[data-out]');
      if (!i && !o) return;
      var id = (i || o).getAttribute(i ? 'data-in' : 'data-out');
      var kind = i ? 'in' : 'out';
      if (kind === 'in') {
        var m = modal('<h3>입실 체크</h3><label class="f"><span class="l">지연 사유 (선택)</span>' +
          '<select id="dly"><option value="">없음</option><option>보호자 사정</option><option>교통</option><option>픽업 지연</option><option>기타</option></select></label>' +
          '<button class="btn primary block" id="dlyGo">입실 기록</button>');
        m.querySelector('#dlyGo').onclick = function () {
          api('session_check', { session_id: id, kind: 'in', delay_reason: m.querySelector('#dly').value })
            .then(function (r) { if (r) { toast('입실 ' + r.patch['실제입실']); closeModal(); viewCheckin(); } }).catch(function () {});
        };
      } else {
        api('session_check', { session_id: id, kind: 'out' })
          .then(function (r) { if (r) { toast('퇴원 ' + r.patch['실제퇴원']); viewCheckin(); } }).catch(function () {});
      }
    }, { once: true });
  });
}


/* ------------------------------ 등원견 배치 (v1.6.4) ------------------------------
 * 오늘(date) 등원할 아이를 고르고 담당 선생님을 붙인다. 저장은 세션 1행(상태 예정)이라
 * v1.7.5 — 팀 선택 드롭다운 제거(2026-12-10 사용자 지시 "팀지정은 빼도돼"). 팀은 고른 선생님의
 * 소속팀을 서버(admitAssign_)가 자동으로 채우므로 화면에서 팀을 따로 고를 필요가 없다.
 * 보드·영상피드·등원 체크·경영총괄이 같은 데이터를 본다.
 * 누르면 화면이 먼저 바뀌고(낙관적) 서버 저장이 따라간다 — 실패하면 되돌린다.
 */
var ADMIT = { date: '', data: null, q: '', dept: '', busy: false, route: null, page: 0 };
var ADMIT_PAGE = 60;   /* v1.7.4 — 한 번에 그리는 마리 수(더 보기·스크롤 자동 로드) */
/* v1.6.8 — 등하원 방법. 저장값은 세션.등원방법이고 서버(admitMethodKey_)와 같은 키를 쓴다. */
var ADMIT_METHODS = [
  { key: '직접', label: '직접 등하원' },
  { key: '왕복', label: '왕복 픽드랍' },
  { key: '픽업만', label: '아침 픽업 · 저녁 직접' },
  { key: '드랍만', label: '아침 직접 · 저녁 드랍' }
];

function admitDog(id) {
  var d = ADMIT.data;
  if (!d || !d.dogs) return null;
  for (var i = 0; i < d.dogs.length; i++) if (d.dogs[i].dog_id === id) return d.dogs[i];
  return null;
}

/** 배치 현황 다시 세기(낙관적 반영 뒤 서버 응답 전에도 숫자가 맞게). */
function admitRecount() {
  var d = ADMIT.data;
  if (!d) return;
  var c = { 전체: 0, 등원: 0, 유치원: 0, 호텔: 0, 데이케어: 0, 재활훈련: 0, 아쿠아재활: 0, 일반재활: 0, 기타: 0, 미배정: 0, 요일대상: 0 };
  var dow = d.weekday || '';
  d.dogs.forEach(function (x) {
    c.전체++;
    if (dow && String(x.요일 || '').replace(/\s/g, '').indexOf(dow) >= 0) c.요일대상++;
    if (x.등원 !== 'Y') return;
    c.등원++;
    if (c[x.사업부] !== undefined) c[x.사업부]++; else c.기타++;
    if (!x.담당staff_id && !x.담당팀) c.미배정++;
  });
  d.count = c;
}

/* v1.7.8 — 담당 선생님 후보는 그 날짜에 케어센터에 실제 근무하는 케어 1·2·3팀.
 * 2026-12-10 지시 #21884 "케어센터근무하는 애들로" · #21896 "수의 이런애들다빼고"
 * v1.7.9 — 차량 담당(염지원 등 팀·담당업무에 '차량')도 후보에 넣는다(지시 #21963 "차량애들도 들어가지").
 * → 수의·미용·경영지원·마케팅·임원은 후보에서 뺀다(서버 admitDuty_가 이미 걸러 주고, 화면에서도 한 번 더 본다).
 * 팀은 화면에서 고르지 않고 고른 선생님의 소속팀을 따른다(v1.7.5). */
var ADMIT_CARE_TEAMS = ['1팀', '2팀', '3팀'];
function admitVehicleTeacher(x) {
  if (!x) return false;
  if (x.차량) return true;
  return String(x.팀 || '').indexOf('차량') >= 0;   // 차량 플래그가 없는 예전 캐시 응답도 받아 준다
}
function admitCareTeacher(x) {
  if (!x) return false;
  if (admitVehicleTeacher(x)) return true;
  if (x.파트) return x.파트 === '케어';
  return ADMIT_CARE_TEAMS.indexOf(x.팀) >= 0;
}
function admitTeacherList() {
  return ((ADMIT.data && ADMIT.data.staff) || []).filter(admitCareTeacher);
}
/* 화면에 쓰는 팀 이름 — 케어 1·2·3팀은 그대로, 차량 담당은 '차량'('환경안전/차량'은 길다). */
function admitTeamLabel(team, s) {
  if (ADMIT_CARE_TEAMS.indexOf(team) >= 0) return team;
  if ((s && admitVehicleTeacher(s)) || String(team || '').indexOf('차량') >= 0) return '차량';
  return team || '';
}
/* 호칭 — 차량 담당은 호칭 칸에 부서명('환경안전/차량')이 들어 있어 직위(역할)를 보여 준다. */
function admitTitle(s) {
  if (!s) return '';
  if (admitVehicleTeacher(s) && String(s.호칭 || '').indexOf('/') >= 0) return s.역할 || '';
  return s.호칭 || '';
}

/* v1.7.5 — 팀 선택 없이 선생님만 고른다. 팀은 저장된 선생님의 소속팀을 따른다. */
function admitStaffSel(dog) {
  var list = admitTeacherList();
  var cur = dog.담당staff_id, has = false;
  list.forEach(function (s) { if (s.staff_id === cur) has = true; });
  var h = '<select class="adm-sel" data-staff="' + esc(dog.dog_id) + '" aria-label="담당 선생님">' +
    '<option value="">선생님</option>';
  /* 당일 근무 명단에 없는 담당(휴무·이동·케어 외 직군)도 선택값이 비어 보이지 않게 그대로 보여 준다. */
  if (cur && !has) {
    h += '<option value="' + esc(cur) + '" selected>' + esc(dog.담당 || dog.담당호칭 || cur) +
      (dog.담당팀 ? ' · ' + esc(admitTeamLabel(dog.담당팀)) : '') + ' · 명단 외</option>';
  }
  list.forEach(function (s) {
    var tt = admitTitle(s), tl = admitTeamLabel(s.팀, s);
    h += '<option value="' + esc(s.staff_id) + '"' + (dog.담당staff_id === s.staff_id ? ' selected' : '') + '>' +
      esc(s.이름) + (tt ? '(' + esc(tt) + ')' : '') + (tl ? ' · ' + esc(tl) : '') + '</option>';
  });
  if (!list.length && !cur) h += '<option value="" disabled>당일 케어·차량 근무자 없음</option>';
  return h + '</select>';
}

function admitMethodLabel(key) {
  var hit = '';
  ADMIT_METHODS.forEach(function (m) { if (m.key === key) hit = m.label; });
  return hit;
}

function admitMethodSel(dog) {
  var cur = dog.등하원방법 || '';
  var h = '<select class="adm-sel" data-method="' + esc(dog.dog_id) + '" aria-label="등하원 방법">' +
    '<option value="">등하원 방법</option>';
  ADMIT_METHODS.forEach(function (m) {
    h += '<option value="' + esc(m.key) + '"' + (cur === m.key ? ' selected' : '') + '>' + esc(m.label) + '</option>';
  });
  return h + '</select>';
}

function admitOnRow(dog) {
  var st = dog.상태값 || '예정';
  var badge = st === '입실' ? 'ok' : st === '퇴원' ? '' : st === '미등원' ? 'bad' : 'warn';
  return '<div class="adm-on">' +
    dogAva(dog, { w: 38, h: 38 }) +
    '<div style="flex:1;min-width:0">' +
    '<div class="adm-nm"><b>' + esc(dog.이름) + '</b> <span class="muted">' + esc(dog.견종 || '') +
    (dog.사업부 ? ' · ' + esc(dog.사업부) : '') + '</span>' +
    (dog.투약 ? ' <span class="chip bad">💊</span>' : '') +
    '<span class="chip ' + badge + '">' + esc(st) + '</span></div>' +
    '<div class="row" style="gap:5px;margin-top:5px;flex-wrap:wrap">' + admitStaffSel(dog) + admitMethodSel(dog) + '</div>' +
    '</div>' +
    '<button class="btn sm" data-adoff="' + esc(dog.dog_id) + '">해제</button>' +
    '</div>';
}

/** 오늘 요일에 고정 등원하는 아이인가(요일 문자열에 오늘 요일 포함·매일). */
function admitPickFixedToday(dog) {
  var wd = ADMIT.data && ADMIT.data.weekday;
  if (!wd) return false;
  var raw = String(dog.요일 || '').replace(/\s/g, '');
  if (!raw) return false;
  if (raw.indexOf('매일') >= 0 || raw.indexOf('주7') >= 0) return true;
  if ((raw.indexOf('월~금') >= 0 || raw.indexOf('월-금') >= 0 || raw.indexOf('주중') >= 0) &&
      '월화수목금'.indexOf(wd) >= 0) return true;
  return raw.indexOf(wd) >= 0;
}
/** 1순위 오늘 고정 요일 → 2순위 나머지, 각 그룹 안은 가나다순. */
function admitPickGroups(list) {
  var req = [], fixed = [], rest = [];
  (list || []).forEach(function (x) {
    if (x['보호자요청']) req.push(x);
    else if (admitPickFixedToday(x)) fixed.push(x);
    else rest.push(x);
  });
  var byName = function (a, b) {
    try { return String(a.이름 || '').localeCompare(String(b.이름 || ''), 'ko'); }
    catch (e) { return String(a.이름 || '') < String(b.이름 || '') ? -1 : 1; }
  };
  req.sort(byName); fixed.sort(byName); rest.sort(byName);
  return { req: req, fixed: fixed, rest: rest };
}

function admitPickRow(dog) {
  var on = dog.등원 === 'Y';
  var cand = ADMIT.data.weekday && String(dog.요일 || '').replace(/\s/g, '').indexOf(ADMIT.data.weekday) >= 0;
  return '<div class="list-item">' +
    dogAva(dog) +
    '<div style="flex:1;min-width:0"><div><b>' + esc(dog.이름) + '</b> <span class="muted">' +
    esc(dog.견종 || '') + (dog.사업부 ? ' · ' + esc(dog.사업부) : '') + (dog.요일 ? ' · ' + esc(dog.요일) : '') + '</span>' +
    (dog['보호자요청'] ? ' <span class="chip mini ' + ((dog['요청'] && dog['요청']['고정외']) ? 'warn' : 'ok') + '">' +
      ((dog['요청'] && dog['요청']['고정외']) ? '고정 외 변경·추가' : '보호자 요청') + '</span>' : '')
    + (!dog['보호자요청'] && cand ? ' <span class="chip mini">오늘 요일</span>' : '') + (dog.투약 ? ' 💊' : '') +
    (dog['보호자요청'] && dog['요청'] && dog['요청']['등원']
      ? '<div class="muted small">등원 ' + esc(dog['요청']['등원']['방법'] || '') + (dog['요청']['등원']['회차'] ? ' ' + esc(dog['요청']['등원']['회차']) : '') +
        ' / 하원 ' + esc((dog['요청']['하원'] && dog['요청']['하원']['방법']) || '') + ((dog['요청']['하원'] && dog['요청']['하원']['회차']) ? ' ' + esc(dog['요청']['하원']['회차']) : '') +
        (dog['요청']['메모'] ? ' · ' + esc(dog['요청']['메모']) : '') + '</div>' : '') +
    '</div></div>' +
    (on ? '<span class="chip ok">등원중</span>'
        : '<button class="btn sm primary" data-adon="' + esc(dog.dog_id) + '">＋ 등원</button>') +
    '</div>';
}

function admitPickHead() {
  var depts = (ADMIT.data && ADMIT.data.depts) || ['유치원', '호텔', '데이케어', '재활훈련', '아쿠아재활', '일반재활'];
  var chips = '<button class="chip' + (ADMIT.dept ? '' : ' on') + '" data-addept="">전체</button>';
  depts.forEach(function (t) {
    chips += '<button class="chip' + (ADMIT.dept === t ? ' on' : '') + '" data-addept="' + esc(t) + '">' + esc(t) + '</button>';
  });
  return '<div class="card-t"><span class="dot"></span>개체에서 추가 <span class="muted" id="adTot"></span></div>' +
    '<input id="adQ" type="search" placeholder="이름·견종으로 찾기" value="' + esc(ADMIT.q) + '" ' +
    'style="width:100%;margin-bottom:8px">' +
    '<div class="row" style="gap:5px;flex-wrap:wrap;margin-bottom:6px">' + chips + '</div>';
}

function admitPaint() {
  var d = ADMIT.data;
  var root = $('#adRoot');
  if (!d || !root) return;
  var c = d.count || {};
  admitPaintConfirm(d);
  var sum = $('#adSum');
  if (sum) sum.innerHTML = stat('오늘 등원', c.등원 || 0) + stat('유치원', c.유치원 || 0) +
    stat('호텔·데이케어', (c.호텔 || 0) + (c.데이케어 || 0)) +
    stat('재활', (c.재활훈련 || 0) + (c.아쿠아재활 || 0) + (c.일반재활 || 0)) +
    stat('담당 미지정', c.미배정 || 0, (c.미배정 || 0) > 0);
  /* 오늘 등원 명단 — 담당 선생님의 소속팀별(팀은 화면에서 고르지 않고 선생님을 따릅니다) */
  var on = d.dogs.filter(function (x) { return x.등원 === 'Y'; });
  var teams = (d.teams || ['1팀', '2팀', '3팀']).slice();
  /* 기본 팀 외 소속(행정팀·메디컬·스타일샵 등)도 그룹으로 살린다 — 명단에서 빠지는 아이가 없게. */
  on.forEach(function (x) { if (x.담당팀 && teams.indexOf(x.담당팀) < 0) teams.push(x.담당팀); });
  var onH = '<div class="card-t"><span class="dot"></span>오늘 등원 ' + on.length + '마리' +
    (c.미배정 ? '<span class="chip warn" style="margin-left:auto">담당 미지정 ' + c.미배정 + '</span>'
              : '<span class="chip ok" style="margin-left:auto">담당 지정 완료</span>') + '</div>';
  /* v1.7.8 — 오늘 선생님 후보(케어센터 실근무자)를 머리에 한 줄로 보여 준다.
   * v1.7.9 — 차량 담당이 있으면 '케어·차량 근무 N명'으로 적는다. */
  var teach = admitTeacherList();
  var vehN = teach.filter(admitVehicleTeacher).length;
  onH += '<div class="muted small" style="margin:2px 0 8px">👩‍🏫 당일 ' + (vehN ? '케어·차량' : '케어센터') + ' 근무 ' + teach.length + '명' +
    (teach.length ? ' — ' + teach.map(function (s) { return esc(s.이름); }).join(' · ')
                  : ' 없음 · 근무표를 확인해 주세요') + '</div>';
  if (!on.length) {
    onH += '<div class="empty">아직 등원 예정이 없습니다. 아래 <b>개체에서 추가</b>에서 눌러 배치하거나 ' +
      '<b>요일 기본값</b>·<b>어제 등원</b>을 불러오세요.</div>';
  } else {
    var shownGroups = 0;
    teams.forEach(function (t) {
      var list = on.filter(function (x) { return x.담당팀 === t; });
      if (!list.length) return;
      shownGroups++;
      onH += '<div class="side-label" style="margin:10px 0 2px">' + esc(admitTeamLabel(t)) + ' ' + list.length + '</div>' +
        list.map(admitOnRow).join('');
    });
    /* 담당(선생님)을 아직 안 붙인 아이 — 팀 그룹이 하나도 없으면 머리말 없이 그대로 보여 준다. */
    var free = on.filter(function (x) { return !x.담당팀; });
    if (free.length) {
      if (shownGroups) onH += '<div class="side-label" style="margin:10px 0 2px">담당 미지정 ' + free.length + '</div>';
      onH += free.map(admitOnRow).join('');
    }
  }
  $('#adOn').innerHTML = onH;
  /* 개체에서 추가 */
  var pick = $('#adPick');
  if (pick && pick.innerHTML.indexOf('id="adQ"') < 0) pick.innerHTML = admitPickHead() + '<div id="adPickBody"></div>';
  else if ($('#adTot')) $('#adTot').textContent = '';
  admitPaintPick();
}

/* 확정 상태 — 전날 마감 권장 배지 + 확정 시각 + 픽드랍 대상 수 */
function admitPaintConfirm(d) {
  var box = $('#adConfState');
  if (!box) return;
  var conf = d && d.확정;
  var isTomorrow = ADMIT.date > todayStr();
  var when = isTomorrow ? '내일' : (ADMIT.date === todayStr() ? '오늘' : dateKo(ADMIT.date));
  var h = '<span class="chip ' + (conf ? 'ok' : 'warn') + '">' +
    (conf ? '확정 · ' + esc((conf.시각 || '').substring(11, 16)) + ' ' + esc(conf.이름 || '') : '아직 확정 전') + '</span>' +
    '<span class="chip">' + esc(when) + '</span>';
  if (ADMIT.route) {
    h += '<span class="chip ok">자동 루트 ' + (ADMIT.route.배정 || 0) + '건</span>';
  }
  box.innerHTML = h;
}

/* 등원견 확정 — 확정 후 픽드랍 대상이 있으면 자동 루트 실행을 묻는다. */
function admitConfirmRun() {
  if (!ADMIT.data) return;
  var n = (ADMIT.data.count && ADMIT.data.count.등원) || 0;
  if (!n) { toast('확정할 등원견이 없습니다. 먼저 등원할 아이를 배치해 주세요.'); return; }
  api('admit', { date: ADMIT.date, op: 'confirm' }).then(function (r) {
    if (!r) return;
    var cnt = r.픽드랍대상 || { 전체: 0, 명단: [] };
    toast('등원견 확정 · ' + n + '마리');
    ADMIT.data.확정 = r.확정;
    admitPaintConfirm(ADMIT.data);
    if (!cnt.전체) { toast('픽드랍 대상이 없어 자동 루트는 필요 없습니다'); return; }
    var names = (cnt.명단 || []);
    var brief = names.slice(0, 6).join(', ') + (names.length > 6 ? ' 외 ' + (names.length - 6) + '건' : '');
    var m = modal('<h3>등원견이 확정되었습니다</h3>' +
      '<div class="muted">' + esc(dateKo(ADMIT.date)) + ' · 등원 ' + n + '마리 · 픽드랍 대상 ' + cnt.전체 + '건</div>' +
      '<div class="small" style="margin:8px 0">' + esc(brief) + '</div>' +
      '<div style="margin:10px 0">픽드랍 시스템으로 넘어가 <b>1호차·2호차 자동 루트 설정</b>을 실행할까요?</div>' +
      '<div class="muted small">실행하면 1.5km 이내는 1·2호차에 나눠 배정하고, 초과분은 우주펫 위탁으로 넘깁니다. ' +
      '운행 담당자(등원운행·하원운행)에게 알림이 갑니다.</div>' +
      '<div class="foot"><button class="btn" id="rtNo">나중에</button><button class="btn primary" id="rtYes">자동 루트 설정 실행</button></div>');
    var no = m.querySelector('#rtNo'), yes = m.querySelector('#rtYes');
    if (no) no.onclick = function () { closeModal(); };
    if (yes) yes.onclick = function () { closeModal(); admitRouteRun(); };
  }).catch(function (e) { toast(e.message || '확정 실패'); });
}

/* 1·2호차 자동 루트 실행 + 운행 담당자 알림 */
function admitRouteRun() {
  toast('자동 루트 계산 중…', 2000);
  api('admit', { date: ADMIT.date, op: 'route' }).then(function (r) {
    if (!r) return;
    ADMIT.route = r;
    admitPaintConfirm(ADMIT.data);
    var lines = (r.회차 || []).map(function (rd) {
      var parts = [];
      var keys = Object.keys(rd.호차 || {});
      keys.forEach(function (v) {
        var h = rd.호차[v];
        if (h.error) { parts.push(v + ' 배정 실패'); return; }
        parts.push(v + ' ' + (h.스톱수 || 0) + '곳' + (h.총시간분 ? ' · ' + h.총시간분 + '분' : ''));
      });
      return '<div class="list-item"><div style="flex:1"><b>' + esc(rd.이름) + '</b> <span class="muted small">대상 ' +
        (rd.대상 || 0) + '곳</span><div class="small">' + esc(parts.join(' / ') || '대상 없음') + '</div></div></div>';
    }).join('');
    var who = (r.알림 && r.알림.받는사람 && r.알림.받는사람.length) ? r.알림.받는사람.join(', ') : '운행 담당자 미지정 — 근무표에 등원운행·하원운행 담당이 없습니다';
    var m = modal('<h3>자동 루트 설정 완료</h3>' +
      '<div class="muted">' + esc(dateKo(ADMIT.date)) + ' · 배정 ' + (r.배정 || 0) + '건 · 우주펫 ' + (r.우주펫 || 0) + '건</div>' +
      '<div class="card" style="margin:8px 0;padding:8px">' + (lines || '<div class="empty">배정할 대상이 없습니다.</div>') + '</div>' +
      ((r.미배정 && r.미배정.length) ? '<div class="chip warn" style="display:block;white-space:normal">주소·좌표가 없어 못 보낸 아이: ' + esc(r.미배정.join(', ')) + '</div>' : '') +
      '<div class="small" style="margin-top:8px">🔔 알림 발송 대상: ' + esc(who) + '</div>' +
      '<div class="foot"><button class="btn" id="rtClose">닫기</button><a class="btn primary" href="#/pickdrop" id="rtGo">픽드랍 맵 열기</a></div>');
    var cl = m.querySelector('#rtClose'); if (cl) cl.onclick = function () { closeModal(); };
    var go = m.querySelector('#rtGo'); if (go) go.onclick = function () { closeModal(); };
    var prevConf = ADMIT.data && ADMIT.data.확정;
    swr('admit', { date: ADMIT.date }, function (dd) {
      if (!dd) return;
      dd.확정 = dd.확정 || prevConf || null;
      ADMIT.data = dd; admitPaint();
    }, { forcePaint: true });
  }).catch(function (e) { toast(e.message || '자동 루트 실패'); });
}

function admitPaintPick() {
  var box = $('#adPickBody');
  if (!box || !ADMIT.data) return;
  var q = String(ADMIT.q || '').trim();
  var dept = ADMIT.dept;
  var list = ADMIT.data.dogs.filter(function (x) {
    if (dept && x.사업부 !== dept) return false;
    if (!q) return true;
    return (x.이름 || '').indexOf(q) >= 0 || (x.견종 || '').indexOf(q) >= 0 || (x.별칭 || '').indexOf(q) >= 0 ||
      (x.dog_id || '').indexOf(q.toUpperCase()) >= 0;
  });
  var tot = $('#adTot');
  if (tot) tot.textContent = '(' + list.length + '/' + ADMIT.data.dogs.length + ')';
  if (!list.length) { box.innerHTML = '<div class="empty">조건에 맞는 아이가 없습니다.</div>'; return; }
  /* v1.7.4 — ① 오늘 고정 요일 아이를 위로 ② 40마리에서 끊기지 않게 더 보기·자동 로드 */
  var grp = admitPickGroups(list), ordered = grp.req.concat(grp.fixed).concat(grp.rest);
  var page = ADMIT.page || ADMIT_PAGE;
  var shown = ordered.slice(0, page);
  var html = '', cur = '';
  shown.forEach(function (x) {
    var g = x['보호자요청'] ? 'req' : (admitPickFixedToday(x) ? 'fixed' : 'rest');
    if (g !== cur) {
      cur = g;
      html += '<div class="ad-grp' + (g === 'req' ? ' req' : '') + '">' + (g === 'req'
        ? '🔔 보호자 요청 · ' + grp.req.length + '마리'
        : g === 'fixed' ? '📌 오늘 고정 요일 · ' + grp.fixed.length + '마리'
        : '그 외 · ' + grp.rest.length + '마리') + '</div>';
    }
    html += admitPickRow(x);
  });
  if (ordered.length > shown.length) {
    html += '<div class="row" style="justify-content:center;margin:10px 0">' +
      '<button class="btn" id="adMore">더 보기 (' + (ordered.length - shown.length) + '마리 남음)</button></div>';
  } else {
    html += '<div class="muted small" style="text-align:center;padding:10px 0 4px">전체 ' + ordered.length + '마리 끝</div>';
  }
  box.innerHTML = html;
  var more = $('#adMore');
  if (more) more.onclick = function () { ADMIT.page = (ADMIT.page || ADMIT_PAGE) + ADMIT_PAGE; admitPaintPick(); };
  if (!window.__adScroll) {
    window.__adScroll = true;
    window.addEventListener('scroll', admitMaybeMore, { passive: true });
  }
}
/** 화면 끝에 가까워지면 다음 묶음을 자동으로 그린다. */
function admitMaybeMore() {
  var more = document.querySelector('#adMore');
  if (!more) return;
  var doc = document.body;
  var y = window.innerHeight + (window.scrollY || window.pageYOffset || 0);
  if (y > (doc.offsetHeight || doc.scrollHeight || 0) - 500) more.click();
}

function admitLoad(kind) {
  if (ADMIT.busy) return;
  ADMIT.busy = true;
  api('admit', { date: ADMIT.date, op: 'load', kind: kind }).then(function (r) {
    ADMIT.busy = false;
    if (!r) return;
    if (kind === 'weekday' && !r.added) {
      toast('불러올 아이가 없습니다 — 등록 요일에 ' + (ADMIT.data ? ADMIT.data.weekday : '') + '요일이 없거나 이미 다 배치됨');
    } else {
      toast((kind === 'weekday' ? '요일 기본값' : '어제 등원') + ' 불러오기 — ' + r.added + '마리 추가' +
        (r.skipped ? ' · 이미 ' + r.skipped + '마리' : ''), 3200);
    }
    cacheBustAction('admit');
    swr('admit', { date: ADMIT.date }, function (d) {
      if (!d) return;
      ADMIT.data = d; admitPaint();
    }, { forcePaint: true });
  }).catch(function () { ADMIT.busy = false; });
}

function admitSetOn(dog, on) {
  var prev = { 등원: dog.등원, session_id: dog.session_id, 담당팀: dog.담당팀, 담당staff_id: dog.담당staff_id, 담당: dog.담당 };
  dog.등원 = on ? 'Y' : 'N';
  if (!on) { dog.session_id = ''; dog.담당팀 = ''; dog.담당staff_id = ''; dog.담당 = ''; dog.상태값 = ''; }
  else if (!dog.상태값) dog.상태값 = '예정';
  admitRecount(); admitPaint();
  api('admit', { date: ADMIT.date, op: 'toggle', dog_id: dog.dog_id, on: on ? 'Y' : 'N' }).then(function (r) {
    if (!r) throw new ApiError('fail', '저장 실패');
    if (r.count) ADMIT.data.count = r.count;
    if (r.session_id) dog.session_id = r.session_id;
    admitPaint();
    toast(dog.이름 + (on ? ' 등원 추가' : ' 등원 해제'));
  }).catch(function () {
    dog.등원 = prev.등원; dog.session_id = prev.session_id;
    dog.담당팀 = prev.담당팀; dog.담당staff_id = prev.담당staff_id; dog.담당 = prev.담당;
    admitRecount(); admitPaint();
    toast('저장하지 못해 되돌렸습니다');
  });
}

function admitClick(e) {
  var b = e.target.closest('[data-adon]');
  if (b) { var d1 = admitDog(b.getAttribute('data-adon')); if (d1) admitSetOn(d1, true); return; }
  var o = e.target.closest('[data-adoff]');
  if (o) { var d2 = admitDog(o.getAttribute('data-adoff')); if (d2) admitSetOn(d2, false); return; }
  var c = e.target.closest('[data-addept]');
  if (c) {
    ADMIT.dept = c.getAttribute('data-addept') || ''; ADMIT.page = 0;
    $('#adPick').innerHTML = admitPickHead() + '<div id="adPickBody"></div>';
    admitPaintPick();
  }
}

function admitChange(e) {
  var t = e.target;
  if (!t || !t.hasAttribute) return;
  if (t.hasAttribute('data-method')) {
    var id3 = t.getAttribute('data-method'), dg3 = admitDog(id3);
    if (!dg3) return;
    var prev3 = dg3.등하원방법, mv = t.value;
    if (!mv) { admitPaint(); return; }
    dg3.등하원방법 = mv; admitPaint();
    api('admit', { date: ADMIT.date, op: 'method', dog_id: id3, method: mv })
      .then(function (r) { if (r) toast(dg3.이름 + ' · ' + (r.라벨 || admitMethodLabel(mv))); })
      .catch(function () { dg3.등하원방법 = prev3; admitPaint(); toast('저장하지 못해 되돌렸습니다'); });
    return;
  }
  if (t.hasAttribute('data-staff')) {
    var id2 = t.getAttribute('data-staff'), dg = admitDog(id2);
    if (!dg) return;
    var p2 = { s: dg.담당staff_id, n: dg.담당, t: dg.담당팀 };
    var sid = t.value;
    var st = ((ADMIT.data.staff) || []).filter(function (x) { return x.staff_id === sid; })[0];
    dg.담당staff_id = sid;
    dg.담당 = st ? st.이름 : '';
    if (st && st.팀) dg.담당팀 = st.팀;
    admitRecount(); admitPaint();
    api('admit', { date: ADMIT.date, op: 'assign', dog_id: id2, staff_id: sid, clear_staff: sid ? '' : '1' })
      .then(function (r) { if (r && r.count) ADMIT.data.count = r.count; admitPaint(); toast(dg.이름 + (sid ? ' 담당 ' + (st ? (st.이름 || st.호칭) : '') : ' 담당 해제')); })
      .catch(function () { dg.담당staff_id = p2.s; dg.담당 = p2.n; dg.담당팀 = p2.t; admitRecount(); admitPaint(); toast('저장하지 못해 되돌렸습니다'); });
  }
}

function admitInput(e) {
  if (e.target.id !== 'adQ') return;
  ADMIT.q = e.target.value; ADMIT.page = 0;
  clearTimeout(window._adq);
  window._adq = setTimeout(admitPaintPick, 90);
}

function viewAdmit() {
  var v = $('#view');
  var canLead = state.user && state.user.canLead;
  ADMIT.date = state.date; ADMIT.q = ''; ADMIT.dept = ''; ADMIT.route = null; ADMIT.page = 0;
  v.innerHTML = pageHead('등원견 배치', dateKo(state.date) + ' · 등원할 아이를 고르고 담당 선생님·등하원 방법을 붙입니다',
    '<button class="btn sm" id="adTomorrow">내일 마감 ▸</button>' +
    '<button class="btn sm" id="adPrev">어제 등원</button>' +
    '<button class="btn sm" id="adWeek">요일 기본값</button>' +
    dateNav('adDate', state.date) +
    (canLead ? '<button class="btn sm primary" id="adConfirm">등원견 확정</button>' : '')) +
    '<div id="adRoot">' +
    '<div class="card" style="margin-bottom:12px;background:#FFF7F7;border-color:#F3C6C6">' +
      '<div class="row" style="margin-bottom:4px"><b class="small">📌 전날 마감 권장 (익일 운행 동선 파악)</b>' +
      '<span class="spacer"></span><span id="adConfState" class="row" style="gap:5px"></span></div>' +
      '<div class="muted small">등원견을 전날 17:00까지 확정하면 다음 날 픽드랍 1·2호차 동선을 미리 짤 수 있습니다. ' +
      '확정 후 <b>1호차·2호차 자동 루트 설정</b>을 실행하면 운행 담당자에게 알림이 갑니다.</div></div>' +
    '<div id="adSum" class="grid g4" style="margin-bottom:12px"></div>' +
    '<div class="card" id="adOn"><div class="empty">불러오는 중…</div></div>' +
    '<div class="card" id="adPick" style="margin-top:12px"></div>' +
    '</div>';
  bindDateNav('adDate', viewAdmit);
  $('#adTomorrow').onclick = function () { state.date = addDays(todayStr(), 1); viewAdmit(); };
  if ($('#adConfirm')) $('#adConfirm').onclick = admitConfirmRun;
  var root = $('#adRoot');
  root.addEventListener('click', admitClick);
  root.addEventListener('change', admitChange);
  root.addEventListener('input', admitInput);
  $('#adPrev').onclick = function () { admitLoad('prev'); };
  $('#adWeek').onclick = function () { admitLoad('weekday'); };
  swr('admit', { date: ADMIT.date }, function (d) {
    if (!d) return;
    ADMIT.data = d;
    admitPaint();
  });
}

/* 5. 개체 목록 — v1.6.12: 173마리를 한 번에 그리지 않고 40마리씩 나눠 그린다.
 * v1.8.4 — 아이(개체) 중심 카드: 아이 사진·이름·견종·상태가 앞서고, 보호자 이름·연락처·주소·출입비번이
 * 보조 줄로 붙는다(보호자는 아이에 딸린 정보). 보호자 이름·연락처로도 검색된다. */
var DG = { items: [], base: [], page: 40, own: {}, q: '', seq: 0 };

/* 개체 사진 — 얼굴이 잘리지 않게 위쪽(50% 20%)에서 크롭. 사진이 없거나 깨지면 첫 글자. */
function dgPhoto(d, w, h) {
  var url = d && d.사진URL, nm = (d && d.이름) || '';
  return '<div class="dg-ph" style="width:' + w + 'px;height:' + h + 'px;flex-basis:' + w + 'px">' +
    '<div class="ph-ini">' + esc(initial(nm)) + '</div>' +
    (url ? '<img src="' + esc(url) + '" alt="' + esc(nm) + '" loading="lazy" onerror="this.remove()">' : '') + '</div>';
}

function viewDogs() {
  var v = $('#view');
  v.innerHTML = pageHead('등원견 · 아이들', '아이 중심 — 사진·견종·급여·보호자 연락·출입 (보호자는 아이에 딸린 정보)',
    '<div class="row" style="gap:8px"><input id="dogQ" type="text" placeholder="이름·견종·보호자 검색" style="width:180px">' +
    '<a class="btn sm primary" href="#/dogs/new">+ 개체 등록</a></div>') + '<div id="dgBody" class="empty">불러오는 중…</div>';
  var load = function () {
    var q = (document.querySelector('#dogQ') || {}).value || '';
    DG.q = q;
    DG.seq++;
    var my = DG.seq;
    swr('dogs', { q: q }, function (d) {
      if (!d || my !== DG.seq) return;
      DG.base = (d.dogs || []).slice();
      DG.items = DG.base.slice();
      DG.page = 40;
      dgPaint();                       /* 먼저 그리고, 보호자 정보가 오면 한 번 더 그린다 */
      dgOwnerIndex(q, my, dgPaint);
    });
  };
  document.querySelector('#dogQ').addEventListener('input', function () { clearTimeout(window._dq); window._dq = setTimeout(load, 250); });
  load();
  if (!window.__dgScroll) {
    window.__dgScroll = true;
    window.addEventListener('scroll', dgMaybeMore, { passive: true });
  }
}

/* 보호자 정보를 개체 카드에 붙인다. 검색어가 있으면 보호자 이름·연락처로 걸린 아이도 합집합으로 보여 준다. */
function dgOwnerIndex(q, my, done) {
  swr('owners', q ? { q: q } : {}, function (d) {
    if (!d) { if (done && my === DG.seq) done(); return; }
    var own = {}, extra = [];
    (d.owners || []).forEach(function (o) {
      own[o.owner_id] = o;
      if (!q) return;
      (o.dogs || []).forEach(function (x) {
        if ((DG.base || []).some(function (y) { return y.dog_id === x.dog_id; })) return;
        if (extra.some(function (y) { return y.dog_id === x.dog_id; })) return;
        extra.push({ dog_id: x.dog_id, 이름: x.이름, 견종: x.견종, 상태: x.상태, 체중구간: x.체중구간,
          투약여부: x.투약여부, 약물명: x.약물명, 사진URL: x.사진URL,
          owner_id: o.owner_id, 보호자: o.이름, 현이용서비스: x.현이용서비스 || [] });
      });
    });
    DG.own = own;
    DG.items = extra.length
      ? DG.base.concat(extra).sort(function (a, b) { return String(a.dog_id) < String(b.dog_id) ? -1 : 1; })
      : DG.base.slice();
    if (done && (my === undefined || my === DG.seq)) done();
  });
}

function dgCard(x) {
  var o = (DG.own || {})[x.owner_id] || null;
  return '<div class="card dg-card2">' +
    '<a class="dg-top" href="#/dogs/' + esc(x.dog_id) + '">' + dgPhoto(x, 58, 72) +
    '<div class="dg-main">' +
    '<div class="dg-nm"><b>' + esc(x.이름) + '</b>' + (x.별칭 ? '<span class="br">' + esc(x.별칭) + '</span>' : '') +
    (x.상태 ? '<span class="chip mini ' + (x.상태 === '재원' ? 'ok' : '') + '">' + esc(x.상태) + '</span>' : '') + '</div>' +
    '<div class="dg-sub">' + [esc(x.견종 || ''), esc(x.체중구간 || ''), esc(x.사업부 || '')].filter(function (t) { return t && t !== '-'; }).join(' · ') + '</div>' +
    '<div class="dg-own"><span class="k">보호자</span>' +
    (o ? '<b>' + esc(o.이름) + '</b>' + (o.연락처 ? ' · ' + esc(o.연락처) : '') : esc(x.보호자 || '-')) + '</div>' +
    (o && o.주소 ? '<div class="dg-own"><span class="k">주소</span>' + esc(o.주소) + '</div>' : '') +
    (o && o.출입안내 ? '<div class="dg-own"><span class="k">출입·비번</span>' + esc(o.출입안내) + '</div>' : '') +
    '</div></a>' +
    ((x.투약여부 === '있음') || x.이슈 || x.미결제 || (x.현이용서비스 && x.현이용서비스.length)
      ? '<div class="dg-chips">' +
        (x.투약여부 === '있음' ? '<span class="chip bad">💊 ' + esc(x.약물명 || '투약') + '</span>' : '') +
        (x.이슈 ? '<span class="chip bad">이슈 ' + x.이슈 + '</span>' : '') +
        (x.미결제 ? '<span class="chip warn">미결제 ' + money(x.미결제) + '</span>' : '') +
        (x.현이용서비스 && x.현이용서비스.length ? svcChips(x.현이용서비스) : '') + '</div>'
      : '') +
    '<div class="dg-foot"><span class="muted">' + esc(x.dog_id) + ' · 멍바디 ' + esc(x.멍바디요일 || '-') +
    ' · 촬영동의 ' + esc(x.촬영동의 || '-') + '</span><span class="spacer"></span>' +
    (o ? '<a class="btn sm" href="#/owners/' + esc(o.owner_id) + '">보호자</a>' : '') + '</div></div>';
}

function dgPaint() {
  var box = document.querySelector('#dgBody');
  if (!box) return;
  var list = DG.items || [];
  if (!list.length) { box.outerHTML = '<div id="dgBody" class="empty">조건에 맞는 개체가 없습니다. <a href="#/dogs/new">+ 개체 등록</a></div>'; return; }
  var html = '<div class="grid g3 dg-grid">' + list.slice(0, DG.page).map(dgCard).join('') + '</div>';
  if (list.length > DG.page) {
    html += '<div class="row" style="justify-content:center;margin:12px 0"><button class="btn" id="dgMore">더 보기 (' + (list.length - DG.page) + '마리 남음)</button></div>';
  } else {
    html += '<div class="muted" style="text-align:center;margin:12px 0">전체 ' + list.length + '마리</div>';
  }
  box.outerHTML = '<div id="dgBody">' + html + '</div>';
  var more = document.querySelector('#dgMore');
  if (more) more.onclick = dgMore;
}

function dgMore() {
  DG.page += 40;
  dgPaint();
}

function dgMaybeMore() {
  var more = document.querySelector('#dgMore');
  if (!more) return;
  if (window.innerHeight + (window.scrollY || window.pageYOffset || 0) > document.body.offsetHeight - 400) more.click();
}

/* 6. 개체 카드 */
/* v1.8.4 — 아이 상세의 보호자 카드. 아이 중심 화면에서 보호자명·연락처·비상연락·주소·출입비번·동의를
 * 한 카드로 다 보여 주고, 수정은 보호자 화면으로 바로 넘긴다. */
function dgOwnerCard(g, own) {
  if (!own) return '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>보호자</div>' +
    '<div class="empty">연결된 보호자가 없습니다. <a href="#/dogs/' + esc(g.dog_id) + '/edit">프로필 수정</a>에서 연결하세요.</div></div>';
  var others = (own.dogs || []).filter(function (x) { return x.dog_id !== g.dog_id; });
  return '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>보호자' +
    '<span class="muted small">' + esc(own.owner_id) + ' · 아이 ' + own.dog_count + '마리</span>' +
    '<span class="spacer"></span>' +
    '<a class="btn sm ghost" href="#/owners/' + esc(own.owner_id) + '">보호자 상세</a>' +
    '<a class="btn sm" href="#/owners/' + esc(own.owner_id) + '/edit">수정</a></div>' +
    '<div class="kv">' +
    kv('보호자명', esc(own.이름)) +
    kv('연락처', esc(own.알림톡수신키 || own.연락처)) +
    kv('비상연락', esc(own.비상연락)) +
    kv('이메일', esc(own.이메일)) +
    kv('주소', esc((own.zone ? '[' + own.zone + '] ' : '') + own.주소)) +
    (own.보조주소 ? kv('보조주소', esc(own.보조주소)) : '') +
    kv('출입·비번', esc(own.출입안내 || '-')) +
    kv('동의', '촬영 ' + esc(own.사진동의 || '-') + ' · 마케팅 ' + esc(own.마케팅동의 || '-') + ' · 알림톡 ' + esc(own.알림톡동의 || '-')) +
    kv('현금영수증', esc(own.현금영수증번호)) +
    (own.메모 ? kv('메모', esc(own.메모)) : '') +
    '</div>' +
    '<div class="dotline"></div><div class="small muted">이 보호자의 다른 아이 ' + others.length + '마리</div>' +
    (others.length
      ? '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">' + others.map(function (x) {
          return '<a class="chip" href="#/dogs/' + esc(x.dog_id) + '">' + esc(x.이름) + ' · ' + esc(x.상태) + (x.투약여부 === '있음' ? ' 💊' : '') + '</a>';
        }).join('') + '</div>'
      : '<div class="muted small" style="margin-top:4px">없음</div>') +
    '<div style="margin-top:8px"><a class="btn sm" href="#/dogs/new?owner=' + esc(own.owner_id) + '">+ 이 보호자에 아이 추가</a></div></div>';
}
function kv(k, val) { return '<div class="k">' + esc(k) + '</div><div>' + (val === null || val === undefined || val === '' ? '-' : String(val)) + '</div>'; }

function viewDog(id) {
  var v = $('#view');
  v.innerHTML = pageHead('개체 카드', 'loading', '<a class="btn sm" href="#/dogs">목록</a>') + '<div id="dBody" class="empty">불러오는 중…</div>';
  api('dog', { id: id }).then(function (d) {
    if (!d) return;
    var g = d.dog, own = d.owner, en = d.enroll || {};
    var html = pageHead(g.이름 + ' (' + g.견종 + ')',
      (g.별칭 ? '별칭 ' + g.별칭 + ' · ' : '') + g.dog_id + ' · ' + (en.사업부 || '-') + (en.요일 ? ' · ' + en.요일 : ''),
      '<a class="btn sm" href="#/dogs">목록</a>' +
      '<a class="btn sm primary" href="#/dogs/' + esc(g.dog_id) + '/edit">프로필 수정</a>' +
      '<a class="btn sm" href="#/bodycheck/' + esc(g.dog_id) + '">멍바디 입력</a>');
    /* v1.5.0 — 현 이용서비스 · 이슈 체크 · 장바구니 · 보호자 뷰 · 미용 */
    html += '<div class="card" style="padding:11px"><div class="row" style="margin-bottom:6px">' +
      '<b class="small">현 이용서비스</b> ' + (svcChips(d.현이용서비스) || '<span class="muted">없음</span>') +
      '<span class="spacer"></span>' +
      '<button class="btn sm" id="dgIssue">⚠️ 이슈 체크</button>' +
      '<a class="btn sm" href="#/cart">🛒 장바구니' + (d.미결제 ? ' ' + money(d.미결제) : '') + '</a>' +
      '<a class="btn sm" href="#/salon">✂️ 미용 예약</a>' +
      '<button class="btn sm" id="dgGuardian">보호자 뷰</button></div>';
    if (d.issues && d.issues.length) {
      html += '<div class="dotline"></div>' + d.issues.map(function (it) {
        return '<div class="cart-line"><span class="chip bad">' + esc(it.구분) + '</span> <b>' + esc(it.사유) + '</b>' +
          '<span class="muted">' + esc(it.날짜) + ' · ' + esc(it.심각도) + ' · ' + esc(it.상태) +
          (it.내부메모 ? ' · ' + esc(it.내부메모) : '') + '</span></div>';
      }).join('');
    }
    if (d.cart && d.cart.lines.length) {
      html += '<div class="dotline"></div><div class="muted"><b>미결제 ' + d.cart.건수 + '건 · ' + money(d.cart.합계) + '원</b></div>' +
        d.cart.lines.map(function (l) {
          return '<div class="cart-line"><span class="muted">' + esc(l.날짜) + '</span> ' + esc(l.항목명) +
            (l.할인액 ? ' <span class="muted">할인 ' + money(l.할인액) + '</span>' : '') +
            '<span class="spacer"></span>' + money(l.금액) + '원</div>';
        }).join('');
    }
    /* v1.8.6 — 펫살롱 예약 일정(다음 예약 + 최근 지난 예약, 상태 포함) · 멍멍이 ↔ 살롱 연동 */
    if (d.펫살롱 && ((d.펫살롱.목록 || []).length || d.펫살롱.다음)) {
      var pl = (d.펫살롱.목록 || []).slice(0, 4);
      html += '<div class="dotline"></div><div class="card-t" style="margin:2px 0 4px"><span class="dot"></span>펫살롱 예약' +
        '<span class="spacer"></span><a class="btn sm ghost" href="#/salon">살롱 보드</a></div>';
      if (d.펫살롱.다음) {
        html += '<div class="sal-dg-next">다음 미용 · <b>' + esc(dateKo(d.펫살롱.다음.날짜)) + ' ' + esc(d.펫살롱.다음.시작) + '</b> ' +
          esc(d.펫살롱.다음.메뉴) + ' · ' + esc(d.펫살롱.다음.미용사) + '</div>';
      }
      pl.forEach(function (b) {
        html += '<div class="sal-dg-row"><span class="sal-dg-d">' + esc(b.날짜.substring(5)) + '</span>' +
          '<span class="sal-dg-t">' + esc(b.시작) + '</span>' +
          '<span class="sal-dg-m">' + esc(b.메뉴) + ' · ' + esc(b.미용사) + '</span>' +
          '<span class="chip mini ' + (SALON_ST_CHIP[b.상태] || '') + '">' + esc(b.상태) + '</span></div>';
      });
    }
    if (d.미용기록 && d.미용기록.length) {
      html += '<div class="dotline"></div>' + d.미용기록.slice(0, 3).map(function (r) {
        return '<div class="muted">' + esc(r.날짜) + ' 미용 · ' + esc(r.승인상태) + (r.코멘트 ? ' · “' + esc(r.코멘트) + '”' : '') + '</div>';
      }).join('');
    }
    html += '</div>';

    /* v1.7.7 — 모바일에서 반쪽 폭으로 쪼그라들던 grid g2 를 없애고 프로필은 단독 풀폭 카드로 둔다. */
    html += '<div class="card dg-profile" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>프로필 · 기본정보</div>' +
      (g.사진URL ? '<div class="dg-photo"><img src="' + esc(g.사진URL) + '" alt="' + esc(g.이름) + '"></div>' : '') +
      '<div class="kv">' +
      kv('견종', esc(g.견종)) +
      kv('성별/중성화', esc(g.성별) + ' / ' + esc(g.중성화)) +
      kv('생년월일', esc(g.생년월일)) +
      kv('체중구간', esc(g.체중구간)) +
      kv('동물등록번호', esc(g.동물등록번호)) +
      kv('급여사료', esc(g.급여사료)) +
      kv('알러지', esc(g.알러지)) +
      kv('주요질병', esc(g.주요질병)) +
      kv('배변', esc(g.배변)) +
      kv('양치', esc(g.양치)) +
      kv('멍바디 요일', esc(g.멍바디요일)) +
      kv('촬영·SNS 동의', esc(g.촬영동의) + ' / ' + esc(g.SNS동의)) +
      kv('등록일', esc(g.등록일)) +
      '</div></div>';

    /* v1.8.4 — 보호자 정보는 프로필 바로 아래(아이 카드 안)에서 한눈에 — 보호자명·연락·비상연락·주소·출입비번·동의. */
    html += dgOwnerCard(g, own);

    /* v1.7.2 — 픽드랍 카드: 기사·크루가 개체 카드만 보고 바로 출발할 수 있게 */
    if (own && (own.주소 || own.출입안내 || own.특이사항 || en.요일 || en.등원회차 || en.하원회차)) {
      var ph = String(own.연락처 || '').replace(/[^0-9]/g, '');
      var fx = [];
      if (en.요일) fx.push('고정 ' + en.요일);
      if (en.등원회차) fx.push('등원 ' + en.등원회차);
      if (en.하원회차) fx.push('하원 ' + en.하원회차);
      html += '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>🚐 픽드랍 · 등하원' +
        (/예민|컴플레인/.test(own.특이사항 || '') ? ' <span class="chip bad tiny">★예민 고객</span>' : '') +
        '<span class="spacer"></span>' +
        (ph ? '<a class="btn sm" href="tel:' + esc(ph) + '">📞 ' + esc(own.연락처) + '</a>' : '') +
        '<a class="btn sm ghost" href="#/pickdrop">배차 화면</a></div>' +
        '<div class="kv">' +
        kv('고정 요일·회차', esc(fx.join(' · ') || '-')) +
        kv('기본 차량', esc(en.픽업노선 || (en.픽업여부 === 'N' ? '직접 등하원' : '-'))) +
        kv('주소', esc(own.주소 || '-')) +
        (own.보조주소 ? kv('보조주소', esc(own.보조주소)) : '') +
        kv('출입·비번', esc(own.출입안내 || '-')) +
        kv('특이사항', esc(own.특이사항 || '-')) +
        (own.픽드랍메모 ? kv('픽드랍 메모', esc(own.픽드랍메모)) : '') +
        kv('비상연락', esc(own.비상연락 || '-')) +
        '</div>' +
        '<div class="muted small" style="margin-top:6px">출입 안내는 크루 전용입니다 — 보호자 화면(펫코도니아)에는 나가지 않습니다.</div></div>';
    }
    if (g.투약여부 === '있음') {
      html += '<div class="card" style="border-color:#F3BFBF;background:#FDECEC;margin-bottom:12px">' +
        '<div class="card-t" style="color:#C80808"><span class="dot" style="background:#C80808"></span>💊 투약 중 — 급여 전 반드시 확인</div>' +
        '<div class="kv">' + kv('약물명', g.약물명) + kv('1회 용량·방법', [g.투약용량, g.투약방법].filter(function (x) { return x; }).join(' / ')) +
        kv('투약 시간', g.투약시간) + kv('보관', g.투약보관) + kv('주의', g.투약주의) + '</div></div>';
    } else {
      html += '<div class="row" style="margin-bottom:12px"><span class="chip">투약 없음</span>' +
        '<a class="btn sm ghost" href="#/dogs/' + esc(g.dog_id) + '/edit">투약 정보 입력</a></div>';
    }


    // 담당 선생님 한마디 타임라인 — 보호자에게 보이는 화면과 같다(내부피드백은 오지 않는다).
    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>담당 선생님 한마디' +
      '<span class="muted small">최근 ' + ((d.media || []).length) + '건</span></div>' +
      ((d.media && d.media.length) ? d.media.map(function (m) {
        return bubble({ 이름: (m.촬영자 && m.촬영자.이름) || m.코멘트작성자, 배지: m.촬영자 && m.촬영자.배지,
          코멘트: m.코멘트, slotLabel: m.slotLabel, 날짜: m.날짜 });
      }).join('') : '<div class="empty">아직 등록된 한마디가 없습니다. 영상피드 업로드에서 담당 선생님이 한 줄 남길 수 있어요.</div>') +
      '<div class="tb-preview" style="margin-left:0">보호자 타임라인에 이렇게 보입니다.</div></div>';

    // 배식·급여 상세
    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>배식·급여</div><div class="kv">' +
      kv('사료 종류', esc(g.사료종류 || g.급여사료)) + kv('간식', esc(g.간식)) +
      kv('1회 급여량', esc(g['1회급여량'])) + kv('급여 횟수', esc(g.급여횟수)) +
      kv('급여 시간', esc(g.급여시간)) + kv('급수 주의', esc(g.급수주의)) +
      kv('금기 음식', esc(g.금기음식 || g.알러지)) + kv('사료 지참', esc(g.사료지참)) + '</div></div>';

    var cns = d.careNotes || [];
    if (cns.length || writeDuty()['케어노트']) {
      html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot" style="background:#2E7D32"></span>훈련사 케어노트' +
        '<span class="chip mini" style="margin-left:auto">' + cns.length + '건</span>' +
        (writeDuty()['케어노트'] ? '<a class="btn sm ghost" style="margin-left:6px" href="#/carenote">작성</a>' : '') + '</div>';
      html += cns.length ? cns.map(function (c) {
        var it2 = c['항목'] || {}, parts = [];
        Object.keys(it2).forEach(function (k) { if (it2[k]) parts.push(k + ' ' + it2[k]); });
        return '<div class="v174-cnnote' + (c['공개'] === '보호자' ? ' pub' : '') + '">' +
          '<div class="row" style="gap:6px"><b>' + esc(String(c['날짜'] || '').substring(5)) + '</b>' +
          '<span class="chip mini ' + (c['공개'] === '보호자' ? 'ok' : '') + '">' + (c['공개'] === '보호자' ? '보호자 공개' : '내부 전용') + '</span>' +
          '<span class="spacer"></span><span class="muted small">' + esc(c['작성'] || '') + '</span></div>' +
          '<div class="small">' + esc(parts.join(' · ') || c['메모'] || '내용 없음') + '</div>' +
          (parts.length && c['메모'] ? '<div class="muted small">' + esc(c['메모']) + '</div>' : '') + '</div>';
      }).join('') : '<div class="empty">아직 훈련사 케어노트가 없습니다. (필수 아님)</div>';
      html += '</div>';
    }
    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>프리노트 (내부)</div>' +
      '<div id="noteList">' + (d.notes.length ? d.notes.map(function (n) {
        return '<div class="list-item"><div class="muted" style="width:82px">' + esc(n.날짜.substring(5)) + '</div><div style="flex:1">' + esc(n.메모) + '</div></div>';
      }).join('') : '<div class="empty">메모 없음</div>') + '</div>' +
      '<div class="row" style="margin-top:8px"><input id="noteIn" type="text" placeholder="관찰 메모 추가" style="flex:1">' +
      '<button class="btn sm primary" id="noteGo">추가</button></div></div>';

    /* v1.7.7 — 월간 멍바디는 페이지 최하단(프리노트 아래)에 단독 풀폭 카드로 둔다(지시 #21685). */
    html += '<div class="card" style="margin-top:12px" id="dgBodyCard"><div class="card-t"><span class="dot"></span>월간 멍바디' +
      '<span class="muted small">' + ((d.bodychecks || []).length) + '건</span></div>' +
      ((d.bodychecks || []).length ? '<table><thead><tr><th>날짜</th><th>체중</th><th>체온</th><th>판정</th></tr></thead><tbody>' +
        d.bodychecks.map(function (b) {
          return '<tr><td>' + esc(b.날짜.substring(5)) + '</td><td>' + esc(b.체중kg || '-') + '</td><td>' + esc(b.체온) + '</td>' +
            '<td><span class="chip ' + (b.판정 === '정상' ? 'ok' : b.판정 === '주의' ? 'warn' : 'bad') + '">' + esc(b.판정) + '</span></td></tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">기록 없음</div>') +
      '</div>';
    $('#view').innerHTML = html;
    if ($('#dgIssue')) $('#dgIssue').onclick = function () { issueModal(g.dog_id); };
    if ($('#dgGuardian')) $('#dgGuardian').onclick = function () {
      guard(api('guardian_link', { dog_id: g.dog_id })).then(function (r) {
        copyText(r.url); toast('보호자 링크를 복사했습니다'); window.open(r.url, '_blank');
      });
    };
    $('#noteGo').onclick = function () {
      var memo = $('#noteIn').value.trim();
      if (!memo) return;
      api('dog_note', { dog_id: g.dog_id, memo: memo, date: todayStr() }).then(function (r) {
        if (r) { toast('메모 저장'); viewDog(g.dog_id); }
      }).catch(function () {});
    };
  });
}

/* 6-1. 개체 등록 · 프로필 수정 (멍바디 노트 정본) */
var DOG_OPTS = {
  weight: ['~8', '~12', '~16', '~20', '~24', '24+'],
  status: ['재원', '휴원', '졸업', '체험'],
  sex: ['수', '암'],
  neuter: ['Y', 'N'],
  potty: ['실외', '실내', '둘다'],
  brush: ['안해요', '주1-2회', '주3회 이상', '매일'],
  bodyday: ['월', '화', '수', '목', '금', '토'],
  yn: ['Y', 'N', '미확인'],
  dept: ['유치원', '호텔', '데이케어', '재활훈련', '아쿠아재활', '일반재활'],   // v1.7.7 재활 3종 추가
  pickup: ['N', '픽업'],
  medyn: ['없음', '있음'],
  bring: ['센터 급식', '지참', '혼합']
};
function optHtml(list, cur) {
  return list.map(function (x) {
    return '<option value="' + esc(x) + '"' + (String(cur || '') === x ? ' selected' : '') + '>' + esc(x) + '</option>';
  }).join('');
}

/* 저장용 썸네일: 시트 셀 1개 50,000자 한도 안에 들어오도록 단계적으로 줄인다. */
function shrinkDataUrl(dataUrl, limit) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () {
      var ladder = [[360, 0.72], [340, 0.68], [320, 0.62], [300, 0.58], [280, 0.52], [260, 0.46], [240, 0.4], [210, 0.35]];
      for (var i = 0; i < ladder.length; i++) {
        var maxSide = ladder[i][0], q = ladder[i][1];
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        var url = c.toDataURL('image/jpeg', q);
        if (url.length <= limit) { resolve({ dataUrl: url, w: w, h: h, bytes: Math.round(url.length * 0.75), chars: url.length }); return; }
      }
      resolve(null);
    };
    img.onerror = function () { resolve(null); };
    img.src = dataUrl;
  });
}

function viewDogForm(id, presetOwner) {
  var isNew = !id;
  var v = $('#view');
  v.innerHTML = pageHead(isNew ? '개체 등록' : '프로필 수정', '멍바디 노트 정본 · 배식·투약 · 보호자 1:N',
    '<a class="btn sm" href="' + (isNew ? '#/dogs' : '#/dogs/' + esc(id)) + '">취소</a>') + '<div id="dfBody" class="empty">불러오는 중…</div>';

  (isNew ? Promise.resolve(null) : api('dog', { id: id })).then(function (d) {
    var g = (d && d.dog) || {}, own = (d && d.owner) || null, en = (d && d.enroll) || {};
    var ownerId = (own && own.owner_id) || '';
    var photo = g.사진URL || '';

    var html = '<div class="grid g2">';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>프로필 사진</div>' +
      '<div class="row" style="gap:14px;align-items:flex-start">' +
      '<div id="dfPhotoPrev" style="width:120px;height:150px;border-radius:12px;background:#F4EEF0;overflow:hidden;display:flex;align-items:center;justify-content:center;flex:0 0 120px">' +
      (photo ? '<img src="' + esc(photo) + '" alt="" style="width:100%;height:100%;object-fit:cover">' : '<span class="muted small">사진 없음</span>') + '</div>' +
      '<div style="flex:1;min-width:0">' +
      '<label class="f"><span class="l">사진 업로드</span><input id="dfPhoto" type="file" accept="image/*"></label>' +
      '<label class="f"><span class="l">크롭 비율</span><select id="dfRatio"><option value="4:5">4:5 (기본)</option><option value="1:1">1:1 정방형</option></select></label>' +
      '<div id="dfPhotoInfo" class="muted small">업로드 시 자동 크롭 + 자동 밝기 보정 후 저장됩니다.</div>' +
      '</div></div></div>';

    html += '<div class="card"><div class="card-t"><span class="dot"></span>기본정보</div><div class="grid g2">' +
      '<label class="f"><span class="l">이름 *</span><input id="dfName" type="text" value="' + esc(g.이름 || '') + '" placeholder="예: 보리"></label>' +
      '<label class="f"><span class="l">별칭</span><input id="dfAlias" type="text" value="' + esc(g.별칭 || '') + '"></label>' +
      '<label class="f"><span class="l">견종</span><input id="dfBreed" type="text" value="' + esc(g.견종 || '') + '" placeholder="예: 푸들"></label>' +
      '<label class="f"><span class="l">생년월일</span><input id="dfBirth" type="date" value="' + esc(g.생년월일 || '') + '"></label>' +
      '<label class="f"><span class="l">성별</span><select id="dfSex">' + optHtml(DOG_OPTS.sex, g.성별) + '</select></label>' +
      '<label class="f"><span class="l">중성화</span><select id="dfNeuter">' + optHtml(DOG_OPTS.neuter, g.중성화) + '</select></label>' +
      '<label class="f"><span class="l">체중구간</span><select id="dfWeight">' + optHtml(DOG_OPTS.weight, g.체중구간) + '</select></label>' +
      '<label class="f"><span class="l">상태</span><select id="dfStatus">' + optHtml(DOG_OPTS.status, g.상태 || '재원') + '</select></label>' +
      '<label class="f"><span class="l">동물등록번호</span><input id="dfRegNo" type="text" value="' + esc(g.동물등록번호 || '') + '"></label>' +
      '<label class="f"><span class="l">등록일</span><input id="dfRegDate" type="date" value="' + esc(g.등록일 || todayStr()) + '"></label>' +
      '</div></div></div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>생활·건강</div><div class="grid g2">' +
      '<label class="f"><span class="l">급여사료(대표)</span><input id="dfFood" type="text" value="' + esc(g.급여사료 || '') + '" placeholder="예: 로얄캐닌 미니"></label>' +
      '<label class="f"><span class="l">알러지</span><input id="dfAllergy" type="text" value="' + esc(g.알러지 || '') + '" placeholder="예: 닭고기"></label>' +
      '<label class="f"><span class="l">주요질병</span><input id="dfIll" type="text" value="' + esc(g.주요질병 || '') + '"></label>' +
      '<label class="f"><span class="l">배변</span><select id="dfPotty">' + optHtml(DOG_OPTS.potty, g.배변) + '</select></label>' +
      '<label class="f"><span class="l">양치</span><select id="dfBrush">' + optHtml(DOG_OPTS.brush, g.양치) + '</select></label>' +
      '<label class="f"><span class="l">멍바디 요일</span><select id="dfBodyDay">' + optHtml(DOG_OPTS.bodyday, g.멍바디요일) + '</select></label>' +
      '<label class="f"><span class="l">촬영동의</span><select id="dfPhotoC">' + optHtml(DOG_OPTS.yn, g.촬영동의 || '미확인') + '</select></label>' +
      '<label class="f"><span class="l">SNS동의</span><select id="dfSnsC">' + optHtml(DOG_OPTS.yn, g.SNS동의 || '미확인') + '</select></label>' +
      '</div><label class="f"><span class="l">메모</span><textarea id="dfMemo" rows="2">' + esc(g.메모 || '') + '</textarea></label></div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>배식·급여 상세</div><div class="grid g2">' +
      '<label class="f"><span class="l">사료 종류</span><input id="dfFeedType" type="text" value="' + esc(g.사료종류 || '') + '" placeholder="제품명·배합"></label>' +
      '<label class="f"><span class="l">간식</span><input id="dfSnack" type="text" value="' + esc(g.간식 || '') + '" placeholder="예: 동결건조 닭가슴살"></label>' +
      '<label class="f"><span class="l">1회 급여량</span><input id="dfAmount" type="text" value="' + esc(g['1회급여량'] || '') + '" placeholder="예: 80g / 스푼 1"></label>' +
      '<label class="f"><span class="l">급여 횟수</span><input id="dfTimes" type="text" value="' + esc(g.급여횟수 || '') + '" placeholder="예: 2회"></label>' +
      '<label class="f"><span class="l">급여 시간대</span><input id="dfSched" type="text" value="' + esc(g.급여시간 || '') + '" placeholder="예: 09:00 / 18:00"></label>' +
      '<label class="f"><span class="l">사료 지참 여부</span><select id="dfBring">' + optHtml(DOG_OPTS.bring, g.사료지참) + '</select></label>' +
      '<label class="f"><span class="l">급수 주의</span><input id="dfWater" type="text" value="' + esc(g.급수주의 || '') + '" placeholder="예: 식후 30분 제한"></label>' +
      '<label class="f"><span class="l">금기 음식·알러지</span><input id="dfForbid" type="text" value="' + esc(g.금기음식 || '') + '" placeholder="예: 닭고기·양파"></label>' +
      '</div></div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>투약 정보</div><div class="grid g2">' +
      '<label class="f"><span class="l">투약 여부</span><select id="dfMedUse">' + optHtml(DOG_OPTS.medyn, g.투약여부 || '없음') + '</select></label>' +
      '<label class="f"><span class="l">약물명</span><input id="dfDrug" type="text" value="' + esc(g.약물명 || '') + '"></label>' +
      '<label class="f"><span class="l">1회 용량·방법</span><input id="dfDose" type="text" value="' + esc(g.투약용량 || '') + '" placeholder="예: 2.5mg 1정"></label>' +
      '<label class="f"><span class="l">투약 방법</span><input id="dfMethod" type="text" value="' + esc(g.투약방법 || '') + '" placeholder="예: 경구, 식후"></label>' +
      '<label class="f"><span class="l">투약 시간대</span><input id="dfMedTime" type="text" value="' + esc(g.투약시간 || '') + '" placeholder="예: 식후 / 12:00 / 18:00"></label>' +
      '<label class="f"><span class="l">보관 방법</span><input id="dfStore" type="text" value="' + esc(g.투약보관 || '') + '" placeholder="예: 냉장"></label>' +
      '</div><label class="f"><span class="l">투약 주의사항</span><input id="dfCaution" type="text" value="' + esc(g.투약주의 || '') + '" placeholder="예: 구토 시 즉시 보고"></label>' +
      '<div class="muted small">투약 여부가 <b>있음</b>이면 개체 카드·타임라인 보드·업무보고 섹션3에 자동으로 표시됩니다.</div></div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>보호자 (1:N 연결)</div>' +
      '<div id="dfOwnerCur" class="muted small" style="margin-bottom:6px">' + (own ? '연결됨 · ' + esc(own.owner_id) + ' ' + esc(own.이름) + ' (개체 ' + own.dog_count + '마리)' : '연결된 보호자 없음') + '</div>' +
      '<label class="f"><span class="l">기존 보호자 검색</span><input id="dfOwnerQ" type="text" placeholder="이름·연락처·이메일로 검색"></label>' +
      '<div id="dfOwnerList" class="small" style="margin:6px 0"></div>' +
      '<div id="dfOwnerWarn" class="small"></div>' +
      '<button class="btn sm ghost" id="dfOwnerNew" style="margin:6px 0 12px">신규 보호자로 입력</button>' +
      '<div class="grid g2">' +
      '<label class="f"><span class="l">보호자 이름</span><input id="dfOName" type="text" value="' + esc(own ? own.이름 : '') + '"></label>' +
      '<label class="f"><span class="l">연락처 (알림톡 키)</span><input id="dfOPhone" type="text" value="' + esc(own ? own.연락처 : '') + '" placeholder="010-0000-0000"></label>' +
      '<label class="f"><span class="l">이메일</span><input id="dfOEmail" type="email" value="' + esc(own ? own.이메일 : '') + '"></label>' +
      '<label class="f"><span class="l">비상연락</span><input id="dfOEmergency" type="text" value="' + esc(own ? own.비상연락 : '') + '"></label>' +
      '<label class="f"><span class="l">현금영수증 구분</span><select id="dfOReceiptKind">' + optHtml(['미신청', '소득공제용', '지출증빙용'], (own && own.현금영수증구분) || '미신청') + '</select></label>' +
      '<label class="f"><span class="l">현금영수증 번호</span><input id="dfOReceipt" type="text" value="' + esc(own ? own.현금영수증번호 : '') + '"></label>' +
      '<label class="f"><span class="l">zone</span><input id="dfOZone" type="text" value="' + esc(own ? own.zone : '') + '" placeholder="Z1~Z4"></label>' +
      '<label class="f"><span class="l">주소</span><input id="dfOAddr" type="text" value="' + esc(own ? own.주소 : '') + '"></label>' +
      '<label class="f"><span class="l">사진동의</span><select id="dfOCPhoto">' + optHtml(DOG_OPTS.yn, own ? own.사진동의 : '미확인') + '</select></label>' +
      '<label class="f"><span class="l">마케팅동의</span><select id="dfOCMkt">' + optHtml(DOG_OPTS.yn, own ? own.마케팅동의 : '미확인') + '</select></label>' +
      '<label class="f"><span class="l">알림톡 동의</span><select id="dfOTalk">' + optHtml(DOG_OPTS.yn, own ? own.알림톡동의 : '미확인') + '</select></label>' +
      '</div>' +
      '<label class="f"><span class="l">보호자 메모</span><input id="dfOMemo" type="text" value="' + esc(own ? own.메모 : '') + '"></label>' +
      '<div id="dfOwnerDogs" style="margin-top:8px"></div>' +
      '<div class="muted small">보호자는 연락처·이메일 기준으로 중복 등록되지 않습니다. 1명의 보호자에 여러 개체를 연결할 수 있습니다.</div></div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>등록 (사업부)</div><div class="grid g2">' +
      '<label class="f"><span class="l">사업부</span><select id="dfDept">' + optHtml(DOG_OPTS.dept, en.사업부 || '유치원') + '</select></label>' +
      '<label class="f"><span class="l">요일</span><input id="dfDays" type="text" value="' + esc(en.요일 || '') + '" placeholder="예: 월,수,금"></label>' +
      '<label class="f"><span class="l">픽업여부</span><select id="dfPickup">' + optHtml(DOG_OPTS.pickup, en.픽업여부 || 'N') + '</select></label>' +
      '</div></div>';

    html += '<div class="row" style="margin-top:14px"><button class="btn primary" id="dfSave">' + (isNew ? '개체 등록' : '저장') + '</button>' +
      '<button class="btn ghost" id="dfCancel">취소</button></div>';

    $('#dfBody').outerHTML = '<div id="dfBody">' + html + '</div>';

    /* ---- 값 도우미 ---- */
    function val(id2) { var el = $('#' + id2); return el ? String(el.value || '').trim() : ''; }
    function setVal(id2, v2) { var el = $('#' + id2); if (el) el.value = v2 == null ? '' : v2; }

    /* ---- 사진 ---- */
    $('#dfPhoto').addEventListener('change', function () {
      var f = this.files && this.files[0];
      if (!f) return;
      toast('자동 크롭·밝기 보정 중…', 4000);
      processImage(f, { ratio: $('#dfRatio').value, max: 900 }).then(function (res) {
        return shrinkDataUrl(res.dataUrl, 42000).then(function (small) {
          if (!small) { toast('사진을 줄이지 못했습니다. 다른 사진으로 시도해 주세요.'); return; }
          photo = small.dataUrl;
          $('#dfPhotoPrev').innerHTML = '<img src="' + esc(photo) + '" alt="" style="width:100%;height:100%;object-fit:cover">';
          $('#dfPhotoInfo').innerHTML = '<span class="chip ok">자동 크롭 ' + esc(res.ratio) + '</span> ' +
            '<span class="chip ok">밝기 ' + esc(res.brightness) + '</span> ' +
            '<span class="chip">' + small.w + '×' + small.h + ' · ' + Math.round(small.bytes / 1024) + 'KB</span>';
          toast('사진 보정 완료 (' + res.brightness + ')');
        });
      }).catch(function (e) { toast('사진 처리 실패: ' + e.message); });
    });

    /* ---- 보호자 검색/선택 ---- */
    var curOwner = own;
    function paintOwnerDogs(o) {
      var box = $('#dfOwnerDogs');
      if (!o || !o.dogs || !o.dogs.length) { box.innerHTML = ''; return; }
      var others = o.dogs.filter(function (x) { return x.dog_id !== id; });
      box.innerHTML = '<div class="small muted">이 보호자의 개체 ' + o.dogs.length + '마리' + (others.length ? ' (이 개체 제외 ' + others.length + ')' : '') + '</div>' +
        '<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">' + o.dogs.map(function (x) {
          return '<a class="chip' + (x.dog_id === id ? ' pink' : '') + '" href="#/dogs/' + esc(x.dog_id) + '">' + esc(x.이름) + ' · ' + esc(x.상태) + (x.투약여부 === '있음' ? ' 💊' : '') + '</a>';
        }).join('') + '</div>';
    }
    function applyOwner(o) {
      curOwner = o; ownerId = o.owner_id;
      setVal('dfOName', o.이름); setVal('dfOPhone', o.연락처); setVal('dfOEmail', o.이메일);
      setVal('dfOEmergency', o.비상연락); setVal('dfOReceipt', o.현금영수증번호); setVal('dfOReceiptKind', o.현금영수증구분 || '미신청');
      setVal('dfOZone', o.zone); setVal('dfOAddr', o.주소); setVal('dfOMemo', o.메모);
      setVal('dfOCPhoto', o.사진동의 || '미확인'); setVal('dfOCMkt', o.마케팅동의 || '미확인');
      setVal('dfOTalk', o.알림톡동의 || '미확인');
      $('#dfOwnerCur').innerHTML = '연결됨 · <b>' + esc(o.owner_id) + ' ' + esc(o.이름) + '</b> (개체 ' + o.dog_count + '마리)';
      $('#dfOwnerList').innerHTML = '';
      $('#dfOwnerWarn').innerHTML = '';
      paintOwnerDogs(o);
    }
    if (own) paintOwnerDogs(own);
    if (presetOwner && !own) {
      api('owner', { id: presetOwner }).then(function (r) { if (r && r.owner) applyOwner(r.owner); }).catch(function () {});
    }
    $('#dfOwnerQ').addEventListener('input', function () {
      var kw = this.value.trim();
      clearTimeout(window._owq);
      if (!kw) { $('#dfOwnerList').innerHTML = ''; return; }
      window._owq = setTimeout(function () {
        api('owners', { q: kw }).then(function (r) {
          if (!r) return;
          if (!r.owners.length) { $('#dfOwnerList').innerHTML = '<div class="muted">일치하는 보호자가 없습니다. 아래에 신규 정보를 입력하세요.</div>'; return; }
          $('#dfOwnerList').innerHTML = r.owners.slice(0, 6).map(function (o) {
            return '<div class="list-item" data-own="' + esc(o.owner_id) + '" style="cursor:pointer"><div style="flex:1"><b>' + esc(o.이름) + '</b> ' +
              '<span class="muted">' + esc(o.연락처) + ' · ' + esc(o.이메일 || '-') + '</span></div>' +
              '<span class="chip">' + o.dog_count + '마리</span></div>';
          }).join('');
          $$('[data-own]').forEach(function (el) {
            el.onclick = function () {
              var oid = el.getAttribute('data-own');
              api('owner', { id: oid }).then(function (rr) { if (rr && rr.owner) { applyOwner(rr.owner); toast('보호자 선택 · ' + rr.owner.이름); } });
            };
          });
        }).catch(function () {});
      }, 250);
    });
    $('#dfOwnerNew').onclick = function () {
      curOwner = null; ownerId = '';
      ['dfOName', 'dfOPhone', 'dfOEmail', 'dfOEmergency', 'dfOReceipt', 'dfOZone', 'dfOAddr', 'dfOMemo'].forEach(function (k2) { setVal(k2, ''); });
      setVal('dfOReceiptKind', '미신청');
      setVal('dfOCPhoto', '미확인'); setVal('dfOCMkt', '미확인'); setVal('dfOTalk', '미확인');
      $('#dfOwnerCur').innerHTML = '신규 보호자로 입력합니다.';
      $('#dfOwnerList').innerHTML = ''; $('#dfOwnerWarn').innerHTML = ''; $('#dfOwnerDogs').innerHTML = '';
      $('#dfOName').focus();
    };
    // 연락처 중복 실시간 경고(다른 보호자)
    $('#dfOPhone').addEventListener('blur', function () {
      var digits = this.value.replace(/[^0-9]/g, '');
      if (digits.length < 7) { $('#dfOwnerWarn').innerHTML = ''; return; }
      api('owners', { q: digits }).then(function (r) {
        if (!r) return;
        var hit = r.owners.filter(function (o) { return o.owner_id !== ownerId; })[0];
        $('#dfOwnerWarn').innerHTML = hit
          ? '<span class="chip warn">이미 등록된 보호자: ' + esc(hit.이름) + ' (' + esc(hit.owner_id) + ') — 위 검색에서 선택하세요. 그대로 저장하면 중복으로 차단됩니다.</span>'
          : '';
      }).catch(function () {});
    });

    /* ---- 저장 ---- */
    $('#dfSave').onclick = function () {
      var oName = val('dfOName'), oPhone = val('dfOPhone'), oEmail = val('dfOEmail');
      if (!val('dfName')) { toast('개체 이름을 입력해 주세요.'); $('#dfName').focus(); return; }
      if (!ownerId && (oPhone || oEmail) && !oName) { toast('보호자 이름을 입력해 주세요.'); $('#dfOName').focus(); return; }
      if (!ownerId && oName && !oPhone && !oEmail) { toast('보호자 연락처 또는 이메일을 입력해 주세요.'); $('#dfOPhone').focus(); return; }
      var p = {
        dog_id: id || '',
        '이름': val('dfName'), '별칭': val('dfAlias'), '견종': val('dfBreed'),
        '생년월일': val('dfBirth'), '성별': val('dfSex'), '중성화': val('dfNeuter'),
        '체중구간': val('dfWeight'), '동물등록번호': val('dfRegNo'), '사진URL': photo,
        '등록일': val('dfRegDate'), '상태': val('dfStatus'), '멍바디요일': val('dfBodyDay'),
        '촬영동의': val('dfPhotoC'), 'SNS동의': val('dfSnsC'),
        '급여사료': val('dfFood'), '알러지': val('dfAllergy'), '주요질병': val('dfIll'),
        '배변': val('dfPotty'), '양치': val('dfBrush'), '메모': val('dfMemo'),
        '사료종류': val('dfFeedType'), '간식': val('dfSnack'), '1회급여량': val('dfAmount'),
        '급여횟수': val('dfTimes'), '급여시간': val('dfSched'), '급수주의': val('dfWater'),
        '금기음식': val('dfForbid'), '사료지참': val('dfBring'),
        '투약여부': val('dfMedUse'), '약물명': val('dfDrug'), '투약용량': val('dfDose'),
        '투약방법': val('dfMethod'), '투약시간': val('dfMedTime'), '투약보관': val('dfStore'), '투약주의': val('dfCaution'),
        owner_id: ownerId,
        owner: {
          '이름': oName, '연락처': oPhone, '이메일': oEmail, '비상연락': val('dfOEmergency'),
          '현금영수증번호': val('dfOReceipt'), '현금영수증구분': val('dfOReceiptKind'), 'zone': val('dfOZone'), '주소': val('dfOAddr'),
          '사진동의': val('dfOCPhoto'), '마케팅동의': val('dfOCMkt'), '알림톡동의': val('dfOTalk'),
          '메모': val('dfOMemo')
        },
        enroll: { '사업부': val('dfDept'), '요일': val('dfDays'), '픽업여부': val('dfPickup') }
      };
      var btn = $('#dfSave'); btn.disabled = true; btn.textContent = '저장 중…';
      api('dog_save', p).then(function (r) {
        if (!r) return;
        var nid = r.dog.dog_id;
        toast(r.created ? '등록 완료 · ' + nid : '저장 완료 · ' + nid);
        location.hash = '#/dogs/' + nid;
        if (location.hash === '#/dogs/' + nid) { route(); }
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = isNew ? '개체 등록' : '저장';
        toast(e.message || '저장에 실패했습니다.');
      });
    };
    $('#dfCancel').onclick = function () { location.hash = isNew ? '#/dogs' : '#/dogs/' + id; };
  }).catch(function () {});
}

/* 6-2. 보호자 목록 — v1.8.4: 아이(개체) 중심 카드.
 * 카드 앞에는 연결된 아이의 사진·이름·견종이 서고, 보호자 이름·연락처·주소·출입비번은 보조 줄로 붙는다.
 * 카드를 누르면 아이 상세로 가고, [보호자 정보]로 보호자 화면을 연다. */
function owCard(o) {
  var ds = (o.dogs || []).slice();
  var main = ds[0] || null;
  var oid = esc(o.owner_id);
  var rest = ds.slice(1);
  return '<div class="card ow-card">' +
    '<a class="dg-top" href="' + (main ? '#/dogs/' + esc(main.dog_id) : '#/owners/' + oid) + '">' +
    dgPhoto(main || { 이름: o.이름 }, 62, 78) +
    '<div class="dg-main">' +
    '<div class="dg-nm"><b>' + esc(main ? main.이름 : o.이름) + '</b>' +
    (main ? '<span class="br">' + esc(main.견종 || '-') + '</span>' : '') +
    (main && main.상태 ? '<span class="chip mini ' + (main.상태 === '재원' ? 'ok' : '') + '">' + esc(main.상태) + '</span>' : '') + '</div>' +
    '<div class="dg-sub">' + (main ? esc(main.dog_id) : '') + (ds.length > 1 ? (main ? ' · ' : '') + '아이 ' + ds.length + '마리' : '') + (ds.length ? '' : '연결 개체 없음') + '</div>' +
    '<div class="dg-own"><span class="k">보호자</span><b>' + esc(o.이름) + '</b>' + (o.연락처 ? ' · ' + esc(o.연락처) : '') + '</div>' +
    (o.주소 ? '<div class="dg-own"><span class="k">주소</span>' + esc(o.주소) + '</div>' : '') +
    (o.출입안내 ? '<div class="dg-own"><span class="k">출입·비번</span>' + esc(o.출입안내) + '</div>' : '') +
    '</div></a>' +
    (rest.length ? '<div class="owc-oth">' + rest.map(function (x) {
      return '<a href="#/dogs/' + esc(x.dog_id) + '">' +
        (x.사진URL ? '<img src="' + esc(x.사진URL) + '" alt="" loading="lazy" onerror="this.remove()">' : '') +
        '<span>' + esc(x.이름) + '</span></a>';
    }).join('') + '</div>' : '') +
    '<div class="owc-act"><a class="btn sm" href="#/owners/' + oid + '">보호자 정보</a>' +
    (main ? '<a class="btn sm ghost" href="#/dogs/' + esc(main.dog_id) + '">아이 상세</a>' : '') +
    '<span class="spacer"></span>' +
    (o.미결제 ? '<span class="chip warn">미결제 ' + money(o.미결제) + '</span>' : '') +
    '<span class="muted">' + esc(o.owner_id) + '</span></div></div>';
}

function viewOwners() {
  var v = $('#view');
  v.innerHTML = pageHead('보호자', '아이 중심 — 아이 사진·이름이 먼저, 보호자 연락·주소·출입은 함께',
    '<div class="row" style="gap:8px"><input id="owQ" type="text" placeholder="아이·보호자 이름·연락처 검색" style="width:190px">' +
    '<a class="btn sm primary" href="#/owners/new">+ 보호자 등록</a></div>') + '<div id="owBody"><div class="empty">불러오는 중…</div></div>';
  var load = function () {
    swr('owners', { q: $('#owQ').value }, function (d) {
      var box = document.querySelector('#owBody');
      if (!d || !box) return;
      box.innerHTML = d.owners.length
        ? '<div class="grid g2 ow-grid">' + d.owners.map(owCard).join('') + '</div>'
        : '<div class="empty">등록된 보호자가 없습니다.</div>';
    });
  };
  $('#owQ').addEventListener('input', function () { clearTimeout(window._owqq); window._owqq = setTimeout(load, 250); });
  load();
}

/* 6-3. 보호자 상세 — v1.8.4: 아이(개체)가 먼저, 보호자 정보는 그 아래 카드로.
 * 좌우 2열(grid g2)이 모바일에서 반쪽으로 쪼그라들어 주소·동의가 세로로 깨지던 문제와
 * 화면 위에 '보호자 / loading' 이 남던 문제를 함께 고쳤다(그리는 시점에 한 번만 덮어쓴다). */
function viewOwner(id) {
  var v = $('#view');
  v.innerHTML = pageHead('보호자', '불러오는 중…', '<a class="btn sm" href="#/owners">목록</a>') + '<div id="owD" class="empty">불러오는 중…</div>';
  api('owner', { id: id }).then(function (d) {
    if (!d) return;
    var o = d.owner, ds = o.dogs || [], main = ds[0] || null;
    var html = pageHead(main ? main.이름 : o.이름,
      '보호자 ' + o.이름 + ' · ' + o.owner_id + ' · 아이 ' + o.dog_count + '마리',
      '<a class="btn sm" href="#/owners">목록</a><a class="btn sm primary" href="#/owners/' + esc(o.owner_id) + '/edit">보호자 수정</a>' +
      '<a class="btn sm" href="#/dogs/new?owner=' + esc(o.owner_id) + '">+ 아이 등록</a>');

    /* ① 아이들 — 개체 중심 */
    html += '<div class="card"><div class="card-t"><span class="dot"></span>아이 ' + o.dog_count + '마리' +
      '<span class="spacer"></span><span class="muted small">1:N 연결</span></div>';
    if (!ds.length) html += '<div class="ow-empty-note">연결된 아이가 없습니다. <a href="#/dogs/new?owner=' + esc(o.owner_id) + '">+ 아이 등록</a></div>';
    else html += ds.map(function (x) {
      var cm = (d.media || []).filter(function (mm) { return mm.dog_id === x.dog_id; })[0];
      return '<div class="ow-dog">' + dgPhoto(x, 52, 64) +
        '<div class="dg-main"><a class="dg-nm" href="#/dogs/' + esc(x.dog_id) + '"><b>' + esc(x.이름) + '</b>' +
        '<span class="br">' + [esc(x.견종 || ''), esc(x.체중구간 || '')].filter(function (t) { return t && t !== '-'; }).join(' · ') + '</span>' +
        '<span class="chip mini ' + (x.상태 === '재원' ? 'ok' : '') + '">' + esc(x.상태 || '-') + '</span></a>' +
        '<div class="dg-sub">' + esc(x.dog_id) + (x.투약여부 === '있음' ? ' · 💊 ' + esc(x.약물명 || '투약') : '') + '</div>' +
        (cm ? bubble({ 이름: (cm.촬영자 && cm.촬영자.이름) || cm.코멘트작성자, 배지: cm.촬영자 && cm.촬영자.배지,
          코멘트: cm.코멘트, slotLabel: cm.slotLabel, 날짜: cm.날짜, small: true, compact: true }) : '') +
        '</div><a class="btn sm" href="#/dogs/' + esc(x.dog_id) + '">아이 상세</a></div>';
    }).join('');
    html += '</div>';

    /* ② 보호자 정보 — 한 카드에 전부(주소·출입비번·동의) */
    html += '<div class="card"><div class="card-t"><span class="dot"></span>보호자 정보' +
      '<span class="spacer"></span><a class="btn sm ghost" href="#/owners/' + esc(o.owner_id) + '/edit">수정</a></div><div class="kv">' +
      kv('보호자명', esc(o.이름)) +
      kv('연락처', esc(o.연락처)) + kv('비상연락', esc(o.비상연락)) + kv('이메일', esc(o.이메일)) +
      kv('현금영수증', esc(o.현금영수증번호)) + kv('주소', esc((o.zone ? '[' + o.zone + '] ' : '') + o.주소)) +
      (o.보조주소 ? kv('보조주소', esc(o.보조주소)) : '') +
      kv('출입·비번', esc(o.출입안내 || '-')) +
      (o.특이사항 ? kv('특이사항', '<span style="color:#C80808">' + esc(o.특이사항) + '</span>') : '') +
      (o.픽드랍메모 ? kv('픽드랍 메모', esc(o.픽드랍메모)) : '') +
      kv('동의', '촬영 ' + esc(o.사진동의 || '-') + ' · 마케팅 ' + esc(o.마케팅동의 || '-') + ' · 알림톡 ' + esc(o.알림톡동의 || '-')) +
      kv('카카오 연동', esc(o.채널연동상태 || '-') + (o.kakao_id ? ' · ' + esc(o.kakao_id) : '')) +
      kv('메모', esc(o.메모)) + '</div></div>';

    /* ③ 안내 채널 — v1.7.13: 앱(펫코도니아) 기본 · 카카오톡 공식 채널(앱 미사용·어르신) */
    var curCh = o.안내채널 === '카카오' ? '카카오' : (o.안내채널 === '문자' ? '문자' : '앱');
    html += '<div class="card ow-ch"><div class="card-t"><span class="dot"></span>안내 채널</div>' +
      '<div class="muted small" style="margin-bottom:6px">기본은 앱(펫코도니아) 메시지입니다. 앱을 쓰지 않거나 쓰기 어려운 보호자(어르신)만 카카오톡 공식 채널·문자로 안내하세요.</div>' +
      '<div class="ow-ch-opts">' +
      [['앱', '앱(펫코도니아) 기본'], ['카카오', '카카오톡 공식 채널 (앱 미사용·어르신)'], ['문자', '문자 안내']].map(function (kv) {
        return '<button class="ow-ch-b' + (curCh === kv[0] ? ' on' : '') + '" data-owch="' + kv[0] + '">' + kv[1] + '</button>';
      }).join('') + '</div></div>';
    v.innerHTML = html;
    $$('[data-owch]').forEach(function (b) {
      b.onclick = function () {
        var val = this.getAttribute('data-owch');
        guard(api('owner_save', { owner_id: o.owner_id, '안내채널': val })).then(function (r) {
          if (!r) return;
          $$('[data-owch]').forEach(function (x) { x.classList.toggle('on', x === b); });
          toast('안내 채널: ' + (val === '카카오' ? '카카오톡 공식 채널' : (val === '문자' ? '문자' : '앱(펫코도니아)')));
        }).catch(function () { });
      };
    });
  });
}

/* 6-4. 보호자 등록·수정 */
function viewOwnerForm(id) {
  var isNew = !id;
  var v = $('#view');
  v.innerHTML = pageHead(isNew ? '보호자 등록' : '보호자 수정', '연락처·이메일 중복 방지 · 알림톡/카카오 키',
    '<a class="btn sm" href="#/owners">목록</a>') + '<div id="ofBody" class="empty">불러오는 중…</div>';
  (isNew ? Promise.resolve(null) : api('owner', { id: id })).then(function (d) {
    var o = (d && d.owner) || {};
    var html = '<div class="card"><div class="grid g2">' +
      '<label class="f"><span class="l">이름 *</span><input id="ofName" type="text" value="' + esc(o.이름 || '') + '"></label>' +
      '<label class="f"><span class="l">연락처 (알림톡 발송 키)</span><input id="ofPhone" type="text" value="' + esc(o.연락처 || '') + '" placeholder="010-0000-0000"></label>' +
      '<label class="f"><span class="l">이메일</span><input id="ofEmail" type="email" value="' + esc(o.이메일 || '') + '"></label>' +
      '<label class="f"><span class="l">비상연락</span><input id="ofEmergency" type="text" value="' + esc(o.비상연락 || '') + '"></label>' +
      '<label class="f"><span class="l">현금영수증 구분</span><select id="ofReceiptKind">' + optHtml(['미신청', '소득공제용', '지출증빙용'], o.현금영수증구분 || '미신청') + '</select></label>' +
      '<label class="f"><span class="l">현금영수증 번호</span><input id="ofReceipt" type="text" value="' + esc(o.현금영수증번호 || '') + '" placeholder="010-0000-0000 / 000-00-00000"></label>' +
      '<label class="f"><span class="l">zone</span><input id="ofZone" type="text" value="' + esc(o.zone || '') + '" placeholder="Z1~Z4"></label>' +
      '<label class="f"><span class="l">사진동의</span><select id="ofPhoto">' + optHtml(DOG_OPTS.yn, o.사진동의 || '미확인') + '</select></label>' +
      '<label class="f"><span class="l">마케팅동의</span><select id="ofMkt">' + optHtml(DOG_OPTS.yn, o.마케팅동의 || '미확인') + '</select></label>' +
      '<label class="f"><span class="l">알림톡 동의</span><select id="ofTalk">' + optHtml(DOG_OPTS.yn, o.알림톡동의 || '미확인') + '</select></label>' +
      '<label class="f"><span class="l">채널연동상태</span><input id="ofChannel" type="text" value="' + esc(o.채널연동상태 || '') + '" placeholder="예: 미연동 / 연동"></label>' +
      '<label class="f"><span class="l">kakao_id</span><input id="ofKakao" type="text" value="' + esc(o.kakao_id || '') + '" placeholder="카카오 로그인 연동 시 채움"></label>' +
      '<label class="f"><span class="l">카카오 연동키</span><input id="ofKakaoKey" type="text" value="' + esc(o.카카오연동키 || '') + '"></label>' +
      '</div>' +
      '<label class="f"><span class="l">주소</span><input id="ofAddr" type="text" value="' + esc(o.주소 || '') + '"></label>' +
      '<label class="f"><span class="l">보조주소 (둘째 집·회사 등)</span><input id="ofAddr2" type="text" value="' + esc(o.보조주소 || '') + '"></label>' +
      '<label class="f"><span class="l">출입·비번 안내 (크루 전용)</span><input id="ofAccess" type="text" value="' + esc(o.출입안내 || '') + '" placeholder="공동현관 #1234# · 집 5678* · 주차등록 필요 등"></label>' +
      '<label class="f"><span class="l">특이사항 (예민 고객·막집 요청 등)</span><input id="ofSpecial" type="text" value="' + esc(o.특이사항 || '') + '"></label>' +
      '<label class="f"><span class="l">픽드랍 메모</span><input id="ofPdMemo" type="text" value="' + esc(o.픽드랍메모 || '') + '" placeholder="주3회 월수금 고정 · 요일변동 등"></label>' +
      '<label class="f"><span class="l">메모</span><input id="ofMemo" type="text" value="' + esc(o.메모 || '') + '"></label>' +
      '<div id="ofWarn" class="small"></div>' +
      '<button class="btn primary block" id="ofSave" style="margin-top:10px">' + (isNew ? '보호자 등록' : '저장') + '</button>' +
      '<div class="muted small" style="margin-top:8px">연락처는 010-XXXX-XXXX로 정규화되어 저장되며, 영상피드 영상·등하원·리포트 알림톡의 수신 키로 쓰입니다.</div></div>';
    $('#ofBody').outerHTML = '<div id="ofBody">' + html + '</div>';
    function val(k2) { var el = $('#' + k2); return el ? String(el.value || '').trim() : ''; }
    $('#ofPhone').addEventListener('blur', function () {
      var digits = this.value.replace(/[^0-9]/g, '');
      if (digits.length < 7) { $('#ofWarn').innerHTML = ''; return; }
      api('owners', { q: digits }).then(function (r) {
        if (!r) return;
        var hit = r.owners.filter(function (x) { return x.owner_id !== id; })[0];
        $('#ofWarn').innerHTML = hit ? '<span class="chip warn">이미 등록: ' + esc(hit.이름) + ' (' + esc(hit.owner_id) + ')</span>' : '';
      }).catch(function () {});
    });
    $('#ofSave').onclick = function () {
      if (!val('ofName')) { toast('이름을 입력해 주세요.'); return; }
      if (!val('ofPhone') && !val('ofEmail')) { toast('연락처 또는 이메일을 입력해 주세요.'); return; }
      api('owner_save', {
        owner_id: id || '', '이름': val('ofName'), '연락처': val('ofPhone'), '이메일': val('ofEmail'),
        '비상연락': val('ofEmergency'), '현금영수증번호': val('ofReceipt'), '현금영수증구분': val('ofReceiptKind'), 'zone': val('ofZone'),
        '주소': val('ofAddr'), '사진동의': val('ofPhoto'), '마케팅동의': val('ofMkt'),
        '알림톡동의': val('ofTalk'), '채널연동상태': val('ofChannel'), 'kakao_id': val('ofKakao'),
        '카카오연동키': val('ofKakaoKey'), '메모': val('ofMemo'),
        '보조주소': val('ofAddr2'), '출입안내': val('ofAccess'), '특이사항': val('ofSpecial'), '픽드랍메모': val('ofPdMemo')
      }).then(function (r) {
        if (!r) return;
        toast(isNew ? '보호자 등록 · ' + r.owner_id : '저장 완료');
        location.hash = '#/owners/' + r.owner_id;
        if (location.hash === '#/owners/' + r.owner_id) route();
      }).catch(function (e) { toast(e.message || '저장에 실패했습니다.'); });
    };
  }).catch(function () {});
}

/* 6-5. 조직도 */
function viewOrg() {
  var v = $('#view');
  var canAdmin = state.user && state.user.canAdmin;
  v.innerHTML = pageHead('조직도', '대표 그룹 · GECKODONIA 경영혁신TF(센터장) → Medical · HQ · Lifestyle · Grooming (드래그로 조 이동)',
    '<button class="btn sm" id="orgChat">💬 다인 채팅</button>' +
    (canAdmin ? '<button class="btn sm primary" id="orgNew">+ 직원 등록</button>' : '')) + '<div id="orgBody" class="empty">불러오는 중…</div>';
  loadOrg();
}
/* 조직도 정본(2026-12-09 펫코도니아 조직도 출력용) — 파트를 사업부(Division)로 묶는다. */
var ORG_DIVISIONS = [
  { key: 'medical', name: 'Medical Center', sub: '의료 총괄 · 의학적 적합성 검토 · 의료인력양성 / 임상교육', parts: ['메디컬'] },
  { key: 'hq', name: 'HQ Division', sub: '운영 · 경영지원 · 콘텐츠기획 · 환경안전/차량', parts: ['경영지원', '운영기획', '마케팅', '시설/총무', '픽드랍', 'HQ'] },
  { key: 'lifestyle', name: 'Lifestyle Division', sub: 'VIP호텔 / 유치원 · 라이프스타일 프로그램 · 훈련사 운영 / 품질관리', parts: ['케어', '라이프스타일'] },
  { key: 'grooming', name: 'Grooming', sub: '(공석) 미용실장 · 최은세', parts: ['스타일샵', '미용'] },
  { key: 'academy', name: 'Academy', sub: '신규 디비전 · 8월 이후 신설 예정' }
];
function orgDivOf(s) {
  var part = String((s && s.파트) || '');
  for (var i = 0; i < ORG_DIVISIONS.length; i++) {
    if ((ORG_DIVISIONS[i].parts || []).indexOf(part) >= 0) return ORG_DIVISIONS[i];
  }
  return { key: 'etc', name: '기타', sub: '' };
}
function loadOrg() {
  var p = (state.user && state.user.canLead) ? api('staff_list', {}) : api('staffs', {});
  p.then(function (d) {
    if (!d) return;
    window._orgList = d.staff || [];
    renderOrg(window._orgList);
  }).catch(function () {});
}
/* 크루 프로필 사진 — 공하민 최신 ID카드 톤으로 통일한 얼굴 크롭 400px (photos/S###_avatar.webp) */
var STAFF_PHOTO_V = '20261209b';   /* 사진을 교체하면 이 값을 올린다(캐시 무효화) */
function staffPhotoURL(sid, kind) {
  return 'photos/' + encodeURIComponent(sid) + '_' + (kind || 'avatar') + '.webp?v=' + STAFF_PHOTO_V;
}
function staffAvatar(s, size, radius) {
  var sid = (s && s.staff_id) ? s.staff_id : (typeof s === 'string' ? s : '');
  var nm = (s && s.이름) ? s.이름 : '';
  var sz = size || 38, rd = radius || 9, fs = Math.round(sz * 0.40);
  var box = 'width:' + sz + 'px;height:' + sz + 'px;border-radius:' + rd + 'px';
  var init = '<span class="ph-av-init" style="font-size:' + fs + 'px">' + esc(initial(nm || sid)) + '</span>';
  if (!sid) return '<span class="ph-av-wrap ph-av-noimg" style="' + box + '">' + init + '</span>';
  return '<span class="ph-av-wrap" style="' + box + '">' +
    '<img class="ph-av" src="' + staffPhotoURL(sid) + '" alt="' + esc(nm) + '" loading="lazy" decoding="async"' +
    ' onerror="this.parentNode.className=\'ph-av-wrap ph-av-noimg\'">' + init + '</span>';
}

function staffChip(s, canAdmin) {
  return '<div class="org-chip' + (isLeadRole(s.역할) ? ' lead' : '') + '" data-sid="' + esc(s.staff_id) + '"' + (canAdmin ? ' draggable="true"' : '') + '>' +
    '<div class="org-chip-in">' + staffAvatar(s, 48) + '<div class="org-chip-tx">' +
    '<div class="row" style="gap:6px"><b>' + esc(s.이름) + '</b>' +
    '<button class="org-dm" type="button" data-dmchat="' + esc(s.staff_id) + '" title="1:1 채팅">💬</button>' +
    '<span class="who-tag">' + esc(s.직급군 || (isLeadRole(s.역할) ? '팀장급' : '일반사원')) + '</span>' +
    '<span class="muted small" style="margin-left:auto">' + esc(s.등급 || '') + '</span></div>' +
    '<div class="muted small">' + esc(s.호칭 || s.직위 || '-') + ' · ' + esc(s.파트 || '-') +
    (s.상태 && s.상태 !== '재직' ? ' · <b style="color:#C80808">' + esc(s.상태) + '</b>' : '') + '</div>' +
    '</div></div></div>';
}
function renderOrg(list) {
  var canAdmin = state.user && state.user.canAdmin;
  var act = list.filter(function (s) { return !s.상태 || s.상태 === '재직' || s.상태 === '승인'; });
  var gone = list.filter(function (s) { return !!s.상태 && s.상태 !== '재직' && s.상태 !== '승인'; });
  var TOP_ROLES = ['대표원장', '대표', '센터장'];
  var top = act.filter(function (s) { return TOP_ROLES.indexOf(s.역할) >= 0 || TOP_ROLES.indexOf(s.직위) >= 0; });
  /* v1.7.5 — 상단 구조 분리(2026-12-10 지시): 대표 그룹은 천성욱(대표이사)·장진회(대표원장) 둘만,
   * 지은석 센터장은 'GECKODONIA 경영혁신TF · 센터장' 독립 블록으로 따로 보여 준다. */
  var isRepGroup = function (s) {
    return s.역할 === '대표' || s.역할 === '대표원장' || s.직위 === '대표이사' || s.직위 === '대표원장';
  };
  var repGroup = top.filter(isRepGroup);
  var tfGroup = top.filter(function (s) { return !isRepGroup(s); });
  var others = act.filter(function (s) { return top.indexOf(s) < 0; });
  var topCard = function (title, sub, members) {
    if (!members.length) return '';
    return '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>' +
      '<span class="ct-tx">' + esc(title) +
      (sub ? ' <span class="muted small">' + esc(sub) + '</span>' : '') + '</span>' +
      '<span class="chip" style="margin-left:auto">' + members.length + '명</span></div>' +
      '<div class="row" style="gap:10px;flex-wrap:wrap">' + members.map(function (s) {
        return '<div style="flex:1;min-width:200px">' + staffChip(s, canAdmin) + '</div>';
      }).join('') + '</div></div>';
  };
  var h = topCard('대표 그룹', '대표이사 · 대표원장', repGroup) +
    topCard('GECKODONIA 경영혁신TF · 센터장', '경영혁신TF · TF 센터장', tfGroup);
  ORG_DIVISIONS.forEach(function (dv) {
    var members = others.filter(function (s) { return orgDivOf(s).key === dv.key; });
    var extra = '';
    if (!members.length && dv.key === 'academy') {
      extra = '<div class="muted small" style="padding:6px 0">훈련사 2명 · 미용사 1명 채용 예정 (8월 이후 신설 및 충원)</div>';
    }
    if (!members.length && !extra) return;
    h += '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>' +
      '<span class="ct-tx">' + esc(dv.name) +
      ' <span class="muted small">' + esc(dv.sub || '') + '</span></span>' +
      '<span class="chip" style="margin-left:auto">' + members.length + '명</span></div>' + extra;
    if (members.length) {
      h += '<div class="grid g3">';
      groupByTeam(members).forEach(function (g) {
        h += '<div class="org-team" data-team="' + esc(g.team) + '"><div class="duty-zone-h">' + esc(g.team) + ' <span class="muted">' + g.members.length + '명</span></div><div class="org-team-b">' +
          g.members.map(function (s) { return staffChip(s, canAdmin); }).join('') + '</div></div>';
      });
      if (dv.key === 'grooming' && !members.some(function (s) { return String(s.직위 || '').indexOf('실장') >= 0; })) {
        h += '<div class="org-team"><div class="duty-zone-h">미용실장 <span class="muted">공석</span></div>' +
          '<div class="org-team-b"><div class="muted small">채용 예정 · 경력 1명</div></div></div>';
      }
      h += '</div>';
    }
    h += '</div>';
  });
  h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>신규 채용 <span class="chip" style="margin-left:6px">8월 이후 신설 및 증원 · 총 3명</span></div>' +
    '<div class="muted small">훈련사 2명 (아카데미) · 미용사 1명 (그루밍) — 채용 진행 중</div></div>';
  if (canAdmin) h += '<div class="muted small" style="margin-top:10px">카드를 다른 조 카드로 끌어다 놓으면 소속 팀이 바뀝니다. 카드를 누르면 직위·역할·등급·승인슬롯·PIN을 수정할 수 있습니다.</div>';
  $('#orgBody').outerHTML = '<div id="orgBody">' + h + '</div>';
  bindOrg();
}
function bindOrg() {
  var canAdmin = state.user && state.user.canAdmin;
  $('#orgNew') && ($('#orgNew').onclick = function () { staffModal(null); });
  /* v1.7.13 — 조직도에서 1:1·다인 채팅 */
  var oc = $('#orgChat');
  if (oc) oc.onclick = function () { v161ChatPickModal('new', ''); };
  $$('[data-dmchat]').forEach(function (b) {
    b.onclick = function (e) {
      e.preventDefault(); e.stopPropagation();
      var sid = this.getAttribute('data-dmchat');
      guard(api('chat_open', { kind: 'DM', staff_id: sid })).then(function (r) {
        if (!r || !r.room_id) return;
        location.hash = '#/chat?room=' + encodeURIComponent(r.room_id);
      });
    };
  });
  $$('.org-chip').forEach(function (chip) {
    chip.onclick = function () {
      location.hash = '#/staff/' + chip.getAttribute('data-sid');
    };
    if (canAdmin) chip.addEventListener('dragstart', function (e) {
      e.dataTransfer.setData('text/plain', chip.getAttribute('data-sid'));
    });
  });
  $$('.org-team').forEach(function (z) {
    if (!canAdmin) return;
    z.addEventListener('dragover', function (e) { e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', function () { z.classList.remove('over'); });
    z.addEventListener('drop', function (e) {
      e.preventDefault(); z.classList.remove('over');
      var sid = e.dataTransfer.getData('text/plain');
      if (!sid) return;
      api('staff_save', { staff_id: sid, '팀': z.getAttribute('data-team'), reason: '조직도에서 조 이동' })
        .then(function (r) { if (r) { toast('조 이동 · ' + z.getAttribute('data-team')); loadOrg(); } })
        .catch(function (e2) { toast(e2.message || '이동 실패'); });
    });
  });
}
function staffModal(st, onSaved) {
  var sid = st && st.staff_id;
  if (sid && (st.기본근무 === undefined || st.기준급여 === undefined || st['세부권한'] === undefined || st.메모 === undefined)) {
    /* 목록(staff_list)에는 없는 필드가 많다 — 카드에서 실제 값을 받아 폼을 채운다(빈 값으로 덮어쓰기 방지). */
    api('staff_card', { staff_id: sid }).then(function (d) {
      if (d && d.staff) staffModalForm(d.staff, onSaved);
      else toast('직원 정보를 불러오지 못했습니다');
    }).catch(function () { toast('직원 정보를 불러오지 못했습니다'); });
    return;
  }
  staffModalForm(st, onSaved);
}

function staffModalForm(st, onSaved) {
  var isNew = !st || !st.staff_id;
  st = st || {};
  var roleOpts = ['크루', '팀장', '실장', '센터장', '대표', '대표원장', '경영지원', '기사'];
  var statOpts = ['재직', '승인', '중지', '퇴사'];
  var m = modal('<h3>' + (isNew ? '직원 등록' : '인사정보 수정 · ' + esc(st.이름)) + '</h3>' +
    '<div class="muted small" style="margin-bottom:6px">개인인사포탈 인사정보 — 저장하면 직원 시트와 권한에 바로 반영됩니다.</div>' +
    '<div class="side-label">기본</div>' +
    '<div class="grid g2">' +
    '<label class="f"><span class="l">이름 *</span><input id="stName" type="text" value="' + esc(st.이름 || '') + '"></label>' +
    '<label class="f"><span class="l">호칭</span><input id="stNick" type="text" value="' + esc(st.호칭 || '') + '"></label>' +
    '<label class="f"><span class="l">직위</span><input id="stPos" type="text" value="' + esc(st.직위 || '') + '"></label>' +
    '<label class="f"><span class="l">직급군 (역할·직위로 자동)</span><input id="stRank" type="text" value="' + esc(st.직급군 || '') + '" readonly style="background:#F6F6F6"></label>' +
    '<label class="f"><span class="l">역할(권한)</span><select id="stRole">' + optHtml(roleOpts, st.역할 || '크루') + '</select></label>' +
    '<label class="f"><span class="l">운용등급</span><select id="stGrade">' + optHtml(['G0', 'G1', 'G2', 'G3'], st.등급 || 'G0') + '</select></label>' +
    '<label class="f"><span class="l">파트(부서)</span><input id="stPart" type="text" value="' + esc(st.파트 || '') + '"></label>' +
    '<label class="f"><span class="l">팀(조)</span><input id="stTeam" type="text" value="' + esc(st.팀 || '') + '"></label>' +
    '<label class="f"><span class="l">재직상태</span><select id="stState">' + optHtml(statOpts, st.상태 || '재직') + '</select></label>' +
    '<label class="f"><span class="l">퇴사예정일</span><input id="stLeave" type="date" value="' + esc(st.퇴사예정일 || '') + '"></label>' +
    '<label class="f"><span class="l">연락처</span><input id="stPhone" type="text" value="' + esc(st.연락처 || '') + '"></label>' +
    '<label class="f"><span class="l">고용형태</span><input id="stEmp" type="text" value="' + esc(st.고용형태 || '') + '" placeholder="정규직"></label>' +
    '</div>' +
    '<div class="side-label">근무</div>' +
    '<div class="grid g2">' +
    '<label class="f"><span class="l">담당업무</span><input id="stTask" type="text" value="' + esc(st.담당업무 || '') + '" placeholder="예: 환경안전 · 차량운행 · ICU 관리"></label>' +
    '<label class="f"><span class="l">기본근무</span><input id="stBase" type="text" value="' + esc(st.기본근무 || '') + '" placeholder="케어 / 케어팀장 / 메디컬 / 사무"></label>' +
    '<label class="f"><span class="l">연차 적용</span><select id="stLeave"><option value="Y"' + (String(st.연차적용 || 'Y').toUpperCase() === 'Y' ? ' selected' : '') + '>Y — 연차 있음</option><option value="N"' + (String(st.연차적용 || 'Y').toUpperCase() === 'N' ? ' selected' : '') + '>N — 연차 없음(메디컬 5인 이하)</option></select></label>' +
    '<label class="f"><span class="l">근무요일 (예: 월수금)</span><input id="stDays" type="text" value="' + esc(st.근무요일 || '') + '" placeholder="월수금"></label>' +
    '<label class="f"><span class="l">출근기준 (비우면 자동)</span><input id="stBaseTime" type="time" value="' + esc(st.출근기준 || '') + '"></label>' +
    '<label class="f"><span class="l">승인슬롯 (쉼표)</span><input id="stSlots" type="text" value="' + esc(st.승인슬롯 || '') + '" placeholder="케O,케M,책O,지원"></label>' +
    '</div>' +
    '<div class="side-label">계약 · 급여</div>' +
    '<div class="grid g2">' +
    '<label class="f"><span class="l">입사일</span><input id="stHire" type="date" value="' + esc(st.입사일 || '') + '"></label>' +
    '<label class="f"><span class="l">최초근무시작일</span><input id="stFirst" type="date" value="' + esc(st.최초근무시작일 || '') + '"></label>' +
    '<label class="f"><span class="l">계약형태</span><select id="stContract">' + optHtml(['정규직', '계약직', '단시간', '프리랜서'], st.계약형태 || '정규직') + '</select></label>' +
    '<label class="f"><span class="l">주 소정근로시간</span><input id="stHours" type="number" min="1" max="52" value="' + esc(st.주소정근로시간 || 40) + '"></label>' +
    '<label class="f"><span class="l">급여형태</span><select id="stPayType">' + optHtml(['월급', '시급'], st.급여형태 || '월급') + '</select></label>' +
    '<label class="f"><span class="l">기준급여 (월급/시급)</span><input id="stPay" type="number" min="0" value="' + esc(st.기준급여 || '') + '" placeholder="2400000"></label>' +
    '<label class="f"><span class="l">중간 퇴직금 정산</span><select id="stSettled">' + optHtml(['N', 'Y'], st.중간퇴직금정산여부 || 'N') + '</select></label>' +
    '<label class="f"><span class="l">세부권한</span><select id="stAuth">' + optHtml(['일반', '관리제외'], st.세부권한 || '일반') + '</select></label>' +
    '</div>' +
    '<div class="side-label">계정</div>' +
    '<div class="grid g2">' +
    '<label class="f"><span class="l">PIN (앱 로그인 4자리)</span><input id="stPin" type="text" inputmode="numeric" maxlength="4" value="' + esc(isNew ? '0000' : (st.PIN || '')) + '"></label>' +
    '<label class="f"><span class="l">메모 (조직도·인사카드)</span><input id="stMemo" type="text" value="' + esc(st.메모 || '') + '" placeholder="담당업무 · 비고"></label>' +
    '</div>' +
    (isNew ? '' : '<label class="f" style="margin-top:4px"><input type="checkbox" id="stReset"> <span class="small">PIN 초기화(0000)</span></label>') +
    '<button class="btn primary block" id="stGo" style="margin-top:10px">' + (isNew ? '등록' : '저장') + '</button>');
  m.querySelector('#stGo').onclick = function () {
    var p = {
      staff_id: isNew ? '' : st.staff_id,
      '이름': m.querySelector('#stName').value.trim(),
      '호칭': m.querySelector('#stNick').value.trim(), '직위': m.querySelector('#stPos').value.trim(),
      '역할': m.querySelector('#stRole').value, '파트': m.querySelector('#stPart').value.trim(),
      '팀': m.querySelector('#stTeam').value.trim(), '운용등급': m.querySelector('#stGrade').value,
      '승인슬롯': m.querySelector('#stSlots').value.trim(), '입사일': m.querySelector('#stHire').value,
      '연락처': m.querySelector('#stPhone').value.trim(), '상태': m.querySelector('#stState').value,
      'PIN': m.querySelector('#stPin').value.trim(),
      '기본근무': m.querySelector('#stBase').value.trim(), '근무요일': m.querySelector('#stDays').value.trim(),
      '연차적용': (m.querySelector('#stLeave') || {}).value || 'Y',
      '담당업무': (m.querySelector('#stTask') || {}).value.trim(),
      '출근기준': m.querySelector('#stBaseTime').value, '퇴사예정일': m.querySelector('#stLeave').value,
      '고용형태': m.querySelector('#stEmp').value.trim(),
      '계약형태': m.querySelector('#stContract').value, '주소정근로시간': m.querySelector('#stHours').value,
      '급여형태': m.querySelector('#stPayType').value, '기준급여': m.querySelector('#stPay').value,
      '최초근무시작일': m.querySelector('#stFirst').value, '중간퇴직금정산여부': m.querySelector('#stSettled').value,
      '세부권한': (m.querySelector('#stAuth').value === '일반' ? '' : m.querySelector('#stAuth').value),
      '메모': m.querySelector('#stMemo').value.trim()
    };
    if (!p['이름']) { toast('이름을 입력해 주세요.'); return; }
    if (!isNew && m.querySelector('#stReset').checked) p.pin_reset = '1';
    var go = m.querySelector('#stGo');
    go.disabled = true; go.textContent = '저장 중…';
    api('staff_save', p).then(function (r) {
      if (!r) return;
      toast(isNew ? '직원 등록 · ' + r.staff_id : '인사정보 저장 완료' + (r.changed ? ' (' + r.changed + '개 항목)' : ''));
      closeModal();
      if (typeof onSaved === 'function') onSaved();
      else if (window._orgList) loadOrg();
    }).catch(function (e) {
      go.disabled = false; go.textContent = '저장';
      toast(e.message || '저장 실패');
    });
  };
}

/* 6-6. 온보딩 · OJT */
function viewOnboarding() {
  var v = $('#view');
  var mineOn = ojtIsMine();
  v.innerHTML = pageHead(mineOn ? '내 OJT' : '신입 OJT 현황',
    mineOn ? '1~4주차 + 수습 1개월 종합 · 팀장 확인 → 경영지원 제출'
           : '입사 3개월 이내 신입 크루만 작성 · 팀장 확인 → 경영지원 제출', '') +
    '<div id="ojtBody" class="empty">불러오는 중…</div>';
  api('onboarding', {}).then(function (d) {
    if (!d) return;
    window._ojt = d;
    var first = (d.mine[0] && d.mine[0].주차) || '1주차';
    renderOjt(d, first);
  }).catch(function () {});
}
function ojtStatusChip(st) {
  var c = st === '최종완료' ? 'ok' : st === '보완요청' ? 'bad' : st === '작성중' ? '' : 'warn';
  return '<span class="chip ' + c + '">' + esc(st || '작성중') + '</span>';
}
function renderOjt(d, week) {
  window._ojtWeek = week;
  var mineOn = ojtIsMine();
  var mine = d.mine.filter(function (x) { return x.주차 === week; })[0] || null;
  var items = d.checklist[week] || [];
  var checked = (mine && mine.체크) || {};
  var h = '';
  /* 내 OJT — 입사 3개월 이내 신입 본인만. 기존 직원·센터장 화면에는 그리지 않는다(지시 #20878). */
  if (mineOn) {
  h = '<div class="card"><div class="card-t"><span class="dot"></span>내 OJT 보고서 <span class="muted small">' + esc(d.me.이름) + ' · ' + esc(d.me.팀 || d.me.파트 || '') + ' · ' + esc(d.me.등급 || '') + '</span></div>';
  h += '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' + d.weeks.map(function (w) {
    var has = d.mine.filter(function (x) { return x.주차 === w; }).length;
    return '<button class="btn sm' + (w === week ? ' primary' : '') + '" data-ojtw="' + esc(w) + '">' + esc(w) + (has ? ' ●' : '') + '</button>';
  }).join('') + '</div>';
  if (mine) h += '<div class="row" style="gap:6px;margin-bottom:8px">' + ojtStatusChip(mine.상태) +
    (mine.팀장코멘트 ? '<span class="muted small">팀장 코멘트: ' + esc(mine.팀장코멘트) + '</span>' : '') + '</div>';
  if (items.length) h += '<div class="small muted" style="margin-bottom:4px">교육항목 체크</div>';
  items.forEach(function (it) {
    h += '<label class="list-item" style="cursor:pointer"><input type="checkbox" data-ojt-item="' + esc(it) + '"' + (checked[it] ? ' checked' : '') + ' style="width:auto"> <span>' + esc(it) + '</span></label>';
  });
  h += '<label class="f" style="margin-top:10px"><span class="l">보고 내용 (배운 점·과제·건의)</span><textarea id="ojtBodyIn" rows="4">' + esc(mine ? mine.보고내용 : '') + '</textarea></label>' +
    '<div class="row"><button class="btn" id="ojtSave">임시저장</button><button class="btn primary" id="ojtSubmit">제출 (팀장 확인 요청)</button></div></div>';
  }

  if (d.canLead) {
    var pend = d.team.filter(function (x) { return x.상태 === '팀장대기' || x.상태 === '작성중'; });
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>팀 확인 대기 ' + pend.length + '건</div>';
    if (!pend.length) h += '<div class="empty">확인할 OJT가 없습니다.</div>';
    pend.forEach(function (x) {
      h += '<div class="list-item" style="display:block">' +
        '<div class="row"><b>' + esc(x.이름) + '</b> <span class="muted">' + esc(x.주차) + ' · ' + esc(x.작성시각) + '</span>' + ojtStatusChip(x.상태) + '</div>' +
        '<div class="muted small" style="margin:4px 0">' + esc(x.보고내용 || '(내용 없음)') + '</div>' +
        '<div class="row" style="gap:6px"><input type="text" class="ojt-cmt" data-ojt="' + esc(x.ojt_id) + '" placeholder="팀장 코멘트" style="flex:1">' +
        '<button class="btn sm primary" data-ojt-ok="' + esc(x.ojt_id) + '">확인 완료</button>' +
        '<button class="btn sm" data-ojt-rw="' + esc(x.ojt_id) + '">보완 요청</button></div></div>';
    });
    h += '</div>';
  }
  if (d.canAdmin) {
    var sub = d.all.filter(function (x) { return x.상태 === '팀장확인·경영지원제출'; });
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>경영지원 제출함 · 최종 확인 대기 ' + sub.length + '건</div>';
    if (!sub.length) h += '<div class="empty">최종 확인할 보고서가 없습니다.</div>';
    sub.forEach(function (x) {
      h += '<div class="list-item" style="display:block">' +
        '<div class="row"><b>' + esc(x.이름) + '</b> <span class="muted">' + esc(x.팀) + ' · ' + esc(x.주차) + ' · 팀장 ' + esc(x.팀장_id) + '</span>' + ojtStatusChip(x.상태) + '</div>' +
        '<div class="muted small" style="margin:4px 0">팀장 코멘트: ' + esc(x.팀장코멘트 || '-') + '</div>' +
        '<div class="muted small">' + esc(x.보고내용 || '') + '</div>' +
        '<div class="row" style="gap:6px;margin-top:6px"><select class="ojt-grade" data-ojt="' + esc(x.ojt_id) + '">' + optHtml(['G1', 'G2', 'G0'], x.등급 || 'G1') + '</select>' +
        '<button class="btn sm primary" data-ojt-app="' + esc(x.ojt_id) + '">최종 완료 · 등급 반영</button></div></div>';
    });
    h += '</div>';
  }
  $('#ojtBody').outerHTML = '<div id="ojtBody">' + (h || '<div class="card"><div class="empty">표시할 OJT 내용이 없습니다. ' +
    'OJT 는 입사 3개월 이내 신입 크루만 작성합니다.</div></div>') + '</div>';
  bindOjt(d, week);
}
function ojtCollectItems() {
  var o = {};
  $$('[data-ojt-item]').forEach(function (c) { o[c.getAttribute('data-ojt-item')] = c.checked; });
  return o;
}
function bindOjt(d, week) {
  $$('[data-ojtw]').forEach(function (b) { b.onclick = function () { renderOjt(d, b.getAttribute('data-ojtw')); }; });
  var save = function (submit) {
    api('onboarding_save', { week: week, items: ojtCollectItems(), body: $('#ojtBodyIn').value, submit: submit })
      .then(function (r) { if (r) { toast(submit ? '제출 완료 · 팀장 확인 대기' : '저장 완료'); viewOnboarding(); } })
      .catch(function (e) { toast(e.message || '저장 실패'); });
  };
  var sv = $('#ojtSave'), sb = $('#ojtSubmit');
  if (sv) sv.onclick = function () { save(false); };
  if (sb) sb.onclick = function () { save(true); };
  $$('[data-ojt-ok], [data-ojt-rw]').forEach(function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-ojt-ok') || b.getAttribute('data-ojt-rw');
      var cmt = ($$('.ojt-cmt').filter(function (i) { return i.getAttribute('data-ojt') === id; })[0] || {}).value || '';
      var dec = b.hasAttribute('data-ojt-ok') ? 'confirm' : 'rework';
      if (!cmt.trim()) { toast('팀장 코멘트를 입력해 주세요.'); return; }
      api('onboarding_review', { ojt_id: id, decision: dec, comment: cmt }).then(function (r) {
        if (r) { toast(r.상태); viewOnboarding(); }
      }).catch(function (e) { toast(e.message || '실패'); });
    };
  });
  $$('[data-ojt-app]').forEach(function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-ojt-app');
      var sel = $$('.ojt-grade').filter(function (x) { return x.getAttribute('data-ojt') === id; })[0];
      api('onboarding_approve', { ojt_id: id, grade: sel ? sel.value : 'G1', sync_grade: true }).then(function (r) {
        if (r) { toast('최종완료 · ' + r.승인등급 + (r.등급반영 ? ' (직원 등급 반영)' : '')); viewOnboarding(); }
      }).catch(function (e) { toast(e.message || '실패'); });
    };
  });
}

/* v1.7.7 — 인사평가 피평가자에서 경영·본사 6인 제외 (지시 #21559·#21584·#21594)
 * 서버(isExecOut_)가 이미 빼지만, 캐시된 응답이나 구버전 화면에서도 새지 않도록 한 번 더 거른다. */
var EVAL_OUT_IDS = ['S001', 'S002', 'S012', 'S016', 'S017', 'S018'];
var EVAL_OUT_NAMES = ['지은석', '천성욱', '장진희', '김영상', '박종관', '편나영'];
function evalOut_(x) {
  if (!x) return false;
  if (EVAL_OUT_IDS.indexOf(x.staff_id) >= 0) return true;
  return EVAL_OUT_NAMES.indexOf(x.이름) >= 0;
}

/* 6-7. 사안평가 (인사 연계) */
function viewHrcase() {
  var v = $('#view');
  if (!(state.user && (state.user.canAdmin || state.user.canEval))) {
    v.innerHTML = pageHead('사안평가', '인사평가 연계', '') + '<div class="empty">경영지원·센터장만 열람할 수 있습니다.</div>';
    return;
  }
  v.innerHTML = pageHead('사안평가 · 인사평가', '업무보고 섹션4 자동 접수 · 회사평가 50 + 상호평가 50 = 100점', '') + '<div id="hcBody" class="empty">불러오는 중…</div>';
  api('hrcases', {}).then(function (d) {
    if (!d) return;
    var h = '<div class="grid g3" style="margin-bottom:12px">' + stat('사안 전체', d.total) + stat('미확정', d.open, d.open > 0) + stat('확정', d.done) + '</div>';
    h += '<div class="card" style="margin-bottom:12px" id="evBanner"><div class="card-t"><span class="dot"></span>인사평가 회차' +
      '<a class="btn sm ghost" style="margin-left:auto" href="#/eval">평가 화면</a></div><div id="evBannerBody" class="muted small">불러오는 중…</div></div>';
    h += '<div class="card"><div class="card-t"><span class="dot"></span>사안 ' + d.total + '건</div>';
    if (!d.cases.length) h += '<div class="empty">접수된 사안이 없습니다.</div>';
    d.cases.forEach(function (c) {
      h += '<div class="list-item" style="display:block">' +
        '<div class="row"><b>' + esc(c.이름 || c.staff_id) + '</b> <span class="chip bad">' + esc(c.구분) + '</span>' +
        '<span class="chip ' + (c.경중 === '중대' ? 'bad' : c.경중 === '보통' ? 'warn' : '') + '">' + esc(c.경중) + '</span>' +
        '<span class="muted small">' + esc(c.날짜) + ' · ' + esc(c.팀) + '</span><span class="chip ' + (c.상태 === '확정' ? 'ok' : 'warn') + '" style="margin-left:auto">' + esc(c.상태) + '</span></div>' +
        '<div class="small" style="margin:4px 0">' + esc(c.내용) + '</div>' +
        '<div class="muted small">즉시조치: ' + esc(c.즉시조치 || '-') + ' / 재발방지: ' + esc(c.재발방지 || '-') + '</div>' +
        (c.평가 ? '<div class="chip ' + (c.평가 === '감점' ? 'bad' : c.평가 === '가점' ? 'ok' : 'warn') + '" style="margin-top:6px">' + esc(c.평가) + ' · ' + esc(c.평가사유) + '</div>' : '') +
        (c.상태 !== '확정' ? '<div class="row" style="gap:6px;margin-top:6px"><select class="hc-ev" data-c="' + esc(c.case_id) + '">' + optHtml(['가점', '감점', '면담', '보류'], '면담') + '</select>' +
          '<input type="text" class="hc-rs" data-c="' + esc(c.case_id) + '" placeholder="평가 사유" style="flex:1">' +
          '<button class="btn sm primary" data-hc="' + esc(c.case_id) + '">확정</button></div>' : '') +
        '</div>';
    });
    h += '</div>';
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>회사평가 (상급자·경영지원팀 50점 · 5축 각 10점)</div>' +
      '<div class="muted small" style="margin-bottom:6px">업무수행능력 · 에티튜드 · 근태 · 고객 VOC · 그룹웨어 활용 (근태는 자동 집계 참고)</div><div id="ceRows" class="small">불러오는 중…</div></div>';
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>상호평가 (동료·상하향 · 50점 환산)</div>' +
      '<div class="grid g2"><label class="f"><span class="l">기간</span><input id="pePeriod" type="text" value="' + esc((new Date()).getFullYear() + '-' + ('0' + ((new Date()).getMonth() + 1)).slice(-2)) + '"></label>' +
      '<label class="f"><span class="l">관계</span><select id="peRel">' + optHtml(['동료', '상향', '하향'], '동료') + '</select></label></div>' +
      '<div id="pePeerList" class="small" style="max-height:150px;overflow:auto"></div>' +
      '<div id="peItems" style="margin-top:8px"></div>' +
      '<label class="f"><span class="l">코멘트</span><input id="peCm" type="text" placeholder="협업 시 인상·개선점"></label>' +
      '<button class="btn primary block" id="peGo" style="margin-top:8px">상호평가 제출</button>' +
      '<div class="muted small" style="margin-top:6px">평가자 실명은 일반 직원에게 비공개입니다. 팀장급은 20항목, 그 외는 10항목이며 유효 항목 평균 × 10으로 50점 환산합니다.</div></div>';
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>고객 VOC (칭찬·개선·민원)</div><div id="vocList" class="small">불러오는 중…</div>' +
      '<div class="grid g2" style="margin-top:8px"><label class="f"><span class="l">유형</span><select id="vocKind">' + optHtml(['칭찬', '개선', '민원'], '개선') + '</select></label>' +
      '<label class="f"><span class="l">담당 직원</span><select id="vocStaff">' + optHtml([''].concat(((state.me && state.me.staff) || []).map(function () { return ''; })), '') + '</select></label></div>' +
      '<label class="f"><span class="l">내용</span><input id="vocBody" type="text" placeholder="보호자 반응·요청"></label>' +
      '<label class="f"><span class="l">조치</span><input id="vocAction" type="text" placeholder="조치·전달 내용"></label>' +
      '<button class="btn block" id="vocGo" style="margin-top:6px">VOC 기록</button></div>';
    $('#hcBody').outerHTML = '<div id="hcBody">' + h + '</div>';
    api('eval_period', {}).then(function (ep) {
      var box = $('#evBannerBody');
      if (!box || !ep) return;
      var p = ep.기간;
      box.innerHTML = '<div class="row"><span class="chip ' + (p.열림 ? 'ok' : 'bad') + '">' + esc(p.상태) + '</span>' +
        '<span class="chip pink">' + esc(p.기간명) + '</span><span class="muted small">' + esc(p.시작일 || '-') + ' ~ ' + esc(p.종료일 || '-') + '</span></div>' +
        '<div style="margin-top:6px">' + (p.열림
          ? '지금은 평가 기간입니다 — 상호평가·회사평가 제출/수정이 열려 있습니다.'
          : '<b>' + esc(p.마감사유 || '평가 기간이 마감되었습니다.') + '</b> 회사평가·상호평가 신규 제출은 잠기고 결과 열람·서술평가만 가능합니다.' +
            ' <a href="#/eval">평가 슬롯 열기 →</a>') + '</div>';
    }).catch(function () {});

    $$('[data-hc]').forEach(function (b) {
      b.onclick = function () {
        var cid = b.getAttribute('data-hc');
        var ev = $$('.hc-ev').filter(function (x) { return x.getAttribute('data-c') === cid; })[0];
        var rs = $$('.hc-rs').filter(function (x) { return x.getAttribute('data-c') === cid; })[0];
        if (!rs.value.trim()) { toast('평가 사유를 입력해 주세요.'); return; }
        api('hrcase_eval', { case_id: cid, eval: ev.value, reason: rs.value }).then(function (r) {
          if (r) { toast('인사평가 반영 · ' + r.평가); viewHrcase(); }
        }).catch(function (e) { toast(e.message || '실패'); });
      };
    });

    // 회사평가 5축
    api('company_evals', {}).then(function (cd) {
      if (!cd) return;
      var hh = '<div class="muted small" style="margin-bottom:6px">기간 ' + esc(cd.기간) + '</div>';
      (cd.rows || []).filter(function (r2) { return !evalOut_(r2); }).forEach(function (r2) {
        var at = r2.근태 || {};
        hh += '<div class="list-item" style="display:block"><div class="row"><b>' + esc(r2.이름) + '</b> <span class="muted small">' + esc(r2.직급군) + ' · ' + esc(r2.팀 || r2.파트) + ' · ' + esc(r2.등급) + '</span>' +
          '<span class="chip" style="margin-left:auto">상호 ' + r2.상호50 + ' + 회사 ' + r2.회사50 + ' = ' + r2.총점 + '</span></div>' +
          '<div class="muted small">근태: 출근 ' + (at.출근일 || 0) + ' · 휴무 ' + (at.휴무일 || 0) + ' · 연차 ' + (at.연차사용 || 0) + ' · 지각 ' + (at.지각 || 0) + ' · 결근 ' + (at.결근 || 0) + '</div>' +
          '<div class="row" style="gap:4px;margin-top:4px;flex-wrap:wrap">' +
          ['업무수행능력', '에티튜드', '근태', 'VOC', '그룹웨어'].map(function (ax) {
            return '<label class="f" style="width:70px"><span class="l" style="font-size:10px">' + ax + '</span><input type="number" min="0" max="10" class="ce-ax" data-s="' + esc(r2.staff_id) + '" data-ax="' + ax + '" value="0" style="width:100%"></label>';
          }).join('') +
          '<input type="text" class="ce-reason" data-s="' + esc(r2.staff_id) + '" placeholder="사유" style="flex:1;min-width:120px">' +
          '<button class="btn sm primary" data-ce="' + esc(r2.staff_id) + '">확정</button></div></div>';
      });
      $('#ceRows').innerHTML = hh;
      $$('[data-ce]').forEach(function (b) {
        b.onclick = function () {
          var sid = b.getAttribute('data-ce');
          var payload = { staff_id: sid, period: cd.기간 };
          var total = 0, ok = true;
          ['업무수행능력', '에티튜드', '근태', 'VOC', '그룹웨어'].forEach(function (ax) {
            var el = $$('.ce-ax').filter(function (x) { return x.getAttribute('data-s') === sid && x.getAttribute('data-ax') === ax; })[0];
            var v2 = +el.value || 0;
            total += v2;
            payload[{ '업무수행능력': 'work', '에티튜드': 'attitude', '근태': 'attendance', 'VOC': 'voc', '그룹웨어': 'system' }[ax]] = v2;
          });
          if (total > 50) { toast('5축 합계가 50점을 넘습니다.'); return; }
          payload.reason = ($$('.ce-reason').filter(function (x) { return x.getAttribute('data-s') === sid; })[0] || {}).value || '';
          api('company_save', payload).then(function (r) { if (r) { toast('회사평가 확정 · ' + r.점수 + '/50'); viewHrcase(); } })
            .catch(function (e) { toast(e.message || '실패'); });
        };
      });
    }).catch(function () {});

    // 상호평가 (직급별 항목)
    api('peer_eval', {}).then(function (pd) {
      if (!pd) return;
      var targets = (pd.staff || []).filter(function (x) { return x.staff_id !== (state.user && state.user.staff_id) && !evalOut_(x); });
      $('#pePeerList').innerHTML = targets.map(function (x) {
        return '<label class="list-item" style="cursor:pointer"><input type="radio" name="peTarget" value="' + esc(x.staff_id) + '" style="width:auto"> ' +
          '<span>' + esc(x.이름) + ' <span class="muted small">' + esc(x.직급군) + ' · ' + esc(x.팀 || x.파트) + '</span></span></label>';
      }).join('');
      function paintItems() {
        var t = $$('input[name=peTarget]').filter(function (x) { return x.checked; })[0];
        if (!t) { $('#peItems').innerHTML = '<div class="muted small">대상을 선택하면 항목이 나타납니다.</div>'; return; }
        var tg = targets.filter(function (x) { return x.staff_id === t.value; })[0];
        $('#peItems').innerHTML = '<div class="small muted" style="margin-bottom:4px">' + tg.항목.length + '항목 (미해당은 비워 두세요)</div>' +
          tg.항목.map(function (it) {
            return '<div class="row" style="gap:6px;margin-bottom:4px"><span style="flex:1">' + esc(it) + '</span>' +
              '<select class="pe-sc" data-it="' + esc(it) + '" style="width:96px"><option value="">해당없음</option>' +
              [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '">' + n + '점</option>'; }).join('') + '</select></div>';
          }).join('');
      }
      $$('input[name=peTarget]').forEach(function (r) { r.onchange = paintItems; });
      $('#peGo').onclick = function () {
        var t = $$('input[name=peTarget]').filter(function (x) { return x.checked; })[0];
        if (!t) { toast('평가 대상을 선택해 주세요.'); return; }
        var scores = {};
        $$('.pe-sc').forEach(function (sel) { if (sel.value) scores[sel.getAttribute('data-it')] = +sel.value; });
        if (!Object.keys(scores).length) { toast('항목 점수를 입력해 주세요.'); return; }
        api('peer_save', { period: $('#pePeriod').value, target_id: t.value, relation: $('#peRel').value, scores: scores, comment: $('#peCm').value })
          .then(function (r) { if (r) toast('상호평가 제출 · ' + r.환산50 + '/50'); })
          .catch(function (e) { toast(e.message || '실패'); });
      };
    }).catch(function () {});

    // VOC
    api('voc', {}).then(function (vd) {
      if (!vd) return;
      var targets = [];
      /* v1.7.7 — peer_eval.staff 는 이제 '평가 대상'이라 임원·경영진이 빠진다.
       * VOC 담당은 실제로 칭찬·민원을 받은 사람이므로 전체 재직 직원(staffs)에서 고른다. */
      api('staffs', {}).then(function (pd) {
        targets = (pd && pd.staff) || [];
        $('#vocStaff').innerHTML = '<option value="">담당 선택</option>' + targets.map(function (x) {
          return '<option value="' + esc(x.staff_id) + '">' + esc(x.이름) + ' (' + esc(x.팀 || x.파트) + ')</option>';
        }).join('');
      }).catch(function () {});
      $('#vocList').innerHTML = vd.list.length ? vd.list.slice(0, 8).map(function (x) {
        return '<div class="list-item"><span class="chip ' + (x.유형 === '칭찬' ? 'ok' : x.유형 === '민원' ? 'bad' : 'warn') + '">' + esc(x.유형) + '</span>' +
          '<div style="flex:1">' + esc(x.내용) + '<div class="muted small">' + esc(x.보호자 || '-') + ' · ' + esc(x.담당 || '-') + ' · ' + esc(x.날짜) + '</div></div></div>';
      }).join('') : '<div class="empty">VOC 없음</div>';
      $('#vocGo').onclick = function () {
        api('voc_save', { kind: $('#vocKind').value, staff_id: $('#vocStaff').value, body: $('#vocBody').value, action: $('#vocAction').value })
          .then(function (r) { if (r) { toast('VOC 기록'); viewHrcase(); } }).catch(function (e) { toast(e.message || '실패'); });
      };
    }).catch(function () {});
  }).catch(function () {});
}

/* 6-10. 개인 인사카드 */
function viewStaffCard(sid) {
  var v = $('#view');
  v.innerHTML = pageHead('인사카드', '기본정보 · 단계 · 이력', '<a class="btn sm" href="#/org">조직도</a>') + '<div id="scBody" class="empty">불러오는 중…</div>';
  api('staff_card', { staff_id: sid }).then(function (d) {
    if (!d) return;
    var s = d.staff;
    var h = pageHead(s.이름 + ' 인사카드', (s.팀 || '-') + ' · ' + s.직급군 + ' · ' + (s.등급 || '-'),
      '<a class="btn sm" href="#/org">조직도</a>' + (d.canEdit ? '<button class="btn sm primary" id="scEdit">정보 수정</button>' : ''));
    h += '<div class="card idcard">' +
      '<div class="idcard-av">' + staffAvatar(s, 84, 12) + '</div>' +
      '<div class="idcard-tx"><div class="idcard-nm">' + esc(s.이름) +
      ' <span class="who-tag">' + esc(s.직급군 || '-') + '</span></div>' +
      '<div class="small">' + esc(s.호칭 || s.직위 || '-') + ' · ' + esc(s.파트 || '-') + '</div>' +
      '<div class="muted small">' + esc((s.팀 || '-') + ' · ' + (s.역할 || '-') + ' · ' + (s.등급 || '-')) + '</div>' +
      (s.입사일 ? '<div class="muted small">입사일 ' + esc(s.입사일) + '</div>' : '') + '</div>' +
      '<a class="idcard-prev" href="' + staffPhotoURL(sid, 'card') + '" target="_blank" rel="noopener" title="내 ID 카드 크게 보기">' +
      '<img src="' + staffPhotoURL(sid, 'card') + '" alt="ID 카드" loading="lazy" onerror="this.parentNode.style.display=\'none\'">' +
      '<span>ID 카드</span></a></div>';
    /* v1.7.6 — 인사정보는 기본정보(프로필·ID카드) 바로 아래 풀폭 1순위(2026-12-10 지시 #20902·#20913). */
    h += '<div class="card sc-info" style="margin-top:12px"><div class="card-t"><span class="dot"></span>인사정보' +
      (d.canEdit ? '<button class="btn sm primary" id="scEditTop" style="margin-left:auto">인사정보 수정</button>' : '') +
      '</div><div class="kv sc-kv">' +
      kv('이름', esc(s.이름)) + kv('호칭', esc(s.호칭)) + kv('직위', esc(s.직위)) +
      kv('역할(권한)', esc(s.역할)) + kv('직급군', esc(s.직급군)) + kv('운용등급', esc(s.등급)) +
      kv('파트(부서)', esc(s.파트)) + kv('팀(조)', esc(s.팀)) +
      kv('담당업무', esc(s.담당업무 || '-')) + kv('기본근무', esc(s.기본근무)) + kv('근무요일', esc(s.근무요일)) +
      kv('출근기준', esc(s.출근기준 || '자동')) + kv('승인슬롯', esc(s.승인슬롯)) +
      kv('재직상태', esc(s.상태)) + kv('퇴사예정일', esc(s.퇴사예정일)) +
      kv('입사일', esc(s.입사일)) + kv('최초근무시작일', esc(s.최초근무시작일)) +
      kv('고용형태', esc(s.고용형태)) + kv('연락처', esc(s.연락처)) +
      kv('PIN', esc(s.PIN)) + kv('세부권한', esc(s.세부권한 || '일반')) +
      kv('메모', esc(s.메모 || '-')) + '</div></div>';
    /* 인사평가 · 집계 — 집계 + 인사평가 총점 + 상호평가를 한 섹션으로 묶고 중복 수치를 뺄다(지시 #20924·#20930). */
    var t50 = d.총점 || { 상호50: 0, 회사50: 0, 총점: 0 };
    var pe = d.상호평가 || {}, itemAvg = pe.항목평균 || {};
    var vocN = (d.VOC && d.VOC.건수) || 0, vocGood = (d.VOC && d.VOC.칭찬) || 0;
    var scoreH = '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>인사평가 · 집계' +
      '<span class="chip ' + (d.평정점수 < 0 ? 'bad' : (d.평정점수 > 0 ? 'ok' : '')) + '" style="margin-left:auto">평정 ' + (d.평정점수 > 0 ? '+' : '') + d.평정점수 + '</span></div>' +
      '<div class="grid g3 sc-kpi">' +
      stat('연차 사용', d.leave.사용일수 + '일') + stat('연차 잔여', (d.leave.잔여 && d.leave.잔여.잔여 !== undefined ? d.leave.잔여.잔여 : '-') + '일') +
      stat('대체근무', d.대체횟수 + '회') + stat('사안', d.사안.length + '건', d.사안.length > 0) +
      stat('VOC', vocN + '건') + stat('평가 응답', (pe.건수 || 0) + '건') + '</div>' +
      '<div class="dotline"></div>' +
      '<div class="grid g3 sc-kpi sc-kpi3">' +
      stat('상호평가 (50)', t50.상호50) + stat('회사평가 (50)', t50.회사50) + stat('총점 (100)', t50.총점) + '</div>' +
      '<div class="muted small" style="margin-top:8px">' +
      (d.회사평가 && d.회사평가.기간 ? '회사평가 ' + esc(d.회사평가.기간) + ' · ' + esc(d.회사평가.사유 || '') : '회사평가 미확정 — 경영지원·센터장이 사안평가 화면에서 확정합니다.') +
      '<br>평정점수 = 사안 가점(+1)·감점(-1) 합계 · 대체근무는 대체로그 · VOC 칭찬 ' + vocGood + '건</div>' +
      (Object.keys(itemAvg).length ? '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">' + Object.keys(itemAvg).map(function (k) {
        return '<span class="chip">' + esc(k) + ' ' + itemAvg[k] + '</span>';
      }).join('') + '</div>' : '') +
      ((pe.코멘트 || []).length ? (pe.코멘트 || []).map(function (c) {
        return '<div class="list-item"><span class="chip">' + esc(c.관계) + '</span><div style="flex:1">' + esc(c.코멘트) + '</div><span class="muted small">' + esc(c.기간) + '</span></div>';
      }).join('') : '<div class="muted small" style="margin-top:8px">상호평가 없음</div>') + '</div>';
    var ta = d.오늘근태 || {};
    var taShift = ta.예정 || {};
    var taAtt = (ta.출근시각 || '-') + (ta.출근상태 ? ' · ' + ta.출근상태 : '') +
      (ta.출근거리m !== null && ta.출근거리m !== undefined ? ' · ' + ta.출근거리m + 'm' : '');
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>근태' +
      ' <span class="muted small">' + esc(ta.날짜 || '') + ' · ' + esc(ta.상태 || '-') + '</span>' +
      '<a class="btn sm ghost" style="margin-left:auto" href="#/attendance">근태 화면</a></div>' +
      '<div class="grid g3 sc-kpi sc-kpi3">' + stat('오늘 출근', ta.출근시각 || '미출근') +
      stat('오늘 퇴근', ta.퇴근시각 || (ta.상태 === '근무중' ? '근무중' : '-')) +
      stat('출근 상태', ta.출근상태 || ta.상태 || '-') + '</div>' +
      '<div class="kv" style="margin-top:10px">' +
      kv('근무 예정', esc((taShift.코드 ? taShift.코드 + ' ' : '') + (taShift.시작 ? taShift.시작 + '~' + taShift.종료 : '-'))) +
      kv('출근', esc(taAtt)) +
      kv('퇴근', esc((ta.퇴근시각 || '-') + (ta.퇴근상태 ? ' · ' + ta.퇴근상태 : ''))) +
      kv('사유', esc(ta.사유 || '-')) + '</div>' +
      '<div class="dotline"></div><div id="scAtt"><div class="muted small">이번 달 근태 불러오는 중…</div></div>' +
      (ta.출퇴근제외 ? '<div class="muted small" style="margin-top:6px">임원·경영진 — 출퇴근 체크 제외 대상입니다(기록·미출근 집계 없음).</div>'
        : '<div class="muted small" style="margin-top:6px">출퇴근은 상단 위젯의 GPS 자동 체크(센터 50m)로 기록됩니다.</div>') + '</div>';
    h += scoreH;
    /* 학력 · 경력 · 자격증 · 상벌 · 면담 — 인사이력 한 탭에서 구분해 그린다(v1.7.6) */
    h += '<div id="scHr"><div class="muted small">인사이력 불러오는 중…</div></div>';
    var ct = d.계약 || {}, sv = d.퇴직금 || {};
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>계약 · 법정 퇴직금' +
      (sv.통산적용 ? '<span class="chip warn" style="margin-left:6px">계속근로 통산</span>' : '') +
      '<span class="chip ' + (sv.퇴직금대상 ? 'ok' : '') + '" style="margin-left:auto">' + (sv.퇴직금대상 ? '퇴직금 대상' : '법정 퇴직금 미대상') + '</span></div>' +
      '<div class="kv">' + kv('계약형태', esc(ct.계약형태)) + kv('주 소정근로시간', esc(ct.주소정근로시간) + '시간') +
      kv('급여형태', esc(ct.급여형태)) + kv('기준급여', money(ct.기준급여) + '원') +
      kv('최초근무시작일', esc(d.staff.최초근무시작일 || '-')) + kv('중간 퇴직금 정산', esc(d.staff.중간퇴직금정산여부 === 'Y' ? 'Y (단절)' : 'N')) +
      kv('기산일', esc(sv.기산일 || sv.입사일 || '-')) + kv('재직일수', esc(sv.재직일수) + '일') + '</div>' +
      '<div class="dotline"></div>' +
      '<div class="grid g3">' + stat('예상 퇴직금', money(sv.예상퇴직금) + '원') + stat('연차수당 제안', money(sv.연차수당제안) + '원') +
      stat('일할급여 제안', money(sv.일할급여제안) + '원') + '</div>' +
      (sv.퇴직금대상 ? '<div class="muted small" style="margin-top:6px">' + esc(sv.산식) + '</div>' : '') +
      '<div class="small" style="margin-top:4px;color:' + (sv.퇴직금대상 ? '#0E7C66' : '#8A6100') + '">' + esc(sv.사유) + '</div>' +
      ((sv.주의 || []).length ? (sv.주의 || []).map(function (w) {
        return '<div class="chip warn" style="margin-top:6px;display:block;white-space:normal;text-align:left">⚠ ' + esc(w) + '</div>';
      }).join('') : '') +
      '<div class="muted small" style="margin-top:6px">' + esc(sv.안전문구 || '') + '</div>' +
      (d.canEdit ? '<button class="btn sm ghost" id="scContract" style="margin-top:8px">계약·급여 정보 수정</button>' : '') + '</div>';
    /* OJT 이력 — 기록이 있을 때만 보여 준다(신입 아닌 직원에게 빈 OJT 섹션을 띄우지 않음 — 지시 #20878). */
    if (d.ojt.length) {
      h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>온보딩 OJT 이력</div>';
      h += d.ojt.map(function (x) {
        return '<div class="list-item"><div style="flex:1"><b>' + esc(x.주차) + '</b> <span class="muted small">' + esc(x.작성시각) + '</span>' +
          (x.팀장코멘트 ? '<div class="muted small">팀장: ' + esc(x.팀장코멘트) + '</div>' : '') + '</div>' + ojtStatusChip(x.상태) + '</div>';
      }).join('') + '</div>';
    }
    var mfb = d.미디어피드백 || [];
    /* v1.7.14 — 보안 · 비밀유지 서약 상태(경영진·본인) */
    var nd = d.서약 || {};
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>보안 · 비밀유지 서약' +
      '<span class="chip ' + (nd.서명완료 ? 'ok' : 'warn') + '" style="margin-left:auto">' + (nd.서명완료 ? '서명 완료' : '미서명') + '</span></div>' +
      '<div class="kv">' + kv('서약서 버전', esc(nd.서약버전 || NDA_DOC.version)) +
      kv('서명일시', esc(nd.서약일시 || '-')) + kv('서명방식', esc(nd.서명방식 || '-')) + '</div>' +
      (nd.서명완료 ? '' : '<div class="muted small">본인이 앱에 로그인하면 서약서 화면이 뜨고, 서명 전에는 앱을 쓸 수 없습니다.</div>') +
      '</div>';
    h += '<div class="card" style="margin-top:12px;border-color:#F0D89A"><div class="card-t"><span class="dot" style="background:#C98A00"></span>미디어 코칭 피드백 ' +
      '<span class="muted small">촬영·영상 피드백 ' + (d.미디어피드백수 || 0) + '건 · 내부 전용</span></div>' +
      (mfb.length ? mfb.map(function (x) {
        return '<div class="fb-line"><div class="d">' + esc(String(x.날짜).substring(5)) + '</div><div style="flex:1">' +
          '<div><b>' + esc(x.dog || '개체') + '</b> <span class="muted small">' + esc(x.slotLabel) + '</span> ' +
          '<span class="who">' + esc(x.피드백작성자) + '</span></div>' +
          '<div class="small">' + esc(x.내부피드백) + '</div></div></div>';
      }).join('') : '<div class="empty">아직 피드백이 없습니다. 영상피드 승인함·포토제닉 화면에서 남길 수 있습니다.</div>') + '</div>';
    var notes = d.서술평가 || [];
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>대표이사 · 대표원장 서술평가</div>' +
      (notes.length ? notes.map(function (n) {
        return '<div class="list-item" style="display:block"><div class="row"><span class="chip pink">' + esc(n.역할) + '</span><span class="muted small">' + esc(n.기간) + ' · ' + esc(n.작성시각) + '</span></div><div class="small">' + esc(n.본문) + '</div></div>';
      }).join('') : '<div class="empty">등록된 서술평가가 없습니다.</div>') +
      ((state.user && (state.user.역할 === '대표' || state.user.역할 === '대표원장' || state.user.canAdmin))
        ? '<div class="grid g2" style="margin-top:8px"><label class="f"><span class="l">기간</span><input id="ntPeriod" type="text" value="' + esc((new Date()).getFullYear() + '-' + ('0' + ((new Date()).getMonth() + 1)).slice(-2)) + '"></label>' +
          '<label class="f"><span class="l">유형</span><span class="chip">' + esc(state.user.역할 === '대표' ? '대표이사' : (state.user.역할 === '대표원장' ? '대표원장' : '원장')) + '</span></label></div>' +
          '<label class="f"><span class="l">서술평가</span><textarea id="ntBody" rows="3" placeholder="성과·기여·개선점"></textarea></label>' +
          '<button class="btn primary block" id="ntGo">서술평가 저장</button>'
        : '') + '</div>';
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>사안·인사평가</div>';
    h += (d.사안.length ? d.사안.map(function (c) {
      return '<div class="list-item"><div style="flex:1"><div><span class="chip bad">' + esc(c.구분) + '</span> <span class="muted small">' + esc(c.날짜) + ' · ' + esc(c.경중) + '</span></div>' +
        '<div class="small">' + esc(c.내용) + '</div></div>' + (c.평가 ? '<span class="chip ' + (c.평가 === '감점' ? 'bad' : c.평가 === '가점' ? 'ok' : 'warn') + '">' + esc(c.평가) + '</span>' : '<span class="chip">미확정</span>') + '</div>';
    }).join('') : '<div class="empty">사안 없음</div>') + '</div>';
    $('#scBody').outerHTML = '<div id="scBody">' + h + '</div>';
    /* 인사이력(학력·경력·자격증·상벌·면담) — 한 탭에서 구분해 그린다. */
    api('hr_records', { staff_id: sid }).then(function (hr) {
      var box = $('#scHr');
      if (!box) return;
      if (!hr) { box.innerHTML = ''; return; }
      box.innerHTML = hrAllHtml(hr, sid, d);
      hrBind(sid);
    }).catch(function () { var box = $('#scHr'); if (box) box.innerHTML = ''; });
    /* ---- 근태 상세(v1.7.6) — 이번 달 출근·지각·조퇴·무단결석 + 연차 5종 + 사규 경고(지시 #20933·#20951) ---- */
    var mnow = String(ta.날짜 || todayStr()).substring(0, 7);
    Promise.all([
      api('attendance', { month: mnow, staff_id: sid }).catch(function () { return null; }),
      api('settings_get', {}).catch(function () { return null; })
    ]).then(function (res) {
      var box = $('#scAtt');
      if (!box) return;
      if (!res[0]) { box.innerHTML = '<div class="muted small" style="margin-top:8px">이번 달 근태는 본인·팀장만 볼 수 있습니다.</div>'; return; }
      box.innerHTML = attPanelHtml(d, ta, res[0], res[1], sid);
      var cg = $('#scCarryGo');
      if (cg) cg.onclick = function () {
        var v = ($('#scCarry') || {}).value || '0';
        api('settings_save', { items: [{ '키': '연차이월_' + sid, '값': String(v).trim() }] })
          .then(function () { toast('이월 연차 저장 · ' + v + '일'); viewStaffCard(sid); })
          .catch(function (e) { toast(e.message || '저장 실패'); });
      };
    });
    var ntGo = $('#ntGo');
    if (ntGo) ntGo.onclick = function () {
      api('narrative_save', { staff_id: sid, period: $('#ntPeriod').value, body: $('#ntBody').value })
        .then(function (r) { if (r) { toast('서술평가 저장 · ' + r.역할); viewStaffCard(sid); } })
        .catch(function (e) { toast(e.message || '실패'); });
    };
    var after = function () { viewStaffCard(sid); };
    var ctBtn = $('#scContract');
    if (ctBtn) ctBtn.onclick = function () { staffModal(d.staff, after); };
    var ed = $('#scEdit');
    if (ed) ed.onclick = function () { staffModal(d.staff, after); };
    var edTop = $('#scEditTop');
    if (edTop) edTop.onclick = function () { staffModal(d.staff, after); };
  }).catch(function () {});
}

/* ---------------- 개인 인사카드 · 근태 패널 (v1.7.6) --------------
 * 사규: 지각 3회 = 무단결석 1회 환산 · 30분 이상 지각 = 즉시 무단결석 1회
 *       무단결석 3회 이상 → 인사고과 반영 / 5회 이상 → 퇴사 기준(2026-12-10 지시 #20951) */
var ATT_OFF_CODES = ['휴', '연차', '병가', '공가', '동원', '교육'];
function attMin(t) { var p = String(t || '').split(':'); return p.length < 2 ? -1 : (+p[0]) * 60 + (+p[1] || 0); }
/** 이번 달 근태 rows → 지각·조퇴·무단결석(직접+환산) 집계 */
function attDiscipline(a) {
  var rows = (a && a.rows) || [];
  var out = { 지각: 0, 지각3: 0, 지각30: 0, 조퇴: 0, 무단직접: 0, 무단환산: 0, 무단합계: 0, 조퇴확인: false, 출근일: 0 };
  var today = todayStr();
  rows.forEach(function (r) {
    var lm = Number(r.지각분) || 0;
    if (r.출근) out.출근일++;
    if (lm > 0) { out.지각++; if (lm >= 30) out.지각30++; else out.지각3++; }
    if (r.퇴근상태 !== undefined || r.종료 !== undefined) out.조퇴확인 = true;
    if (String(r.퇴근상태 || '').indexOf('조퇴') >= 0) out.조퇴++;
    else if (r.퇴근 && r.종료 && attMin(r.퇴근) >= 0 && attMin(r.종료) >= 0 && attMin(r.퇴근) < attMin(r.종료) - 30) out.조퇴++;
    var code = String(r.코드 || '');
    var sched = (!!r.예정 || !!code) && ATT_OFF_CODES.indexOf(code) < 0;
    if (sched && !r.출근 && String(r.날짜 || '') < today) out.무단직접++;
  });
  out.무단환산 = Math.floor(out.지각3 / 3) + out.지각30;
  out.무단합계 = out.무단직접 + out.무단환산;
  return out;
}
/** 연차 5종 — 발생·이월·가용·사용·잔여 */
/** 연차 적용 대상인가 — ① 직원.연차적용(Y/N) ② 없으면 규칙(김수진 Y · 염지원/한서경/수의 김은빈 N · 그 외 메디컬 N). */
function attLeaveApplies(d) {
  var st = (d && d.staff) || {};
  var v = String(st.연차적용 || '').toUpperCase();
  if (v === 'Y') return true;
  if (v === 'N') return false;
  var id = String(st.staff_id || '');
  if (id === 'S020') return true;                                  // 김수진 — 연차 있음
  if (['S015', 'S021', 'S028'].indexOf(id) >= 0) return false;     // 염지원 · 한서경 · 김은빈(수의)
  if (st.역할 === '대표' || st.역할 === '대표원장') return false;
  return !(String(st.파트 || '') === '메디컬' || String(st.팀 || '') === '메디컬');
}
function attLeave5(d, settings, absentArg) {
  var bal = (d && d.leave && d.leave.잔여) || {};
  var 발생 = (bal.발생 !== undefined) ? bal.발생 : ((bal.부여 !== undefined) ? bal.부여 : 0);
  var 이월 = 0, hasCarry = false;
  if (bal.이월 !== undefined) { 이월 = Number(bal.이월) || 0; hasCarry = true; }
  else if (settings) {
    var k = '연차이월_' + ((d && d.staff && d.staff.staff_id) || '');
    var v = settings[k] !== undefined ? settings[k] : settings['연차이월'];
    if (v !== undefined && v !== '') { 이월 = Number(v) || 0; hasCarry = true; }
  }
  var 실제 = (bal.사용 !== undefined) ? bal.사용 : ((d && d.leave && d.leave.사용일수) || 0);
  실제 = Number(실제) || 0;
  var 가용 = Number(발생 || 0) + 이월;
  /* 사규(2026-12-10 #20975): 무단결석 1회 = 연차 1일 삭감(가용 한도 내), 가용 소진 초과분은 무급휴가. */
  var absent = Math.max(0, Number(absentArg) || 0);
  /* 메디컬센터 5인 이하 → 법정 연차 없음. 단 김수진(S020)은 연차 있음 — 직원.연차적용(Y/N)이 정본(지시 #21007·#21018). */
  if (!attLeaveApplies(d)) {
    return { 발생: '-', 이월: '-', 가용: '-', 사용: (실제 || '-'), 실제사용: 실제, 삭감: 0,
             잔여: '-', 무급: Math.max(0, Math.round(((실제 || 0) + absent) * 10) / 10), hasCarry: false, noLeave: true };
  }
  var 여유 = Math.max(0, 가용 - 실제);
  var 삭감 = Math.min(absent, 여유);
  var 사용 = Math.round((실제 + 삭감) * 10) / 10;
  var 잔여 = Math.round((가용 - 사용) * 10) / 10;
  var 무급 = Math.max(0, Math.round((실제 + absent - 가용) * 10) / 10);
  return { 발생: 발생, 이월: 이월, 가용: 가용, 사용: 사용, 실제사용: 실제, 삭감: 삭감,
           잔여: 잔여, 무급: 무급, hasCarry: hasCarry };
}
function attPanelHtml(d, ta, a, settings, sid) {
  var st = attDiscipline(a), lv = attLeave5(d, settings && settings.settings ? (function () {
    var m = {}; (settings.settings || []).forEach(function (x) { m[x.키] = x.값; }); return m;
  })() : null, st.무단합계);
  var rows = (a && a.rows) || [];
  var recent = rows.filter(function (r) { return r.출근 || r.퇴근; }).slice(-6).reverse();
  var lates = rows.filter(function (r) { return (Number(r.지각분) || 0) > 0; })
    .sort(function (x, y) { return String(y.날짜) < String(x.날짜) ? -1 : 1; });
  /* 연차 없는 직원(연차적용 N)의 연차 블록은 관리자에게만 보여 준다(지시 #21232). */
  var canAdmin = !!(state.user && (state.user.canAdmin || state.user.canExec));
  var showLeave = !lv.noLeave || canAdmin;
  /* 연차 블록 — 연차 없는 직원은 관리자에게만(지시 #21232). */
  var leaveH = !showLeave ? '' : ('<div class="muted small" style="margin:10px 0 4px">연차 (올해)' +
    (lv.noLeave ? ' <span class="chip warn">연차 없음 · 관리자 전용 표시</span>' : '') + '</div>' +
    '<div class="grid g3 sc-kpi">' +
    stat('올해 발생', lv.noLeave ? '-' : lv.발생 + '일') + stat('이월', lv.noLeave ? '-' : lv.이월 + '일') +
    stat('가용 연차', lv.noLeave ? '-' : lv.가용 + '일') +
    stat('사용 연차', lv.noLeave ? (lv.사용 === '-' ? '-' : lv.사용 + '일') : lv.사용 + '일') +
    stat('잔여 연차', lv.noLeave ? '-' : lv.잔여 + '일', !lv.noLeave && lv.잔여 < 0) +
    stat('무급휴가', lv.무급 + '일', lv.무급 > 0) + '</div>' +
    '<div class="muted small" style="margin-top:6px">' + (lv.noLeave
      ? '메디컬센터는 5인 이하 사업장으로 법정 연차가 없습니다 — 무단결석 ' + esc(String(st.무단합계)) + '회는 바로 무급휴가.'
      : '무단결석 ' + esc(String(st.무단합계)) + '회 → 사용 연차 +' + esc(String(lv.삭감)) + '일 삭감(가용 한도 내)') +
    (lv.무급 > 0 ? ' · <b style="color:#C80808">무급휴가 ' + lv.무급 + '일</b> (급여 미인정 · 일할 계산 삭감)' : '') + '</div>' +
    (d.canEdit && !lv.noLeave ? '<div class="row" style="gap:6px;margin-top:8px"><label class="f" style="flex:1"><span class="l">이월 연차(일)</span>' +
      '<input id="scCarry" type="number" step="0.5" min="0" value="' + esc(String(lv.이월)) + '"></label>' +
      '<button class="btn sm" id="scCarryGo" style="align-self:flex-end">이월 저장</button></div>' : ''));

  var warn = '';
  if (st.무단합계 >= 5) warn = '<span class="chip bad">퇴사 기준 도달</span>';
  else if (st.무단합계 >= 3) warn = '<span class="chip warn">인사고과 반영</span>';
  var h = '<div class="muted small" style="margin:10px 0 4px">이번 달 근태 · ' + esc(String(a.month || '').replace('-', '년 ') + '월') + '</div>' +
    '<div class="grid g3 sc-kpi">' +
    stat('출근일', st.출근일 + '일') +
    stat('지각', st.지각 + '회', st.지각 > 0) +
    stat('조퇴', (st.조퇴확인 ? st.조퇴 + '회' : '—'), st.조퇴 > 0) +
    stat('무단결석', st.무단합계 + '회', st.무단합계 >= 3) +
    stat('지각 환산', st.무단환산 + '회') +
    stat('연차 사용(월)', (a.연차사용 || 0) + '일') + '</div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">' + warn +
    '<span class="chip mini">지각 3회 → 무단결석 1회 환산</span><span class="chip mini">30분 이상 지각 → 즉시 무단결석 1회</span></div>' +
    leaveH +
    (lates.length ? '<div class="muted small" style="margin:10px 0 4px">지각 기록 <span class="muted">(기준 출근 대비 초과분)</span></div>' + lates.map(function (r) {
      var m = Number(r.지각분) || 0;
      return '<div class="list-item"><span class="chip mini">' + esc(String(r.날짜).substring(5)) + ' (' + esc(r.요일 || '') + ')</span>' +
        '<div style="flex:1" class="small"><b>' + esc(r.출근 || '-') + '</b> <span style="color:#C80808;font-weight:700">(+' + m + '분)</span>' +
        (r.기준 ? ' <span class="muted">기준 ' + esc(r.기준) + '</span>' : '') +
        (r.지각사유 ? '<div class="muted small">' + esc(r.지각사유) + '</div>' : '') + '</div>' +
        (m >= 30 ? '<span class="chip mini bad">무단결석 1회 환산</span>' : '') + '</div>';
    }).join('') : '') +

    '<div class="muted small" style="margin-top:8px;line-height:1.6;background:#FAF7F8;border:1px solid var(--line);border-radius:10px;padding:9px 11px">' +
    '<b>사규 · 근태</b><br>지각 3회 = 무단결석 1회 환산 · 30분 이상 지각은 즉시 무단결석 1회<br>' +
    '<b>무단결석 3회 시 인사고과 반영 / 5회 시 퇴사</b><br>' +
    '무단결석 1회 = 연차 1일 삭감 · 연차 소진 시 무급휴가(급여 미인정 · 일할 계산 삭감)' +
    (st.조퇴확인 ? '<br>조퇴는 퇴근 기록과 근무 예정 종료를 비교해 30분 이상 이른 퇴근을 셀다.' : '<br>조퇴 집계는 근태 기록에 퇴근 상태(종료 시각)가 쌓이면 자동으로 표시됩니다.') +
    '</div>' +
    (recent.length ? '<div class="muted small" style="margin:10px 0 4px">최근 근태 로그</div>' + recent.map(function (r) {
      return '<div class="list-item"><span class="chip mini">' + esc(String(r.날짜).substring(5)) + ' ' + esc(r.요일 || '') + '</span>' +
        '<div style="flex:1" class="small">' + esc((r.출근 || '미출근') + (r.퇴근 ? ' → ' + r.퇴근 : '')) +
        (r.지각분 ? ' · 지각 ' + r.지각분 + '분' : '') + (r.코드 ? ' · ' + r.코드 : '') + '</div>' +
        '<span class="chip mini ' + (r.지각분 ? 'bad' : (r.출근 ? 'ok' : '')) + '">' + esc(r.출근상태 || (r.출근 ? '출근' : '미출근')) + '</span></div>';
    }).join('') : '<div class="muted small" style="margin-top:8px">이번 달 근태 기록이 없습니다.</div>');
  return h;
}

/* ------------------------------ 인사이력 — 학력 · 경력 · 자격증 · 상벌 · 면담 (v1.7.6) ------------------------------
 * 한 탭(인사이력)에 구분으로 담는다. 본인 신청(상벌) → 경영진 승인/반려, 면담은 팀장·경영진 기록. */
var HR_FORMS = {
  '학력': [['키1', '최종학력', '예: 4년제'], ['키2', '학교명', ''], ['키3', '전공', ''], ['키4', '졸업상태', '예: 졸업']],
  '경력': [['키1', '직장명', ''], ['키2', '담당업무', ''], ['키3', '근무기간', '예: 2020-01 ~ 2022-12']],
  '자격증': [['키1', '자격증명', ''], ['키2', '발급기관', ''], ['키3', '취득일', 'YYYY-MM-DD']],
  '상벌': [['키1', '포상/징계', '포상'], ['키2', '점수', '+1'], ['키3', '일자', 'YYYY-MM-DD']],
  '면담': [['키1', '면담일자', 'YYYY-MM-DD'], ['키2', '면담자', ''], ['키3', '유형', '예: 정기·수시'], ['본문', '면담내용·후속조치', '']]
};
function hrLine(x) {
  if (x.구분 === '학력') return [x.키2, x.키3, x.키4].filter(Boolean).join(' · ') || x.키1;
  if (x.구분 === '경력') return [x.키1, x.키2, x.키3].filter(Boolean).join(' · ');
  if (x.구분 === '자격증') return [x.키1, x.키2, x.키3].filter(Boolean).join(' · ');
  if (x.구분 === '상벌') return [x.키1, x.키2 ? '(' + x.키2 + ')' : '', x.키3].filter(Boolean).join(' ');
  return [x.키1, x.키2, x.키3].filter(Boolean).join(' · ');
}
function hrSection(kind, label, list, canEdit, sid, opts) {
  opts = opts || {};
  var form = HR_FORMS[kind] || [];
  var h = '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>' + esc(label) +
    '<span class="chip" style="margin-left:auto">' + list.length + '건</span></div>';
  if (list.length) {
    h += list.map(function (x) {
      var badge = x.상태 ? '<span class="chip mini ' + (x.상태 === '승인' ? 'ok' : x.상태 === '반려' ? 'bad' : 'warn') + '">' + esc(x.상태) + '</span>' : '';
      var rev = (kind === '상벌' && x.상태 === '승인대기' && opts.canReview)
        ? '<button class="btn sm primary" data-hrok="' + esc(x.rec_id) + '">승인</button><button class="btn sm" data-hrrw="' + esc(x.rec_id) + '">반려</button>' : '';
      var del = canEdit ? '<button class="btn sm ghost" data-hrdel="' + esc(x.rec_id) + '">삭제</button>' : '';
      return '<div class="list-item" style="display:block"><div class="row"><b>' + esc(hrLine(x)) + '</b>' + badge +
        '<span class="muted small" style="margin-left:auto">' + esc(String(x.신청시각 || '').substring(0, 10)) + '</span></div>' +
        (x.본문 ? '<div class="small" style="margin-top:2px">' + esc(x.본문) + '</div>' : '') +
        (x.신청자 ? '<div class="muted small">신청 ' + esc(x.신청자) + (x.처리자 ? ' · 처리 ' + esc(x.처리자) : '') + '</div>' : '') +
        ((rev || del) ? '<div class="row" style="gap:6px;margin-top:6px">' + rev + del + '</div>' : '') + '</div>';
    }).join('');
  } else {
    h += '<div class="muted small">' + esc(label) + ' 기록이 없습니다.</div>';
  }
  if (canEdit) {
    h += '<div class="hr-form" data-hrform="' + esc(kind) + '" style="margin-top:10px">' +
      form.map(function (f) {
        return f[0] === '본문'
          ? '<label class="f"><span class="l">' + esc(f[1]) + '</span><textarea data-hr-in="본문" rows="2" placeholder="' + esc(f[2]) + '"></textarea></label>'
          : '<label class="f"><span class="l">' + esc(f[1]) + '</span><input type="text" data-hr-in="' + esc(f[0]) + '" placeholder="' + esc(f[2]) + '"></label>';
      }).join('') +
      '<button class="btn sm primary block" data-hradd="' + esc(kind) + '">' + esc(kind) + ' 추가</button></div>';
  }
  return h + '</div>';
}
function hrAllHtml(hr, sid, d) {
  var canEdit = !!d.canEdit;
  var self = !!hr.self;
  /* 상벌은 본인도 신청할 수 있다 */
  var h = hrSection('학력', '학력', hr.학력 || [], canEdit, sid, {});
  h += hrSection('경력', '경력', hr.경력 || [], canEdit, sid, {});
  h += hrSection('자격증', '자격증', hr.자격증 || [], canEdit, sid, {});
  h += hrSection('상벌', '상벌사항', hr.상벌 || [], canEdit || self, sid, { canReview: canEdit });
  h += hrSection('면담', '면담기록', hr.면담 || [], canEdit, sid, {});
  return h;
}
function hrBind(sid) {
  $$('[data-hradd]').forEach(function (b) {
    b.onclick = function () {
      var kind = b.getAttribute('data-hradd');
      var box = b.parentNode, o = { kind: kind, staff_id: sid };
      $$('[data-hr-in]', box).forEach ? null : null;
      var ins = box.querySelectorAll('[data-hr-in]');
      for (var i = 0; i < ins.length; i++) o[ins[i].getAttribute('data-hr-in')] = ins[i].value;
      if (!o.키1 && !o.본문) { toast('내용을 입력해 주세요.'); return; }
      api('hr_record_save', o).then(function (r) {
        if (r) { toast(kind + ' 추가' + (r.상태 ? ' · ' + r.상태 : '')); viewStaffCard(sid); }
      }).catch(function (e) { toast(e.message || '저장 실패'); });
    };
  });
  $$('[data-hrok],[data-hrrw]').forEach(function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-hrok') || b.getAttribute('data-hrrw');
      var dec = b.hasAttribute('data-hrok') ? 'approve' : 'reject';
      api('hr_record_review', { rec_id: id, decision: dec }).then(function (r) {
        if (r) { toast('상벌 ' + r.상태); viewStaffCard(sid); }
      }).catch(function (e) { toast(e.message || '실패'); });
    };
  });
  $$('[data-hrdel]').forEach(function (b) {
    b.onclick = function () {
      if (!confirm('삭제할까요?')) return;
      api('hr_record_delete', { rec_id: b.getAttribute('data-hrdel') }).then(function () { viewStaffCard(sid); }).catch(function (e) { toast(e.message || '실패'); });
    };
  });
}

/* 5-9. 인사평가 — 전 직원 카드형 평가 · 회차(오픈/마감) · 진행률 */
function viewEval() {
  var v = $('#view');
  v.innerHTML = pageHead('인사평가', '상호평가 50 + 회사평가 50 = 100점 · 평가 기간에만 제출',
    '<a class="btn sm" href="#/org">조직도</a>') + '<div id="evBody" class="empty">불러오는 중…</div>';
  Promise.all([api('eval_period', {}), api('peer_eval', {})]).then(function (res) {
    var d = res[0], pe = res[1];
    if (!d) return;
    var p = d.기간, open = p.열림, mine = {};
    d.targets = (d.targets || []).filter(function (t) { return !evalOut_(t); });   // v1.7.7 경영·본사 6인 제외
    ((pe && pe.mine) || []).forEach(function (m) { mine[m.피평가자_id] = m; });
    var dday = '';
    if (p.남은일 !== null && p.남은일 !== undefined) dday = p.남은일 >= 0 ? 'D-' + p.남은일 : 'D+' + Math.abs(p.남은일);
    var html = '<div class="card eval-hero' + (open ? ' open' : ' closed') + '">' +
      '<div class="row" style="align-items:center;gap:10px;flex-wrap:nowrap">' +
        '<div style="min-width:0"><div class="ev-period">' + esc(p.기간명) + '</div>' +
          '<div class="muted">' + esc(p.시작일 || '시작일 미정') + ' ~ ' + esc(p.종료일 || '종료일 미정') +
          (dday ? ' · ' + esc(dday) : '') + '</div></div>' +
        '<span class="chip ' + (open ? 'ok' : 'bad') + '" style="margin-left:auto">' + (open ? (p.상시오픈 && p.상태 === '닫힘' ? '상시 오픈' : '평가 진행 중') : '마감') + '</span>' +
      '</div>' +
      (open ? '' : '<div class="ev-lock">🔒 ' + esc(p.마감사유 || '평가 기간이 마감되었습니다.') +
        ' 새 제출·수정은 잠기고 <b>결과 열람</b>만 가능합니다.</div>') +
      (d.canManage ? '<div class="ev-admin">' +
        '<div class="small muted" style="margin:8px 0 6px">평가 슬롯 제어 — 경영지원·센터장</div>' +
        '<div class="row" style="align-items:flex-end">' +
          '<label class="f" style="margin:0;flex:1 1 120px"><span class="l">기간명</span><input id="evName" type="text" value="' + esc(p.기간명) + '" placeholder="2026-Q4"></label>' +
          '<label class="f" style="margin:0;flex:1 1 130px"><span class="l">시작일</span><input id="evStart" type="date" value="' + esc(p.시작일) + '"></label>' +
          '<label class="f" style="margin:0;flex:1 1 130px"><span class="l">종료일</span><input id="evEnd" type="date" value="' + esc(p.종료일) + '"></label>' +
        '</div>' +
        '<div class="row" style="margin-top:6px">' +
          (open ? '<button class="btn sm" id="evClose">🔒 평가 마감하기</button>'
                : '<button class="btn sm primary" id="evOpen">🔓 평가 슬롯 열기</button>') +
          '<button class="btn sm ghost" id="evSave">기간만 저장</button>' +
          '<span class="muted small">마감하면 전 직원 제출이 잠깁니다</span></div>' +
      '</div>' : '') +
      '</div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>내 평가 진행률' +
      '<span class="muted small">' + d.내진행.완료 + '/' + d.내진행.전체 + '명 · 남은 ' + d.내진행.남음 + '명</span>' +
      ((state.user && state.user.canAdmin) ? '<a class="btn sm ghost" style="margin-left:auto" href="#/eval/analysis">분석·산출</a>' : '') +
      (state.user ? '<a class="btn sm ghost"' + ((state.user && state.user.canAdmin) ? '' : ' style="margin-left:auto"') + ' href="#/staff/' + esc(state.user.staff_id) + '">내 인사카드</a>' : '') +
      '</div><div class="prog"><div class="prog-fill' + (d.내진행.율 >= 100 ? ' done' : '') + '" style="width:' + d.내진행.율 + '%"></div></div>' +
      '<div class="grid g4" style="margin-top:10px">' + stat('완료', d.내진행.완료) + stat('남음', d.내진행.남음, d.내진행.남음 > 0) +
      stat('받은 평가', d.내가받은 + '건') + stat('진행률', d.내진행.율 + '%') + '</div>' +
      '<div class="muted small" style="margin-top:6px">' + (open ? '카드를 눌러 항목별 1~5점을 매기면 카드가 바로 완료로 바뀝니다.' : '마감 기간에는 카드가 잠깁니다.') + '</div></div>';

    var r = d.내결과 || {};
    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>내 평가 결과 (열람)</div>' +
      '<div class="grid g3">' + stat('상호평가 (50)', r.상호50) + stat('회사평가 (50)', r.회사50) + stat('총점 (100)', r.총점) + '</div>' +
      '<div class="muted small" style="margin-top:6px">받은 상호평가 ' + (r.상호건수 || 0) + '건 · 회사평가 기준 ' + esc(r.회사기간 || '미확정') + '</div></div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>평가 대상 ' + d.targets.length + '명' +
      '<span class="muted small">' + (open ? '항목별 점수 · 비우면 해당없음' : '마감') + '</span></div>' +
      (d.targets.length ? '<div class="ev-grid">' + d.targets.map(function (t) {
        var done = !!(mine[t.staff_id] && mine[t.staff_id].환산50) || t.완료;
        return '<button class="ev-card' + (done ? ' done' : '') + (open ? '' : ' lock') + '" data-ev="' + esc(t.staff_id) + '">' +
          '<div class="ev-av">' + esc(initial(t.이름)) + '</div>' +
          '<div class="ev-t"><div><b>' + esc(t.이름) + '</b> <span class="chip" style="font-size:10px;padding:1px 6px">' + esc(t.호칭 || t.직급군) + '</span></div>' +
          '<div class="muted">' + esc(t.팀 || '-') + ' · ' + esc(t.파트 || '-') + ' · ' + esc(t.항목.length) + '항목</div></div>' +
          '<span class="chip ' + (done ? 'ok' : (open ? 'warn' : '')) + '" style="font-size:10px">' +
            (done ? '완료' : (open ? '미평가' : '마감')) + '</span></button>';
      }).join('') + '</div>' : '<div class="empty">평가할 대상이 없습니다.</div>') + '</div>';

    $('#evBody').outerHTML = html;
    var go = function (params, msg) {
      api('eval_period_set', params).then(function (x) {
        if (x) { toast(msg); viewEval(); }
      }).catch(function () {});
    };
    if ($('#evOpen')) $('#evOpen').onclick = function () {
      go({ op: 'open', 기간명: $('#evName').value, 시작일: $('#evStart').value, 종료일: $('#evEnd').value }, '평가 슬롯을 열었습니다');
    };
    if ($('#evClose')) $('#evClose').onclick = function () {
      if (!confirm('평가를 마감하면 전 직원의 신규 제출·수정이 잠깁니다. 마감할까요?')) return;
      go({ op: 'close' }, '평가를 마감했습니다');
    };
    if ($('#evSave')) $('#evSave').onclick = function () {
      go({ op: 'save', 기간명: $('#evName').value, 시작일: $('#evStart').value, 종료일: $('#evEnd').value }, '기간을 저장했습니다');
    };
    $('#view').addEventListener('click', function (e) {
      var card = e.target.closest('[data-ev]');
      if (!card) return;
      if (!open) { toast('평가 기간이 마감되었습니다.'); return; }
      var tid = card.getAttribute('data-ev');
      var t = d.targets.filter(function (x) { return x.staff_id === tid; })[0];
      if (t) openEvalModal(t, mine[tid]);
    }, { once: true });
  });
}

function openEvalModal(t, ex) {
  var items = t.항목 || [];
  var cur = (ex && ex.항목) || {};
  var rel = (ex && ex.관계) || (t.직급군 === '팀장급' ? '상향' : '동료');
  var html = '<h3>' + esc(t.이름) + ' 평가 <span class="chip">' + esc(t.팀 || '') + ' · ' + esc(t.직급군) + ' · ' + items.length + '항목</span></h3>' +
    '<label class="f"><span class="l">관계</span><select id="evRel">' +
      ['동료', '상향', '하향'].map(function (x) { return '<option' + (x === rel ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
    '<div class="ev-items">' + items.map(function (it) {
      var vv = cur[it] === undefined || cur[it] === null ? '' : String(cur[it]);
      return '<div class="ev-item"><span title="' + esc(it) + '">' + esc(it) + '</span><select data-it="' + esc(it) + '">' +
        ['', '1', '2', '3', '4', '5'].map(function (n) {
          return '<option value="' + n + '"' + (vv === n ? ' selected' : '') + '>' + (n === '' ? '-' : n) + '</option>';
        }).join('') + '</select></div>';
    }).join('') + '</div>' +
    '<div class="muted small" style="margin-top:6px">1~5점 · 비운 항목은 해당없음으로 제외됩니다.</div>' +
    '<label class="f" style="margin-top:8px"><span class="l">코멘트 (익명 공개)</span><textarea id="evCm" rows="2" placeholder="협업 시 인상·개선점">' +
      esc((ex && ex.코멘트) || '') + '</textarea></label>' +
    '<button class="btn primary block" id="evGo">' + (ex ? '수정 저장' : '평가 저장') + '</button>' +
    '<button class="btn ghost block" data-close="1" style="margin-top:8px">닫기</button>';
  var m = modal(html);
  m.querySelector('#evGo').onclick = function () {
    var sc = {};
    $$('[data-it]', m).forEach(function (s) { if (s.value) sc[s.getAttribute('data-it')] = +s.value; });
    if (!Object.keys(sc).length) { toast('항목 점수를 하나 이상 선택해 주세요.'); return; }
    api('peer_save', { target_id: t.staff_id, relation: m.querySelector('#evRel').value,
                       scores: sc, comment: m.querySelector('#evCm').value })
      .then(function (r) { if (r) { toast('저장 · ' + r.환산50 + '/50'); closeModal(); viewEval(); } })
      .catch(function (e) { toast(e.message || '저장하지 못했습니다.'); });
  };
  m.querySelector('[data-close]').onclick = closeModal;
}

/* 5-11. 인사평가 분석 · 순위 · 연봉/상여/견책 산출 (경영지원·대표·원장·센터장) */
function viewEvalAnalysis() {
  var v = $('#view');
  if (!(state.user && state.user.canAdmin)) {
    v.innerHTML = pageHead('인사평가 분석', '경영지원·대표·원장·센터장 전용', '<a class="btn sm" href="#/eval">내 평가</a>') +
      '<div class="empty">열람 권한이 없습니다.</div>';
    return;
  }
  v.innerHTML = pageHead('인사평가 분석 · 연봉/상여/견책', '상호 50 + 회사 50 = 100점 · 순위·백분위·자동 분석',
    '<a class="btn sm" href="#/eval">내 평가</a><a class="btn sm" href="#/hrcase">사안평가</a>') +
    '<div id="eaBody" class="empty">불러오는 중…</div>';
  api('eval_analysis', {}).then(function (d) {
    if (!d) return;
    var p = d.정책;
    var idx = {};
    d.rows.forEach(function (r) { idx[r.staff_id] = r; });
    var html = '<div class="card eval-hero">' +
      '<div class="row" style="align-items:center;gap:10px;flex-wrap:nowrap">' +
        '<div style="min-width:0"><div class="ev-period">' + esc(d.기간) + '</div>' +
        '<div class="muted">' + esc(d.안내.기준) + '</div></div>' +
        '<span class="chip ' + (d.회차.열림 ? 'ok' : 'bad') + '" style="margin-left:auto">' + esc(d.회차.상태) + '</span>' +
      '</div>' +
      '<div class="grid g4" style="margin-top:10px">' + stat('대상', d.인원 + '명') + stat('평균', d.평균) +
        stat('최고 / 최저', d.최고 + ' / ' + d.최저) + stat('미달(≤' + p['미달기준점수'] + ')', d.미달자, d.미달자 > 0) + '</div>' +
      '<div class="row" style="margin-top:8px">' +
        '<span class="chip ok">상위 33% ' + d.밴드분포['상위 33%'] + '</span>' +
        '<span class="chip">중위 33% ' + d.밴드분포['중위 33%'] + '</span>' +
        '<span class="chip bad">하위 33% ' + d.밴드분포['하위 33%'] + '</span>' +
        '<span class="chip warn">견책 대상 ' + d.견책대상 + '</span>' +
        '<span class="chip">상여 합계 ' + String(d.상여합계).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원</span>' +
        '<button class="btn sm ghost" style="margin-left:auto" id="eaCopy">표 복사</button></div>' +
      '<div class="muted small" style="margin-top:8px">' + esc(d.안내.상여) + '</div>' +
      '<div class="muted small">' + esc(d.안내.인상) + '</div>' +
      '<div class="muted small">' + esc(d.안내.미달) + '</div>' +
      '<div class="muted small">' + esc(d.안내.견책) + '</div>' +
      '</div>';

    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>산출 기준 (설정 값)</div>' +
      '<div class="row" style="align-items:flex-end">' +
        '<label class="f" style="margin:0;flex:1 1 104px"><span class="l">기본인상률 %</span><input id="eaBase" type="number" step="0.5" value="' + p['기본인상률'] + '"></label>' +
        '<label class="f" style="margin:0;flex:1 1 104px"><span class="l">상위인상률 %</span><input id="eaTop" type="number" step="0.5" value="' + p['상위인상률'] + '"></label>' +
        '<label class="f" style="margin:0;flex:1 1 104px"><span class="l">미달 기준점수</span><input id="eaCut" type="number" value="' + p['미달기준점수'] + '"></label>' +
        '<label class="f" style="margin:0;flex:1 1 104px"><span class="l">1등 상여(원)</span><input id="eaB1" type="number" value="' + p['1등상여'] + '"></label>' +
        '<label class="f" style="margin:0;flex:1 1 104px"><span class="l">2등 상여(원)</span><input id="eaB2" type="number" value="' + p['2등상여'] + '"></label>' +
        '<button class="btn sm primary" id="eaSave">저장</button></div>' +
      '<div class="muted small" style="margin-top:6px">저장 후 순위·인상률·상여가 새 기준으로 다시 계산됩니다.</div></div>';

    html += '<div class="card" style="margin-top:12px;padding:8px;overflow:auto"><table class="mx ea-t"><thead><tr>' +
      '<th>순위</th><th style="text-align:left">직원</th><th>상호50</th><th>회사50</th><th>총점</th>' +
      '<th>백분위</th><th>인상률</th><th>상여</th><th>판정</th><th></th></tr></thead><tbody>';
    d.rows.forEach(function (r) {
      html += '<tr><td><b>' + r.순위 + '</b></td>' +
        '<td class="dog"><b>' + esc(r.이름) + '</b><div class="muted">' + esc(r.직급군) + ' · ' + esc(r.팀 || '-') +
          ' · ' + esc(r.역할) + (r.호칭 && r.호칭 !== '없음' ? ' (' + esc(r.호칭) + ')' : '') + '</div></td>' +
        '<td>' + r.상호50 + '</td><td>' + r.회사50 + '</td><td><b>' + r.총점 + '</b></td>' +
        '<td><span class="chip ' + (r.밴드 === '상위 33%' ? 'ok' : r.밴드 === '하위 33%' ? 'bad' : '') + '">' + esc(r.밴드) + '</span></td>' +
        '<td>' + (r.인상률 ? '+' + r.인상률 + '%' : '<span style="color:#9B9B9B">0% 동결</span>') +
          (r.인상조정 ? '<div class="chip warn" style="font-size:9.5px;margin-top:2px">' + esc(String(p['미달기준점수'])) + '점 이하</div>' : '') + '</td>' +
        '<td>' + (r.상여 ? String(r.상여).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '-') + '</td>' +
        '<td>' + (r.견책 ? '<span class="chip bad">견책</span>' : (r.미달 ? '<span class="chip warn">미달</span>' : '')) + '</td>' +
        '<td style="white-space:nowrap"><button class="btn sm ghost" data-an="' + esc(r.staff_id) + '">분석</button>' +
          (r.견책 ? '<button class="btn sm ghost" data-dc="' + esc(r.staff_id) + '">견책</button>' : '') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    $('#eaBody').outerHTML = html;

    $('#eaSave').onclick = function () {
      api('settings_save', { items: [
        { 키: '기본인상률', 값: $('#eaBase').value }, { 키: '상위인상률', 값: $('#eaTop').value },
        { 키: '미달기준점수', 값: $('#eaCut').value }, { 키: '1등상여', 값: $('#eaB1').value },
        { 키: '2등상여', 값: $('#eaB2').value }] })
        .then(function (r) { if (r) { toast('산출 기준 저장'); viewEvalAnalysis(); } }).catch(function () {});
    };
    $('#eaCopy').onclick = function () {
      var lines = ['순위\t이름\t직급군\t상호50\t회사50\t총점\t백분위\t인상률\t상여\t판정'];
      d.rows.forEach(function (r) {
        lines.push([r.순위, r.이름, r.직급군, r.상호50, r.회사50, r.총점, r.밴드, r.인상률 + '%', r.상여,
          (r.견책 ? '견책' : (r.미달 ? '미달' : ''))].join('\t'));
      });
      copyText(lines.join('\n')).then(function () { toast('표를 복사했습니다 (엑셀에 붙여넣기)'); })
        .catch(function () { toast('복사 실패'); });
    };
    $('#view').addEventListener('click', function (e) {
      var an = e.target.closest('[data-an]');
      if (an) { analysisModal(idx[an.getAttribute('data-an')]); return; }
      var dc = e.target.closest('[data-dc]');
      if (dc) {
        var r = idx[dc.getAttribute('data-dc')];
        if (!confirm(r.이름 + ' — 견책으로 사안평가에 기록할까요? (인사카드 평정 감점 반영)')) return;
        api('eval_discipline', { staff_id: r.staff_id, period: d.기간, score: r.총점 })
          .then(function (x) { if (x) { toast('견책 기록 · ' + x.case_id); viewEvalAnalysis(); } }).catch(function () {});
      }
    }, { once: true });
  });
}

function analysisModal(r) {
  if (!r) return;
  var a = r.분석 || { 강점: [], 개선: [], 추천조치: [], 요약: '' };
  var hl = r.항목고저 || { 상위: [], 하위: [] };
  var html = '<h3>' + esc(r.이름) + ' 분석 <span class="chip">' + r.순위 + '위/' + r.인원 + '명</span></h3>' +
    '<div class="row" style="margin-bottom:8px"><span class="chip ' + (r.밴드 === '상위 33%' ? 'ok' : r.밴드 === '하위 33%' ? 'bad' : '') + '">' + esc(r.밴드) + '</span>' +
    '<span class="chip">총점 ' + r.총점 + '</span>' +
    '<span class="chip">인상 ' + (r.인상률 ? '+' + r.인상률 + '%' : '0% 동결') + '</span>' +
    '<span class="chip">상여 ' + r.상여 + '원</span>' +
    (r.견책 ? '<span class="chip bad">견책</span>' : '') + '</div>' +
    '<div class="small" style="margin-bottom:8px">' + esc(a.요약) + '</div>' +
    '<div class="grid g3" style="margin-bottom:10px">' + stat('상호평가', r.상호50) + stat('회사평가', r.회사50) + stat('응답', r.상호건수 + '건') + '</div>' +
    '<div class="card-t" style="margin-top:4px"><span class="dot" style="background:#0E7C66"></span>강점</div>' +
    '<div class="small">' + (a.강점.length ? a.강점.map(function (x) { return '· ' + esc(x); }).join('<br>') : '· 데이터 없음') + '</div>' +
    '<div class="card-t" style="margin-top:10px"><span class="dot" style="background:#C98A00"></span>개선점</div>' +
    '<div class="small">' + (a.개선.length ? a.개선.map(function (x) { return '· ' + esc(x); }).join('<br>') : '· 특이사항 없음') + '</div>' +
    '<div class="card-t" style="margin-top:10px"><span class="dot"></span>추천 조치</div>' +
    '<div class="small">' + (a.추천조치.length ? a.추천조치.map(function (x) { return '· ' + esc(x); }).join('<br>') : '· 없음') + '</div>' +
    '<div class="dotline"></div>' +
    '<div class="muted small">항목 상위: ' + (hl.상위.length ? esc(hl.상위.map(function (x) { return x.항목 + ' ' + x.점수; }).join(', ')) : '-') + '<br>' +
    '항목 하위: ' + (hl.하위.length ? esc(hl.하위.map(function (x) { return x.항목 + ' ' + x.점수; }).join(', ')) : '-') + '<br>' +
    '근태: 지각 ' + r.근태지각 + '회 · 출근 ' + r.출근일 + '일 · 연차 ' + r.연차사용 + '일 / 사안 감점 ' + r.사안감점 + '건 · VOC 칭찬 ' + r.VOC칭찬 + '건 / 촬영 피드백 ' + r.미디어피드백 + '건</div>' +
    '<div class="fb" style="margin-top:8px"><div class="fb-av">₩</div><div class="fb-main"><div class="fb-h">최저임금 안전</div>' + esc(r.안전.문구) + '</div></div>' +
    ((r.상호코멘트 || []).length ? '<div class="muted small" style="margin-top:8px">상호평가 코멘트: ' +
      r.상호코멘트.map(function (c) { return esc(c.관계) + ' · ' + esc(c.코멘트); }).join(' / ') + '</div>' : '') +
    '<div class="foot"><button class="btn ghost block" data-close="1">닫기</button></div>';
  var m = modal(html);
  m.querySelector('[data-close]').onclick = closeModal;
}

/* 6-11. 퇴직원 */
function viewResign() {
  var v = $('#view');
  v.innerHTML = pageHead('퇴직원', '사직 의사 표시 · 팀장 확인 · 경영지원 승인(즉시 접근 차단)', '') + '<div id="rsBody" class="empty">불러오는 중…</div>';
  api('resign', {}).then(function (d) {
    if (!d) return;
    var cur = d.mine.filter(function (x) { return ['신청', '팀장확인', '반려'].indexOf(x.상태) >= 0; })[0];
    var h = '<div class="card"><div class="card-t"><span class="dot"></span>내 퇴직원</div>';
    if (cur) h += '<div class="row" style="margin-bottom:8px"><span class="chip ' + (cur.상태 === '반려' ? 'bad' : 'warn') + '">' + esc(cur.상태) + '</span><span class="muted small">' + esc(cur.희망퇴직일) + ' · ' + esc(cur.사유) + '</span></div>';
    if (cur && cur.정산) {
      h += '<div class="small" style="margin:6px 0 10px;padding:8px 10px;border:1px solid ' + (cur.정산.퇴직금대상 ? '#B9E2D5' : '#F0D89A') + ';border-radius:10px;background:' + (cur.정산.퇴직금대상 ? '#F7FDFB' : '#FFFDF7') + '">' +
        '<b>법정 퇴직금</b> ' + (cur.정산.퇴직금대상 ? '<span class="chip ok" style="font-size:10px">대상 · ' + money(cur.정산.예상퇴직금) + '원</span>' : '<span class="chip warn" style="font-size:10px">미대상</span>') +
        '<div class="muted">재직 ' + esc(cur.정산.재직일수) + '일 · ' + esc(cur.정산.사유) + '</div>' +
        (cur.정산.통산적용 ? '<div class="muted" style="color:#8A6100">⚠ ' + esc((cur.정산.주의 || []).join(' ')) + '</div>' : '') +
        '</div>';
    }
    h += '<div class="grid g2"><label class="f"><span class="l">희망 퇴직일</span><input id="rsDate" type="date" value="' + esc(cur ? cur.희망퇴직일 : '') + '"></label>' +
      '<label class="f"><span class="l">인수인계 대상</span><select id="rsHand">' + optHtml([''].concat((d.직원목록 || []).filter(function (x) { return x.staff_id !== d.me.staff_id; }).map(function (x) { return x.이름; })), '') + '</select></label></div>' +
      '<label class="f"><span class="l">사유</span><input id="rsReason" type="text" value="' + esc(cur ? cur.사유 : '') + '" placeholder="예: 개인 사정"></label>' +
      '<div class="small muted" style="margin:6px 0 2px">반납 체크</div>' +
      ['유니폼', '사물함 키', '차량 키', '태블릿·장비'].map(function (k2) {
        return '<label class="list-item" style="cursor:pointer"><input type="checkbox" data-rs="' + esc(k2) + '" style="width:auto"> <span>' + esc(k2) + '</span></label>';
      }).join('') +
      '<button class="btn primary block" id="rsGo" style="margin-top:8px">퇴직원 제출</button></div>';
    if (d.canLead || d.canAdmin) {
      var list = d.canAdmin ? d.all : d.team;
      h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>팀·경영지원 처리함 ' + list.length + '건</div>';
      if (!list.length) h += '<div class="empty">처리할 퇴직원이 없습니다.</div>';
      list.forEach(function (x) {
        h += '<div class="list-item" style="display:block"><div class="row"><b>' + esc(x.이름) + '</b> <span class="muted small">' + esc(x.팀) + ' · ' + esc(x.희망퇴직일) + '</span><span class="chip ' + (x.상태 === '승인완료' ? 'ok' : x.상태 === '반려' ? 'bad' : 'warn') + '" style="margin-left:auto">' + esc(x.상태) + '</span></div>' +
          '<div class="muted small">' + esc(x.사유) + ' · 인수인계 ' + esc(x.인수인계대상 || '-') + '</div>' +
          (d.canAdmin && x.정산 ? (function (sv, save) {
            return '<div style="margin-top:8px;border:1px dashed #F0D89A;background:#FFFDF7;border-radius:10px;padding:8px">' +
              '<div class="row"><b class="small">법정 퇴직금</b>' +
              '<span class="chip ' + (sv.퇴직금대상 ? 'ok' : '') + '" style="font-size:10px">' + (sv.퇴직금대상 ? '대상' : '미대상') + '</span>' +
              (sv.통산적용 ? '<span class="chip warn" style="font-size:10px">통산 ' + sv.통산기간일수 + '일</span>' : '') +
              '<span class="muted small">재직 ' + sv.재직일수 + '일 · ' + esc(sv.사유) + '</span>' +
              (save && save.정산확인 === 'Y' ? '<span class="chip ok" style="font-size:10px;margin-left:auto">정산완료</span>' : '') + '</div>' +
              '<div class="small" style="margin-top:4px">예상 퇴직금 <b>' + money(sv.예상퇴직금) + '원</b> <span class="muted">' + esc(sv.산식) + '</span></div>' +
              ((sv.주의 || []).length ? '<div class="small" style="color:#8A6100">⚠ ' + esc((sv.주의 || []).join(' ')) + '</div>' : '') +
              '<div class="row" style="margin-top:6px">' +
                '<label class="f" style="margin:0;flex:1 1 110px"><span class="l">미사용 연차수당</span><input type="number" data-rs-an="' + esc(x.resign_id) + '" value="' + (save ? save.연차수당 : sv.연차수당제안) + '"></label>' +
                '<label class="f" style="margin:0;flex:1 1 110px"><span class="l">일할급여</span><input type="number" data-rs-pr="' + esc(x.resign_id) + '" value="' + (save ? save.일할급여 : sv.일할급여제안) + '"></label>' +
                '<button class="btn sm primary" data-rs-sv="' + esc(x.resign_id) + '">정산 저장</button></div>' +
              '<div class="muted small">합계 = 퇴직금 + 연차수당 + 일할급여 · 감봉·공제 없음(최저임금 하한 유지)</div></div>';
          })(x.정산, x.정산저장) : '') +
          (['신청', '팀장확인'].indexOf(x.상태) >= 0 ? '<div class="row" style="gap:6px;margin-top:6px">' +
            (x.상태 === '신청' ? '<button class="btn sm" data-rs-t="' + esc(x.resign_id) + '">팀장 확인</button>' : '') +
            (d.canAdmin ? '<button class="btn sm primary" data-rs-a="' + esc(x.resign_id) + '">승인완료(퇴사 처리)</button>' : '') +
            '<button class="btn sm" data-rs-r="' + esc(x.resign_id) + '">반려</button></div>' : '') + '</div>';
      });
      h += '</div>';
    }
    $('#rsBody').outerHTML = '<div id="rsBody">' + h + '</div>';
    $('#rsGo').onclick = function () {
      var items = {};
      $$('[data-rs]').forEach(function (c) { items[c.getAttribute('data-rs')] = c.checked; });
      api('resign_save', { hope_date: $('#rsDate').value, reason: $('#rsReason').value, items: items, sign: d.me.이름 })
        .then(function (r) { if (r) { toast('퇴직원 제출'); viewResign(); } }).catch(function (e) { toast(e.message || '실패'); });
    };
    $$('[data-rs-t]').forEach(function (b) { b.onclick = function () { act(b.getAttribute('data-rs-t'), 'team'); }; });
    $$('[data-rs-a]').forEach(function (b) { b.onclick = function () { act(b.getAttribute('data-rs-a'), 'approve'); }; });
    $$('[data-rs-r]').forEach(function (b) { b.onclick = function () { act(b.getAttribute('data-rs-r'), 'reject'); }; });
    $$('[data-rs-sv]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-rs-sv');
        var an = document.querySelector('[data-rs-an="' + id + '"]'), pr = document.querySelector('[data-rs-pr="' + id + '"]');
        api('severance_save', { resign_id: id, 연차수당: an ? an.value : '', 일할급여: pr ? pr.value : '' })
          .then(function (r) { if (r) { toast('정산 저장 · 합계 ' + money(r.합계) + '원'); viewResign(); } })
          .catch(function (e) { toast(e.message || '정산 저장 실패'); });
      };
    });
    function act(id, dec) {
      api('resign_review', { resign_id: id, decision: dec, memo: dec === 'reject' ? '사유 확인 후 재논의' : '' })
        .then(function (r) { if (r) { toast(r.상태); viewResign(); } }).catch(function (e) { toast(e.message || '실패'); });
    }
  }).catch(function () {});
}

/* 6-12. 소모품 구매신청 */
function viewSupplies() {
  var v = $('#view');
  v.innerHTML = pageHead('소모품 구매', '팀장급 이상 신청 · 경영지원 결재', '') + '<div id="spBody" class="empty">불러오는 중…</div>';
  api('supplies', {}).then(function (d) {
    if (!d) return;
    var h = '';
    if (d.canWrite) {
      h += '<div class="card"><div class="card-t"><span class="dot"></span>구매신청 작성</div><div class="grid g2">' +
        '<label class="f"><span class="l">품목명</span><input id="spItem" type="text" placeholder="예: 배변패드 100매"></label>' +
        '<label class="f"><span class="l">구매링크</span><input id="spLink" type="text" placeholder="https://"></label>' +
        '<label class="f"><span class="l">제품단가</span><input id="spPrice" type="number" value="0"></label>' +
        '<label class="f"><span class="l">수량</span><input id="spQty" type="number" value="1"></label>' +
        '<label class="f"><span class="l">구매시기</span><input id="spWhen" type="text" placeholder="예: 12/10까지"></label>' +
        '<label class="f"><span class="l">납기방법</span><select id="spDeliver">' + optHtml(['배송', '직접운송', '직접수령'], '배송') + '</select></label></div>' +
        '<label class="f"><span class="l">구매사유</span><input id="spReason" type="text"></label>' +
        '<div class="row" style="margin-top:8px"><b id="spTotal">총금액 0원</b><span style="flex:1"></span>' +
        '<button class="btn" id="spDraft">임시저장</button><button class="btn primary" id="spSubmit">결제상신</button></div></div>';
    }
    h += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>신청 목록 ' + d.all.length + '건</div>';
    if (!d.all.length) h += '<div class="empty">신청이 없습니다.</div>';
    d.all.forEach(function (x) {
      var chip = x.상태 === '승인' ? 'ok' : x.상태 === '반려' ? 'bad' : x.상태 === '구매완료' ? 'ok' : 'warn';
      h += '<div class="list-item" style="display:block"><div class="row"><b>' + esc(x.품목명) + '</b> <span class="muted small">' + esc(x.신청자) + ' · ' + esc(x.신청일) + '</span>' +
        '<span class="chip ' + chip + '" style="margin-left:auto">' + esc(x.상태) + '</span></div>' +
        '<div class="muted small">' + won(x.총금액) + ' (' + won(x.제품단가) + ' × ' + x.구매수량 + ') · ' + esc(x.납기방법) + ' · ' + esc(x.구매사유 || '') + '</div>' +
        (x.반려사유 ? '<div class="small" style="color:#C80808">반려: ' + esc(x.반려사유) + '</div>' : '') +
        (d.canAdmin && ['결제상신', '승인'].indexOf(x.상태) >= 0 ? '<div class="row" style="gap:6px;margin-top:6px">' +
          (x.상태 === '결제상신' ? '<button class="btn sm primary" data-sp-a="' + esc(x.req_id) + '">승인</button><button class="btn sm" data-sp-r="' + esc(x.req_id) + '">반려</button>' : '') +
          (x.상태 === '승인' ? '<button class="btn sm" data-sp-c="' + esc(x.req_id) + '">구매완료</button>' : '') + '</div>' : '') + '</div>';
    });
    h += '</div>';
    $('#spBody').outerHTML = '<div id="spBody">' + h + '</div>';
    function total() {
      var t = (+$('#spPrice').value || 0) * (+$('#spQty').value || 0);
      $('#spTotal').textContent = '총금액 ' + won(t);
    }
    if (d.canWrite) {
      $('#spPrice').oninput = total; $('#spQty').oninput = total; total();
      var send = function (status) {
        api('supply_save', { item: $('#spItem').value, link: $('#spLink').value, price: $('#spPrice').value, qty: $('#spQty').value,
          when: $('#spWhen').value, delivery: $('#spDeliver').value, reason: $('#spReason').value, status: status })
          .then(function (r) { if (r) { toast(status + ' · ' + won(r.총금액)); viewSupplies(); } }).catch(function (e) { toast(e.message || '실패'); });
      };
      $('#spDraft').onclick = function () { send('임시저장'); };
      $('#spSubmit').onclick = function () { send('결제상신'); };
    }
    $$('[data-sp-a]').forEach(function (b) { b.onclick = function () { rev(b.getAttribute('data-sp-a'), 'approve'); }; });
    $$('[data-sp-r]').forEach(function (b) { b.onclick = function () { rev(b.getAttribute('data-sp-r'), 'reject'); }; });
    $$('[data-sp-c]').forEach(function (b) { b.onclick = function () { rev(b.getAttribute('data-sp-c'), 'complete'); }; });
    function rev(id, dec) {
      api('supply_review', { req_id: id, decision: dec, reason: dec === 'reject' ? '예산·중복 구매 확인 필요' : '' })
        .then(function (r) { if (r) { toast(r.상태); viewSupplies(); } }).catch(function (e) { toast(e.message || '실패'); });
    }
  }).catch(function () {});
}

/* 7. 멍바디 대상 */
function viewBodyList() {
  var v = $('#view');
  v.innerHTML = pageHead('멍바디', '요일 고정 · 주 1회 6항목', dateNav('bcDate', state.date)) + '<div id="bclBody" class="empty">불러오는 중…</div>';
  bindDateNav('bcDate', viewBodyList);
  api('body_targets', { date: state.date }).then(function (d) {
    if (!d) return;
    if (d['오늘'] === false) {
      var vv = $('#view');
      vv.innerHTML = pageHead('멍바디', '매주 금요일 진행', dateNav('bcDate', state.date)) +
        '<div class="card"><div class="empty">멍바디 체크는 <b>매주 금요일</b>에 진행합니다.' +
        '<br><span class="muted">오늘은 경고·할일·분모에 잡히지 않습니다. 개체별 기록은 개체 상세에서 언제든 남길 수 있습니다.</span></div></div>';
      bindDateNav('bcDate', viewBodyList);
      return;
    }
    var html = '<div class="grid g3" style="margin-bottom:12px">' + stat('대상', d.targets_n) +
      stat('완료', d.done_n) + stat('미완료', d.targets_n - d.done_n, d.targets_n - d.done_n > 0) + '</div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(dateKo(d.date)) + ' 대상</div>';
    if (!d.targets.length) html += '<div class="empty">오늘 멍바디 대상이 없습니다.</div>';
    d.targets.forEach(function (t) {
      html += '<div class="list-item"><div class="avatar">' + esc(initial(t.이름)) + '</div>' +
        '<div style="flex:1"><div><b>' + esc(t.이름) + '</b> <span class="muted">' + esc(t.견종) + ' · ' + esc(t.체중구간) + '</span></div>' +
        '<div class="muted">' + (t.완료 ? '체온 ' + esc(t.체온) + ' · 체중 ' + esc(t.체중kg || '-') : (t.등원 ? '등원함 · 미입력' : '미등원')) + '</div></div>' +
        (t.완료 ? '<span class="chip ' + (t.판정 === '정상' ? 'ok' : t.판정 === '주의' ? 'warn' : 'bad') + '">' + esc(t.판정) + '</span>' : '') +
        '<a class="btn sm ' + (t.완료 ? '' : 'primary') + '" href="#/bodycheck/' + esc(t.dog_id) + '">' + (t.완료 ? '수정' : '입력') + '</a></div>';
    });
    html += '</div>';
    $('#bclBody').outerHTML = html;
  });
}

/* 8. 멍바디 입력 */
function viewBodyForm(dogId) {
  var v = $('#view');
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  api('body_get', { dog_id: dogId, date: state.date }).then(function (d) {
    if (!d) return;
    var r = d.ranges, t = d.today || {};
    var fields = [
      ['체중kg', '체중(kg)', t.체중kg, null, 'step="0.1"'],
      ['체온', '체온(℃)', t.체온, r.temp, 'step="0.1"'],
      ['심박', '심박(회/분)', t.심박, r.hr, ''],
      ['호흡', '호흡(회/분)', t.호흡, r.rr, ''],
      ['맥박', '맥박(회/분)', t.맥박, r.pulse, ''],
      ['CRT', 'CRT(초)', t.CRT, r.crt, 'step="0.5"']
    ];
    var html = pageHead(d.dog.이름 + ' 멍바디', dateKo(d.date) + ' · 6항목', '<a class="btn sm" href="#/bodycheck">대상 목록</a>');
    html += '<div class="range-note" style="margin-bottom:12px">정상범위 — 체온 ' + r.temp[0] + '~' + r.temp[1] + '℃ · 심박 ' + r.hr[0] + '~' + r.hr[1] +
      ' · 호흡 ' + r.rr[0] + '~' + r.rr[1] + ' · 맥박 ' + r.pulse[0] + '~' + r.pulse[1] + ' · CRT ' + r.crt[0] + '~' + r.crt[1] + '초(3초↑ 경고)</div>';
    html += '<div class="bc-grid" id="bcF">';
    fields.forEach(function (f) {
      var prev = d.prev ? d.prev[f[0]] : '';
      html += '<div class="bc-item"><div class="lbl">' + f[1] + '</div>' +
        '<input type="number" ' + f[4] + ' data-k="' + f[0] + '" value="' + esc(f[2] || '') + '" placeholder="' + (prev || '') + '">' +
        '<div class="rng" data-rng="' + f[0] + '">' + (prev ? '이전 ' + prev : '이전 기록 없음') + '</div>' +
        '<div class="bar"><div class="fill" style="width:0"></div></div></div>';
    });
    html += '</div>';
    html += '<div id="bcVerdict" style="margin:12px 0"></div>' +
      '<label class="f"><span class="l">메모 (월말 특이사항·보정 사유)</span><textarea id="bcMemo">' + esc(t.메모 || '') + '</textarea></label>' +
      '<div class="row"><button class="btn primary" id="bcSave">저장</button>' +
      '<button class="btn ghost" id="bcSaveGo">저장 → 리포트</button></div>';
    $('#view').innerHTML = html;

    function judge() {
      var v2 = read();
      var notes = [], level = 0;
      function chk(lbl, val, rg, warnOnly) {
        if (val === '' || isNaN(val)) return;
        val = +val;
        if (val < rg[0]) { notes.push(lbl + ' ' + val + ' 낮음'); level = Math.max(level, warnOnly ? 1 : 2); }
        if (val > rg[1]) { notes.push(lbl + ' ' + val + ' 높음'); level = Math.max(level, warnOnly ? 1 : 2); }
      }
      chk('체온', v2.체온, r.temp, false); chk('심박', v2.심박, r.hr, true);
      chk('호흡', v2.호흡, r.rr, true); chk('맥박', v2.맥박, r.pulse, true);
      if (v2.CRT !== '' && !isNaN(v2.CRT)) {
        if (+v2.CRT >= 3) { notes.push('CRT 3초 이상'); level = 2; }
        else if (+v2.CRT > r.crt[1]) { notes.push('CRT 높음'); level = Math.max(level, 1); }
      }
      if (v2.호흡 !== '' && +v2.호흡 > 40) level = 2;
      var verdict = level === 0 ? '정상' : level === 1 ? '주의' : '병원상담';
      var el = $('#bcVerdict');
      el.innerHTML = '<div class="verdict ' + verdict + '">' + verdict + '<span style="font-weight:400;font-size:12px">' +
        (notes.length ? notes.join(' · ') : '정상 범위 안에 있습니다.') + '</span></div>';
      $$('.bc-item').forEach(function (item) {
        var k = item.querySelector('input').getAttribute('data-k');
        var rg = { '체온': r.temp, '심박': r.hr, '호흡': r.rr, '맥박': r.pulse, 'CRT': r.crt }[k];
        var fill = item.querySelector('.fill');
        if (!rg) { fill.style.width = '0'; return; }
        var val = item.querySelector('input').value;
        if (val === '') { fill.style.width = '0'; return; }
        var p = Math.max(0, Math.min(1, (val - rg[0] * 0.85) / (rg[1] * 1.15 - rg[0] * 0.85)));
        fill.style.width = (p * 100) + '%';
        fill.className = 'fill' + (+val < rg[0] || +val > rg[1] ? ' bad' : '');
        var dd = item.querySelector('.rng');
        var prev = d.prev ? d.prev[k] : '';
        if (prev !== '' && prev !== undefined && val !== '') {
          var delta = (+val - +prev).toFixed(1);
          dd.innerHTML = '이전 ' + prev + ' · <b style="color:' + (Math.abs(delta) > 0 ? '#C80808' : '#4F4F4F') + '">' + (delta > 0 ? '+' : '') + delta + '</b>';
        }
      });
    }
    function read() {
      var o = {};
      $$('#bcF input').forEach(function (i) { o[i.getAttribute('data-k')] = i.value; });
      return o;
    }
    $('#bcF').addEventListener('input', judge);
    judge();
    var save = function (goReport) {
      var vals = read();
      if (!vals.체온) { toast('체온은 필수입니다.'); return; }
      var payload = { dog_id: dogId, date: d.date, 메모: $('#bcMemo').value };
      Object.keys(vals).forEach(function (k) { payload[k] = vals[k]; });
      api('body_save', payload).then(function (res) {
        if (!res) return;
        toast('저장됨 · 판정 ' + res.판정);
        if (goReport) location.hash = '#/report/' + res.report_id;
        else viewBodyForm(dogId);
      }).catch(function () {});
    };
    $('#bcSave').onclick = function () { save(false); };
    $('#bcSaveGo').onclick = function () { save(true); };
  });
}

/* 9. 리포트 */
function viewReport(logId) {
  var v = $('#view');
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  api('report', { id: logId }).then(function (d) {
    if (!d) return;
    var r = d.report;
    var html = pageHead(r.dog + ' 리포트', dateKo(r.날짜) + ' · ' + r.템플릿,
      '<a class="btn sm" href="#/media/board">상황판</a>');
    html += '<div class="card"><div class="card-t"><span class="dot"></span>승인 상태</div>' +
      '<div class="row"><span class="chip ' + (r.승인상태 === 'approved' || r.승인상태 === 'sent' ? 'ok' : r.승인상태 === 'rejected' ? 'bad' : 'warn') + '">' +
      esc(r.승인상태) + '</span>' + (r.승인자 ? '<span class="muted">승인 ' + esc(r.승인자) + '</span>' : '') +
      (r.발송시각 ? '<span class="muted">발송 ' + esc(r.발송시각) + '</span>' : '') + '</div>' +
      '<div class="muted" style="margin-top:8px">승인 전에는 발송 버튼이 잠깁니다 (M9-6)</div></div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>본문</div>' +
      '<textarea id="rpBody" style="min-height:140px">' + esc(r.본문) + '</textarea>' +
      '<div class="grid g3" style="margin-top:10px">' +
      ['사진1', '사진2', '사진3'].map(function (k) {
        return '<label class="f"><span class="l">' + k + ' (URL 또는 파일)</span>' +
          '<input type="text" id="rp_' + k + '" value="' + esc(r[k]) + '" placeholder="업로드하면 자동 크롭·밝기 보정">' +
          '<input type="file" accept="image/*" data-photo="' + k + '" style="margin-top:6px;font-size:12px"></label>';
      }).join('') + '</div>' +
      '<div class="muted small">사진은 업로드 시 <b>자동 크롭(4:5) + 자동 밝기 보정</b>이 적용됩니다.</div>' +
      '<label class="f"><span class="l">발송 채널</span><select id="rpCh">' +
      ['링크복사', '문자', '알림톡', '대면', '포털'].map(function (c) {
        return '<option' + (r.채널 === c ? ' selected' : '') + '>' + c + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row"><button class="btn" id="rpSave">저장</button>' +
      (d.canApprove ? '<button class="btn magenta" id="rpApprove">승인</button>' : '') +
      '<button class="btn primary" id="rpSend" ' + (r.승인상태 === 'approved' ? '' : 'disabled') + '>발송</button></div></div>';
    $('#view').innerHTML = html;
    /* v1.7.0 — 보호자 리포트 초안에 오늘의 훈련 블록 */
    if (typeof v170ReportTrain === 'function') v170ReportTrain(r);
    $$('[data-photo]').forEach(function (inp) {
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) return;
        var key = inp.getAttribute('data-photo');
        toast('자동 크롭·밝기 보정 중…');
        processImage(f, { ratio: '4:5', max: 420, quality: 0.6 }).then(function (res) {
          $('#rp_' + key).value = res.dataUrl;
          toast(key + ' 보정 완료 (' + res.brightness + ')');
        }).catch(function (e) { toast(e.message); });
      };
    });
    $('#rpSave').onclick = function () {
      api('report_save', {
        report_id: r.report_id, 본문: $('#rpBody').value, 사진1: $('#rp_사진1').value,
        사진2: $('#rp_사진2').value, 사진3: $('#rp_사진3').value, 채널: $('#rpCh').value
      }).then(function (x) { if (x) toast('저장됨'); }).catch(function () {});
    };
    var ap = $('#rpApprove');
    if (ap) ap.onclick = function () {
      api('report_approve', { report_id: r.report_id, decision: 'approved' })
        .then(function () { toast('승인됨'); viewReport(logId); }).catch(function () {});
    };
    $('#rpSend').onclick = function () {
      api('report_send', { report_id: r.report_id, channel: $('#rpCh').value })
        .then(function (x) { if (x) { toast('발송 완료'); viewReport(logId); } }).catch(function () {});
    };
  });
}

/* 10. 영상 승인함 */
function viewMediaReview() {
  var v = $('#view');
  v.innerHTML = pageHead('영상·자료 승인함', '업무폰 메일로 온 검수 요청 · 선생님 한마디·⭐ 포토제닉까지 검수',
    '<a class="btn sm" href="#/media/board">상황판</a>') + '<div id="rvBody" class="empty">불러오는 중…</div>';
  api('media_review', {}).then(function (d) {
    if (!d) return;
    var canFb = !!(state.user && state.user.canLead);
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>승인 대기 ' + d.total + '건</div>';
    if (!d.pending.length) html += '<div class="empty">승인할 항목이 없습니다.</div>';
    d.pending.forEach(function (p) {
      var tb = p.코멘트 ? bubble({ 이름: p.촬영자정보.이름, 배지: p.촬영자정보.배지, 코멘트: p.코멘트, slotLabel: p.slotLabel, small: true, pink: true }) : '';
      html += '<div class="list-item" style="display:block">' +
        '<div class="row" style="gap:10px;align-items:flex-start;flex-wrap:nowrap">' +
          dogAva({ 이름: p.dog, 사진URL: p.사진URL }, { bg: '#0E7C66' }) +
          '<div style="flex:1;min-width:0"><div><b>' + esc(p.dog) + '</b> <span class="muted">' + esc(p.사업부) + ' · ' + esc(p.slotLabel) + ' · ' + esc(p.media_type) + '</span></div>' +
            '<div class="muted">촬영 ' + esc(p.촬영자정보.이름) + (p.촬영자정보.배지 ? '(' + esc(p.촬영자정보.배지) + ')' : '') +
            ' · 업로드 ' + esc(p.업로드시각) + (p.대기분 > 120 ? ' <b style="color:#C80808">(' + p.대기분 + '분 대기)</b>' : '') + '</div>' +
            (p.원본URL ? '<a class="small" href="' + esc(p.원본URL) + '" target="_blank" rel="noopener">원본 열기 ↗</a>' : '') + '</div>' +
          '<div class="row" style="gap:4px"><button class="btn sm primary" data-ap="' + esc(p.media_id) + '" data-dog="' + esc(p.dog_id) +
            '" data-date="' + esc(p.날짜) + '" data-slot="' + esc(p.slot) + '" data-star="' + esc(p.포토제닉) + '">승인</button>' +
          '<button class="btn sm" data-rj="' + esc(p.media_id) + '" data-dog="' + esc(p.dog_id) +
            '" data-date="' + esc(p.날짜) + '" data-slot="' + esc(p.slot) + '">반려</button></div>' +
        '</div>' +
        '<div style="margin-top:8px;padding-left:44px">' +
          '<label class="f" style="margin-bottom:6px"><span class="l">담당 선생님 한마디 (보호자에게 함께 발송)</span>' +
            '<textarea id="cm_' + esc(p.media_id) + '" rows="2" maxlength="90" placeholder="예: 오늘 처음으로 미끄럼틀 혼자 탔어요!">' + esc(p.코멘트) + '</textarea></label>' +
          starToggle('st_' + esc(p.media_id), p.포토제닉 === 'Y', p.canPhotogenic) +
          tb +
          feedbackBox(p) +
          (canFb ? '<button class="btn sm ghost" data-fb="' + esc(p.media_id) + '" data-dog="' + esc(p.dog) +
            '" data-cur="' + esc(p.내부피드백 || '') + '" style="margin-top:6px">✍️ 선생님 피드백 (내부)</button>' : '') +
        '</div></div>';
    });
    html += '</div>';
    $('#rvBody').outerHTML = html;
    $('#view').addEventListener('click', function (e) {
      var a = e.target.closest('[data-ap]'), r = e.target.closest('[data-rj]'), f = e.target.closest('[data-fb]');
      if (f) { feedbackModal(f.getAttribute('data-fb'), f.getAttribute('data-cur'), f.getAttribute('data-dog'), viewMediaReview); return; }
      if (!a && !r) return;
      var t = a || r, dog = t.getAttribute('data-dog'), dt = t.getAttribute('data-date'), slot = t.getAttribute('data-slot');
      if (a) {
        var id = a.getAttribute('data-ap');
        var cm = $('#cm_' + id) ? $('#cm_' + id).value : '';
        var star = readStar('st_' + id, a.getAttribute('data-star'));
        api('media_save', { dog_id: dog, date: dt, slot: slot, op: 'approve', 코멘트: cm, 포토제닉: star })
          .then(function () { toast('승인됨'); viewMediaReview(); }).catch(function () {});
      } else {
        var m = modal('<h3>반려 사유</h3><label class="f"><select id="rjR">' +
          ['흔들림', '견미검출', '사람노출', '길이초과', '동의없음', '기타'].map(function (x) { return '<option>' + x + '</option>'; }).join('') +
          '</select></label><button class="btn primary block" id="rjGo">반려</button><button class="btn ghost block" data-close="1" style="margin-top:8px">닫기</button>');
        m.querySelector('#rjGo').onclick = function () {
          api('media_save', { dog_id: dog, date: dt, slot: slot, op: 'reject', reason: m.querySelector('#rjR').value })
            .then(function () { toast('반려됨'); closeModal(); viewMediaReview(); }).catch(function () {});
        };
        m.querySelector('[data-close]').onclick = closeModal;
      }
    }, { once: true });
  });
}

/* 11. 영상피드 (옛 4슬롯 상황판 — 라우트 #/media/board 유지) */
function viewMediaBoard() {
  var dept = localStorage.getItem('petko_dept') || '유치원';
  var v = $('#view');
  v.innerHTML = pageHead('영상피드', '견 × 필수 슬롯 · 미촬영이 바로 보입니다',
    (state.user && state.user.canPhoto ? '<a class="btn sm" href="#/photogenic">⭐ 포토제닉</a>' : '') +
    dateNav('mbDate', state.date)) + '<div id="mbBody" class="empty">불러오는 중…</div>';
  bindDateNav('mbDate', viewMediaBoard);
  /* v1.6.12 — SWR: 캐시가 있으면 0ms 로 먼저 그리고, 새 값이 오면 그때 다시 그린다. */
  swr('media_board', { date: state.date, dept: dept }, function (d, meta) {
    if (!d) return;
    mbPaint(d, meta);
  });
  api('media_feedback_inbox', {}).then(function (inbox) {
    if (inbox) mbPaintInbox(inbox);
  }).catch(function () { });
}

/** 영상피드 표(캐시·실시간 공통). */
function mbPaint(d, meta) {
  var html = '<div class="row" style="margin-bottom:10px">' +
    d.depts.map(function (x) {
      return '<button class="chip' + (x === d.dept ? ' on' : '') + '" data-dept="' + esc(x) + '">' + esc(x) + '</button>';
    }).join('') +
    (meta && meta.cached ? '<span class="chip mini" style="margin-left:auto">캐시 · 즉시</span>' : '') + '</div>';
  html += '<div class="grid g4" style="margin-bottom:12px">' +
    stat('목표', d.target) + stat('미촬영', d.cards.미촬영, d.cards.미촬영 > 0) +
    stat('승인대기', d.cards.승인대기, d.cards.승인대기 > 0) + stat('완료율', d.완료율 + '%') + '</div>';
  html += '<div id="mbInbox"></div>';
  html += '<div class="card" style="padding:8px;overflow:auto"><table class="mx"><thead><tr><th style="text-align:left">견 / 담당</th>' +
    d.slotLabels.map(function (l) { return '<th>' + esc(l) + '</th>'; }).join('') + '<th>완료</th><th>다음 조치</th></tr></thead><tbody>';
  d.subjects.forEach(function (s) {
    html += '<tr><td class="dog"><div class="mx-dog">' + dogAva(s, { w: 30, h: 30, r: 8 }) + '<div style="min-width:0"><b>' + esc(s.이름) + '</b><div class="muted">' + esc(s.담당 || '-') + ' · ' + esc(s.사업부) +
      (s.canPhotogenic ? ' <span class="st" style="color:#C98A00">⭐가능</span>' : '') + '</div></div></div></td>';
    s.cells.forEach(function (c) {
      html += '<td><div class="slot ' + c.status + '" data-dog="' + esc(s.dog_id) + '" data-slot="' + esc(c.slot) + '" data-status="' + esc(c.status) + '">' +
        '<span class="s">' + esc(c.statusLabel) + '</span>' + (c.time ? '<span>' + esc(c.time) + '</span>' : '') +
        (c.na사유 ? '<span>' + esc(c.na사유) + '</span>' : '') +
        (c.코멘트 ? '<span class="cm">💬 한마디</span>' : '') +
        (c.포토제닉 === 'Y' ? '<span class="st">⭐ ' + esc(c.게시상태 || '후보') + '</span>' : '') +
        (c.내부피드백 ? '<span class="st" style="color:#8A6100">✍️ 피드백</span>' : '') + '</div></td>';
    });
    html += '<td><b>' + s.완료 + '/' + s.전체 + '</b></td><td class="muted" style="text-align:left">' + esc(s.다음조치) + '</td></tr>';
  });
  html += '</tbody></table></div>';
  var body = document.querySelector('#mbBody');
  if (!body) return;
  body.outerHTML = '<div id="mbBody">' + html + '</div>';
  /* 캐시→실시간 두 번 그려도 리스너가 겹치지 않게 onclick 으로 교체한다. */
  $('#view').onclick = function (e) {
    if (!document.querySelector('#mbBody')) return;
    var dp = e.target.closest('[data-dept]');
    if (dp) { localStorage.setItem('petko_dept', dp.getAttribute('data-dept')); viewMediaBoard(); return; }
    var cell = e.target.closest('.slot');
    if (!cell) return;
    var did = cell.getAttribute('data-dog'), slot = cell.getAttribute('data-slot');
    var s2 = d.subjects.filter(function (x) { return x.dog_id === did; })[0];
    var c2 = s2 ? s2.cells.filter(function (x) { return x.slot === slot; })[0] : null;
    if (s2 && c2) slotModal(s2, c2, d.dept);
  };
}

/** 선생님 피드백 카드 — 표는 다시 그리지 않고 이 자리만 갱신한다. */
function mbPaintInbox(inbox) {
  var box = document.querySelector('#mbInbox');
  if (!box) return;
  if (!inbox || !inbox.items || !inbox.items.length) { box.innerHTML = ''; return; }
  var html = '<div class="card" style="margin-bottom:12px;border-color:#F0D89A;background:#FFFDF7">' +
    '<div class="card-t"><span class="dot" style="background:#C98A00"></span>내가 받은 선생님 피드백 ' +
    '<span class="fb-tag">내부 전용 · 보호자 비노출</span>' +
    '<a class="btn sm ghost" style="margin-left:auto" href="#/tasks">내 업무</a></div>';
  inbox.items.slice(0, 3).forEach(function (it) {
    html += '<div class="fb-line"><div class="d">' + esc(String(it.날짜).substring(5)) + '</div><div style="flex:1">' +
      '<div><b>' + esc(it.dog || '개체') + '</b> <span class="muted small">' + esc(it.slotLabel) + '</span> ' +
      '<span class="who">' + esc(it.피드백작성자) + '</span></div>' +
      '<div class="small">' + esc(it.내부피드백) + '</div></div></div>';
  });
  if (inbox.items.length > 3) html += '<div class="muted small" style="margin-top:6px">외 ' + (inbox.items.length - 3) + '건 · 내 업무에서 전체 보기</div>';
  html += '</div>';
  box.innerHTML = html;
}

function slotModal(s, c, dept) {
  var dogId = s.dog_id, slot = c.slot, status = c.status;
  var head = '<h3>' + esc(s.이름) + ' · ' + esc(SLOT_LABEL(slot)) + ' <span class="chip">' + esc(statusLabel(status)) + '</span></h3>';
  var html = head;
  // 보호자 타임라인 미리보기 — 담당 선생님 말풍선(내부피드백은 여기 나오지 않는다)
  if (c.코멘트) {
    html += '<div class="tb-preview">보호자 타임라인에는 이렇게 보입니다</div>' +
      bubble({ 이름: (c.촬영자 && c.촬영자.이름) || c.코멘트작성자, 배지: c.촬영자 && c.촬영자.배지, 코멘트: c.코멘트, slotLabel: c.label });
  }
  if (c.내부피드백) html += feedbackBox(c);

  if (status === 'none' || status === 'rejected' || status === 'na') {
    html += '<div class="range-note" style="margin:10px 0">업로드하면 <b>자동 크롭 · 자동 음소거 · 밝기 보정</b>이 기본 적용됩니다.</div>' +
      '<label class="f"><span class="l">자료 종류</span><select id="msType"><option value="photo">사진 (자동 크롭·밝기 보정)</option><option value="video">영상 (자동 크롭·음소거·밝기 보정)</option></select></label>' +
      '<label class="f"><span class="l">자동 크롭 비율</span><select id="msRatio"><option value="4:5">4:5 (기본)</option><option value="1:1">1:1 정방</option><option value="원본">원본 비율</option></select></label>' +
      '<label class="f"><span class="l">파일 선택 (사진/영상)</span><input id="msFile" type="file" accept="image/*,video/*"></label>' +
      '<div id="msPrev"></div>' +
      '<label class="f" style="margin-top:8px"><span class="l">담당 선생님 한마디 (보호자에게 함께 발송)</span>' +
        '<textarea id="msCm" rows="2" maxlength="90" placeholder="예: 오늘 처음으로 미끄럼틀 혼자 탔어요!">' + esc(c.코멘트 || '') + '</textarea></label>' +
      '<div class="cm-count" id="msCmCnt">0/90</div>' +
      starToggle('st_' + esc(c.media_id || 'new'), c.포토제닉 === 'Y', s.canPhotogenic) +
      '<button class="btn primary block" id="msUp">업로드 · 자동 보정 · 승인요청</button>';
  }
  if (status === 'processing') {
    html += '<div class="muted" style="margin:10px 0 8px">자동 보정(크롭·음소거·밝기)이 진행 중입니다.</div>' +
      '<button class="btn primary block" id="msDone">보정 완료 → 승인 요청</button>';
  }
  if (status === 'pending') {
    html += '<label class="f" style="margin-top:10px"><span class="l">담당 선생님 한마디 (검수·수정 가능)</span>' +
        '<textarea id="msCm" rows="2" maxlength="90">' + esc(c.코멘트 || '') + '</textarea></label>' +
      '<div class="cm-count" id="msCmCnt">0/90</div>' +
      starToggle('st_' + esc(c.media_id || 'new'), c.포토제닉 === 'Y', s.canPhotogenic) +
      '<button class="btn primary block" id="msAp">승인</button><div style="height:8px"></div>' +
      '<button class="btn block" id="msRj">반려</button>';
  }
  if (status === 'approved') {
    html += '<label class="f" style="margin-top:10px"><span class="l">담당 선생님 한마디</span>' +
        '<textarea id="msCm" rows="2" maxlength="90">' + esc(c.코멘트 || '') + '</textarea></label>' +
      '<div class="cm-count" id="msCmCnt">0/90</div>' +
      starToggle('st_' + esc(c.media_id || 'new'), c.포토제닉 === 'Y', s.canPhotogenic) +
      '<button class="btn primary block" id="msSend">보호자 발송</button><div style="height:8px"></div>' +
      '<button class="btn block" id="msCmSave">한마디·⭐ 저장</button>';
  }
  if (status === 'sent' && (state.user && (state.user.canLead || c.촬영자 && c.촬영자.이름 === state.user.이름))) {
    html += '<label class="f" style="margin-top:10px"><span class="l">담당 선생님 한마디</span>' +
        '<textarea id="msCm" rows="2" maxlength="90">' + esc(c.코멘트 || '') + '</textarea></label>' +
      '<div class="cm-count" id="msCmCnt">0/90</div>' +
      '<button class="btn block" id="msCmSave">한마디 저장</button>';
  }
  if ((state.user && state.user.canLead) && c.media_id) {
    html += '<div style="height:8px"></div><button class="btn block" id="msFb" style="border-color:#F0D89A;background:#FFFAEF;color:#8A6100">✍️ 선생님 피드백 (내부 전용)</button>';
  }
  html += '<div style="height:8px"></div><button class="btn ghost block" id="msNa">해당없음(사유)</button>' +
    '<div class="foot"><button class="btn ghost block" data-close="1">닫기</button></div>';
  var m = modal(html);
  var done = function (msg) { toast(msg); closeModal(); viewMediaBoard(); };
  var bind = function (id, fn) { var b = m.querySelector('#' + id); if (b) b.onclick = fn; };
  var picked = null, processed = null;
  var cmIn = m.querySelector('#msCm'), cmCnt = m.querySelector('#msCmCnt');
  var readCm = function () { return cmIn ? cmIn.value.trim() : ''; };
  if (cmIn && cmCnt) {
    var sync = function () { cmCnt.textContent = cmIn.value.length + '/90'; cmCnt.className = 'cm-count' + (cmIn.value.length > 90 ? ' over' : ''); };
    cmIn.addEventListener('input', sync); sync();
  }
  var starEl = m.querySelector('#st_' + (c.media_id || 'new'));
  var starVal = function () { if (!starEl) return ''; return starEl.checked ? 'Y' : (c.포토제닉 === 'Y' ? 'N' : ''); };

  var fileIn = m.querySelector('#msFile');
  if (fileIn) fileIn.onchange = function () {
    var f = fileIn.files[0];
    if (!f) return;
    picked = f;
    processed = null;
    var type = f.type.indexOf('video') >= 0 ? 'video' : 'photo';
    m.querySelector('#msType').value = type;
    var prev = m.querySelector('#msPrev');
    if (type === 'photo') {
      prev.innerHTML = '<div class="muted">자동 크롭·밝기 보정 중…</div>';
      processImage(f, { ratio: m.querySelector('#msRatio').value }).then(function (r) {
        processed = r;
        prev.innerHTML = '<img src="' + r.dataUrl + '" style="width:100%;border-radius:10px;border:1px solid #E7E7E7">' +
          '<div class="row" style="gap:6px;margin-top:6px"><span class="chip ok">자동 크롭 ' + esc(r.ratio) + '</span>' +
          '<span class="chip ok">밝기 ' + esc(r.brightness) + '</span><span class="chip">' + r.w + '×' + r.h + '</span></div>';
      }).catch(function (e) { prev.innerHTML = '<div class="chip bad">' + esc(e.message) + '</div>'; });
    } else {
      var vp = videoPipeline(f);
      prev.innerHTML = '<div class="small">' + esc(vp.name) + ' · ' + Math.round(vp.bytes / 1024) + 'KB</div>' + pipelineChips(vp.steps);
    }
  };

  bind('msUp', function () {
    var type = m.querySelector('#msType').value;
    var ratio = m.querySelector('#msRatio') ? m.querySelector('#msRatio').value : '4:5';
    if (!picked && !processed) { toast('파일을 먼저 선택해 주세요.'); return; }
    if (type === 'photo' && !processed) { toast('사진 보정이 끝날 때까지 잠시만 기다려 주세요.'); return; }
    var cm = readCm(), star = starVal();
    var payload = { dog_id: dogId, date: state.date, slot: slot, op: 'upload', dept: dept, media_type: type,
                    url: picked ? picked.name : '', 자동크롭: true, 자동음소거: true, 밝기보정: true, 비율: ratio,
                    코멘트: cm, 포토제닉: star };
    api('media_save', payload).then(function (r) {
      if (!r) return;
      toast('업로드 완료 · 자동 보정 중');
      setTimeout(function () {
        api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'done', media_type: type,
          url: picked ? picked.name : '', result_url: processed ? processed.dataUrl : '', 비율: ratio,
          밝기값: processed ? processed.brightness : '자동', 코멘트: cm, 포토제닉: star })
          .then(function (r2) { if (r2) done('자동 보정 완료 · 승인요청 메일 발송'); }).catch(function () {});
      }, type === 'photo' ? 500 : 1400);
    }).catch(function () {});
  });
  bind('msDone', function () {
    api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'done' })
      .then(function (r) { if (r) done('보정 완료 · 승인요청 메일 발송'); }).catch(function () {});
  });
  bind('msAp', function () {
    api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'approve', 코멘트: readCm(), 포토제닉: starVal() })
      .then(function (r) { if (r) done('승인됨'); }).catch(function () {});
  });
  bind('msCmSave', function () {
    api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'comment', 코멘트: readCm() })
      .then(function (r) { if (r) done('한마디 저장'); }).catch(function () {});
  });
  bind('msRj', function () {
    var r = prompt('반려 사유 (흔들림/견미검출/사람노출/길이초과/동의없음/기타)', '흔들림');
    if (!r) return;
    api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'reject', reason: r })
      .then(function (x) { if (x) done('반려됨'); }).catch(function () {});
  });
  bind('msSend', function () {
    var cm = readCm();
    var saveCm = (c.코멘트 !== cm) ? api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'comment', 코멘트: cm }) : Promise.resolve();
    saveCm.then(function () {
      api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'send' })
        .then(function (r) { if (r) done('보호자 발송 완료'); }).catch(function () {});
    }).catch(function () {});
  });
  bind('msFb', function () {
    feedbackModal(c.media_id, c.내부피드백, s.이름, viewMediaBoard);
  });
  bind('msNa', function () {
    var r = prompt('해당없음 사유 (예: 훈련 미실시, 휴원)', '');
    if (!r) return;
    api('media_save', { dog_id: dogId, date: state.date, slot: slot, op: 'na', na사유: r })
      .then(function (x) { if (x) done('해당없음 처리'); }).catch(function () {});
  });
  m.querySelector('[data-close]').onclick = closeModal;
}
function SLOT_LABEL(s) { return ({ V1: '1차영상', V2: '2차영상·사진', TR: '훈련영상', MEAL: '밥영상', CLOSE: '마감영상' })[s] || s; }
function statusLabel(s) { return ({ none: '미촬영', processing: '보정중', pending: '승인대기', approved: '승인', rejected: '반려', sent: '발송완료', na: '해당없음' })[s] || s; }

/* 11-2. ⭐ 포토제닉 후보함 (마케팅·경영지원·팀장) */
function viewPhotogenic() {
  var cur = state.pgStatus || '전체';
  var v = $('#view');
  v.innerHTML = pageHead('⭐ 포토제닉 후보함', '게시 후보 · 촬영동의·SNS동의가 확인된 자료만 모입니다',
    '<a class="btn sm" href="#/media/board">영상피드</a><a class="btn sm" href="#/media/review">승인함</a>') +
    '<div id="pgBody" class="empty">불러오는 중…</div>';
  api('photogenic', { 게시상태: cur }).then(function (d) {
    if (!d) return;
    var c = d.counts, idx = {};
    d.items.forEach(function (it) { idx[it.media_id] = it; });
    var html = '<div class="grid g4" style="margin-bottom:12px">' +
      stat('후보', c.후보) + stat('게시완료', c.게시완료) + stat('보류', c.보류) + stat('동의 철회 제외', c.제외, c.제외 > 0) + '</div>';
    html += '<div class="row" style="margin-bottom:12px">' +
      ['전체', '후보', '게시완료', '보류'].map(function (x) {
        var n = x === '전체' ? c.전체 : c[x];
        return '<button class="chip' + (x === d.게시상태 ? ' on' : '') + '" data-st="' + esc(x) + '">' + esc(x) + ' ' + n + '</button>';
      }).join('') +
      '<input id="pgQ" type="search" placeholder="개체 이름 검색" style="flex:1;min-width:130px;max-width:220px">' +
      '<a class="btn sm ghost" style="margin-left:auto" href="https://www.instagram.com/" target="_blank" rel="noopener">인스타 열기 ↗</a></div>';
    if (!d.items.length) {
      html += '<div class="card empty">아직 ⭐ 포토제닉으로 올린 자료가 없습니다.<br>' +
        '영상피드 업로드·승인 화면에서 <b>⭐ 포토제닉 추천</b>을 체크하면 여기로 모입니다.</div>';
    } else {
      html += '<div class="pg-grid">';
      d.items.forEach(function (it) {
        var thumb = (it.결과URL && /^(https?:|data:image)/.test(it.결과URL))
          ? '<img src="' + esc(it.결과URL) + '" alt="' + esc(it.dog) + '">'
          : '<div class="ph"><span class="big">' + (it.media_type === 'photo' ? '📷' : '🎬') + '</span>' +
            esc(it.slotLabel) + '<br><span style="opacity:.65">' + esc(it.날짜) + '</span></div>';
        html += '<div class="pg-card" data-name="' + esc(it.dog + ' ' + it.견종 + ' ' + it.slotLabel) + '">' +
          '<div class="pg-thumb">' + thumb +
            '<span class="pg-slot">' + esc(it.slotLabel) + '</span>' +
            '<span class="pg-star">⭐ ' + esc(it.게시상태 || '후보') + '</span></div>' +
          '<div class="pg-body">' +
            '<div class="pg-name">' + esc(it.dog) + ' <span>' + esc(it.견종) + ' · ' + esc(it.사업부) + '</span></div>' +
            '<div class="pg-meta">' + esc(it.날짜) + ' · 보호자 ' + esc(it.보호자 || '-') + '<br>촬영 ' + esc(it.촬영자.이름) +
              (it.촬영자.배지 ? '(' + esc(it.촬영자.배지) + ')' : '') +
              (it.게시일시 ? ' · 게시 ' + esc(String(it.게시일시).substring(0, 10)) : '') + '</div>' +
            '<div class="pg-tags"><span class="chip ok" style="font-size:10.5px;padding:2px 7px">촬영동의 Y</span>' +
              '<span class="chip ok" style="font-size:10.5px;padding:2px 7px">SNS동의 Y</span>' +
              (it.media_type ? '<span class="chip" style="font-size:10.5px;padding:2px 7px">' + (it.media_type === 'photo' ? '사진' : '영상') + '</span>' : '') + '</div>' +
            (it.코멘트
              ? bubble({ 이름: it.코멘트작성자 || it.촬영자.이름, 배지: it.촬영자.배지, 코멘트: it.코멘트, small: true })
              : '<div class="muted small">선생님 한마디가 없습니다</div>') +
            (d.canFeedback ? '<div class="pg-fb">' + feedbackBox(it) + '</div>' : '') +
            '<div class="pg-acts">' +
              ['후보', '게시완료', '보류'].map(function (s2) {
                return '<button class="btn sm' + (it.게시상태 === s2 ? ' on' : '') + '" data-set="' + esc(it.media_id) + '" data-to="' + esc(s2) + '">' + esc(s2) + '</button>';
              }).join('') +
              '<button class="btn sm ghost" data-copy="' + esc(it.media_id) + '">문구 복사</button>' +
              (d.canFeedback ? '<button class="btn sm ghost" data-fb="' + esc(it.media_id) + '" data-dog="' + esc(it.dog) + '" data-cur="' + esc(it.내부피드백 || '') + '">✍️ 피드백</button>' : '') +
              '<button class="btn sm ghost" data-unstar="' + esc(it.media_id) + '">⭐ 해제</button>' +
            '</div></div></div>';
      });
      html += '</div>';
    }
    $('#pgBody').outerHTML = html;
    var q = $('#pgQ');
    if (q) q.addEventListener('input', function () {
      var kw = q.value.trim();
      $$('.pg-card').forEach(function (card) {
        card.style.display = (!kw || card.getAttribute('data-name').indexOf(kw) >= 0) ? '' : 'none';
      });
    });
    $('#view').addEventListener('click', function (e) {
      var st = e.target.closest('[data-st]');
      if (st) { state.pgStatus = st.getAttribute('data-st'); viewPhotogenic(); return; }
      var set = e.target.closest('[data-set]');
      if (set) {
        var to = set.getAttribute('data-to');
        api('photogenic_set', { media_id: set.getAttribute('data-set'), 게시상태: to })
          .then(function (r) { if (r) { toast('게시 상태 → ' + to); viewPhotogenic(); } }).catch(function () {});
        return;
      }
      var un = e.target.closest('[data-unstar]');
      if (un) {
        api('photogenic_set', { media_id: un.getAttribute('data-unstar'), 포토제닉: 'N' })
          .then(function (r) { if (r) { toast('⭐ 포토제닉 해제'); viewPhotogenic(); } }).catch(function () {});
        return;
      }
      var cp = e.target.closest('[data-copy]');
      if (cp) {
        var it = idx[cp.getAttribute('data-copy')];
        if (!it) return;
        copyText(pgCaption(it)).then(function () { toast('게시 문구를 복사했습니다'); })
          .catch(function () { toast('복사 실패 — 길게 눌러 복사해 주세요'); });
        return;
      }
      var fb = e.target.closest('[data-fb]');
      if (fb) feedbackModal(fb.getAttribute('data-fb'), fb.getAttribute('data-cur'), fb.getAttribute('data-dog'), viewPhotogenic);
    }, { once: true });
  });
}

function pgCaption(it) {
  var tags = ['#펫코도니아', '#' + String(it.dog || '').replace(/\s/g, ''), '#' + String(it.사업부 || '유치원')];
  return '🐾 ' + (it.dog || '') + (it.코멘트 ? '\n' + it.코멘트 : '') + '\n\n' + tags.join(' ');
}
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t);
  return new Promise(function (resolve, reject) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta); resolve();
    } catch (e) { reject(e); }
  });
}

/* 12. 근무표 */
function viewShift() {
  var month = state.shiftMonth || monthOf(state.date);
  var v = $('#view');
  v.innerHTML = pageHead('근무표', month + ' · 케어 주3일(08:00~21:30 / 격주 12:00~21:30)', '<button class="btn sm" data-mv="-1">◀</button><button class="btn sm" data-mv="1">▶</button>' +
    (state.user && state.user.canBatch ? '<a class="btn sm primary" href="#/schedule">주간·월간 일괄 배치</a>' : '') +
    (state.user && state.user.canLead ? '<button class="btn sm" id="shGen">기본설정 배치</button><a class="btn sm" href="#/shift/edit">설정</a>' : '')) + '<div id="shBody" class="empty">불러오는 중…</div>';
  var genBtn = $('#shGen');
  if (genBtn) genBtn.onclick = function () { shiftGenModal(month); };
  $('#view').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mv]');
    if (!b) return;
    state.shiftMonth = shiftMonth(month, +b.getAttribute('data-mv'));
    viewShift();
  }, { once: true });
  api('shift_board', { month: month, tpl: 1 }).then(function (d) {
    if (!d) return;
    var cyc = d.순환 || {};
    var banner = '<div class="card" style="margin-bottom:10px"><div class="card-t"><span class="dot" style="background:#1F1F1F"></span>화·수·목 밀어내기 순환' +
      (cyc.기준순환 ? '<span class="chip">' + esc(cyc.기준순환) + '</span><span class="muted small">기준주 ' + esc(cyc.기준주) + ' · ' + esc(cyc.단위) + ' 단위</span>' : '') +
      (state.user && state.user.canAdmin ? '<button class="btn sm" id="shCycleNext" style="margin-left:auto">다음 순환 →</button>' : '') + '</div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap">' + (d.주차 || []).map(function (w) {
        return '<span class="chip' + (w.경고 ? ' warn' : '') + '"' + (w.경고 ? ' title="' + esc(w.경고) + '"' : '') + '>' +
          esc(String(w.주시작).substring(5)) + '~ <b>' + esc(w.순환) + '</b> 앞 ' + esc(w.앞팀) + ' / 뒤 ' + esc(w.뒤팀) + ' · 제외 ' + esc(w.제외팀) + (w.경고 ? ' ⚠' : '') + '</span>';
      }).join('') + '</div></div>';
    var html = banner + '<div class="shift-wrap"><table class="shift"><thead><tr><th class="name">직원</th>';
    d.days.forEach(function (day) {
      html += '<th class="' + (day === todayStr() ? 'today' : '') + '">' + (+day.substring(8, 10)) + '<div>' + weekdayKo(day) + '</div></th>';
    });
    html += '</tr></thead><tbody>';
    d.people.forEach(function (p) {
      html += '<tr><td class="name"><b>' + esc(p.이름) + '</b><div class="muted">' + esc(p.팀 || p.파트) + '</div></td>';
      d.days.forEach(function (day) {
        var cell = d.grid[p.staff_id + '|' + day];
        var cls = !cell ? 'empty' : (['휴', '연차', '병가', '공가', '동원', '교육'].indexOf(cell.code) >= 0 ? 'off' : '');
        var style = cell && cls !== 'off' ? 'background:' + cell.색상 : '';
        html += '<td class="' + (day === todayStr() ? 'today' : '') + '"><span class="cell ' + cls + '"' + (cell && cell.순환 ? ' title="' + esc('밀어내기 ' + cell.순환 + ' ' + (cell.위치 === '앞' ? '앞조' : '뒷조')) + '"' : '') + ' style="' + style + '">' +
          (cell ? esc(cell.code) : '·') + '</span></td>';
      });
      html += '</tr>';
    });
    html += '</tbody></table></div><div class="legend" style="margin-top:10px">' +
      d.codes.slice(0, 11).map(function (c) {
        return '<span><i style="background:' + c.색상 + '"></i>' + esc(c.code) + ' ' + esc(c.명칭) + '</span>';
      }).join('') + '</div>';
    $('#shBody').outerHTML = html;
    var nxt = $('#shCycleNext');
    if (nxt) nxt.onclick = function () {
      if (!confirm('화·수·목 밀어내기 순환을 다음으로 옮길까요? (AB→BC→CA) 이번 주 월요일이 기준주로 저장됩니다.')) return;
      api('shift_cycle', { op: 'next', date: state.date }).then(function (r) {
        if (!r) return;
        toast('순환 변경 → ' + (r.변경 || (r.순환 || {}).기준순환 || ''));
        viewShift();
      }).catch(function (e) { toast(e.message || '순환 변경 실패'); });
    };
  });
}

function shiftGenModal(month) {
  api('shift_defaults', { month: month }).then(function (d) {
    if (!d) return;
    var set = d.설정 || {};
    var head = '<div class="range-note" style="margin-bottom:8px">화·수·목은 <b>밀어내기 순환 ' + esc(set.현재순환 || 'AB') + '</b>(기준주 ' + esc(set.기준주 || '') + ' · ' + esc(set.단위 || '주') + ' 단위)' +
      ' — 앞조 08:00~21:30 <b>케F/책O</b>, 뒷조 오후합류 <b>케M/책M</b>. 금·토·일·월은 <b>고정파트</b>(근무요일 기반' + (set.팀장포함 ? '' : ' · 팀장급 제외') + ').</div>';
    var weeks = '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + (d.주차 || []).map(function (w) {
      return '<span class="chip' + (w.경고 ? ' warn' : '') + '"' + (w.경고 ? ' title="' + esc(w.경고) + '"' : '') + '>' +
        esc(String(w.주시작).substring(5)) + ' <b>' + esc(w.순환) + '</b> 앞 ' + esc(w.앞팀) + ' / 뒤 ' + esc(w.뒤팀) + ' · 제외 ' + esc(w.제외팀) + (w.경고 ? ' ⚠' : '') + '</span>';
    }).join('') + '</div>';
    var preview = (d.rows || []).slice(0, 40).map(function (r) {
      var badge = r.구분 === '순환' ? ('순환 ' + r.순환 + ' ' + (r.위치 === '앞' ? '앞' : '뒤')) : (r.구분 === '고정' ? '고정' : '기본');
      return '<div class="list-item"><b>' + esc(r.이름) + (r.경고 ? ' ⚠' : '') + '</b><span class="muted small">' + esc(r.팀 || '') + ' · ' + esc(badge) + '</span>' +
        '<span class="chip" style="margin-left:auto">' + esc(r.날짜.substring(5)) + '(' + esc(r.요일) + ') ' + esc(r.코드) + '</span></div>';
    }).join('');
    var short = (d.부족 || []).slice(0, 12).map(function (s) {
      return '<div class="list-item"><b>' + esc(s.날짜.substring(5)) + '(' + esc(s.요일) + ')</b>' +
        '<span class="muted small">' + esc(s.사유) + ' · ' + s.인원 + '/' + s.최소 + '</span>' +
        '<span class="chip warn" style="margin-left:auto">' + ((s.후보 || []).length ? '로트 후보 ' + esc(s.후보.map(function (x) { return x.이름; }).join('·')) : '후보 없음') + '</span></div>';
    }).join('');
    var m = modal('<h3>기본 근무표 배치 · ' + esc(month) + '</h3>' + head + weeks +
      '<div class="muted" style="margin-bottom:8px">이번 달 <b>' + (d.rows || []).length + '건</b>을 계산했고, 빈 날짜 <b>' + (d.신규건수 || 0) + '건</b>만 채번합니다(기존 근무표는 유지).</div>' +
      preview + ((d.rows || []).length > 40 ? '<div class="muted small">외 ' + (d.rows.length - 40) + '건</div>' : '') +
      (short ? '<div class="card-t" style="margin-top:10px">인원 부족·로트 제안</div>' + short : '<div class="muted small" style="margin-top:10px">인원 부족 없음</div>') +
      '<button class="btn primary block" id="genGo" style="margin-top:10px">빈 날짜에 반영</button>');
    m.querySelector('#genGo').onclick = function () {
      api('shift_gen', { month: month, apply: '1' }).then(function (r) {
        if (!r) return;
        toast('기본 근무표 ' + r.written + '건 반영');
        closeModal(); viewShift();
      }).catch(function (e) { toast(e.message || '실패'); });
    };
  }).catch(function (e) { toast(e.message || '불러오기 실패'); });
}

function shiftMonth(month, delta) {
  var p = month.split('-'), d = new Date(+p[0], +p[1] - 1 + delta, 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
}

/* 13. 근무표 설정 */
function viewShiftEdit() {
  if (!(state.user && state.user.canLead)) {
    $('#view').innerHTML = pageHead('근무표 설정', '권한이 없습니다') +
      '<div class="empty">근무표 편성·저장은 <b>팀장 · 실장 · 센터장 · 운영총괄</b>만 할 수 있습니다. 근무표는 <a href="#/shift">보드</a>에서 열람할 수 있습니다.</div>';
    return;
  }
  var month = state.shiftMonth || monthOf(state.date);
  var v = $('#view');
  v.innerHTML = pageHead('근무표 설정', month + ' · 셀을 눌러 슬롯 변경',
    '<a class="btn sm" href="#/shift">보드</a>') + '<div id="seBody" class="empty">불러오는 중…</div>';
  api('shift_board', { month: month }).then(function (d) {
    if (!d) return;
    var html = '<div class="shift-wrap"><table class="shift"><thead><tr><th class="name">직원</th>';
    d.days.forEach(function (day) { html += '<th class="' + (day === todayStr() ? 'today' : '') + '">' + (+day.substring(8, 10)) + '</th>'; });
    html += '</tr></thead><tbody>';
    d.people.forEach(function (p) {
      html += '<tr><td class="name"><b>' + esc(p.이름) + '</b><div class="muted">' + esc(p.등급) + '</div></td>';
      d.days.forEach(function (day) {
        var cell = d.grid[p.staff_id + '|' + day];
        html += '<td><span class="cell ' + (!cell ? 'empty' : '') + '" style="' + (cell ? 'background:' + cell.색상 : '') + '" ' +
          'data-cell="' + esc(p.staff_id) + '|' + esc(day) + '">' + (cell ? esc(cell.code) : '+') + '</span></td>';
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    $('#seBody').outerHTML = html;
    $('#view').addEventListener('click', function (e) {
      var c = e.target.closest('[data-cell]');
      if (!c) return;
      var parts = c.getAttribute('data-cell').split('|');
      var m = modal('<h3>' + esc(parts[1]) + ' 근무코드</h3><div class="grid g3" id="cdPick">' +
        d.codes.map(function (x) {
          return '<button class="chip" data-code="' + esc(x.code) + '" style="justify-content:center">' + esc(x.code) + '</button>';
        }).join('') + '</div><div class="muted" style="margin-top:10px">G0는 케O·케M 배정이 차단되고, 승인 없는 운전·책임 슬롯도 차단됩니다.</div>');
      m.querySelector('#cdPick').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-code]');
        if (!b) return;
        api('shift_save', { date: parts[1], staff_id: parts[0], code: b.getAttribute('data-code') })
          .then(function (r) { if (r) { toast('저장 · ' + r.승인검증); closeModal(); viewShiftEdit(); } }).catch(function () {});
      });
    }, { once: true });
  });
}

/* 14. 내 근무 */
function viewShiftMe() {
  var v = $('#view');
  v.innerHTML = pageHead('내 근무', '이번 주·다음 주 · 연차 잔여') + '<div id="smBody" class="empty">불러오는 중…</div>';
  api('shift_me', {}).then(function (d) {
    if (!d) return;
    var html = '<div class="grid g3" style="margin-bottom:12px">' +
      stat('연차 부여', d.leave.부여) + stat('사용', d.leave.사용) + stat('잔여', d.leave.잔여, d.leave.잔여 <= 2) + '</div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>근무 (주 시작 ' + esc(d.weekStart) + ')</div>';
    if (!d.shifts.length) html += '<div class="empty">배정된 근무가 없습니다.</div>';
    d.shifts.forEach(function (s) {
      html += '<div class="list-item"><div class="muted" style="width:96px">' + esc(s.날짜.substring(5)) + '(' + esc(s.요일) + ')</div>' +
        '<div style="flex:1"><b>' + esc(s.코드) + '</b> <span class="muted">' + esc(s.시작 || '') + (s.시작 ? '~' + esc(s.종료) : '') + '</span></div></div>';
    });
    html += '</div><div class="card"><div class="card-t"><span class="dot"></span>승인된 슬롯</div>' +
      '<div class="row">' + String(d.slots || '').split(',').filter(Boolean).map(function (s) {
        return '<span class="chip">' + esc(s.trim()) + '</span>';
      }).join('') + '</div><div class="muted" style="margin-top:8px">운용등급 ' + esc(d.등급) + '</div></div>';
    $('#smBody').outerHTML = html;
  });
}

/* 15. 연차 신청 */
function viewLeaveNew() {
  var v = $('#view');
  v.innerHTML = pageHead('연차 신청', '취업규칙 별지 제1호서식 · 27일 이후에도 신청 가능') +
    '<div class="card"><div class="grid g2">' +
    '<label class="f"><span class="l">유형</span><select id="lvType"><option>연차</option><option>반차</option><option>병가</option><option>공가</option><option>동원(무차감)</option></select></label>' +
    '<label class="f"><span class="l">사용일수</span><input id="lvDays" type="number" step="0.5" value="1"></label>' +
    '<label class="f"><span class="l">시작일</span><input id="lvStart" type="date" value="' + state.date + '"></label>' +
    '<label class="f"><span class="l">종료일</span><input id="lvEnd" type="date" value="' + state.date + '"></label>' +
    '</div>' +
    '<label class="f"><span class="l">사유</span><input id="lvReason" type="text" placeholder="예: 가족 행사"></label>' +
    '<div class="dotline"></div>' +
    '<div class="card-t"><span class="dot"></span>대체근무자 후보</div><div id="lvCand" class="empty">기간을 고르면 후보를 찾습니다.</div>' +
    '<label class="f" style="margin-top:10px"><input type="checkbox" id="lvNoSub"> <span class="small">대체자 미확보 — 회사 배치 조정 요청</span></label>' +
    '<div id="lvOut" class="muted"></div>' +
    '<button class="btn primary block" id="lvGo" style="margin-top:10px">신청</button>' +
    '<button class="btn ghost block" id="lvPrint" style="margin-top:8px">신청서 미리보기(인쇄)</button>' +
    '</div>';
  var chosen = '';
  var loadCand = function () {
    var start = $('#lvStart').value, end = $('#lvEnd').value || start;
    api('leave_candidates', { start: start, end: end }).then(function (d) {
      if (!d) return;
      var html = '<div class="small muted" style="margin-bottom:8px">잔여 연차 ' + d.myBalance.잔여 + '일</div>';
      fieldStaff(d.candidates || []).slice(0, 3).forEach(function (c) {
        html += '<label class="list-item" style="cursor:pointer"><input type="radio" name="sub" value="' + esc(c.staff_id) + '" style="width:auto"> ' +
          '<div style="flex:1"><b>' + esc(c.이름) + '</b> <span class="muted">' + esc(c.파트) + ' · ' + esc(c.등급) +
          (c.근무중 ? ' · 당일 근무' : ' · 당일 휴무') + '</span></div>' +
          '<span class="chip ' + (c.추천 ? 'pink' : '') + '">대체 ' + c.대체횟수 + '회</span></label>';
      });
      $('#lvCand').outerHTML = '<div id="lvCand">' + html + '</div>';
      $('#lvCand').addEventListener('change', function (e) {
        chosen = e.target.value; $('#lvNoSub').checked = false;
      });
    });
  };
  $('#lvStart').onchange = loadCand; $('#lvEnd').onchange = loadCand;
  loadCand();
  $('#lvNoSub').onchange = function () { if (this.checked) { chosen = ''; $$('input[name=sub]').forEach(function (r) { r.checked = false; }); } };
  $('#lvGo').onclick = function () {
    var p = {
      type: $('#lvType').value, start: $('#lvStart').value, end: $('#lvEnd').value,
      days: $('#lvDays').value, reason: $('#lvReason').value, substitute_id: chosen,
      sub_date: $('#lvEnd').value, sub_start: '08:00', sub_end: '20:00'
    };
    api('leave_new', p).then(function (r) {
      if (!r) return;
      $('#lvOut').innerHTML = '<div class="chip ' + (r.기한경과 ? 'warn' : 'ok') + '">' + esc(r.상태) + '</div> ' + esc(r.안내);
      toast('신청 접수 · ' + r.상태);
    }).catch(function () {});
  };
  $('#lvPrint').onclick = function () { printLeave({ type: $('#lvType').value, start: $('#lvStart').value, end: $('#lvEnd').value, days: $('#lvDays').value, reason: $('#lvReason').value, sub: chosen }); };
}

function printLeave(o) {
  var user = state.user || {};
  var win = window.open('', '_blank');
  win.document.write('<html><head><meta charset="utf-8"><title>연차사용신청서</title>' +
    '<style>body{font-family:"Noto Sans KR",sans-serif;padding:28px;color:#222}h1{font-size:20px;text-align:center;letter-spacing:.3em}' +
    'table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}td,th{border:1px solid #555;padding:8px}' +
    'th{background:#f4d5df;width:120px;text-align:left}.sign{height:56px}</style></head><body>' +
    '<h1>연차 사용 신청서</h1>' +
    '<table><tr><th>소속/직무</th><td>' + esc(user.파트 || '') + ' / ' + esc(user.호칭 || '') + '</td><th>신청인</th><td>' + esc(user.이름 || '') + '</td></tr>' +
    '<tr><th>신청일</th><td>' + todayStr() + '</td><th>사용일수</th><td>' + esc(o.days) + '일</td></tr>' +
    '<tr><th>연차 사용기간</th><td colspan="3">' + esc(o.start) + ' ~ ' + esc(o.end) + ' (' + esc(o.type) + ')</td></tr>' +
    '<tr><th>사유</th><td colspan="3">' + esc(o.reason || '') + '</td></tr>' +
    '<tr><th>대체근무자 합의</th><td colspan="3">' + (o.sub ? '☑ 사전 합의 완료 (대체자 ' + esc(o.sub) + ')' : '☐ 사전 합의 완료 &nbsp; ☑ 대체근무자 미확보로 회사 배치 조정 요청') + '</td></tr>' +
    '<tr><th>신청인 서명</th><td class="sign"></td><th>근무팀장 확인</th><td class="sign"></td></tr>' +
    '<tr><th>경영지원 접수</th><td class="sign"></td><th>근무표 반영</th><td class="sign"></td></tr></table>' +
    '<p style="font-size:11px;color:#666;margin-top:14px">정기 연차 사용 희망일은 전월 27일까지 경영지원 담당자에게 제출합니다. 취합 기한 이후에도 신청할 수 있으며, 대체근무자 미확보 시 회사가 인력 배치를 조정합니다.</p>' +
    '<p style="font-size:11px;color:#C80808;text-align:right">펫코도니아 · ISLAND FOR ALL PET.</p>' +
    '</body></html>');
  win.document.close();
  setTimeout(function () { win.print(); }, 400);
}

/* 16. 대체자 수락 */
function viewLeaveSub() {
  var v = $('#view');
  v.innerHTML = pageHead('대체자 수락', '요청받은 대체근무를 확인하고 서명') + '<div id="lsBody" class="empty">불러오는 중…</div>';
  api('leave_substitute', {}).then(function (d) {
    if (!d) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>요청 ' + d.requests.length + '건</div>';
    if (!d.requests.length) html += '<div class="empty">대체 요청이 없습니다.</div>';
    d.requests.forEach(function (r) {
      var pending = ['대체자대기', '신청'].indexOf(r.상태) >= 0;
      html += '<div class="list-item"><div style="flex:1"><div><b>' + esc(r.이름) + '</b> ' + esc(r.유형) + ' · ' + esc(r.시작일) + (r.종료일 !== r.시작일 ? '~' + esc(r.종료일) : '') + '</div>' +
        '<div class="muted">대체근무 ' + esc(r.대체근무일) + ' ' + esc(r.근무시작 + '~' + r.근무종료) + ' · 사유 ' + esc(r.사유 || '-') + '</div>' +
        (r.서명시각 ? '<div class="small" style="color:#0E7C66">서명 ' + esc(r.서명시각) + '</div>' : '') + '</div>' +
        (pending ? '<div class="row" style="gap:4px"><button class="btn sm primary" data-sv="' + esc(r.leave_id) + '" data-ok="1">수락·서명</button>' +
          '<button class="btn sm" data-sv="' + esc(r.leave_id) + '" data-ok="0">거절</button></div>' :
          '<span class="chip ok">' + esc(r.상태) + '</span>') + '</div>';
    });
    html += '</div>';
    $('#lsBody').outerHTML = html;
    $('#view').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sv]');
      if (!b) return;
      api('leave_substitute_answer', { leave_id: b.getAttribute('data-sv'), accept: b.getAttribute('data-ok') === '1' })
        .then(function (r) { if (r) { toast(r.상태); viewLeaveSub(); } }).catch(function () {});
    }, { once: true });
  });
}

/* 17. 연차 확인(팀장) */
function viewLeaveCheck() {
  var v = $('#view');
  v.innerHTML = pageHead('연차 확인', '최소인원 경고 · 근무표 반영') + '<div id="lcBody" class="empty">불러오는 중…</div>';
  api('leave_check', {}).then(function (d) {
    if (!d) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>확인 대기 ' + d.queue.length + '건</div>';
    if (!d.queue.length) html += '<div class="empty">확인할 신청이 없습니다.</div>';
    d.queue.forEach(function (q) {
      html += '<div class="list-item"><div style="flex:1"><div><b>' + esc(q.이름) + '</b> <span class="muted">' + esc(q.팀) + '</span> · ' + esc(q.유형) +
        ' ' + esc(q.시작일) + (q.종료일 !== q.시작일 ? '~' + esc(q.종료일) : '') + '</div>' +
        '<div class="muted">대체자 ' + esc(q.대체자 || '미확보') + ' · 당일 케어 ' + q.당일케어인원 + '명(최소 ' + q.최소인원 + ')</div>' +
        (q.인원경고 ? '<div class="chip warn" style="margin-top:4px">인원 경고 · ' + esc(q.대안) + '</div>' : '') +
        '<div class="muted">사유 ' + esc(q.사유 || '-') + '</div></div>' +
        '<div class="row" style="gap:4px;flex-wrap:wrap">' +
        (!q.대체자 ? '<button class="btn sm" data-la="' + esc(q.leave_id) + '">대체자 자동 배정</button>' : '') +
        '<button class="btn sm primary" data-lc="' + esc(q.leave_id) + '" data-dec="confirm">확인</button>' +
        '<button class="btn sm" data-lc="' + esc(q.leave_id) + '" data-dec="reject">반려</button></div></div>';
    });
    html += '</div>';
    $('#lcBody').outerHTML = html;
    $('#view').addEventListener('click', function (e) {
      var la = e.target.closest('[data-la]');
      if (la) { leaveAutoAssign(la.getAttribute('data-la')); return; }
      var b = e.target.closest('[data-lc]');
      if (!b) return;
      var id = b.getAttribute('data-lc'), dec = b.getAttribute('data-dec');
      var reason = '';
      if (dec === 'reject') { reason = prompt('반려 사유', ''); if (!reason) return; }
      api('leave_confirm', { leave_id: id, decision: dec, reason: reason })
        .then(function (r) { if (r) { toast(r.상태 + (r.근무표반영 ? ' · 근무표 반영' : '')); viewLeaveCheck(); } })
        .catch(function (e2) {
          if (e2 && e2.code === 'need_reason') {
            var r2 = prompt('최소인원 미달입니다. 대안을 적어 주세요.', '대체자 지정 후 확인');
            if (!r2) return;
            api('leave_confirm', { leave_id: id, decision: 'confirm', reason: r2 })
              .then(function (x) { if (x) { toast('확인 · 근무표 반영'); viewLeaveCheck(); } }).catch(function () {});
          }
        });
    }, { once: true });
  });
}

/* 18. 근태 */
function viewAttendance() {
  var v = $('#view');
  v.innerHTML = pageHead('근태', '출근·퇴근 · 지각 사유 · 월 연차 사용') +
    '<div class="row" style="margin-bottom:12px"><button class="btn primary" id="atIn">출근</button>' +
    '<button class="btn" id="atOut">퇴근</button></div><div id="atBody" class="empty">불러오는 중…</div>';
  $('#atIn').onclick = function () { markAtt('in'); };
  $('#atOut').onclick = function () { markAtt('out'); };
  function markAtt(kind) {
    var reason = '';
    if (kind === 'in') { reason = prompt('지각 사유 (정시면 비워두세요)', '') || ''; }
    api('attendance_mark', { kind: kind, reason: reason }).then(function (r) {
      if (!r) return;
      toast((kind === 'in' ? '출근 ' : '퇴근 ') + r.시각 + (r.지각분 ? ' · 지각 ' + r.지각분 + '분' : ''));
      viewAttendance();
    }).catch(function () {});
  }
  api('attendance', { month: monthOf(state.date) }).then(function (d) {
    if (!d) return;
    var html = '<div class="grid g4" style="margin-bottom:12px">' + stat('이번 달 연차', d.연차사용 + '일') +
      stat('기록 일수', d.rows.length) + stat('지각', (d.지각횟수 || 0) + '회', (d.지각횟수 || 0) > 0) +
      stat('오늘 출근', (d.오늘.기록 && d.오늘.기록.출근) || '-') + '</div>' +
      '<div class="muted small" style="margin-bottom:8px">출근 기준: ' +
      esc((d.오늘.예정 && d.오늘.예정.기준) || '-') +
      (d.기본근무 ? ' · 기본근무 ' + esc(d.기본근무) + (d.근무요일 ? ' (' + esc(d.근무요일) + ')' : '') : '') +
      ' · 팀장급은 20분 조기 출근 기준</div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(d.month) + ' 기록</div>';
    if (!d.rows.length) html += '<div class="empty">기록이 없습니다. 출근 버튼으로 시작하세요.</div>';
    else {
      html += '<table><thead><tr><th>날짜</th><th>코드</th><th>근무</th><th>기준</th><th>출근</th><th>퇴근</th><th>지각</th></tr></thead><tbody>';
      d.rows.forEach(function (r) {
        html += '<tr><td>' + esc(r.날짜.substring(5)) + '(' + esc(r.요일) + ')</td><td>' + esc(r.코드) + '</td>' +
          '<td>' + esc(r.예정) + (r.종료 ? '~' + esc(r.종료) : '') + '</td><td>' + esc(r.기준 || '') + '</td>' +
          '<td>' + esc(r.출근) + '</td><td>' + esc(r.퇴근) + '</td>' +
          '<td>' + (r.지각분 ? '<span class="chip bad">' + r.지각분 + '분</span>' : '-') + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';
    $('#atBody').outerHTML = html;
  });
}

/* 19. 훈련 배정 */
function viewAssign() {
  var v = $('#view');
  v.innerHTML = pageHead('훈련 배정', '훈련사 용량 4~6 · 미배정 견', dateNav('asDate', state.date)) + '<div id="asBody" class="empty">불러오는 중…</div>';
  bindDateNav('asDate', viewAssign);
  api('assign_board', { date: state.date }).then(function (d) {
    if (!d) return;
    var html = '<div class="grid g2">';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>미배정 ' + d.unassigned.length + ' / 전체 ' + d.total + '</div>';
    if (!d.unassigned.length) html += '<div class="empty">모두 배정되었습니다.</div>';
    d.unassigned.forEach(function (x) {
      html += '<div class="list-item">' + dogAva(x) +
        '<div style="flex:1"><b>' + esc(x.이름) + '</b> <span class="muted">' + esc(x.견종) + ' · ' + esc(x.사업부) + '</span></div></div>';
    });
    html += '</div><div class="card"><div class="card-t"><span class="dot"></span>훈련사 부하</div>';
    d.trainers.forEach(function (t) {
      html += '<div class="list-item"><div style="flex:1"><b>' + esc(t.이름) + '</b> <span class="muted">' + esc(t.팀) + ' · ' + esc(t.등급) + '</span>' +
        '<div class="bar"><div class="fill" style="width:' + Math.min(100, t.부하 / t.용량 * 100) + '%"></div></div></div>' +
        '<span class="chip ' + (t.부하 >= t.용량 ? 'bad' : '') + '">' + t.부하 + '/' + t.용량 + '</span></div>';
    });
    html += '</div></div>';
    if (d.unassigned.length) {
      html += '<div class="card"><div class="card-t"><span class="dot"></span>배정하기</div>' +
        '<div class="grid g2"><label class="f"><span class="l">견</span><select id="asDog">' +
        d.unassigned.map(function (x) { return '<option value="' + esc(x.dog_id) + '">' + esc(x.이름) + '</option>'; }).join('') +
        '</select></label><label class="f"><span class="l">훈련사</span><select id="asStaff">' +
        d.trainers.map(function (t) { return '<option value="' + esc(t.staff_id) + '">' + esc(t.이름) + ' (' + t.부하 + '/' + t.용량 + ')</option>'; }).join('') +
        '</select></label></div><button class="btn primary block" id="asGo">배정</button></div>';
    }
    $('#asBody').outerHTML = html;
    var go = $('#asGo');
    if (go) go.onclick = function () {
      api('assign_save', { date: state.date, dog_id: $('#asDog').value, staff_id: $('#asStaff').value })
        .then(function (r) { if (r) { toast(r.이름 + ' 배정'); viewAssign(); } }).catch(function () {});
    };
  });
}

/* 20. 내 배정 */
function viewAssignMe() {
  var v = $('#view');
  v.innerHTML = pageHead('내 배정', '오늘 내가 맡은 아이들', dateNav('amDate', state.date)) + '<div id="amBody" class="empty">불러오는 중…</div>';
  bindDateNav('amDate', viewAssignMe);
  api('assign_me', { date: state.date }).then(function (d) {
    if (!d) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>블록 ' + d.blocks.length + '건</div>';
    if (!d.blocks.length) html += '<div class="empty">배정된 블록이 없습니다.</div>';
    d.blocks.forEach(function (b) {
      html += '<div class="list-item">' + dogAva(b, { bg: typeColor(b.유형) }) +
        '<div style="flex:1"><div><b>' + esc(b.이름 || b.유형) + '</b> <span class="muted">' + esc(b.유형) + ' ' + esc(b.start) + '~' + esc(b.end) + '</span></div>' +
        '<div class="muted">' + esc(b.note || '') + '</div></div>' +
        (b.dog_id ? '<a class="btn sm" href="#/training/' + esc(b.dog_id) + '">기록</a>' : '') + '</div>';
    });
    html += '</div>';
    $('#amBody').outerHTML = html;
  });
}

/* 21. 훈련 기록 */
function viewTraining(id) {
  var v = $('#view');
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  api('training', { id: id, date: state.date }).then(function (d) {
    if (!d) return;
    var html = pageHead(d.dog.이름 + ' 훈련 기록', dateKo(d.date) + ' · 목표 → 결과');
    html += '<div class="card"><div class="grid g2">' +
      '<label class="f"><span class="l">오늘 목표</span><input id="trGoal" type="text" value="' + esc(d.block ? d.block.note : '') + '" placeholder="예: 앉아 3초 유지"></label>' +
      '<label class="f"><span class="l">결과</span><select id="trRes"><option>달성</option><option>부분</option><option>미달</option></select></label></div>' +
      '<label class="f"><span class="l">메모</span><textarea id="trMemo"></textarea></label>' +
      '<button class="btn primary block" id="trGo">훈련 기록 저장 · 영상 승인요청</button>' +
      '<div class="dotline"></div>' +
      '<label class="f"><span class="l">훈련영상 업로드 (자동 크롭·음소거·밝기보정)</span>' +
      '<input id="trFile" type="file" accept="video/*,image/*"></label>' +
      '<div id="trPrev"></div>' +
      '<button class="btn magenta block" id="trUp">영상 업로드 · 보정 · 승인요청</button></div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>최근 기록</div>';
    if (!d.records.length) html += '<div class="empty">기록 없음</div>';
    d.records.forEach(function (r) {
      html += '<div class="list-item"><div class="muted" style="width:74px">' + esc(r.날짜.substring(5)) + '</div>' +
        '<div style="flex:1"><div><b>' + esc(r.목표) + '</b> <span class="chip ' + (r.결과 === '달성' ? 'ok' : '') + '">' + esc(r.결과) + '</span></div>' +
        '<div class="muted">' + esc(r.메모 || '') + '</div></div></div>';
    });
    html += '</div>';
    $('#view').innerHTML = html;
    var trFile = null;
    $('#trFile').onchange = function () {
      trFile = this.files[0];
      if (trFile) $('#trPrev').innerHTML = '<div class="small">' + esc(trFile.name) + ' · ' + Math.round(trFile.size / 1024) + 'KB</div>' + pipelineChips(['자동 크롭', '자동 음소거', '밝기 보정']);
    };
    $('#trUp').onclick = function () {
      if (!trFile) { toast('영상을 먼저 선택해 주세요.'); return; }
      var type = trFile.type.indexOf('video') >= 0 ? 'video' : 'photo';
      api('media_save', { dog_id: id, date: d.date, slot: 'TR', op: 'upload', media_type: type,
        url: trFile.name, 자동크롭: true, 자동음소거: true, 밝기보정: true, 비율: '9:16' })
        .then(function (r) {
          if (!r) return;
          toast('업로드 완료 · 자동 보정 중');
          setTimeout(function () {
            api('media_save', { dog_id: id, date: d.date, slot: 'TR', op: 'done', media_type: type, url: trFile.name, 밝기값: '자동' })
              .then(function (x) { if (x) toast('보정 완료 · 승인요청 메일 발송'); }).catch(function () {});
          }, 1200);
        }).catch(function () {});
    };
    $('#trGo').onclick = function () {
      api('training_save', { dog_id: id, date: d.date, goal: $('#trGoal').value, result: $('#trRes').value, memo: $('#trMemo').value })
        .then(function (r) { if (r) { toast('기록 저장'); viewTraining(id); } }).catch(function () {});
    };
  });
}

/* ============================================================================
 * v1.7.4 — 역할별 작성 체계 (2026-12-10 사용자 확정)
 *   ① 일일업무보고서(필수): 팀장급 김기일·오혜린·김은빈·김영상 + 박종관(보고 종합·대표브리핑) + 최은세(미용)
 *                          [대표님 요청 시 마케팅 편나영 — 토글]
 *   ② OJT 보고서(필수): 입사 3개월 이내 신입 크루
 *   ③ 훈련사 케어노트(자율): 라이프스타일센터 전 인원 + 경영총괄 — 등원견 단위, 보호자 공개 선택
 *   서버(login·me)가 내려주는 user.write 로 본인 것만 보여 준다.
 * ========================================================================== */

/** 멍바디 체크는 매주 금요일 — 다른 요일은 경고·할일 대신 조용한 안내만. */
function bodyToday(sum) {
  if (sum && sum['멍바디오늘'] === false) return false;
  if (typeof weekdayKo === 'function') return weekdayKo(state.date) === '금';
  return true;
}
function bodyChipText(sum) {
  return bodyToday(sum) ? ('멍바디 미체크 ' + ((sum && sum['멍바디미체크']) || 0) + '/' + ((sum && sum['멍바디대상']) || 0))
                        : '멍바디 — 매주 금요일';
}
function writeDuty() {
  var u = state.user || {};
  var w = u.write || {};
  return { 보고: !!w['보고'], ojt: !!w['ojt'], 케어노트: !!w['케어노트'],
           label: w.label || '', href: w.href || '', 필수: !!w['필수'], 자율: !!w['자율'] };
}
/** OJT — 입사 3개월 이내 신입 본인만 대상(서버 write.ojt). 기존 직원·센터장에게는 "내 OJT" 화면을 그리지 않는다. */
function ojtIsMine() { return !!(state.user && state.user.write && state.user.write['ojt']); }
function ojtCanManage() { var u = state.user || {}; return !!(u.canLead || u.canAdmin); }
function ojtMenuLabel() { return ojtIsMine() ? '내 OJT' : '신입 OJT 현황'; }
function dutyGateHtml() {
  var w = writeDuty(), out = [];
  if (w['보고']) out.push({ href: '#/report-form', label: '일일업무보고서', sub: '팀장급 · 경영지원 종합 · 미용', tone: 'primary' });
  if (w.ojt) out.push({ href: '#/onboarding', label: 'OJT 보고서', sub: '입사 3개월 이내 — 주차별 제출', tone: 'primary' });
  if (w['케어노트']) out.push({ href: '#/carenote', label: '훈련사 케어노트', sub: '등원견 단위 · 자율 작성(필수 아님)', tone: '' });
  if (!out.length) return '<div class="empty">오늘 작성할 기록이 없습니다. 현장 업무에 집중해 주세요.</div>';
  return out.map(function (o) {
    return '<a class="v174-cta ' + o.tone + '" href="' + o.href + '"><b>' + esc(o.label) + '</b><span>' + esc(o.sub) + '</span><i>열기 ›</i></a>';
  }).join('');
}
/** 홈·내 업무 상단의 '내가 쓸 기록' 카드 — 서버 상태까지 붙여서 그린다. */
function dutyPaint(sel) {
  var box = (typeof sel === 'string') ? document.querySelector(sel) : sel;
  if (!box) return;
  var w = writeDuty();
  if (!w['보고'] && !w.ojt && !w['케어노트']) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="card v174-duty"><div class="card-t"><span class="dot"></span>내가 쓸 기록' +
    '<span class="chip mini" style="margin-left:auto">필수 아님 · 케어노트</span></div><div id="dutyInner" class="muted small">불러오는 중…</div></div>';
  var jobs = [];
  if (w['보고']) jobs.push(apiOnce('form_get', { date: state.date }).then(function (d) { return { k: '보고', d: d }; }).catch(function () { return null; }));
  if (w.ojt) jobs.push(apiOnce('onboarding', {}).then(function (d) { return { k: 'ojt', d: d }; }).catch(function () { return null; }));
  if (w['케어노트']) jobs.push(apiOnce('carenote_list', { date: state.date }).then(function (d) { return { k: 'cn', d: d }; }).catch(function () { return null; }));
  Promise.all(jobs).then(function (res) {
    var st = {};
    (res || []).forEach(function (x) { if (x) st[x.k] = x.d; });
    var inner = document.getElementById('dutyInner');
    if (!inner) return;
    inner.innerHTML = dutyRowsHtml(w, st);
  });
}
function dutyRowsHtml(w, st) {
  var rows = [];
  if (w['보고']) {
    var fs = (st && st['보고']) || {}, s = fs.status || '';
    var done = (s === '제출' || s === '검토중' || s === '승인');
    rows.push({ href: '#/report-form', label: '일일업무보고서', sub: '팀장급 · 경영지원 종합 · 미용',
      chip: done ? '제출 완료' : (s === '반려' ? '반려 — 보완 필요' : (s === '초안' ? '초안 저장됨' : '미제출')),
      tone: done ? 'ok' : (s === '반려' ? 'bad' : 'warn') });
  }
  if (w.ojt) {
    var oj = (st && st.ojt) || {}, mine = oj.mine || [], last = mine.length ? mine[mine.length - 1] : null;
    var ost = last ? (last.상태 || '작성중') : '미작성';
    rows.push({ href: '#/onboarding', label: 'OJT 보고서', sub: (last ? last.주차 : '이번 주차') + ' · 입사 3개월 이내',
      chip: ost, tone: (ost === '최종완료' || ost === '팀장확인·경영지원제출') ? 'ok' : (ost === '보완요청' ? 'bad' : 'warn') });
  }
  if (w['케어노트']) {
    var cn = (st && st.cn) || {}, n = cn.내건수 || 0;
    rows.push({ href: '#/carenote', label: '훈련사 케어노트', sub: '등원견 단위 · 자율(필수 아님)',
      chip: n ? '오늘 ' + n + '건' : '아직 없음', tone: n ? 'ok' : '' });
  }
  if (!rows.length) return '<div class="muted small">오늘 작성할 기록이 없습니다.</div>';
  return rows.map(function (o) {
    return '<a class="v174-cta ' + (o.tone === 'ok' ? 'ok' : '') + '" href="' + o.href + '">' +
      '<b>' + esc(o.label) + '</b><span>' + esc(o.sub) + '</span>' +
      '<span class="chip mini ' + (o.tone === 'ok' ? 'ok' : o.tone) + '" style="margin-left:auto">' + esc(o.chip) + '</span><i>›</i></a>';
  }).join('');
}

/* ---------------------------------------------------------------------------
 * 21-B. 훈련사 케어노트 — 등원견 단위 · 내 노트는 견별로 따로 · 보호자 공개 선택
 * ------------------------------------------------------------------------- */
var CN_STATES = ['좋음', '보통', '나쁨'];
var CNC = { date: '', list: [], dogs: [], open: '', showAll: false, q: '', search: null, 안내: '' };

function viewCareNote() {
  var v = $('#view');
  var w = writeDuty();
  if (!w['케어노트']) {
    v.innerHTML = pageHead('훈련사 케어노트', '라이프스타일센터 전 인원 · 자율 작성', '') +
      '<div class="card"><div class="empty">훈련사 케어노트는 라이프스타일센터(케어 1·2·3팀) 전 인원과 경영총괄이 씁니다.' +
      (w.href ? '<div style="margin-top:10px"><a class="btn sm primary" href="' + w.href + '">' + esc(w.label || '내 작성 화면') + '로 이동</a></div>' : '') +
      '</div></div>';
    return;
  }
  v.innerHTML = pageHead('훈련사 케어노트', '등원견 단위 · 보호자 공개는 선택 · 필수 아님',
      dateNav('cnDate', state.date) + '<a class="btn sm" href="#/dogs">아이들 목록</a>') +
    '<div id="cnHead"></div><div id="cnCards" class="empty">불러오는 중…</div>' +
    '<div id="cnMine"></div><div id="cnOthers"></div>';
  bindDateNav('cnDate', viewCareNote);
  cnLoad();
}

function cnLoad() {
  CNC.date = state.date; CNC.open = ''; CNC.q = ''; CNC.search = null; CNC.showAll = false;
  var day = state.date;
  Promise.all([
    apiOnce('carenote_list', { date: day }).catch(function () { return null; }),
    apiOnce('admit', { date: day }).catch(function () { return null; })
  ]).then(function (res) {
    var lst = res[0] || {}, adm = res[1] || {};
    CNC.list = lst.rows || [];
    CNC.안내 = lst.안내 || '';
    CNC.dogs = cnTodayDogs(adm);
    cnRenderAll();
  });
}
function cnReloadSoft() {
  return apiOnce('carenote_list', { date: state.date }).then(function (d) {
    if (!d) return;
    CNC.list = d.rows || [];
    CNC.안내 = d.안내 || '';
    cnRenderAll();
  }).catch(function () { });
}
function cnTodayDogs(adm) {
  var out = [], seen = {};
  ((adm && adm.dogs) || []).forEach(function (x) {
    if (!x || !x.dog_id || seen[x.dog_id]) return;
    if (x.등원 !== 'Y') return;          /* 대상견 = 오늘 등원하는 아이만 (2026-12-10 지시) */
    seen[x.dog_id] = 1;
    out.push({ dog_id: x.dog_id, 이름: x.이름, 견종: x.견종, 사진URL: x.사진URL,
               사업부: x.사업부, 담당: x.담당, 예정등원: x.예정등원, 상태: x.상태값 || '' });
  });
  return out;
}
function cnMineOf(dogId) {
  var me = state.user || {};
  return CNC.list.filter(function (r) { return r.작성staff_id === me.staff_id && r.dog_id === dogId; })[0] || null;
}
function cnNotesOf(dogId) { return CNC.list.filter(function (r) { return r.dog_id === dogId; }); }
function cnStateChip(note) {
  if (!note) return '<span class="chip mini">미작성</span>';
  if (note['초안']) return '<span class="chip mini warn">임시저장</span>';
  if (note['공개'] === '보호자') return '<span class="chip mini ok">보호자 공개</span>';
  return '<span class="chip mini">내부 전용</span>';
}
function cnItemSummary(note) {
  if (!note) return '';
  var it = note['항목'] || {}, out = [];
  Object.keys(it).forEach(function (k) { if (it[k]) out.push(k + ' ' + it[k]); });
  if (note['메모']) out.push(note['메모']);
  return out.join(' · ');
}
function cnRenderAll() { cnHeadRender(); cnCardsRender(); cnMineRender(); cnOthersRender(); }

function cnHeadRender() {
  var box = $('#cnHead');
  if (!box) return;
  var me = state.user || {};
  var mine = CNC.list.filter(function (r) { return r.작성staff_id === me.staff_id; });
  var pub = CNC.list.filter(function (r) { return r['공개'] === '보호자'; });
  var h = '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
    '<span class="chip">등원견 ' + CNC.dogs.length + '마리</span>' +
    '<span class="chip ' + (mine.length ? 'ok' : '') + '">내가 쓴 노트 ' + mine.length + '건</span>' +
    '<span class="chip ' + (pub.length ? 'ok' : '') + '">보호자 공개 ' + pub.length + '건</span>' +
    '<span class="spacer"></span>' +
    '<button class="btn sm ' + (CNC.showAll ? 'primary' : 'ghost') + '" id="cnAll">' + (CNC.showAll ? '전체 아이들' : '오늘 등원견') + '</button>' +
    '</div>';
  h += '<div class="muted small" style="margin-bottom:8px">' + esc(CNC.안내 || '훈련사 케어노트는 필수가 아닙니다. 보호자에게 보여 줄 내용만 「보호자 공개」로 바꿔 주세요.') + '</div>';
  if (CNC.showAll) {
    h += '<div class="row" style="gap:6px;margin-bottom:8px"><input id="cnQ" type="text" placeholder="이름·견종으로 전체 아이들 검색" value="' + esc(CNC.q) + '" style="flex:1">' +
      '<button class="btn sm" id="cnQGo">검색</button></div>';
  }
  box.innerHTML = h;
  var all = $('#cnAll');
  if (all) all.onclick = function () {
    CNC.showAll = !CNC.showAll; CNC.open = '';
    if (!CNC.showAll) { CNC.search = null; CNC.q = ''; }
    cnRenderAll();
  };
  var go = $('#cnQGo');
  if (go) go.onclick = cnSearchGo;
  var qi = $('#cnQ');
  if (qi) qi.onkeydown = function (e) { if (e.key === 'Enter') cnSearchGo(); };
}
function cnSearchGo() {
  var q = ($('#cnQ') && $('#cnQ').value || '').trim();
  CNC.q = q;
  if (!q) { CNC.search = null; cnCardsRender(); return; }
  apiOnce('dogs', { q: q }).then(function (d) {
    CNC.search = ((d && d.dogs) || []).slice(0, 40).map(function (x) {
      return { dog_id: x.dog_id, 이름: x.이름, 견종: x.견종, 사진URL: x.사진URL, 사업부: x.사업부 || x.사업부, 상태: x.상태 };
    });
    cnCardsRender();
  }).catch(function () { });
}

function cnCardHtml(dog) {
  var note = cnMineOf(dog.dog_id);
  var open = CNC.open === dog.dog_id;
  var others = cnNotesOf(dog.dog_id).length;
  var h = '<div class="v174-cncard' + (open ? ' open' : '') + '" data-cn-card="' + esc(dog.dog_id) + '">' +
    '<div class="v174-cnh" data-cn-open="' + esc(dog.dog_id) + '">' +
    dogAva({ 사진URL: dog['사진URL'], 이름: dog['이름'] }) +
    '<div><b>' + esc(dog['이름']) + '</b> <span class="muted">' + esc(dog['견종'] || '') + (dog['사업부'] ? ' · ' + esc(dog['사업부']) : '') + '</span>' +
    '<div class="muted small">' + (dog['예정등원'] ? '🕒 ' + esc(dog['예정등원']) + ' · ' : '') + (dog['담당'] ? esc(dog['담당']) + ' 담당' : '') +
    (others ? ' · 노트 ' + others + '건' : '') + '</div></div>' +
    '<span class="spacer"></span>' + cnStateChip(note) +
    '<span class="chip mini">' + (open ? '접기' : (note ? '이어쓰기' : '작성')) + '</span></div>';
  if (open) h += cnFormHtml(dog, note);
  return h + '</div>';
}
function cnFormHtml(dog, note) {
  var it = (note && note['항목']) || {};
  var pub = note ? note['공개'] === '보호자' : false;
  var cur = it['컨디션'] || '';
  var h = '<div class="v174-cnform">';
  h += '<div class="v174-cnrow"><span class="l">컨디션</span><div class="v174-cnseg" data-cnseg="컨디션">' +
    CN_STATES.map(function (s) {
      return '<button type="button" data-cnstate="' + esc(s) + '" class="' + (cur === s ? 'on' : '') + '">' + esc(s) + '</button>';
    }).join('') + '</div></div>';
  [['식사·급여', '예: 사료 완식 · 간식 1회'], ['배변', '예: 정상 2회'], ['수면', '예: 낮잠 1시간'],
   ['활동·산책', '예: 산책 20분'], ['훈련', '예: 앉아·기다려 10분']].forEach(function (f) {
    h += '<div class="v174-cnrow"><span class="l">' + esc(f[0]) + '</span>' +
      '<input type="text" data-cni="' + esc(f[0]) + '" value="' + esc(it[f[0]] || '') + '" placeholder="' + esc(f[1]) + '"></div>';
  });
  h += '<label class="f" style="margin-top:6px"><span class="l">특이사항·메모</span>' +
    '<textarea data-cnmemo rows="3" placeholder="보호자에게 전할 내용 · 내부 관찰">' + esc((note && note['메모']) || '') + '</textarea></label>';
  h += '<label class="v174-cnpub"><input type="checkbox" data-cnpub style="width:auto"' + (pub ? ' checked' : '') + '>' +
    '<span><b>보호자 공개</b> <span class="muted small">체크하지 않으면 내부 전용(보호자 화면에 안 보임)</span></span></label>';
  h += '<div class="row" style="gap:6px;justify-content:flex-end">' +
    '<button class="btn sm" data-cn-draft="' + esc(dog.dog_id) + '">임시저장</button>' +
    '<button class="btn sm primary" data-cn-save="' + esc(dog.dog_id) + '">저장</button></div>';
  if (note && note['작성시각']) h += '<div class="muted small" style="margin-top:4px">마지막 저장 ' + esc(note['작성시각']) + '</div>';
  return h + '</div>';
}

function cnCardsRender() {
  var box = $('#cnCards');
  if (!box) return;
  var dogs = CNC.showAll ? (CNC.search || []) : CNC.dogs;
  if (!dogs.length) {
    box.outerHTML = '<div id="cnCards" class="card"><div class="empty">' +
      (CNC.showAll ? '검색 결과가 없습니다. 이름으로 다시 찾아보세요.' :
        '오늘 등원한 아이가 없습니다.<br><span class="muted">오른쪽 위 「전체 아이들」에서 찾아 작성할 수 있습니다.</span>') +
      '</div></div>';
    return;
  }
  var h = '<div class="v174-cnlist">' + dogs.map(cnCardHtml).join('') + '</div>';
  box.outerHTML = '<div id="cnCards">' + h + '</div>';
  cnBindCards();
}

function cnBindCards() {
  var box = $('#cnCards');
  if (!box) return;
  box.addEventListener('click', function (e) {
    var op = e.target.closest('[data-cn-open]');
    if (op) {
      var id = op.getAttribute('data-cn-open');
      CNC.open = (CNC.open === id) ? '' : id;
      cnCardsRender();
      return;
    }
    var seg = e.target.closest('[data-cnstate]');
    if (seg) {
      var wrap = seg.parentElement;
      $$('button', wrap).forEach(function (b) { b.classList.remove('on'); });
      seg.classList.add('on');
      return;
    }
    var sv = e.target.closest('[data-cn-save]');
    if (sv) { cnSave(sv.getAttribute('data-cn-save'), false); return; }
    var dr = e.target.closest('[data-cn-draft]');
    if (dr) { cnSave(dr.getAttribute('data-cn-draft'), true); return; }
  });
  box.addEventListener('change', function (e) {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-cnpub')) {
      if (e.target.checked) toast('저장하면 보호자 화면에 공개됩니다');
    }
  });
}

function cnSave(dogId, draft) {
  var card = document.querySelector('[data-cn-card="' + dogId + '"]');
  if (!card) return;
  var items = {};
  var seg = card.querySelector('[data-cnseg] button.on');
  if (seg) items['컨디션'] = seg.getAttribute('data-cnstate');
  $$('[data-cni]', card).forEach(function (el) {
    var v = (el.value || '').trim();
    if (v) items[el.getAttribute('data-cni')] = v;
  });
  var memoEl = card.querySelector('[data-cnmemo]');
  var pubEl = card.querySelector('[data-cnpub]');
  var note = cnMineOf(dogId);
  api('carenote_save', {
    date: state.date, dog_id: dogId, items: items,
    memo: memoEl ? memoEl.value : '', '공개': (pubEl && pubEl.checked) ? '보호자' : '내부',
    draft: draft ? 'true' : 'false', log_id: note ? note.log_id : ''
  }).then(function (r) {
    if (!r) return;
    toast(draft ? '임시저장했습니다' : (r['공개'] === '보호자' ? '저장 · 보호자에게 공개됩니다' : '저장 · 내부 전용'));
    try { cacheBustAction('carenote_list'); } catch (e) { }
    CNC.open = draft ? dogId : '';
    cnReloadSoft();
  }).catch(function (e) { toast((e && e.message) || '저장하지 못했습니다.'); });
}

function cnMineRender() {
  var box = $('#cnMine');
  if (!box) return;
  var me = state.user || {};
  var mine = CNC.list.filter(function (r) { return r.작성staff_id === me.staff_id; });
  var byDog = {};
  mine.forEach(function (r) { byDog[r.dog_id] = r; });
  var h = '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>내가 쓴 노트 (견별)' +
    '<span class="chip mini" style="margin-left:auto">' + mine.length + '마리</span></div>';
  if (!mine.length) {
    h += '<div class="empty">아직 쓴 노트가 없습니다.<br><span class="muted">위에서 아이를 눌러 그 아이 칸에 바로 이어 쓰면 됩니다.</span></div>';
  } else {
    h += '<div class="v174-cngrp">' + Object.keys(byDog).map(function (id) {
      var r = byDog[id];
      return '<div class="v174-cnnote' + (r['공개'] === '보호자' ? ' pub' : '') + '">' +
        '<div class="row" style="gap:6px"><b>' + esc(r.dog) + '</b>' + cnStateChip(r) +
        '<span class="spacer"></span><button class="btn sm ghost" data-cn-open="' + esc(id) + '">이어쓰기</button>';
      h += '</div><div class="small">' + esc(cnItemSummary(r) || '내용 없음') + '</div></div>';
    }).join('') + '</div>';
  }
  box.innerHTML = h + '</div>';
  box.onclick = function (e) {
    var b = e.target.closest('[data-cn-open]');
    if (!b) return;
    CNC.open = b.getAttribute('data-cn-open');
    if (CNC.showAll) { CNC.showAll = false; }
    cnRenderAll();
    var card = document.querySelector('[data-cn-card="' + CNC.open + '"]');
    if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
  };
}

function cnOthersRender() {
  var box = $('#cnOthers');
  if (!box) return;
  var me = state.user || {};
  var others = CNC.list.filter(function (r) { return r.작성staff_id !== me.staff_id; });
  if (!others.length) { box.innerHTML = ''; return; }
  var byDog = {};
  others.forEach(function (r) { (byDog[r.dog_id] = byDog[r.dog_id] || []).push(r); });
  var h = '<div class="card"><div class="card-t"><span class="dot" style="background:#2B4C7E"></span>오늘 다른 크루 노트 (견별)' +
    '<span class="chip mini" style="margin-left:auto">' + others.length + '건</span></div>';
  Object.keys(byDog).forEach(function (id) {
    var rows = byDog[id], dog = rows[0].dog;
    h += '<div class="v174-cngrp"><div class="v174-cngrp-t">🐾 ' + esc(dog) + '</div>' +
      rows.map(function (r) {
        return '<div class="v174-cnnote' + (r['공개'] === '보호자' ? ' pub' : '') + '">' +
          '<div class="row" style="gap:6px"><span class="muted small">' + esc(r['작성자']) + '</span>' + cnStateChip(r) +
          '<span class="spacer"></span><span class="muted small">' + esc(String(r['작성시각'] || '').substring(11, 16)) + '</span></div>' +
          '<div class="small">' + esc(cnItemSummary(r) || '내용 없음') + '</div></div>';
      }).join('') + '</div>';
  });
  box.innerHTML = h + '</div>';
}

/* 22. 업무보고서 */
function viewForm() {
  var v = $('#view');
  var wv = writeDuty();
  if (!wv['보고']) {
    v.innerHTML = pageHead('업무보고서', '팀장급 · 경영지원 종합 · 미용 담당', '') +
      '<div class="card"><div class="card-t"><span class="dot"></span>이 화면은 업무보고서 대상자 전용입니다</div>' +
      '<div class="muted small" style="margin-bottom:10px">일일업무보고서는 팀장급(김기일·오혜린·김은빈·김영상) · 박종관(보고 종합·대표브리핑) · 최은세(미용), 대표님 요청 시 마케팅만 씁니다.</div>' +
      dutyGateHtml() + '</div>';
    return;
  }
  v.innerHTML = pageHead('업무보고서', '정본 11섹션 · 자동 채움', '<a class="btn sm" href="#/report-form/status">제출 현황</a>') +
    '<div id="fmBody" class="empty">불러오는 중…</div>';
  Promise.all([api('form_get', { date: state.date }), api('staffs', {}).catch(function () { return { staff: [] }; })]).then(function (res) {
    var d = res[0], staffList = (res[1] && res[1].staff) || [];
    if (!d) return;
    var html = '<div class="row" style="margin-bottom:10px"><span class="chip pink">' + esc(d.form_version) + '</span>' +
      '<span class="chip">' + esc(dateKo(d.date)) + '</span><span class="chip ' + (d.status === '제출' ? 'ok' : d.status === '반려' ? 'bad' : 'warn') + '">' + esc(d.status) + '</span>' +
      (d.reject_reason ? '<span class="chip bad">반려: ' + esc(d.reject_reason) + '</span>' : '') + '</div>';
    d.sections.forEach(function (s, i) {
      html += '<div class="sec' + (i === 0 ? ' open' : '') + '" data-sec="' + s.key + '">' +
        '<div class="sec-h"><span class="n">' + s.key + '</span><b>' + esc(s.title) + '</b><span class="spacer"></span><span class="muted">' + esc(s.hint) + '</span></div>' +
        '<div class="sec-b"><div class="auto">' + autoHtml(s.auto) + '</div>' +
        '<textarea data-sec-in="' + s.key + '" placeholder="' + esc(s.hint) + '">' + esc(s.value) + '</textarea></div></div>';
    });
    // 섹션4 구조화 입력 — 사건·사고·문제점 → 인사평가(사안평가) 연계
    html += '<div class="card" style="margin-top:4px"><div class="card-t"><span class="dot"></span>섹션4 · 사건·사고·문제점 (사안평가 연계)</div>' +
      '<div class="grid g2"><label class="f"><span class="l">구분</span><select id="hrKind">' + optHtml(['없음', '사고', '아차사고', '건강이상', '분쟁·민원'], '없음') + '</select></label>' +
      '<label class="f"><span class="l">경중</span><select id="hrSeverity">' + optHtml(['경미', '보통', '중대'], '보통') + '</select></label></div>' +
      '<div class="small muted" style="margin:6px 0 2px">관련 직원 (다중 선택)</div><div id="hrStaffList" style="max-height:150px;overflow:auto">' +
      staffList.map(function (st) {
        return '<label class="list-item" style="cursor:pointer"><input type="checkbox" data-hrs="' + esc(st.staff_id) + '" style="width:auto"> ' +
          '<span>' + esc(st.이름) + ' <span class="muted small">' + esc(st.팀 || '') + ' · ' + esc(st.파트 || '') + '</span></span></label>';
      }).join('') + '</div>' +
      '<label class="f"><span class="l">발생 내용</span><textarea id="hrBody" rows="2" placeholder="무엇이 언제 어떻게 발생했는지"></textarea></label>' +
      '<label class="f"><span class="l">즉시조치</span><input id="hrAction" type="text" placeholder="현장에서 취한 조치"></label>' +
      '<label class="f"><span class="l">재발방지</span><input id="hrPrevent" type="text" placeholder="재발 방지 대책"></label>' +
      '<div class="muted small">제출 시 구분이 ‘없음’이 아니고 관련 직원을 선택하면 경영지원 사안평가에 자동 접수됩니다.</div></div>';
    html += '<div class="sig"><div class="box">작성자<div><b>' + esc(d.sign.작성자) + '</b></div></div>' +
      '<div class="box">책임근무자<div><input id="fmResp" type="text" value="' + esc(d.sign.책임근무자) + '" placeholder="이름"></div></div>' +
      '<div class="box">부문담당자<div><input id="fmDept" type="text" value="" placeholder="이름"></div></div></div>';
    html += '<div class="row" style="margin-top:12px"><button class="btn" id="fmSave">임시저장</button>' +
      '<button class="btn primary" id="fmSubmit">제출</button></div>';
    html += '<div class="muted" style="margin-top:10px">검토 4원칙 — ' + d.principles.join(' · ') + '</div>';
    $('#fmBody').outerHTML = '<div id="fmBody">' + html + '</div>';

    $('#fmBody').addEventListener('click', function (e) {
      var h = e.target.closest('.sec-h');
      if (h) h.parentElement.classList.toggle('open');
    });
    var collect = function () {
      var o = {};
      $$('[data-sec-in]').forEach(function (t) { o[t.getAttribute('data-sec-in')] = t.value; });
      return o;
    };
    var collectHr = function () {
      var ids = [];
      $$('[data-hrs]').forEach(function (c) { if (c.checked) ids.push(c.getAttribute('data-hrs')); });
      return { '구분': $('#hrKind').value, '경중': $('#hrSeverity').value, staff_ids: ids,
               '내용': $('#hrBody').value, '즉시조치': $('#hrAction').value, '재발방지': $('#hrPrevent').value };
    };
    $('#fmSave').onclick = function () {
      api('form_save', { date: d.date, sections: collect(), dept: d.dept, 책임: $('#fmResp').value, 부문담당: $('#fmDept').value })
        .then(function (r) { if (r) toast('임시저장'); }).catch(function () {});
    };
    $('#fmSubmit').onclick = function () {
      api('form_save', { date: d.date, sections: collect(), dept: d.dept, 책임: $('#fmResp').value, 부문담당: $('#fmDept').value, submit: true, hr: collectHr() })
        .then(function (r) {
          if (r) {
            var msg = '제출 완료' + (r.사안건 ? ' · 사안 ' + r.사안건 + '건 접수' : '');
            /* v1.7.13 — 팀장방·대표 보고방 인앱 채팅 전달 결과 안내 */
            try {
              var dl = r.전달 || {};
              var bits = [];
              if (dl.팀장방 && dl.팀장방.보냄) bits.push('팀장방');
              if (dl.대표방 && dl.대표방.채팅 && dl.대표방.채팅.보냄) bits.push('경영진·대표 보고방');
              if (bits.length) msg += ' · 인앱 채팅 전달(' + bits.join(', ') + ')';;
              if (dl.대표방 && dl.대표방.알림) msg += ' · 알림센터 보고 알림';
            } catch (eD) { }
            toast(msg, 3400); viewForm();
          }
        }).catch(function () {});
    };
  });
}
function autoHtml(auto) {
  var out = [];
  Object.keys(auto || {}).forEach(function (k) {
    var v = auto[k];
    if (Array.isArray(v)) { out.push('<span>· ' + esc(k) + ': ' + (v.length ? esc(v.join(', ')) : '없음') + '</span>'); }
    else out.push('<span>· ' + esc(k) + ': <b>' + esc(v) + '</b></span>');
  });
  return out.join('') || '<span class="muted">자동 값 없음</span>';
}

/* 23. 제출 현황 — 2026-12-10 확정 대상(팀장급·박종관·최은세 [+마케팅 토글])만 */
function viewFormStatus() {
  var v = $('#view');
  v.innerHTML = pageHead('제출 현황 · 검토', dateKo(state.date),
      dateNav('fsDate', state.date) + '<a class="btn sm" href="#/report-form">작성</a>') +
    '<div id="fsBody" class="empty">불러오는 중…</div>';
  bindDateNav('fsDate', viewFormStatus);
  fsLoad();
}
function fsLoad() {
  apiOnce('form_status', { date: state.date }).then(function (d) {
    if (!d) return;
    var rows = (d.rows || []);
    var c = d.counts || { 제출: 0, 미제출: 0, 반려: 0, 초안: 0 };
    var on = d.마케팅 && d.마케팅.on === 'Y';
    var html = '<div class="grid g4" style="margin-bottom:12px">' +
      stat('대상', rows.length) + stat('제출', c.제출) +
      stat('미제출', c.미제출, c.미제출 > 0) + stat('반려', c.반려, c.반려 > 0) + '</div>';
    html += '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>대표님 요청 시 마케팅 포함' +
      '<span class="chip ' + (on ? 'ok' : '') + '" style="margin-left:auto">편나영(S017) ' + (on ? '포함' : '제외') + '</span></div>' +
      '<div class="row" style="gap:8px;align-items:center">' +
      '<label class="f" style="flex:1;margin:0"><span class="l">' + (on ? '마케팅도 업무보고서를 씁니다(대상 7명)' : '기본은 팀장급·박종관·최은세만(대상 6명)') + '</span>' +
      '<select id="fsMkt"><option value="N"' + (on ? '' : ' selected') + '>제외 (기본)</option>' +
      '<option value="Y"' + (on ? ' selected' : '') + '>포함 — 대표님 요청</option></select></label>' +
      '<button class="btn sm" id="fsMktGo">적용</button></div></div>';
    html += '<div class="card" style="overflow:auto"><table><thead><tr><th>이름</th><th>소속</th><th>역할</th><th>상태</th><th>제출</th><th>검토</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var chip = (r.상태 === '제출' || r.상태 === '승인' || r.상태 === '검토중') ? 'ok' : r.상태 === '반려' ? 'bad' : r.상태 === '초안' ? 'warn' : '';
      var nmParen = String(r.호칭 || '').match(/\(([^)]+)\)/);
      var nmDisp = r.이름 + (nmParen ? '(' + nmParen[1] + ')' : '');
      html += '<tr><td><b>' + esc(nmDisp) + '</b>' + (r.마케팅 ? ' <span class="chip mini">마케팅</span>' : '') + '</td>' +
        '<td>' + esc((r.팀 || '') + (r.파트 && r.파트 !== r.팀 ? ' · ' + r.파트 : '')) + '</td>' +
        '<td class="muted small">' + esc(r.역할 || '') + (r.코드 ? ' · ' + esc(r.코드) : '') + '</td>' +
        '<td><span class="chip ' + chip + '">' + esc(r.상태) + '</span></td>' +
        '<td class="muted small">' + esc(r.제출시각 || '-') + '</td>' +
        '<td>' + (r.report_id ? '<button class="btn sm" data-fv="' + esc(r.report_id) + '" data-fs="' + esc(r.staff_id) + '">열람</button> ' +
          '<button class="btn sm" data-rv="' + esc(r.report_id) + '" data-dec="approve">승인</button> ' +
          '<button class="btn sm" data-rv="' + esc(r.report_id) + '" data-dec="reject">반려</button>' : '<span class="muted small">-</span>') + '</td></tr>';
    });
    html += '</tbody></table></div>';
    if ((d.휴가대상 || []).length) {
      html += '<div class="muted small" style="margin-top:8px">휴·연차로 오늘 대상에서 빠진 사람 — ' +
        d.휴가대상.map(function (x) { return esc(x.이름); }).join(', ') + '</div>';
    }
    html += '<div class="muted" style="margin-top:10px">검토 4원칙 — ' + (d.principles || []).join(' · ') + '</div>';
    var body = $('#fsBody');
    if (body) body.outerHTML = '<div id="fsBody">' + html + '</div>';
    var go = $('#fsMktGo');
    if (go) go.onclick = function () {
      var sel = $('#fsMkt'), val = sel ? sel.value : 'N';
      go.disabled = true;
      api('report_target_save', { date: state.date, on: val }).then(function (r) {
        if (!r) return;
        toast('마케팅(편나영) ' + (val === 'Y' ? '포함' : '제외') + ' — 대상 ' + r.대상 + '명');
        try { cacheBust('board'); cacheBust('summary'); cacheBust('exec_home'); } catch (e) { }
        fsLoad();
      }).catch(function (e) { go.disabled = false; toast((e && e.message) || '바꾸지 못했습니다.'); });
    };
    var fsv = $('#fsBody');
    if (fsv) fsv.addEventListener('click', function (e) {
      var fvb = e.target.closest('[data-fv]');
      if (fvb) { v170ReportView(fvb.getAttribute('data-fv'), fvb.getAttribute('data-fs')); return; }
      var b = e.target.closest('[data-rv]');
      if (!b) return;
      var dec = b.getAttribute('data-dec'), reason = '';
      if (dec === 'reject') { reason = prompt('반려 사유 (4원칙 중 빠진 항목)', '미처리 업무 계획 누락'); if (!reason) return; }
      api('form_review', { report_id: b.getAttribute('data-rv'), decision: dec, reason: reason })
        .then(function (r) { if (r) { toast(r.상태); fsLoad(); } }).catch(function () { });
    });
  }).catch(function (e) {
    var body = $('#fsBody');
    if (body) body.innerHTML = '<div class="empty">' + esc((e && e.message) || '현황을 불러오지 못했습니다.') + '</div>';
  });
}

/* 24. 마감 Checklist — 층별 담당 정본(v1.7.5 · 2026-12-10 지시 #20822·#20831·#20853·#20866)
 *   1층(GF)=염지원 팀장 · 2층/4층=케어 팀장 · 3층=수의테크니션 · 6층=지은석 센터장 (5층 제외)
 *   로그인한 본인 담당 층을 맨 위에 강조해 보여 준다. */
function viewFormClose() {
  var v = $('#view');
  v.innerHTML = pageHead('마감 Checklist', '층별 담당 — 1층 염지원 팀장 · 2·4층 케어 팀장 · 3층 수의테크니션 · 6층 지은석 센터장',
    '<a class="btn sm" href="#/lead">팀장 홈</a>') +
    '<div id="clHead"></div><div id="clBody" class="empty">불러오는 중…</div>';
  api('close_checklist', { date: state.date }).then(function (d) {
    if (!d) return;
    var saved = d.saved || {}, mine = closeMyFloors(), stat = v170CloseStat(d);
    /* 5층은 마감 대상에서 제외 — 서버가 내려도 화면·집계에서 빼다. */
    var floors = (d.floors || []).filter(function (f) { return !closeIsOffFloor(f.floor); });
    function zoneRank(fl) {
      var zs = closeZones();
      for (var i = 0; i < zs.length; i++) if (zs[i].floors.indexOf(fl) >= 0) return i;
      return 99;
    }
    /* 본인 담당 층 → 구역 순서(1층·2·4층·3층·6층). */
    floors.sort(function (a, b) {
      var ma = mine.indexOf(a.floor) >= 0 ? 0 : 1, mb = mine.indexOf(b.floor) >= 0 ? 0 : 1;
      return ma - mb || zoneRank(a.floor) - zoneRank(b.floor);
    });
    /* 구역 안내 — 본인 담당은 붉게 강조 */
    var head = '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>층별 담당' +
      '<span class="chip" style="margin-left:auto">' + esc(dateKo(d.date)) + '</span></div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap">' + closeZones().map(function (z) {
        var isMine = z.floors.some(function (f) { return mine.indexOf(f) >= 0; });
        var st = closeZoneStat(stat, z.floors);
        return '<span class="chip ' + (isMine ? 'pink' : '') + '">' + esc(z.label) + ' · ' + esc(z.owner) +
          (st.total ? ' · ' + st.done + '/' + st.total : '') + (isMine ? ' · 내 담당' : '') + '</span>';
      }).join('') + '</div>' +
      (mine.length ? '<div class="muted small" style="margin-top:6px">내 담당 : <b>' + esc(mine.map(closeFloorName).join('·')) + '</b> — 맨 위에 표시됩니다.</div>'
                   : '<div class="muted small" style="margin-top:6px">당신의 담당 층은 없습니다 — 층별 담당자에게 확인하세요.</div>') +
      '</div>';
    $('#clHead').innerHTML = head;
    var html = '';
    floors.forEach(function (f) {
      var isMine = mine.indexOf(f.floor) >= 0, done = 0;
      f.items.forEach(function (it, i) { if (saved[f.floor + '|' + i]) done++; });
      html += '<div class="card"' + (isMine ? ' style="border-color:#F3C6C6;background:#FFFBFB"' : '') + '>' +
        '<div class="card-t"><span class="dot"' + (isMine ? ' style="background:#C80808"' : '') + '></span>' +
        esc(closeFloorName(f.floor)) + ' <span class="muted small">' + esc(f.floor) + '</span>' +
        '<span class="chip ' + (isMine ? 'pink' : '') + '">' + esc(closeOwner(f.floor)) + '</span>' +
        (isMine ? '<span class="chip bad">내 담당</span>' : '') +
        '<span class="chip ' + (done === f.items.length ? 'ok' : '') + '" style="margin-left:auto">' + done + '/' + f.items.length + '</span></div>';
      f.items.forEach(function (it, i) {
        var key = f.floor + '|' + i;
        var on = saved[key];
        html += '<label class="list-item" style="cursor:pointer"><input type="checkbox" data-ck="' + esc(key) + '" style="width:auto"' + (on ? ' checked' : '') + '>' +
          '<span style="flex:1">' + esc(it) + '</span></label>';
      });
      html += '</div>';
    });
    html += '<button class="btn primary block" id="clGo" style="margin-top:12px">마감 저장 · 서명(' + esc(d.sign.마감책임자) + ')</button>';
    var body = $('#clBody');
    body.className = '';
    body.innerHTML = html;
    $('#clGo').onclick = function () {
      var o = {};
      $$('[data-ck]').forEach(function (c) { o[c.getAttribute('data-ck')] = c.checked; });
      api('close_save', { date: d.date, checklist: o })
        .then(function (r) { if (r) toast('마감 저장 · 서명 완료'); }).catch(function () {});
    };
  });
}

/* 25. 내 업무 — v1.6.11 맡은 임무·직무·등급별 필터 (지시 #19578)
 *   근무표에서 맡은 역할(등원운행·마감·하원운행·병원 등) + 파트/부서 + 사원등급에 맞는
 *   할일만 보여 준다. 경영진은 현장 할일 대신 경영총괄·승인대기 요약만. */
function viewTasks() {
  var v = $('#view');
  v.innerHTML = pageHead('내 업무', dateKo(state.date), dateNav('tkDate', state.date)) +
    '<div id="tkDuty"></div><div id="tkBody" class="empty">불러오는 중…</div>';
  bindDateNav('tkDate', viewTasks);
  dutyPaint('#tkDuty');
  api('tasks', { date: state.date }).then(function (d) {
    if (!d) return;
    api('media_feedback_inbox', {}).then(function (fb) {
      if (fb && fb.items && fb.items.length) {
        var box = '<div class="card" style="margin-bottom:12px;border-color:#F0D89A;background:#FFFDF7"><div class="card-t"><span class="dot" style="background:#C98A00"></span>' +
          '선생님 피드백 ' + fb.total + '건 <span class="fb-tag">내부 전용</span>' +
          '<a class="btn sm ghost" style="margin-left:auto" href="#/media/board">영상피드</a></div>' +
          fb.items.map(function (it) {
            return '<div class="fb-line"><div class="d">' + esc(String(it.날짜).substring(5)) + '</div><div style="flex:1">' +
              '<div><b>' + esc(it.dog || '개체') + '</b> <span class="muted small">' + esc(it.slotLabel) + '</span> ' +
              '<span class="who">' + esc(it.피드백작성자) + '</span></div>' +
              '<div class="small">' + esc(it.내부피드백) + '</div></div></div>';
          }).join('') + '</div>';
        $('#tkBody').insertAdjacentHTML('beforebegin', box);
      }
    }).catch(function () { });
    var fl = d.필터 || {};
    var chips = '';
    if (d.exec) {
      chips = '<span class="chip">경영진 · 현장 업무 제외</span>';
    } else {
      (fl.칠판 || []).forEach(function (r) { chips += '<span class="chip pink">' + esc(chalkName(r)) + '</span>'; });
      if (fl.파트) chips += '<span class="chip">' + esc(fl.파트) + (fl.팀 ? ' · ' + esc(fl.팀) : '') + '</span>';
      if (fl.등급) chips += '<span class="chip">' + esc(fl.등급) + (fl.직급군 ? ' · ' + esc(fl.직급군) : '') + '</span>';
      if (!(fl.칠판 || []).length) chips += '<span class="chip">오늘 근무표 역할 없음 → 직무 기준</span>';
    }
    var html = '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>보이는 기준' +
      '<span class="muted small" style="margin-left:auto">' + esc(fl.이름 || '') + '</span></div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap">' + chips + '</div>' +
      (d.hidden ? '<div class="muted small" style="margin-top:6px">내 임무·직무·등급에 해당하지 않는 업무 <b>' + d.hidden + '건</b>은 숨겼습니다.</div>' : '') +
      '</div>';
    if (d.exec && d.경영) {
      var k = d.경영;
      html += '<div class="grid g3" style="margin-bottom:12px">' + stat('보고 미제출', k.보고미제출 + '/' + k.보고대상, k.보고미제출 > 0) +
        stat('승인 대기', k.승인대기 + '건', k.승인대기 > 0) + stat('멍바디 미체크', k.멍바디미체크, k.멍바디미체크 > 0) + '</div>' +
        '<div class="card"><div class="card-t"><span class="dot"></span>경영총괄 · 승인</div>' +
        '<div class="kv"><div class="k">미배정 블록</div><div>' + esc(k.미배정블록) + '</div>' +
        '<div class="k">미촬영 영상</div><div>' + esc(k.미촬영) + '</div>' +
        '<div class="k">연차·휴가</div><div>' + esc(k.연차) + '명</div></div>' +
        '<div class="row" style="gap:6px;margin-top:10px"><a class="btn sm primary" href="#/exec">경영총괄 홈</a>' +
        '<a class="btn sm" href="#/report-form/status">제출 현황</a><a class="btn sm" href="#/leave/check">연차 확인</a></div></div>';
      $('#tkBody').outerHTML = html;
      return;
    }
    html += '<div class="grid g3" style="margin-bottom:12px">' + stat('내 할일', d.total) + stat('완료', d.done) +
      stat('남음', d.total - d.done, d.total - d.done > 0) + '</div><div class="card">';
    if (!d.tasks.length) html += '<div class="empty">오늘 내 임무에 맞는 업무가 없습니다.' + (d.hidden ? '<br><span class="muted small">(다른 직무·등급 업무 ' + d.hidden + '건은 숨김)</span>' : '') + '</div>';
    d.tasks.forEach(function (t) {
      var done = t.상태 === 'done';
      html += '<div class="list-item"><input type="checkbox" data-task="' + esc(t.task_id) + '" style="width:auto"' + (done ? ' checked' : '') + '>' +
        '<div style="flex:1"><div style="' + (done ? 'text-decoration:line-through;color:#9b9b9b' : '') + '"><b>' + esc(t.제목) + '</b></div>' +
        '<div class="muted">' + esc(t.방식 === 'auto' ? '자동 체크' : '수동') + (t.완료시각 ? ' · ' + esc(t.완료시각) : '') + '</div></div>' +
        '<span class="chip ' + (done ? 'ok' : 'warn') + '">' + esc(t.상태) + '</span></div>';
    });
    html += '</div>';
    if (!$('#tkBody')) return;
    $('#tkBody').outerHTML = html;
    /* v1.6.12 — 낙관적 UI: 체크는 즉시 반영하고, 실패하면 되돌린다(전체 다시 그리지 않음). */
    $('#view').addEventListener('change', function (e) {
      var c = e.target.closest('[data-task]');
      if (!c) return;
      var on = c.checked, row = c.closest('.list-item');
      var tEl = row ? row.querySelector('div[style]') : null;
      var chip = row ? row.querySelector('.chip') : null;
      if (tEl) tEl.style.cssText = on ? 'text-decoration:line-through;color:#9b9b9b' : '';
      if (chip) { chip.className = 'chip ' + (on ? 'ok' : 'warn'); chip.textContent = on ? 'done' : 'todo'; }
      tkPaintCount();
      api('task_toggle', { task_id: c.getAttribute('data-task'), status: on ? 'done' : 'todo' })
        .then(function () { cacheBustAction('tasks'); })
        .catch(function (err) {
          c.checked = !on;
          if (tEl) tEl.style.cssText = on ? '' : 'text-decoration:line-through;color:#9b9b9b';
          if (chip) { chip.className = 'chip ' + (on ? 'warn' : 'ok'); chip.textContent = on ? 'todo' : 'done'; }
          tkPaintCount();
          toast((err && err.message) || '저장하지 못했습니다');
        });
    }, { once: true });
  });
}

/** 내 업무 — 체크 즉시 KPI(내 할일/완료/남음)만 다시 센다. */
function tkPaintCount() {
  var boxes = $$('#tkBody [data-task]');
  if (!boxes.length) return;
  var done = 0;
  boxes.forEach(function (b) { if (b.checked) done++; });
  $$('#tkBody .stat').forEach(function (st) {
    var k = st.querySelector('.k'), vv = st.querySelector('.v');
    if (!k || !vv) return;
    if (k.textContent === '내 할일') vv.textContent = String(boxes.length);
    else if (k.textContent === '완료') vv.textContent = String(done);
    else if (k.textContent === '남음') vv.textContent = String(boxes.length - done);
  });
}

/* 26. 경영지원 홈 */
function viewAdmin() {
  var v = $('#view');
  v.innerHTML = pageHead('경영지원 홈', '오늘 운영 요약', dateNav('adDate', state.date)) + '<div id="adBody" class="empty">불러오는 중…</div>';
  bindDateNav('adDate', viewAdmin);
  api('admin', { date: state.date }).then(function (d) {
    if (!d) return;
    var s = d.summary;
    var html = '<div class="grid g4">' + stat('세션', s.입실 + '/' + s.등원예정) + stat('미배정', s.미배정블록, s.미배정블록 > 0) +
      stat('영상 발송률', d.media.발송률 + '%') + stat('리포트 발송률', d.report.발송률 + '%') + '</div>';
    html += '<div class="grid g2" style="margin-top:12px">' +
      '<div class="card"><div class="card-t"><span class="dot"></span>영상·자료</div><div class="kv">' +
      '<div class="k">전체</div><div>' + d.media.전체 + '</div><div class="k">발송완료</div><div>' + d.media.발송완료 + '</div>' +
      '<div class="k">승인대기</div><div>' + d.media.승인대기 + '</div><div class="k">미촬영</div><div>' + d.media.미촬영 + '</div></div></div>' +
      '<div class="card"><div class="card-t"><span class="dot"></span>업무·승인</div><div class="kv">' +
      '<div class="k">보고 미제출</div><div>' + s.보고미제출 + '명</div><div class="k">멍바디 미체크</div><div>' + s.멍바디미체크 + '건</div>' +
      '<div class="k">승인 대기</div><div>' + d.approvals.대기 + '건</div><div class="k">지각</div><div>' + d.지각 + '명</div></div></div></div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>설정 요약</div><div class="kv">' +
      '<div class="k">업무폰 메일</div><div>' + esc(d.업무폰메일) + '</div>' +
      '<div class="k">유상운송</div><div>' + esc(d.유상운송) + ' <span class="muted">(M7 픽드랍 자리 유지)</span></div>' +
      '<div class="k">차량</div><div>' + esc(d.vehicle.만료예정) + '</div></div>' +
      '<a class="btn sm" href="#/shift/edit">근무표 설정</a></div>';
    html += '<div class="card" style="margin-top:12px"><div class="card-t"><span class="dot"></span>결산 · 대표이사 보고</div>' +
      '<div class="row" style="gap:6px;margin-bottom:8px"><button class="btn sm primary" id="clDay">일일</button>' +
      '<button class="btn sm" id="clWeek">주간</button><button class="btn sm" id="clMonth">월간</button>' +
      '<span style="flex:1"></span><a class="btn sm ghost" href="#/hrcase">사안평가</a><a class="btn sm ghost" href="#/billing">견적·결제</a></div>' +
      '<div id="clPanel" class="empty">불러오는 중…</div></div>';
    /* v1.7.14 — 보안 · 비밀유지 서약 현황 카드 */
    html += '<div id="ndaAdmin"></div>';
    $('#adBody').outerHTML = html;
    ndaAdminLoad();
    closeRender('day');
    $('#clDay').onclick = function () { closeRender('day'); };
    $('#clWeek').onclick = function () { closeRender('week'); };
    $('#clMonth').onclick = function () { closeRender('month'); };
  });
}

function closeRender(kind) {
  var box = $('#clPanel');
  if (!box) return;
  ['clDay', 'clWeek', 'clMonth'].forEach(function (id) {
    var b = $('#' + id); if (b) b.className = 'btn sm' + ((id === 'clDay' && kind === 'day') || (id === 'clWeek' && kind === 'week') || (id === 'clMonth' && kind === 'month') ? ' primary' : '');
  });
  if (kind === 'day') {
    api('close_get', { date: state.date }).then(function (d) {
      if (!d) return;
      var a = d.agg;
      var h = '<div class="grid g4" style="margin-bottom:10px">' + stat('등원', a.등원수) + stat('호텔', a.호텔수) +
        stat('견적매출', won(a.매출자동 || 0)) + stat('사고', a.사고건수, a.사고건수 > 0) + '</div>';
      if (d.close) h += '<div class="chip ok">결산 확인 ' + esc(d.close.확인시각) + ' · 카톡 ' + esc(d.close.카톡발송상태) + '</div>';
      h += '<div class="grid g2" style="margin-top:8px"><label class="f"><span class="l">매출 합계(원)</span><input id="clRev" type="number" value="' + esc(d.close ? d.close.매출합계 : (a.매출자동 || 0)) + '"></label>' +
        '<label class="f"><span class="l">현금·결제 확인</span><select id="clCash">' + optHtml(['확인', '미확인', '차이있음'], d.close ? d.close.현금입금확인 : '확인') + '</select></label></div>' +
        '<label class="f"><span class="l">비고</span><input id="clMemo" type="text" value="' + esc(d.close ? d.close.비고 : '') + '" placeholder="특이사항"></label>' +
        '<button class="btn primary block" id="clGo" style="margin-top:8px">결산 확인 및 대표이사 보고</button>' +
        '<div id="clOut"></div>';
      box.innerHTML = h;
      box.className = '';
      $('#clGo').onclick = function () {
        api('close_confirm', { date: state.date, revenue: $('#clRev').value, cash: $('#clCash').value, memo: $('#clMemo').value }).then(function (r) {
          if (!r) return;
          toast('결산 저장 · 대표보고 큐 생성');
          modal('<h3>대표이사 카카오톡 결산보고</h3><div class="muted small">복사하여 카카오톡으로 전달하거나, 카카오 비즈니스 연동 시 자동 발송됩니다.</div>' +
            '<textarea id="clBody" rows="9" style="width:100%;margin-top:8px">' + esc(r.대표보고본문) + '</textarea>' +
            '<div class="row" style="margin-top:8px"><button class="btn primary" id="clCopy">복사</button>' +
            '<a class="btn" id="clKakao" href="https://sharer.kakao.com/talk/friends/picker/link" target="_blank" rel="noopener">카톡으로 보내기</a></div>');
          $('#clCopy').onclick = function () { closeModal(); copyText($('#clBody').value); };
          api('close_queue', { close_id: r.close_id, method: '복사전달' }).catch(function () {});
          closeRender('day');
        }).catch(function (e) { toast(e && e.message ? e.message : '결산 실패'); });
      };
    }).catch(function () {});
    return;
  }
  api('close_report', { period: kind, date: state.date }).then(function (d) {
    if (!d) return;
    var t = d.totals;
    var h = '<div class="grid g4" style="margin-bottom:10px">' + stat('기간', d.from.substring(5) + '~' + d.to.substring(5)) +
      stat('일평균 등원', t.등원일평균) + stat('매출 합계', won(t.매출)) + stat('사고', t.사고) + '</div>' +
      '<textarea id="clRange" rows="7" style="width:100%">' + esc(d.대표보고본문) + '</textarea>' +
      '<div class="row" style="margin-top:8px"><button class="btn primary" id="clCopy2">보고 본문 복사</button>' +
      '<a class="btn" href="https://sharer.kakao.com/talk/friends/picker/link" target="_blank" rel="noopener">카톡으로 보내기</a></div>';
    box.innerHTML = h; box.className = '';
    $('#clCopy2').onclick = function () { copyText($('#clRange').value); };
  }).catch(function () {});
}

/* + 인수인계 */
function viewHandover() {
  var v = $('#view');
  v.innerHTML = pageHead('인수인계', '교대 카드 · 병원/케어 분리 · 미처리 이월', dateNav('hoDate', state.date)) +
    '<div id="hoBody" class="empty">불러오는 중…</div>';
  bindDateNav('hoDate', viewHandover);
  api('handover', { date: state.date }).then(function (d) {
    if (!d) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>병원</div>' + hoList(d.tabs.병원) + '</div>' +
      '<div class="card"><div class="card-t"><span class="dot"></span>케어</div>' + hoList(d.tabs.케어) + '</div>' +
      '<div class="card"><div class="card-t"><span class="dot"></span>이월</div>' + hoList(d.tabs.이월) + '</div>' +
      '<div class="card"><div class="card-t"><span class="dot"></span>카드 추가</div>' +
      '<div class="grid g2"><label class="f"><span class="l">구분</span><select id="hoTab"><option>케어</option><option>병원</option><option>이월</option></select></label>' +
      '<label class="f"><span class="l">개체 (선택)</span><input id="hoDog" type="text" placeholder="예: 말론"></label></div>' +
      '<label class="f"><span class="l">내용</span><textarea id="hoMemo" placeholder="예: 귀 상태 관찰, 15시 이후 재확인"></textarea></label>' +
      '<button class="btn primary block" id="hoGo">인수인계 저장</button></div>';
    $('#hoBody').outerHTML = html;
    $('#hoGo').onclick = function () {
      api('handover_save', { date: d.date, tab: $('#hoTab').value, memo: $('#hoMemo').value })
        .then(function (r) { if (r) { toast('저장'); viewHandover(); } }).catch(function () {});
    };
  });
}
function hoList(arr) {
  /* v1.7.0 — 훈련·소지품·가이드 기록은 인수인계 저장소를 공유한다. 접두어 행은 숨긴다. */
  arr = (arr || []).filter(function (x) { return String(x.메모 || '').indexOf('PK17') !== 0; });
  if (!arr || !arr.length) return '<div class="empty">없음</div>';
  return arr.map(function (x) {
    return '<div class="list-item"><div class="muted" style="width:74px">' + esc((x.시각 || '').substring(5, 16)) + '</div>' +
      '<div style="flex:1">' + (x.dog ? '<b>' + esc(x.dog) + '</b> ' : '') + esc(x.메모) + '</div>' +
      '<span class="chip">' + esc(x.작성) + '</span></div>';
  }).join('');
}

/* 더보기 — v1.6.12: 섹션별로 나눠 보여 준다(영상촬영 · 픽드랍 서비스 · 오늘 · 아이들 · 근무 · 일지/인사). */
function viewMore() {
  var v = $('#view');
  var u = state.user || {};
  var can = function (k) {
    if (!k) return true;
    if (k === 'ojtview') return !!(ojtIsMine() || ojtCanManage());
    return !!(state.user && state.user[k]);
  };
  var SECTIONS = [
    ['🏠 첫 화면', [
      ['#/home', '내 홈'], ['#/lead', '팀장 홈', 'canLead'], ['#/medical-home', '메디컬 홈'],
      ['#/training/guide', '🎓 훈련 가이드']
    ]],
    ['📸 영상촬영', [
      ['#/capture', '📹 인앱 촬영'],
      ['#/capture/drafts', '🗂 드래프트 · 편집함'],
      ['#/media/board', '영상피드'],
      ['#/media/review', '영상 승인함', 'canLead'],
      ['#/photogenic', '⭐ 포토제닉 후보함', 'canPhoto']
    ]],
    ['🚐 픽드랍 서비스', [
      ['#/pickdrop', '배차 · 라이브맵'],
      ['#/pickdrop/timetable', '운행 타임테이블'],
      ['#/pickdrop/driver', '현장 운행 모드'],
      ['#/pickdrop/spacepet', '우주펫 위탁 관리']
    ]],
    ['오늘', [
      ['#/chat', '💬 채팅 · 알림'], ['#/board', '타임라인 보드'], ['#/today/checkin', '등원·퇴원 체크'],
      ['#/admit', '🐶 등원견 배치'], ['#/tasks', '내 업무'], ['#/cart', '장바구니·통합결제'], ['#/handover', '인수인계']
    ]],
    ['아이들', [
      ['#/dogs', '등원견 목록'], ['#/owners', '보호자 연락처'], ['#/salon', '펫살롱'], ['#/bodycheck', '멍바디'],
      ['#/training-plan', '🎯 집중·재활훈련'], ['#/assign', '훈련 배정'], ['#/assign/me', '내 배정']
    ]],
    ['근무', [
      ['#/shift', '근무표'], ['#/schedule', '주간·월간 근무배치', 'canBatch'], ['#/shift/me', '내 근무'],
      ['#/leave/new', '연차 신청'], ['#/leave/substitute', '대체자 수락'], ['#/leave/check', '연차 확인', 'canLead'],
      ['#/attendance', '근태'], ['#/break', '☕ 직원 휴게'], ['#/resign', '퇴직원'], ['#/supplies', '소모품 구매']
    ]],
    ['일지 · 인사', [
      ['#/report-form', '업무보고서'], ['#/report-form/status', '제출 현황', 'canLead'], ['#/report-form/close', '마감 Checklist'],
      ['#/eval', '인사평가'], ['#/org', '조직도'], ['#/onboarding', ojtMenuLabel, 'ojtview'], ['#/billing', '가격·견적'],
      ['#/inventory', '용품 재고'], ['#/hrcase', '사안평가', 'canAdmin'], ['#/admin', '경영지원 홈', 'canAdmin'],
      ['#/security', '🔐 비밀유지 서약', 'canAdmin'],
      ['#/master', '마스터 설계', 'canMaster'], ['#/shift/edit', '근무표 설정', 'canLead']
    ]]
  ];
  var html = pageHead('더보기', (u.이름 || '') + ' · ' + ((u.직위 && u.직위 !== '없음') ? u.직위 : (u.호칭 || u.역할 || '')));
  SECTIONS.forEach(function (sec) {
    var links = sec[1].filter(function (l) { return can(l[2]); });
    if (!links.length) return;
    html += '<div class="card more-sec"><div class="more-sec-t">' + sec[0] + '</div><div class="grid g2">' +
      links.map(function (l) { var lab = typeof l[1] === 'function' ? l[1]() : l[1]; return '<a class="btn" href="' + l[0] + '">' + esc(lab) + '</a>'; }).join('') + '</div></div>';
  });
  html += '<div class="card"><div class="more-sec-t">🔔 알림</div>' +
    '<div class="row" style="gap:6px"><button class="btn" id="moreAlertMute">' + pkAlertMuteLabel() + '</button>' +
    (pkOsNotifySupported() ? '<button class="btn ghost" id="moreAlertOs">브라우저 알림 허용</button>' : '') + '</div>' +
    '<div class="muted small" style="margin-top:6px">새 채팅·결재가 오면 짧은 알림음이 납니다. 앱(APK)에서는 화면이 꺼져 있어도 상단 알림으로 받습니다.</div></div>';
  html += '<div class="card"><div class="row"><button class="btn" id="moreApi">웹앱 주소 설정</button>' +
    '<button class="btn" id="moreOut">로그아웃</button></div></div>';
  html += '<div class="muted" style="text-align:center;margin-top:18px">펫코도니아 그룹웨어 v' + (window.PETKO_VERSION || '1.0.0') +
    ' · ISLAND FOR ALL PET.</div>';
  v.innerHTML = html;
  $('#moreApi').onclick = renderSetup;
  $('#moreOut').onclick = function () { signOut(); };
  var mA = $('#moreAlertMute'); if (mA) mA.onclick = function () { pkAlertToggle(); };
  var mO = $('#moreAlertOs'); if (mO) mO.onclick = function () { pkOsNotifyAsk(); };
}

/* ------------------------------ boot ------------------------------ */
window.addEventListener('hashchange', route);
document.addEventListener('DOMContentLoaded', function () {
  $('#btnNav').onclick = function () { $('#side').classList.toggle('open'); v173NavReveal(); };
  $('#btnMe').onclick = function () { location.hash = '#/more'; };
  try { pkAlertBoot(); } catch (e) { }
  boot();
});

/* =====================================================================
 * v1.5.0 화면 — 펫살롱 · 장바구니/통합결제 · 재고 · 마스터 설계 · 보호자 뷰
 * ===================================================================== */

var SV = { date: todayStr(), view: 'day', groomer: '', listTab: 'today', calMonth: '' };
/* 데이터 슬롯 — 일(타임테이블)·주·월(서비스 캘린더) 응답을 따로 보관해 필요한 부분만 다시 그린다. */
var SD = { day: null, dayDate: '', cal: null, calMonth: '', week: null, weekDate: '' };

function svcChips(list) {
  if (!list || !list.length) return '';
  return list.map(function (s) { return '<span class="chip mini">' + esc(s) + '</span>'; }).join('');
}
function isMaster() { return !!(state.user && state.user.canMaster); }

/* ------------------------------ 펫살롱 ------------------------------ */
function viewSalon() {
  var v = $('#view');
  v.innerHTML = pageHead('펫살롱', '오늘 타임테이블 · 예약 일정 · 서비스 캘린더',
    '<a class="btn sm" href="#/salon/stats" data-lead="1">매출·재방문</a>' +
    '<button class="btn sm" id="salonPrice">가격표</button>' +
    '<button class="btn sm primary" id="salonNew">+ 예약</button>') +
    '<div class="row" style="gap:6px;margin-bottom:10px">' +
    '<button class="btn sm" id="svPrev">←</button>' +
    '<input type="date" id="svDate" value="' + esc(SV.date) + '" style="width:150px">' +
    '<button class="btn sm" id="svNext">→</button>' +
    '<button class="btn sm" id="svToday">오늘</button>' +
    '<span class="spacer"></span>' +
    '<div class="sal-tabs">' +
    '<button class="sal-tab' + (SV.view === 'day' ? ' on' : '') + '" data-sv="day">타임테이블</button>' +
    '<button class="sal-tab' + (SV.view === 'week' ? ' on' : '') + '" data-sv="week">주간</button>' +
    '<button class="sal-tab' + (SV.view === 'month' ? ' on' : '') + '" data-sv="month">월간 달력</button>' +
    '</div></div><div id="salonBody" class="empty">불러오는 중…</div>';
  $('#svPrev').onclick = function () { SV.date = shiftSalonDate(SV.date, SV.view, -1); salonDateChange(); };
  $('#svNext').onclick = function () { SV.date = shiftSalonDate(SV.date, SV.view, 1); salonDateChange(); };
  $('#svToday').onclick = function () { SV.date = todayStr(); SV.listTab = 'today'; salonDateChange(); };
  $('#svDate').onchange = function () { SV.date = this.value || todayStr(); salonDateChange(); };
  $$('[data-sv]').forEach(function (b) {
    b.onclick = function () {
      SV.view = b.getAttribute('data-sv');
      SV.listTab = SV.view === 'month' ? 'month' : 'today';
      $$('[data-sv]').forEach(function (x) { x.classList.toggle('on', x === b); });
      salonLoad();
    };
  });
  $('#salonNew').onclick = function () { salonBookModal(null); };
  $('#salonPrice').onclick = salonPriceModal;
  salonLoad();
}

/** 날짜 이동 — 달력 기준월도 함께 옮긴다. */
function salonDateChange() {
  SV.calMonth = monthOf(SV.date);
  var inp = $('#svDate');
  if (inp) inp.value = SV.date;
  salonLoad();
}

function shiftSalonDate(d, view, n) {
  if (view === 'month') {
    var p = d.split('-'), y = +p[0], m = +p[1] + n;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    return y + '-' + pad2(m) + '-01';
  }
  return addDays(d, view === 'week' ? 7 * n : n);
}

var SALON_ST_CLASS = { '예약': '', '확정': 'ok', '도착': 'warn', '완료': 'done', '노쇼': 'bad', '취소': 'off' };
var SALON_ST_CHIP = { '예약': '', '확정': 'ok', '도착': 'warn', '완료': 'ok', '노쇼': 'bad', '취소': '' };

/* 서비스 구분 색 — 메뉴 이름으로 갈래를 정한다(달력 점·범례). */
var SALON_SVC = [
  { k: 'svc1', n: '전체미용', re: /전체미용/ },
  { k: 'svc2', n: '부분미용', re: /부분미용/ },
  { k: 'svc3', n: '목욕·건조', re: /목욕/ },
  { k: 'svc4', n: '위생관리', re: /위생/ },
  { k: 'svc5', n: '스포팅', re: /스포팅/ },
  { k: 'svc6', n: '디셰딩', re: /디셰딩/ },
  { k: 'svc7', n: '스파', re: /스파/ },
  { k: 'svc8', n: '기타', re: /[\s\S]/ }
];
function salonSvcKey(menu) {
  for (var i = 0; i < SALON_SVC.length; i++) if (SALON_SVC[i].re.test(String(menu || ''))) return SALON_SVC[i].k;
  return 'svc8';
}
function salonSvcName(k) {
  for (var i = 0; i < SALON_SVC.length; i++) if (SALON_SVC[i].k === k) return SALON_SVC[i].n;
  return '기타';
}

/** 화면에 필요한 것만 받는다 — 일: day + month, 주: week, 월: month. */
function salonLoad() {
  if (SV.view === 'week') {
    salonLoadWeek();
    salonLoadCal();
    return;
  }
  if (SV.view === 'month') {
    salonLoadCal();
    salonPaint();
    return;
  }
  swr('salon_board', { date: SV.date, view: 'day' }, function (d) {
    if (SV.view !== 'day' || SV.date !== d.date) return;
    SD.day = d; SD.dayDate = d.date; salonPaint();
  });
  if (SV.listTab === 'week') salonLoadWeek();
  salonLoadCal();
}

function salonLoadWeek() {
  var want = SV.date;
  swr('salon_board', { date: want, view: 'week' }, function (d) {
    if (SV.date !== want || SV.view === 'month') return;
    SD.week = d; SD.weekDate = want; salonPaint();
  });
}

function salonLoadCal() {
  var m = SV.calMonth || monthOf(SV.date);
  swr('salon_board', { date: m + '-01', view: 'month' }, function (d) {
    if (m !== (SV.calMonth || monthOf(SV.date))) return;
    SD.cal = d; SD.calMonth = m; salonPaint();
  });
}

function salonCal(month) {
  var m = month || SV.calMonth || monthOf(SV.date);
  return (SD.cal && SD.calMonth === m) ? SD.cal : null;
}

function salonPaint() {
  var host = $('#salonBody');
  if (!host) return;
  var html = '';
  if (SV.view === 'month') {
    var mc = salonCal();
    html = (mc ? salonStatsHtml(mc) : '') + salonCalHtml(true) + salonListHtml(SD.day, 'month');
  } else if (SV.view === 'week') {
    var w = (SD.week && SD.weekDate === SV.date) ? SD.week : null;
    if (!w) { host.className = 'empty'; host.innerHTML = '불러오는 중…'; return; }
    html = salonStatsHtml(w) + salonWeekBoardHtml(w) + salonCalHtml(false);
  } else {
    var d = (SD.day && SD.dayDate === SV.date) ? SD.day : null;
    if (!d) { host.className = 'empty'; host.innerHTML = '불러오는 중…'; return; }
    html = salonStatsHtml(d) + '<div class="sal-dash">' + salonTableHtml(d) +
      '<div class="sal-side">' + salonListHtml(d) + salonCalHtml(false) + '</div></div>';
  }
  host.className = '';
  host.innerHTML = html;
  salonBind(host);
}

function salonBind(host) {
  $$('[data-book]', host).forEach(function (el) {
    el.onclick = function () { salonBookDetail(el.getAttribute('data-book')); };
  });
  $$('[data-link]', host).forEach(function (b) {
    b.onclick = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      var sid = b.getAttribute('data-link'), did = b.getAttribute('data-dog');
      guard(api('salon_link', { session_id: sid.indexOf('SE') === 0 ? sid : '', dog_id: did, date: SV.date })).then(function (r) {
        toast('미용 예약을 만들었습니다 (' + (r.start || '') + ')');
        viewSalon();
      });
    };
  });
  $$('[data-new]', host).forEach(function (b) {
    b.onclick = function (e) { if (e && e.stopPropagation) e.stopPropagation(); salonBookModal(null); };
  });
  $$('[data-mday]', host).forEach(function (el) {
    el.onclick = function () {
      SV.date = el.getAttribute('data-mday');
      SV.calMonth = monthOf(SV.date);
      SV.view = 'day'; SV.listTab = 'today';
      viewSalon();
    };
  });
  $$('[data-calnav]', host).forEach(function (b) {
    b.onclick = function (e) { if (e && e.stopPropagation) e.stopPropagation(); salonCalNav(+b.getAttribute('data-calnav')); };
  });
  $$('[data-list]', host).forEach(function (b) {
    b.onclick = function () {
      SV.listTab = b.getAttribute('data-list');
      if (SV.listTab === 'week') salonLoadWeek();
      if (SV.listTab === 'month') salonLoadCal();
      salonPaint();
    };
  });
}

function salonCalNav(n) {
  var m = SV.calMonth || monthOf(SV.date);
  var p = m.split('-'), y = +p[0], mo = +p[1] + n;
  if (mo < 1) { mo = 12; y--; } if (mo > 12) { mo = 1; y++; }
  SV.calMonth = y + '-' + pad2(mo);
  if (SV.view === 'month') SV.date = SV.calMonth + '-01';
  SD.cal = null;
  salonPaint();
  salonLoadCal();
}

function salonStatsHtml(d) {
  var s = (d && d.stats) || {};
  return '<div class="grid g4" style="margin-bottom:10px">' +
    stat('예약', nf(s.건수)) + stat('완료', nf(s.완료)) +
    stat('노쇼', nf(s.노쇼), s.노쇼 > 0) + stat('매출', money(s.매출) + '원') + '</div>';
}

/** ① 당일 타임테이블 — 지금 화면 그대로를 첫 영역에 둔다. */
function salonTableHtml(d) {
  var gs = d.groomers || [];
  var head = '<div class="sal-sec-h"><b>오늘 타임테이블</b>' +
    '<span class="muted">' + esc(dateKo(d.date || SV.date)) + ' · 미용사 ' + gs.length + '명</span>' +
    '<button class="btn sm ghost" data-new="1" style="margin-left:auto">+ 예약</button></div>';
  var link = '';
  if (d.등원견 && d.등원견.length) {
    link = '<div class="sal-link"><div class="sal-link-h">등원견 미용 연계</div><div class="row">' +
      d.등원견.map(function (x) {
        return '<span class="chip mini' + (x.예약여부 ? ' ok' : '') + '">' + esc(x.개체) + ' · ' + esc(x.사업부) +
          (x.예약여부 ? ' ✓' : ' <button class="btn sm" data-link="' + esc(x.session_id || x.dog_id) + '" data-dog="' + esc(x.dog_id) + '">+ 미용</button>') + '</span>';
      }).join('') + '</div></div>';
  }
  var body = gs.length ? '<div class="sal-tt">' + salonDayHtml(d) + '</div>'
    : '<div class="sal-empty">미용사 설정이 없습니다. 마스터 설계에서 미용사를 추가해 주세요.</div>';
  return '<div class="card sal-sec">' + head + link + body + '</div>';
}

function salonDayHtml(d) {
  var html = '<div class="salon-grid">';
  (d.groomers || []).forEach(function (g) {
    var slots = (d.slots || {})[g.staff_id] || [];
    html += '<div class="salon-col' + (g.근무일 ? '' : ' off') + '">' +
      '<div class="salon-col-h"><b>' + esc(g.이름) + '</b>' +
      '<span class="muted">' + esc(g.시작) + '~' + esc(g.마감시각) + ' · ' + g.오늘예약 + '건</span>' +
      (g.근무일 ? '' : '<span class="chip bad mini">휴무</span>') + '</div>';
    slots.forEach(function (s) {
      html += '<div class="salon-slot"><span class="salon-t">' + esc(s.시각) + '</span><div class="salon-cell">';
      s.예약.forEach(function (b) { html += salonBookingCard(b); });
      html += '</div></div>';
    });
    html += '</div>';
  });
  html += '</div>';
  return html;
}

/** 주간 보드 — 좁은 화면에서는 가로로 넘겨 본다(칸이 눌려 글자가 세로로 쪼개지지 않게). */
function salonWeekBoardHtml(d) {
  var head = '<div class="sal-sec-h"><b>주간 보드</b>' +
    '<span class="muted">' + esc(dateKo(d.from)) + ' ~ ' + esc(dateKo(d.to)) + '</span></div>';
  return '<div class="card sal-sec">' + head + '<div class="sal-week-wrap">' + salonWeekHtml(d) + '</div></div>';
}

function salonWeekHtml(d) {
  var html = '<div class="salon-week">';
  (d.days || []).forEach(function (day) {
    var list = (d.bookings || []).filter(function (b) { return b.날짜 === day.날짜 && b.상태 !== '취소'; });
    html += '<div class="salon-wday' + (day.날짜 === todayStr() ? ' today' : '') + '">' +
      '<div class="salon-wday-h"><b>' + dateKo(day.날짜) + '</b><span class="muted">' + day.건수 + '건 · ' + money(day.매출) + '원</span></div>';
    list.sort(function (a, b) { return a.시작 < b.시작 ? -1 : 1; });
    if (!list.length) html += '<div class="muted" style="padding:6px">예약 없음</div>';
    list.forEach(function (b) {
      html += '<div class="salon-wbk ' + (SALON_ST_CLASS[b.상태] || '') + '" data-book="' + esc(b.book_id) + '">' +
        '<b>' + esc(b.시작) + '</b> ' + esc(b.개체) + '<div class="muted">' + esc(b.미용사) + ' · ' + esc(b.메뉴) + '</div></div>';
    });
    html += '</div>';
  });
  return html + '</div>';
}

/** ② 예약 일정 — 오늘/이번 주/이번 달. 줄을 누르면 예약 상세(상태 변경·수정). */
function salonListHtml(dayData, forceTab) {
  var tab = forceTab || SV.listTab || 'today';
  var cal = salonCal();
  var weekData = (SD.week && SD.weekDate === SV.date) ? SD.week : null;
  var live = function (b) { return b.상태 !== '취소'; };
  var todayList = ((dayData && dayData.bookings) || []).filter(function (b) { return b.날짜 === SV.date; });
  var weekList = weekData ? (weekData.bookings || []).filter(live) : null;
  var monthList = cal ? (cal.bookings || []).filter(live) : null;
  var rows = tab === 'week' ? (weekList || []) : tab === 'month' ? (monthList || []) : todayList.filter(live);
  rows = rows.slice().sort(function (a, b) { return (a.날짜 + a.시작) < (b.날짜 + b.시작) ? -1 : 1; });

  var head = '<div class="sal-sec-h"><b>펫살롱 예약 일정</b>' +
    '<span class="muted">' + (tab === 'today' ? esc(dateKo(SV.date)) : tab === 'week' ? '이번 주' : (+(SV.calMonth || monthOf(SV.date)).substring(5, 7)) + '월') + '</span>';
  if (forceTab) {
    head += '<button class="btn sm ghost" data-new="1" style="margin-left:auto">+ 예약</button>';
  } else {
    head += '<div class="sal-tabs" style="margin-left:auto">' +
      '<button class="sal-tab' + (tab === 'today' ? ' on' : '') + '" data-list="today">오늘<i>' + todayList.filter(live).length + '</i></button>' +
      '<button class="sal-tab' + (tab === 'week' ? ' on' : '') + '" data-list="week">이번 주' + (weekList ? '<i>' + weekList.length + '</i>' : '') + '</button>' +
      '<button class="sal-tab' + (tab === 'month' ? ' on' : '') + '" data-list="month">이번 달' + (monthList ? '<i>' + monthList.length + '</i>' : '') + '</button>' +
      '</div>';
  }
  head += '</div>';

  var body;
  if (!rows.length) {
    body = '<div class="sal-empty"><div>' + (tab === 'today' ? esc(dateKo(SV.date)) + ' 예약이 없습니다.' : '해당 기간 예약이 없습니다.') + '</div>' +
      '<button class="btn sm primary" data-new="1">+ 예약 등록</button></div>';
  } else {
    body = '<div class="sal-list">';
    var lastDate = '';
    rows.forEach(function (b) {
      if (tab !== 'today' && b.날짜 !== lastDate) {
        lastDate = b.날짜;
        body += '<div class="sal-day-g">' + esc(dateKo(b.날짜)) + '</div>';
      }
      body += salonRowHtml(b);
    });
    body += '</div>';
  }
  return '<div class="card sal-sec">' + head + body + '</div>';
}

function salonRowHtml(b) {
  var cls = SALON_ST_CLASS[b.상태] || '';
  var opt = (b.옵션 && b.옵션.length) ? ' + ' + b.옵션.join(',') : '';
  return '<div class="sal-item ' + cls + '" data-book="' + esc(b.book_id) + '">' +
    '<div class="sal-it-t">' + esc(b.시작) + '<span>' + esc(b.종료) + '</span></div>' +
    '<div class="sal-it-m"><div class="sal-it-n">' + esc(b.개체 || '(개체 미지정)') +
    ' <span class="muted">' + esc(b.견종 || '') + '</span></div>' +
    '<div class="sal-it-s">' + esc(b.미용사 || '') + ' · ' + esc(b.메뉴 || '') + esc(opt) + ' · ' + money(b.최종가) + '원</div></div>' +
    '<span class="chip mini ' + (SALON_ST_CHIP[b.상태] || '') + '">' + esc(b.상태) + '</span></div>';
}

/** ③ 서비스 캘린더 — 날짜별 건수·서비스 구분·매출. 날짜를 누르면 그 날 타임테이블. */
function salonCalHtml(big) {
  var m = SV.calMonth || monthOf(SV.date);
  var cal = salonCal(m);
  var byDay = {}, seen = {};
  ((cal && cal.bookings) || []).forEach(function (b) {
    if (b.상태 === '취소') return;
    var o = byDay[b.날짜] || (byDay[b.날짜] = { n: 0, 매출: 0, svc: {} });
    o.n++; o.매출 += (+b.최종가 || 0);
    var k = salonSvcKey(b.메뉴);
    o.svc[k] = true; seen[k] = true;
  });

  var head = '<div class="sal-sec-h"><b>서비스 캘린더</b>' +
    '<span class="muted">' + (big ? '날짜를 누르면 그 날 예약·타임테이블' : '예약 건수 · 서비스 구분') + '</span>' +
    '<div class="sal-calnav"><button class="btn sm" data-calnav="-1">◀</button>' +
    '<span class="sal-mon">' + (+m.substring(0, 4)) + '년 ' + (+m.substring(5, 7)) + '월</span>' +
    '<button class="btn sm" data-calnav="1">▶</button></div></div>';

  var html = '<div class="sal-cal' + (big ? ' big' : '') + '">';
  ['일', '월', '화', '수', '목', '금', '토'].forEach(function (w, i) {
    html += '<div class="sal-dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>';
  });
  var firstDow = new Date(m + '-01T12:00:00').getDay();
  for (var i2 = 0; i2 < firstDow; i2++) html += '<div class="sal-day out"></div>';
  var dim = daysInMonth(m);
  for (var dd = 1; dd <= dim; dd++) {
    var ds = m + '-' + pad2(dd);
    var wd = new Date(ds + 'T12:00:00').getDay();
    var cls = 'sal-day' + (wd === 0 ? ' sun' : wd === 6 ? ' sat' : '') +
      (ds === todayStr() ? ' today' : '') + (ds === SV.date ? ' sel' : '');
    html += '<div class="' + cls + '" data-mday="' + ds + '"><div class="sal-dn">' + dd + '</div>';
    var info = byDay[ds];
    if (info) {
      html += '<div class="sal-dots">' + Object.keys(info.svc).slice(0, 4).map(function (k) { return '<i class="' + k + '"></i>'; }).join('') + '</div>' +
        '<div class="sal-dcnt">' + info.n + '건</div>';
      if (info.매출) html += '<div class="sal-sales">' + money(info.매출) + '</div>';
    }
    html += '</div>';
  }
  var tail = (7 - ((firstDow + dim) % 7)) % 7;
  for (var t2 = 0; t2 < tail; t2++) html += '<div class="sal-day out"></div>';
  html += '</div>';

  if (cal && !cal.bookings.length) {
    html += '<div class="sal-legend"><span class="muted">이번 달 예약이 아직 없습니다.</span></div>';
  } else if (cal) {
    html += '<div class="sal-legend">' + SALON_SVC.filter(function (s) { return seen[s.k]; }).map(function (s) {
      return '<span><i class="' + s.k + '"></i>' + esc(s.n) + '</span>';
    }).join('') + '</div>';
  }
  return '<div class="card sal-sec">' + head + html + '</div>';
}


/* ---------------------------- 서비스 가격표 (v1.8.6) ----------------------------
 * 미용요금 시트(GR001~)를 그대로 보여 준다. 마스터는 master_list 한 번,
 * 그 외에는 메뉴를 고를 때마다 소형/중형/대형 3건만 salon_calc 으로 계산해 캐시한다.
 */
var SALON_PRICE = { rows: null, at: 0, menus: {}, sel: '' };

function salonBandsFor(rows) { return rows; }

function salonPriceModal() {
  var rules = (SD.day && SD.day.rules) || {};
  var menus = rules.menus || ['목욕·건조', '전체미용', '부분미용', '위생관리', '스포팅', '디셰딩'];
  SALON_PRICE.sel = SALON_PRICE.sel || menus[0];
  var opts = rules.optionPrices || {};
  var optNames = rules.options || Object.keys(opts);
  var html = '<h3>펫살롱 가격표</h3>' +
    '<div class="muted">미용요금표 기준입니다. 모질·엉킴은 추가율, 예약금은 예약할 때 자동으로 계산돼요.</div>' +
    '<div class="sal-tabs" id="spTabs" style="margin:10px 0 8px">' + menus.map(function (m) {
      return '<button class="sal-tab' + (m === SALON_PRICE.sel ? ' on' : '') + '" data-spmenu="' + esc(m) + '">' + esc(m) + '</button>';
    }).join('') + '</div>' +
    '<div id="spBody" class="sp-body"><div class="empty">불러오는 중…</div></div>' +
    '<div class="sp-opts"><div class="card-t" style="margin:12px 0 6px"><span class="dot"></span>옵션 (메뉴에 더해집니다)</div>' +
    '<table class="sp-table"><tbody>' + optNames.map(function (o) {
      var p = opts[o];
      return '<tr><td><b>' + esc(o) + '</b></td><td class="num">' + (p ? money(p) + '원' : '-') + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="sp-note">' +
    '<div>· 모질·엉킴 추가율은 마스터 설정값을 따릅니다(현재 ' + esc(rules.coats ? rules.coats.join('·') : '') + ' / ' + esc(rules.tangles ? rules.tangles.join('·') : '') + ').</div>' +
    (rules.예약금 ? '<div>· 예약금 ' + money(rules.예약금) + '원(' + (rules.예약금율 || 0) + '%) — 예약 확정 시 안내드려요.</div>' : '') +
    (rules.노쇼정책 ? '<div>· ' + esc(rules.노쇼정책) + '</div>' : '') +
    '</div>' +
    '<div class="foot"><button class="btn" id="spX">닫기</button><button class="btn primary" id="spNew">이 가격으로 예약</button></div>';
  modal(html);
  $('#spX').onclick = closeModal;
  $('#spNew').onclick = function () { closeModal(); salonBookModal(null); };
  $$('[data-spmenu]').forEach(function (b) {
    b.onclick = function () {
      SALON_PRICE.sel = b.getAttribute('data-spmenu');
      $$('[data-spmenu]').forEach(function (x) { x.classList.toggle('on', x === b); });
      salonPricePaint();
    };
  });
  salonPriceLoad();
}

/** 미용요금 표를 한 번에(마스터) — 없으면 메뉴별 계산으로 대체. */
function salonPriceLoad() {
  if (SALON_PRICE.rows && Date.now() - SALON_PRICE.at < 600000) { salonPricePaint(); return; }
  api('master_list', { table: 'groom' }).then(function (d) {
    var rows = [];
    (d.rows || []).forEach(function (r) {
      if (String(r['활성'] || 'Y') === 'N') return;
      rows.push({ menu: r['메뉴'], band: r['체중구간'] || r['견종군'], price: +r['기본가'] || 0,
                  minutes: +r['소요분'] || 0, option: String(r['견종군']) === '옵션', memo: r['메모'] || '' });
    });
    SALON_PRICE.rows = rows; SALON_PRICE.at = Date.now();
    salonPricePaint();
  }).catch(function () { salonPriceCalcMenu(SALON_PRICE.sel); });
}

/** 마스터가 아닐 때 — 그 메뉴의 소형/중형/대형만 계산(3건). */
function salonPriceCalcMenu(menu) {
  if (SALON_PRICE.menus[menu]) { salonPricePaint(); return; }
  var box = $('#spBody');
  if (box && menu === SALON_PRICE.sel) box.innerHTML = '<div class="empty">가격을 계산하는 중…</div>';
  var bands = [{ kg: 6, name: '소형 (~8kg)' }, { kg: 12, name: '중형 (~16kg)' }, { kg: 24, name: '대형 (24kg+)' }];
  var out = [], left = bands.length;
  bands.forEach(function (b, i) {
    api('salon_calc', { menu: menu, 체중kg: b.kg, 모질: '단모', 엉킴: '없음' }).then(function (r) {
      out[i] = { menu: menu, band: b.name, price: r.정가, minutes: r.소요분, option: false, memo: '' };
    }).catch(function () { out[i] = null; }).then(function () {
      if (--left === 0) {
        SALON_PRICE.menus[menu] = out.filter(Boolean);
        salonPricePaint();
      }
    });
  });
}

function salonPriceRowsOf(menu) {
  if (SALON_PRICE.rows) {
    return SALON_PRICE.rows.filter(function (r) { return !r.option && String(r.menu) === String(menu); });
  }
  return SALON_PRICE.menus[menu] || null;
}

function salonPricePaint() {
  var box = $('#spBody');
  if (!box) return;
  var rows = salonPriceRowsOf(SALON_PRICE.sel);
  if (!rows) { salonPriceCalcMenu(SALON_PRICE.sel); return; }
  if (!rows.length) { box.innerHTML = '<div class="empty">이 메뉴의 요금 정보가 없습니다.</div>'; return; }
  var bandName = function (b) {
    var s = String(b || '');
    if (s === '~8') return '소형 (~8kg)';
    if (s === '~12') return '소형 (~12kg)';
    if (s === '~16') return '중형 (~16kg)';
    if (s === '~20') return '중형 (~20kg)';
    if (s === '~24') return '대형 (~24kg)';
    if (s === '24+') return '대형 (24kg+)';
    if (s === '소형' || s === '중형' || s === '대형') return s;
    return s || '기본';
  };
  var hh = function (m) { return m ? (m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '') : m + '분') : ''; };
  box.innerHTML = '<table class="sp-table"><thead><tr><th>체급</th><th class="num">기본가</th><th class="num">소요</th></tr></thead><tbody>' +
    rows.map(function (r) {
      return '<tr><td><b>' + esc(bandName(r.band)) + '</b>' + (r.memo ? '<div class="muted small">' + esc(r.memo) + '</div>' : '') + '</td>' +
        '<td class="num"><b>' + money(r.price) + '원</b></td><td class="num muted">' + esc(hh(r.minutes)) + '</td></tr>';
    }).join('') + '</tbody></table>';
}

function salonBookingCard(b) {
  return '<div class="salon-bk ' + (SALON_ST_CLASS[b.상태] || '') + '" data-book="' + esc(b.book_id) + '">' +
    '<div class="salon-bk-t">' + esc(b.시작) + '~' + esc(b.종료) + ' ' + esc(b.상태) + '</div>' +
    '<div class="salon-bk-n">' + esc(b.개체) + ' <span class="muted">' + esc(b.견종) + '</span></div>' +
    '<div class="muted">' + esc(b.메뉴) + ' · ' + money(b.최종가) + '원' + (b.리마인드 === 'Y' ? ' · 🔔' : '') + '</div></div>';
}

/** 예약 등록/수정 + 가격 계산기 + 동의서·알림장. */
function salonBookModal(bookId) {
  var isEdit = !!bookId;
  var data = null;
  var open = function (d) {
    data = d;
    var cur = null;
    (d.bookings || []).forEach(function (x) { if (x.book_id === bookId) cur = x; });
    var dogOpts = (d.등원견 || []).map(function (x) { return x; });
    var html = '<h3>' + (isEdit ? '예약 수정' : '미용 예약') + '</h3>' +
      '<div class="grid g2" style="gap:8px">' +
      '<label class="f"><span class="l">개체</span><select id="bkDog"></select></label>' +
      '<label class="f"><span class="l">담당 미용사</span><select id="bkGr">' + d.groomers.map(function (g) {
        return '<option value="' + esc(g.staff_id) + '"' + (cur && cur.미용staff_id === g.staff_id ? ' selected' : '') + '>' + esc(g.이름) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="f"><span class="l">날짜</span><input type="date" id="bkDate" value="' + esc(cur ? cur.날짜 : SV.date) + '"></label>' +
      '<label class="f"><span class="l">시작</span><input type="time" id="bkStart" value="' + esc(cur ? cur.시작 : '10:00') + '"></label>' +
      '<label class="f"><span class="l">메뉴</span><select id="bkMenu">' + d.rules.menus.map(function (m) {
        return '<option' + (cur && cur.메뉴 === m ? ' selected' : '') + '>' + esc(m) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="f"><span class="l">체중(kg)</span><input type="number" id="bkKg" step="0.1" value="' + (cur ? cur.체중kg : 6) + '"></label>' +
      '<label class="f"><span class="l">모질</span><select id="bkCoat">' + d.rules.coats.map(function (c) {
        return '<option' + (cur && cur.모질 === c ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="f"><span class="l">엉킴</span><select id="bkTan">' + d.rules.tangles.map(function (c) {
        return '<option' + (cur && cur.엉킴 === c ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + '</select></label>' +
      '</div>' +
      '<div id="bkDogInfo" class="sal-doginfo"></div>' +
      '<label class="f"><span class="l">옵션</span><div class="row" id="bkOpts">' + d.rules.options.map(function (o) {
        return '<label class="chip"><input type="checkbox" value="' + esc(o) + '"' + (cur && (cur.옵션 || []).indexOf(o) >= 0 ? ' checked' : '') + '> ' + esc(o) + '</label>';
      }).join('') + '</div></label>' +
      '<div class="grid g3" style="gap:8px">' +
      '<label class="f"><span class="l">할인율(%)</span><input type="number" id="bkRate" min="0" max="100" value="' + (cur ? cur.할인율 : 0) + '"></label>' +
      '<label class="f"><span class="l">지정가격(원)</span><input type="number" id="bkFixed" min="0" value="' + (cur ? cur.지정가격 : 0) + '"></label>' +
      '<label class="f"><span class="l">할인 사유</span><input type="text" id="bkReason" value="' + esc(cur ? cur.할인사유 : '') + '"></label>' +
      '</div>' +
      '<label class="f"><span class="l">메모</span><input type="text" id="bkMemo" value="' + esc(cur ? cur.메모 : '') + '"></label>' +
      '<div class="price-box" id="bkPrice">가격 계산 중…</div>' +
      '<div class="foot"><button class="btn" id="bkClose">닫기</button><button class="btn primary" id="bkSave">저장</button></div>';
    modal(html);
    var calc = function () {
      if (!$('#bkMenu') || !$('#bkPrice')) return;
      var opts = $$('#bkOpts input:checked').map(function (x) { return x.value; });
      guard(api('salon_calc', { menu: $('#bkMenu').value, 체중kg: $('#bkKg').value, 모질: $('#bkCoat').value,
                                 엉킴: $('#bkTan').value, 옵션: opts })).then(function (r) {
        /* 응답이 늦게 오는 사이에 모달을 닫았거나 값이 비어 있으면 그리지 않는다. */
        var box = $('#bkPrice'), rateEl = $('#bkRate'), fixEl = $('#bkFixed');
        if (!box || !r || r.정가 === undefined) return;
        var rate = +((rateEl || {}).value || 0) || 0, fixed = +((fixEl || {}).value || 0) || 0;
        var unit = fixed > 0 ? fixed : Math.round(r.정가 * (100 - rate) / 100);
        box.innerHTML = '<b>정가 ' + money(r.정가) + '원</b> · ' + r.소요분 + '분' +
          '<div class="muted">' + (r.lines || []).map(function (x) { return esc(x.항목) + ' ' + money(x.금액); }).join(' · ') + '</div>' +
          '<div>최종 <b class="red">' + money(unit) + '원</b> · 예약금 ' + money(r.예약금) + '원</div>';
      });
    };
    // 개체 목록
    api('dogs', {}).then(function (dd) {
      var sel = $('#bkDog');
      if (!sel) return;
      sel.innerHTML = (dd.dogs || []).map(function (x) {
        return '<option value="' + esc(x.dog_id) + '"' + (cur && cur.dog_id === x.dog_id ? ' selected' : '') + '>' +
          esc(x.이름) + ' · ' + esc(x.견종) + (x.보호자 ? ' / ' + esc(x.보호자) : '') + '</option>';
      }).join('');
      sel.onchange = function () { salonDogFill(cur, dd.dogs || []); calc(); };
      salonDogFill(cur, dd.dogs || []);
      calc();
    });
    ['#bkMenu', '#bkKg', '#bkCoat', '#bkTan', '#bkRate', '#bkFixed'].forEach(function (s) { $(s).onchange = calc; $(s).oninput = calc; });
    $$('#bkOpts input').forEach(function (x) { x.onchange = calc; });
    calc();   /* 개체 목록을 기다리지 않고 바로 가격을 계산한다(느린 회선에서도 바로 보임) */
    $('#bkClose').onclick = closeModal;
    $('#bkSave').onclick = function () {
      var opts = $$('#bkOpts input:checked').map(function (x) { return x.value; });
      var p = { date: $('#bkDate').value, dog_id: $('#bkDog').value, staff_id: $('#bkGr').value,
                menu: $('#bkMenu').value, 체중kg: $('#bkKg').value, 모질: $('#bkCoat').value,
                엉킴: $('#bkTan').value, 옵션: opts, 시작: $('#bkStart').value,
                할인율: $('#bkRate').value, 지정가격: $('#bkFixed').value, 할인사유: $('#bkReason').value,
                memo: $('#bkMemo').value };
      if (isEdit) p.book_id = bookId;
      guard(api('salon_book', p)).then(function () { closeModal(); toast('예약을 저장했습니다'); viewSalon(); });
    };
  };
  api('salon_board', { date: SV.date, view: 'day' }).then(open);
}


/** 예약 모달 — 개체를 고르면 견종·체중·보호자·연락처·미용주기·다음 미용을 채운다(멍멍이 연동). */
var SALON_W_BY_BAND = { '~8': 6, '~12': 10, '~16': 14, '~20': 18, '~24': 22, '24+': 26 };
function salonDogFill(cur, list) {
  var sel = $('#bkDog'), box = $('#bkDogInfo');
  if (!sel || !box) return;
  var id = sel.value;
  if (!id) { box.innerHTML = ''; return; }
  /* 먼저 목록에 있는 값으로 바로 보여 주고, 상세(연락처·주기·다음 예약)는 도착하면 덮어쓴다. */
  var quick = null;
  (list || []).forEach(function (x) { if (x.dog_id === id) quick = x; });
  if (quick) {
    box.innerHTML = '<div class="sal-doginfo-t">' + esc(quick.이름) + '</div><div class="row" style="gap:4px">' +
      '<span class="chip mini">' + esc(quick.견종 || '') + '</span>' +
      (quick.보호자 ? '<span class="chip mini">보호자 ' + esc(quick.보호자) + '</span>' : '') +
      '</div><div class="muted small">보호자·체중·미용주기를 불러오는 중…</div>';
  }
  api('dog', { id: id }).then(function (d) {
    if (!d || !d.dog) return;
    var g = d.dog, own = d.owner || {};
    var kg = SALON_W_BY_BAND[String(g.체중구간)] || 6;
    var kgEl = $('#bkKg');
    if (kgEl && (!kgEl.value || (cur && cur.dog_id !== id))) { kgEl.value = kg; }
    var nx = (d.펫살롱 && d.펫살롱.다음) || null;
    var bits = [];
    bits.push('<span class="chip mini">' + esc(g.견종) + ' · ' + esc(g.체중구간 || '') + '</span>');
    if (own.이름) bits.push('<span class="chip mini">보호자 ' + esc(own.이름) + (own.연락처 ? ' · ' + esc(own.연락처) : '') + '</span>');
    if (g.미용주기) bits.push('<span class="chip mini">주기 ' + g.미용주기 + '일</span>');
    if (g.알러지 && g.알러지 !== '없음') bits.push('<span class="chip mini warn">알러지 ' + esc(g.알러지) + '</span>');
    if (nx) bits.push('<span class="chip mini">다음 ' + esc(nx.날짜.substring(5)) + ' ' + esc(nx.시작) + '</span>');
    box.innerHTML = '<div class="sal-doginfo-t">' + esc(g.이름) + '</div><div class="row" style="gap:4px">' + bits.join('') + '</div>' +
      '<div class="muted small">체중은 체중구간에서 자동으로 채웁니다 — 실제 몸무게로 고쳐도 됩니다.' +
      (own.주소 ? ' · 픽드랍 주소 연동됨' : '') + '</div>';
    var kg2 = $('#bkKg');
    if (kg2 && kg2.oninput) kg2.oninput();
  }).catch(function () { box.innerHTML = ''; });
}

/** 예약 카드 → 상세(상태·리마인드·동의서·알림장) */
function salonBookDetail(bookId) {
  api('salon_board', { date: SV.date, view: 'day' }).then(function (d) {
    var b = null;
    (d.bookings || []).forEach(function (x) { if (x.book_id === bookId) b = x; });
    if (!b) { toast('예약을 찾을 수 없습니다'); return; }
    var html = '<h3>' + esc(b.개체) + ' · ' + esc(b.시작) + '~' + esc(b.종료) + '</h3>' +
      '<div class="muted">' + esc(b.날짜) + '(' + weekdayKo(b.날짜) + ') · ' + esc(b.미용사) + ' · ' + esc(b.메뉴) +
      (b.옵션.length ? ' + ' + esc(b.옵션.join(',')) : '') + '</div>' +
      '<div class="kv" style="margin-top:8px">' +
      kv('보호자', esc(b.보호자) + ' · ' + esc(b.연락처)) +
      kv('가격', money(b.정가) + '원' + (b.할인율 || b.지정가격 ? ' → ' + money(b.최종가) + '원(' + esc(b.할인사유 || '할인') + ')' : '')) +
      kv('예약금', money(b.예약금) + '원') +
      kv('상태', esc(b.상태)) + kv('출처', esc(b.출처)) + '</div>' +
      '<div class="row" style="margin-top:10px">' +
      ['확정', '도착', '완료', '노쇼', '취소'].filter(function (s) { return s !== b.상태; }).map(function (s) {
        return '<button class="btn sm" data-st="' + s + '">' + s + '</button>';
      }).join('') + '</div>' +
      '<div class="row" style="margin-top:10px">' +
      '<button class="btn sm" id="bkRemind">🔔 리마인드</button>' +
      '<button class="btn sm" id="bkRecord">📸 알림장</button>' +
      '<button class="btn sm" id="bkConsent">✍️ 동의서 링크</button>' +
      '<button class="btn sm" id="bkGuardian">보호자 뷰</button>' +
      '<button class="btn sm" id="bkEdit">수정</button></div>' +
      '<div class="foot"><button class="btn" id="bkX">닫기</button></div>';
    modal(html);
    $$('[data-st]').forEach(function (btn) {
      btn.onclick = function () {
        var st = btn.getAttribute('data-st');
        var reason = st === '노쇼' || st === '취소' ? prompt('사유를 입력해 주세요', '') : '';
        guard(api('salon_status', { book_id: bookId, status: st, reason: reason || '' })).then(function () {
          closeModal(); toast(st + ' 처리했습니다'); viewSalon();
        });
      };
    });
    $('#bkRemind').onclick = function () {
      guard(api('salon_remind', { book_id: bookId })).then(function (r) {
        var m = r.reminders[0];
        if (!m) return;
        modal('<h3>리마인드 문구</h3><textarea id="rmTxt" style="min-height:180px">' + esc(m.문구) + '</textarea>' +
          '<div class="muted">예약금 ' + money(m.예약금) + '원 안내 포함 · 알림톡/문자 모듈로 보낼 수 있습니다.</div>' +
          '<div class="foot"><button class="btn" id="rmCopy">복사</button><button class="btn primary" id="rmX">닫기</button></div>');
        $('#rmCopy').onclick = function () { copyText($('#rmTxt').value); toast('복사했습니다'); };
        $('#rmX').onclick = closeModal;
      });
    };
    $('#bkRecord').onclick = function () { salonRecordModal(bookId, b); };
    $('#bkConsent').onclick = function () {
      guard(api('salon_consent_link', { dog_id: b.dog_id })).then(function (r) {
        copyText(r.url); toast('동의서 링크를 복사했습니다'); window.open(r.url, '_blank');
      });
    };
    $('#bkGuardian').onclick = function () {
      guard(api('guardian_link', { owner_id: b.owner_id, dog_id: b.dog_id })).then(function (r) {
        copyText(r.url); toast('보호자 링크를 복사했습니다'); window.open(r.url, '_blank');
      });
    };
    $('#bkEdit').onclick = function () { closeModal(); salonBookModal(bookId); };
    $('#bkX').onclick = closeModal;
  });
}

/** 8부위 컨디션 + Before/After + 담당 미용사 한마디(승인 게이트) */
function salonRecordModal(bookId, b) {
  var rec = null;
  guard(api('salon_record_get', { book_id: bookId })).then(function (r) {
    if (r.records && r.records.length) rec = r.records[0];
    var parts = r.parts || ['피부', '귀', '눈', '발톱', '항문낭', '치아', '모질', '스트레스'];
    var levels = r.levels || ['양호', '보통', '주의', '조치'];
    var html = '<h3>미용 알림장 · ' + esc(b.개체) + '</h3>' +
      '<div class="muted">8부위 컨디션 체크 · Before/After · 담당 미용사 한마디</div>' +
      '<div class="grid g2" style="gap:6px;margin-top:10px">' + parts.map(function (p) {
        var cur = rec ? (rec.컨디션[p] || '') : '';
        return '<label class="f"><span class="l">' + esc(p) + '</span><select data-cond="' + esc(p) + '">' +
          '<option value=""></option>' + levels.map(function (lv) {
            return '<option' + (cur === lv ? ' selected' : '') + '>' + esc(lv) + '</option>';
          }).join('') + '</select></label>';
      }).join('') + '</div>' +
      '<label class="f"><span class="l">Before 사진</span><input type="file" accept="image/*" id="rcBefore"></label>' +
      '<label class="f"><span class="l">After 사진</span><input type="file" accept="image/*" id="rcAfter"></label>' +
      '<div class="row" id="rcPrev">' +
      (rec && rec.beforeURL ? '<img src="' + esc(rec.beforeURL) + '" style="width:46%;border-radius:10px">' : '') +
      (rec && rec.afterURL ? '<img src="' + esc(rec.afterURL) + '" style="width:46%;border-radius:10px">' : '') + '</div>' +
      '<label class="f"><span class="l">특이사항</span><input type="text" id="rcNote" value="' + esc(rec ? rec.특이사항 : '') + '"></label>' +
      '<label class="f"><span class="l">담당 미용사 한마디(보호자 노출)</span><textarea id="rcComment" maxlength="90">' + esc(rec ? rec.코멘트 : '') + '</textarea></label>' +
      '<div class="muted">담당 선생님 한마디는 팀장 승인 후 보호자 화면에 표시됩니다.' +
      (rec ? ' · 현재 <b>' + esc(rec.승인상태) + '</b>' : '') + '</div>' +
      '<div class="foot"><button class="btn" id="rcX">닫기</button>' +
      (rec && rec.승인상태 === '승인' ? '' : '<button class="btn primary" id="rcSave">저장</button>') +
      (rec ? '<button class="btn magenta" id="rcApprove">승인</button>' : '') + '</div>';
    modal(html);
    var before = rec ? rec.beforeURL : '', after = rec ? rec.afterURL : '';
    var pick = function (input, key) {
      input.onchange = function () {
        var f = input.files && input.files[0];
        if (!f) return;
        processImage(f, { crop: 'body', max: 520 }).then(function (url) {
          if (key === 'before') before = url; else after = url;
          toast('사진을 준비했습니다');
        });
      };
    };
    pick($('#rcBefore'), 'before'); pick($('#rcAfter'), 'after');
    $('#rcX').onclick = closeModal;
    if ($('#rcSave')) $('#rcSave').onclick = function () {
      var cond = {};
      $$('[data-cond]').forEach(function (s) { cond[s.getAttribute('data-cond')] = s.value; });
      guard(api('salon_record_save', { book_id: bookId, rec_id: rec ? rec.rec_id : '', 컨디션: cond,
        beforeURL: before, afterURL: after, note: $('#rcNote').value, comment: $('#rcComment').value }))
        .then(function () { closeModal(); toast('알림장을 저장했습니다(승인 대기)'); });
    };
    if ($('#rcApprove')) $('#rcApprove').onclick = function () {
      guard(api('salon_record_save', { op: 'approve', rec_id: rec.rec_id })).then(function () {
        closeModal(); toast('승인했습니다 — 보호자에게 표시됩니다');
      });
    };
  });
}

/* ------------------------------ 펫살롱 분석 ------------------------------ */
function viewSalonStats() {
  var v = $('#view');
  v.innerHTML = pageHead('펫살롱 분석', '미용사별·메뉴별 매출 · 미용 주기 재방문 대상',
    '<a class="btn sm" href="#/salon">예약 보드</a>') +
    '<div class="row" style="gap:6px;margin-bottom:10px">' +
    '<input type="date" id="stFrom" value="' + esc(addDays(todayStr(), -60)) + '">' +
    '<input type="date" id="stTo" value="' + esc(todayStr()) + '">' +
    '<select id="stCycle"><option value="">주기 전체</option><option value="15">15일</option><option value="30">30일</option><option value="60">60일</option><option value="90">90일</option></select>' +
    '<button class="btn sm" id="stGo">조회</button></div><div id="stBody" class="empty">불러오는 중…</div>';
  var load = function () {
    guard(api('salon_stats', { from: $('#stFrom').value, to: $('#stTo').value, cycle: $('#stCycle').value })).then(function (d) {
      var html = '<div class="grid g4" style="margin-bottom:10px">' + stat('건수', d.total.건수) + stat('완료', d.total.완료) +
        stat('매출', money(d.total.매출) + '원') + stat('할인', money(d.total.할인) + '원') + '</div>';
      html += '<div class="grid g2"><div class="card"><div class="card-t"><span class="dot"></span>미용사별</div><table><thead><tr><th>미용사</th><th>건</th><th>완료</th><th>노쇼</th><th>매출</th></tr></thead><tbody>' +
        d.groomers.map(function (g) { return '<tr><td>' + esc(g.이름) + '</td><td>' + g.건수 + '</td><td>' + g.완료 + '</td><td>' + g.노쇼 + '</td><td>' + money(g.매출) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' +
        '<div class="card"><div class="card-t"><span class="dot"></span>메뉴별</div><table><thead><tr><th>메뉴</th><th>건</th><th>매출</th></tr></thead><tbody>' +
        d.menus.map(function (m) { return '<tr><td>' + esc(m.메뉴) + '</td><td>' + m.건수 + '</td><td>' + money(m.매출) + '</td></tr>'; }).join('') +
        '</tbody></table></div></div>';
      html += '<div class="card"><div class="card-t"><span class="dot"></span>재방문 대상 (미용 주기)</div>' +
        (d.recall.length ? '<div class="taglist">' + d.recall.map(function (x) {
          return '<div class="recall ' + (x.지남 ? 'bad' : '') + '"><b>' + esc(x.이름) + '</b> <span class="muted">' + esc(x.보호자) + '</span>' +
            '<div class="muted">마지막 ' + esc(x.마지막미용) + ' · ' + x.주기 + '일 주기 → ' + esc(x.예정일) +
            (x.지남 ? ' (' + Math.abs(x.남은일) + '일 지남)' : ' (' + x.남은일 + '일 남음)') + '</div>' +
            '<button class="btn sm" data-tel="' + esc(x.연락처) + '">문자</button></div>';
        }).join('') + '</div>' : '<div class="empty">조건에 맞는 재방문 대상이 없습니다.</div>') + '</div>';
      $('#stBody').outerHTML = '<div id="stBody">' + html + '</div>';
      $$('[data-tel]').forEach(function (b) { b.onclick = function () { location.href = 'sms:' + b.getAttribute('data-tel'); }; });
    });
  };
  $('#stGo').onclick = load; load();
}

/* ------------------------------ 장바구니 / 통합결제 ------------------------------ */
var CART_TAB = 'cart';
function viewCart() {
  var v = $('#view');
  v.innerHTML = pageHead('장바구니 · 통합결제', '미결제는 완납 전까지 유지 · 할인율/지정가격',
    '<button class="btn sm" id="cartNew">+ 서비스/용품 담기</button>') +
    '<div class="row" style="gap:6px;margin-bottom:10px">' +
    '<button class="btn sm" id="ctCart">미결제 장바구니</button><button class="btn sm" id="ctToday">당일 이용서비스</button></div>' +
    '<div id="cartBody" class="empty">불러오는 중…</div>';
  $('#ctCart').onclick = function () { CART_TAB = 'cart'; loadCart(); };
  $('#ctToday').onclick = function () { CART_TAB = 'today'; loadToday(); };
  $('#cartNew').onclick = function () { cartAddModal(); };
  var loadCart = function () {
    swr('cart_get', { status: '미결제' }, function (d) {
      var html = '<div class="grid g3" style="margin-bottom:10px">' + stat('미결제 건', d.total.건수) +
        stat('정가 합계', money(d.total.정가) + '원') + stat('받을 금액', money(d.total.합계) + '원') + '</div>';
      if (!d.groups.length) html += '<div class="empty">미결제 항목이 없습니다. 완납 전 항목은 날짜가 지나도 여기에 남습니다.</div>';
      d.groups.forEach(function (g) {
        html += '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(g.보호자) +
          ' <span class="muted">' + esc(g.연락처 || '') + ' · ' + g.건수 + '건</span>' +
          '<span class="spacer"></span><b>' + money(g.합계) + '원</b>' +
          '<button class="btn sm primary" data-pay="' + esc(g.owner_id) + '">통합결제</button></div>';
        g.dogs.forEach(function (dg) {
          html += '<div class="cart-dog"><div class="muted"><b>' + esc(dg.개체) + '</b> · 소계 ' + money(dg.합계) + '원</div>';
          dg.lines.forEach(function (l) {
            html += '<div class="cart-line"><span class="chip mini">' + esc(l.구분) + '</span> ' +
              '<b>' + esc(l.항목명) + '</b> <span class="muted">' + esc(l.날짜) + ' · ' + l.수량 + '개 · 정가 ' + money(l.정가) +
              (l.할인액 ? ' · 할인 ' + money(l.할인액) + '(' + esc(l.할인사유 || '') + ')' : '') + '</span>' +
              '<span class="spacer"></span><b>' + money(l.금액) + '원</b>' +
              '<button class="btn sm" data-edit="' + esc(l.cart_id) + '">수정</button>' +
              '<button class="btn sm" data-cancel="' + esc(l.cart_id) + '">취소</button></div>';
          });
          html += '</div>';
        });
        html += '</div>';
      });
      $('#cartBody').outerHTML = '<div id="cartBody">' + html + '</div>';
      $$('[data-pay]').forEach(function (b) { b.onclick = function () { cartPayModal(b.getAttribute('data-pay')); }; });
      $$('[data-edit]').forEach(function (b) { b.onclick = function () { cartEditModal(b.getAttribute('data-edit')); }; });
      $$('[data-cancel]').forEach(function (b) {
        b.onclick = function () {
          var why = prompt('취소 사유', '중복'); if (why === null) return;
          guard(api('cart_cancel', { cart_id: b.getAttribute('data-cancel'), reason: why })).then(function () { toast('취소했습니다'); loadCart(); });
        };
      });
    });
  };
  var loadToday = function () {
    guard(api('service_today', { date: state.date || todayStr(), sync: 'Y' })).then(function (d) {
      var html = '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(d.dateLabel) +
        ' 이용서비스 <span class="muted">자동 담김 ' + d.added + '건</span></div>' +
        '<div class="muted" style="margin-bottom:8px">당일 이용한 유치원·호텔·미용·재활·픽드랍을 장바구니에 모읍니다. 용품은 장바구니에서 추가하세요.</div>';
      if (!d.services.length) html += '<div class="empty">이 날 이용 서비스가 없습니다.</div>';
      d.services.forEach(function (s) {
        html += '<div class="cart-line"><span class="chip mini">' + esc(s.사업부) + '</span> <b>' + esc(s.개체) + '</b> ' +
          '<span class="muted">' + esc(s.보호자) + ' · ' + esc(s.항목) + '</span><span class="spacer"></span>' +
          '<b>' + money(s.단가) + '원</b> <span class="chip ' + (s.담김 ? '' : 'warn') + '">' + esc(s.상태) + '</span></div>';
      });
      html += '</div><div class="row" style="margin-top:10px"><button class="btn primary" id="toCart">장바구니 결제로</button></div>';
      $('#cartBody').outerHTML = '<div id="cartBody">' + html + '</div>';
      $('#toCart').onclick = loadCart;
    });
  };
  loadCart();
}

function cartAddModal() {
  guard(api('inventory', {})).then(function (inv) {
    api('dogs', {}).then(function (dd) {
      var html = '<h3>서비스 / 용품 담기</h3>' +
        '<label class="f"><span class="l">개체</span><select id="caDog">' + dd.dogs.map(function (x) {
          return '<option value="' + esc(x.dog_id) + '">' + esc(x.이름) + ' · ' + esc(x.보호자) + '</option>';
        }).join('') + '</select></label>' +
        '<div class="row" style="gap:6px;margin-bottom:8px"><button class="btn sm" id="caSvc">서비스</button><button class="btn sm" id="caGoods">용품</button></div>' +
        '<div id="caForm"></div><div class="foot"><button class="btn" id="caX">닫기</button><button class="btn primary" id="caSave">담기</button></div>';
      modal(html);
      var kind = '서비스';
      var paint = function () {
        if (kind === '서비스') {
          $('#caForm').innerHTML = '<label class="f"><span class="l">항목명</span><input type="text" id="caName" placeholder="예: 유치원 종일반"></label>' +
            '<label class="f"><span class="l">정가(원)</span><input type="number" id="caPrice" value="0"></label>';
        } else {
          $('#caForm').innerHTML = '<label class="f"><span class="l">용품</span><select id="caSku">' + inv.items.map(function (x) {
            return '<option value="' + esc(x.sku) + '">' + esc(x.품목명) + ' · ' + money(x.판매가) + '원 (재고 ' + x.현재고 + ')</option>';
          }).join('') + '</select></label>';
        }
        $('#caForm').innerHTML += '<div class="grid g3" style="gap:6px">' +
          '<label class="f"><span class="l">수량</span><input type="number" id="caQty" value="1" min="1"></label>' +
          '<label class="f"><span class="l">할인율(%)</span><input type="number" id="caRate" value="0" min="0" max="100"></label>' +
          '<label class="f"><span class="l">지정가격(원)</span><input type="number" id="caFixed" value="0" min="0"></label></div>' +
          '<label class="f"><span class="l">할인 사유</span><input type="text" id="caReason" placeholder="할인 시 필수"></label>' +
          '<label class="f"><span class="l">메모</span><input type="text" id="caMemo"></label>';
      };
      paint();
      $('#caSvc').onclick = function () { kind = '서비스'; paint(); };
      $('#caGoods').onclick = function () { kind = '용품'; paint(); };
      $('#caX').onclick = closeModal;
      $('#caSave').onclick = function () {
        var p = { dog_id: $('#caDog').value, 구분: kind, 수량: $('#caQty').value,
                  할인율: $('#caRate').value, 지정가격: $('#caFixed').value, 할인사유: $('#caReason').value, memo: $('#caMemo').value };
        if (kind === '용품') p.sku = $('#caSku').value;
        else { p.항목명 = $('#caName').value; p.정가 = $('#caPrice').value; }
        guard(api('cart_add', p)).then(function () { closeModal(); toast('담았습니다'); viewCart(); });
      };
    });
  });
}

function cartEditModal(cartId) {
  swr('cart_get', { status: '미결제' }, function (d) {
    var line = null;
    d.groups.forEach(function (g) { g.dogs.forEach(function (dg) { dg.lines.forEach(function (l) { if (l.cart_id === cartId) line = l; }); }); });
    if (!line) return;
    modal('<h3>' + esc(line.항목명) + '</h3><div class="muted">정가 ' + money(line.정가) + '원 · ' + esc(line.구분) + '</div>' +
      '<label class="f"><span class="l">수량</span><input type="number" id="ceQty" value="' + line.수량 + '" min="1"></label>' +
      '<label class="f"><span class="l">할인율(%)</span><input type="number" id="ceRate" value="' + (line.할인율 || 0) + '" min="0" max="100"></label>' +
      '<label class="f"><span class="l">지정가격(원)</span><input type="number" id="ceFixed" value="' + (line.지정가격 || 0) + '" min="0"></label>' +
      '<label class="f"><span class="l">할인 사유</span><input type="text" id="ceReason" value="' + esc(line.할인사유 || '') + '"></label>' +
      '<div class="foot"><button class="btn" id="ceX">닫기</button><button class="btn primary" id="ceSave">저장</button></div>');
    $('#ceX').onclick = closeModal;
    $('#ceSave').onclick = function () {
      guard(api('cart_update', { cart_id: cartId, 수량: $('#ceQty').value, 할인율: $('#ceRate').value,
        지정가격: $('#ceFixed').value, 할인사유: $('#ceReason').value })).then(function () {
        closeModal(); toast('수정했습니다'); viewCart();
      });
    };
  });
}

function cartPayModal(ownerId) {
  swr('cart_get', { status: '미결제', owner_id: ownerId }, function (d) {
    if (!d.lines.length) { toast('결제할 항목이 없습니다'); return; }
    var html = '<h3>통합결제</h3><div class="muted">' + esc(d.lines[0].보호자) + ' · ' + d.lines.length + '건</div>' +
      '<div class="pay-lines">' + d.lines.map(function (l) {
        return '<div class="cart-line"><b>' + esc(l.항목명) + '</b><span class="muted">' + l.수량 + '개</span><span class="spacer"></span><b>' + money(l.금액) + '원</b></div>';
      }).join('') + '</div>' +
      '<div class="pay-sum"><div>정가 <b>' + money(d.total.정가) + '원</b></div><div>할인 <b>' + money(d.total.할인) + '원</b></div>' +
      '<div class="big">최종 ' + money(d.total.합계) + '원</div></div>' +
      '<label class="f"><span class="l">쿠폰(선택)</span><select id="cpCoupon"><option value="">적용 안 함</option></select></label>' +
      '<div class="muted" id="cpCouponInfo">쿠폰을 고르면 할인이 반영됩니다.</div>' +
      '<label class="f"><span class="l">결제수단</span><select id="cpMethod">' + d.methods.map(function (m) {
        return '<option>' + esc(m) + '</option>';
      }).join('') + '</select></label>' +
      '<div id="cpTicketWrap" style="display:none"><label class="f"><span class="l">회차권 명</span><input type="text" id="cpTicket" placeholder="예: 재활 10회권"></label></div>' +
      '<label class="f"><span class="l">현금영수증(선택)</span><input type="text" id="cpReceipt" placeholder="휴대폰/사업자번호"></label>' +
      '<div class="foot"><button class="btn" id="cpX">닫기</button><button class="btn primary" id="cpPay">결제 완료</button></div>';
    modal(html);
    var cpDiscount = 0, cpId = '';
    api('coupon_list', { owner_id: ownerId, 사용가능: 1 }).then(function (cd) {
      var sel = $('#cpCoupon');
      if (!sel) return;
      var list = (cd && cd.items) || [];
      if (!list.length) { $('#cpCouponInfo').textContent = '이 보호자가 쓸 수 있는 쿠폰이 없습니다.'; return; }
      sel.innerHTML = '<option value="">적용 안 함</option>' + list.map(function (c) {
        return '<option value="' + esc(c.coupon_id) + '">' + esc(c.명칭) + ' · ' + esc(c.할인표시) + ' (' + esc(c.코드) + ')</option>';
      }).join('');
      sel.onchange = function () {
        cpId = this.value;
        if (!cpId) { cpDiscount = 0; $('#cpCouponInfo').textContent = '쿠폰을 고르면 할인이 반영됩니다.'; return; }
        guard(api('coupon_validate', { owner_id: ownerId, coupon_id: cpId })).then(function (r) {
          cpDiscount = r.할인;
          $('#cpCouponInfo').innerHTML = '쿠폰 할인 <b>-' + money(r.할인) + '원</b> → 결제 예정 <b>' + money(r.최종) + '원</b>';
        });
      };
    }).catch(function () { });
    $('#cpMethod').onchange = function () { $('#cpTicketWrap').style.display = this.value === '회차권' ? '' : 'none'; };
    $('#cpX').onclick = closeModal;
    $('#cpPay').onclick = function () {
      guard(api('cart_pay', { owner_id: ownerId, method: $('#cpMethod').value, ticket: $('#cpTicket') ? $('#cpTicket').value : '',
        receipt_no: $('#cpReceipt').value, coupon_id: cpId || '' })).then(function (r) {
        closeModal(); payReceiptModal(r); viewCart();
      });
    };
  });
}

function payReceiptModal(r) {
  modal('<h3>영수증 · ' + esc(r.영수증번호) + '</h3>' +
    '<div class="muted">' + esc(r.보호자) + ' · ' + esc(r.결제시각) + ' · ' + esc(r.결제수단) + (r.회차권 ? ' (' + esc(r.회차권) + ')' : '') + '</div>' +
    '<div class="pay-lines">' + r.items.map(function (l) {
      return '<div class="cart-line"><b>' + esc(l.항목명) + '</b><span class="spacer"></span>' + money(l.금액) + '원</div>';
    }).join('') + '</div>' +
    (typeof payItemsHtml === 'function' ? payItemsHtml(r.items) : '') +
    '<div class="pay-sum"><div>정가 ' + money(r.정가합계) + '원</div><div>할인 ' + money(r.할인액) + '원</div>' +
    (r.쿠폰 ? '<div class="muted">쿠폰 ' + esc(r.쿠폰.명칭) + ' (-' + money(r.쿠폰.할인) + '원)</div>' : '') +
    '<div class="big">최종 ' + money(r.최종결제액) + '원</div></div>' +
    (r.재고차감 && r.재고차감.length ? '<div class="muted">재고 차감: ' + r.재고차감.map(function (x) { return esc(x.품목명) + ' ' + x.수량; }).join(', ') + '</div>' : '') +
    '<div class="foot"><button class="btn" id="rcClose">닫기</button><a class="btn primary" href="#/pay/' + esc(r.pay_id) + '">영수증 보기</a></div>');
  $('#rcClose').onclick = closeModal;
}

/* ------------------------------ 재고 ------------------------------ */
function viewInventory() {
  var v = $('#view');
  v.innerHTML = pageHead('용품 재고', '현재고·안전재고·입출고 이력 · 부족 경고',
    (isMaster() ? '<a class="btn sm" href="#/master?table=sku">재고 마스터</a>' : '')) +
    '<div id="invBody" class="empty">불러오는 중…</div>';
  swr('inventory', {}, function (d) {
    var html = '<div class="grid g4" style="margin-bottom:10px">' + stat('품목', d.summary.품목수) +
      stat('부족', d.summary.부족, d.summary.부족 > 0) + stat('위험', d.summary.위험, d.summary.위험 > 0) +
      stat('재고액', money(d.summary.총재고액) + '원') + '</div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>품목별 현재고 / 안전재고</div><div class="chart">' +
      d.chart.labels.map(function (lb, i) {
        var cur = d.chart.현재고[i], safe = d.chart.안전재고[i];
        var max = Math.max.apply(null, d.chart.현재고.concat([1]));
        var h = Math.round(cur / max * 100), hs = Math.round(safe / max * 100);
        return '<div class="chart-col"><div class="chart-bars"><div class="bar safe" style="height:' + hs + '%"></div>' +
          '<div class="bar cur' + (cur <= safe ? ' low' : '') + '" style="height:' + h + '%"></div></div>' +
          '<div class="chart-lb">' + esc(lb.length > 7 ? lb.substring(0, 7) + '…' : lb) + '</div>' +
          '<div class="chart-v">' + cur + '</div></div>';
      }).join('') + '</div><div class="legend"><span><i style="background:#C80808"></i>현재고</span><span><i style="background:#E9C7CF"></i>안전재고</span></div></div>';
    if (d.low.length) html += '<div class="card"><div class="card-t"><span class="dot"></span>부족 품목</div><div class="row">' +
      d.low.map(function (x) { return '<span class="chip ' + (x.상태 === '위험' ? 'bad' : 'warn') + '">' + esc(x.품목명) + ' ' + x.현재고 + '/' + x.안전재고 + '</span>'; }).join('') + '</div></div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>품목</div><div class="tbl-scroll"><table><thead><tr><th>품목</th><th>분류</th><th>현재고</th><th>안전</th><th>판매가</th><th>상태</th><th></th></tr></thead><tbody>' +
      d.items.map(function (x) {
        return '<tr><td><b>' + esc(x.품목명) + '</b><div class="muted">' + esc(x.sku) + ' · ' + esc(x.규격 || '') + '</div></td>' +
          '<td>' + esc(x.분류) + '</td><td>' + x.현재고 + esc(x.단위) + '</td><td>' + x.안전재고 + '</td><td>' + money(x.판매가) + '</td>' +
          '<td><span class="chip ' + (x.상태 === '위험' ? 'bad' : x.상태 === '부족' ? 'warn' : 'ok') + '">' + esc(x.상태) + '</span></td>' +
          '<td>' + (d.canMove ? '<button class="btn sm" data-move="' + esc(x.sku) + '">입출고</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>최근 입출고</div><div class="tbl-scroll"><table><thead><tr><th>날짜</th><th>품목</th><th>유형</th><th>수량</th><th>이동후</th><th>사유</th></tr></thead><tbody>' +
      (d.moves.length ? d.moves.slice(0, 15).map(function (m) {
        return '<tr><td>' + esc(m.날짜) + '</td><td>' + esc(m.품목명) + '</td><td>' + esc(m.유형) + '</td><td>' + m.수량 + '</td><td>' + m.이동후 + '</td><td class="muted">' + esc(m.사유) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="muted">이력 없음</td></tr>') + '</tbody></table></div></div>';
    $('#invBody').outerHTML = '<div id="invBody">' + html + '</div>';
    $$('[data-move]').forEach(function (b) { b.onclick = function () { stockModal(b.getAttribute('data-move')); }; });
  });
}
function stockModal(sku) {
  modal('<h3>입출고 · ' + esc(sku) + '</h3>' +
    '<label class="f"><span class="l">유형</span><select id="smType"><option>입고</option><option>출고</option><option>보정</option><option>반품</option></select></label>' +
    '<label class="f"><span class="l">수량</span><input type="number" id="smQty" value="1" min="0"></label>' +
    '<label class="f"><span class="l">사유</span><input type="text" id="smReason" placeholder="예: 정기 입고"></label>' +
    '<div class="foot"><button class="btn" id="smX">닫기</button><button class="btn primary" id="smGo">저장</button></div>');
  $('#smX').onclick = closeModal;
  $('#smGo').onclick = function () {
    guard(api('stock_move', { sku: sku, 유형: $('#smType').value, 수량: $('#smQty').value, 사유: $('#smReason').value }))
      .then(function () { closeModal(); toast('반영했습니다'); viewInventory(); });
  };
}

/* ------------------------------ 백엔드 마스터 설계 ------------------------------ */
var MASTER_TABLE = 'price';
function viewMaster() {
  if (!isMaster()) {
    $('#view').innerHTML = pageHead('마스터 설계', '권한이 없습니다') +
      '<div class="empty">가격표·미용요금·재고·운영 설정 수정은 <b>경영지원 · 센터장 · 대표 · 대표원장</b> 전용입니다.</div>';
    return;
  }
  var v = $('#view');
  var q = (location.hash.split('?')[1] || '');
  if (q.indexOf('table=') >= 0) MASTER_TABLE = q.replace(/.*table=([^&]+).*/, '$1');
  v.innerHTML = pageHead('마스터 설계', '코드 수정 없이 가격·할인·미용요금·재고·운영 설정을 관리합니다',
    '<button class="btn sm primary" id="msAdd">+ 항목 추가</button>') +
    '<div class="row" id="msTabs" style="gap:6px;margin-bottom:10px"></div><div id="msBody" class="empty">불러오는 중…</div>';
  swr('master_schema', {}, function (d) {
    $('#msTabs').innerHTML = d.tables.map(function (t) {
      return '<button class="btn sm' + (t.key === MASTER_TABLE ? ' primary' : '') + '" data-tab="' + esc(t.key) + '">' + esc(t.label) + '</button>';
    }).join('');
    $$('[data-tab]').forEach(function (b) {
      b.onclick = function () { MASTER_TABLE = b.getAttribute('data-tab'); viewMaster(); };
    });
    loadMaster();
  });
  $('#msAdd').onclick = function () { masterEditModal(null, null); };
}
function loadMaster() {
  swr('master_list', { table: MASTER_TABLE }, function (d) {
    var cols = d.cols.slice(0, 8);
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(d.label) + ' <span class="muted">' + d.total + '행</span></div>' +
      '<div style="overflow:auto"><table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('') + '<th></th></tr></thead><tbody>';
    d.rows.forEach(function (r) {
      html += '<tr>' + cols.map(function (c) {
        var val = r[c.key];
        if (c.key === '활성') return '<td><span class="chip ' + (val === 'N' ? 'bad' : 'ok') + '">' + esc(val || 'Y') + '</span></td>';
        if (c.key === '색상' && val) return '<td><i class="swatch" style="background:' + esc(val) + '"></i></td>';
        return '<td>' + esc(val === null || val === undefined ? '' : String(val)) + '</td>';
      }).join('') + '<td class="row" style="gap:4px">' +
        '<button class="btn sm" data-me="' + esc(r[d.id]) + '">수정</button>' +
        '<button class="btn sm" data-md="' + esc(r[d.id]) + '">비활성</button></td></tr>';
    });
    html += '</tbody></table></div></div>';
    $('#msBody').outerHTML = '<div id="msBody">' + html + '</div>';
    var byId = {};
    d.rows.forEach(function (r) { byId[r[d.id]] = r; });
    $$('[data-me]').forEach(function (b) { b.onclick = function () { masterEditModal(d, byId[b.getAttribute('data-me')]); }; });
    $$('[data-md]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('비활성(삭제) 처리할까요? 과거 이력은 보존됩니다.')) return;
        guard(api('master_delete', { table: MASTER_TABLE, id: b.getAttribute('data-md') })).then(function () { toast('비활성 처리했습니다'); loadMaster(); });
      };
    });
  });
}
function masterEditModal(d, row) {
  if (!d) {
    guard(api('master_list', { table: MASTER_TABLE })).then(function (dd) { masterEditModal(dd, null); });
    return;
  }
  var html = '<h3>' + (row ? '수정' : '추가') + ' · ' + esc(d.label) + '</h3>';
  d.cols.forEach(function (c) {
    if (c.key === '색상') html += '<label class="f"><span class="l">' + esc(c.label) + '</span><input type="color" id="mf_' + esc(c.key) + '" value="' + esc(row && row[c.key] || '#C80808') + '"></label>';
    else html += '<label class="f"><span class="l">' + esc(c.label) + (c.num ? ' (숫자)' : '') + '</span><input type="' + (c.num ? 'number' : 'text') + '" id="mf_' + esc(c.key) + '" value="' + esc(row && row[c.key] !== undefined ? row[c.key] : '') + '"></label>';
  });
  html += '<div class="foot"><button class="btn" id="mfX">닫기</button><button class="btn primary" id="mfSave">저장</button></div>';
  modal(html);
  $('#mfX').onclick = closeModal;
  $('#mfSave').onclick = function () {
    var r = {};
    d.cols.forEach(function (c) {
      var el = $('#mf_' + c.key);
      if (el) r[c.key] = el.value;
    });
    guard(api('master_save', { table: MASTER_TABLE, row: r })).then(function () { closeModal(); toast('저장했습니다'); loadMaster(); });
  };
}

/* ------------------------------ 가격·견적(복구) ------------------------------ */
function viewBilling(kind) {
  var v = $('#view');
  if (kind === 'price') {
    v.innerHTML = pageHead('가격표', '서비스·용품 단가 마스터',
      (isMaster() ? '<a class="btn sm primary" href="#/master?table=price">가격 수정</a>' : '')) +
      '<div id="prBody" class="empty">불러오는 중…</div>';
    guard(api('prices', {})).then(function (d) {
      var html = '<div class="card"><table><thead><tr><th>사업부</th><th>항목</th><th>체급/옵션</th><th>단가</th><th>단위</th><th>활성</th></tr></thead><tbody>' +
        d.items.map(function (x) {
          return '<tr><td>' + esc(x.사업부) + '</td><td><b>' + esc(x.항목명) + '</b></td><td>' + esc(x['체급/옵션']) + '</td>' +
            '<td>' + money(x.단가) + '</td><td>' + esc(x.단위) + '</td><td>' + esc(x.활성) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      $('#prBody').outerHTML = '<div id="prBody">' + html + '</div>';
    });
    return;
  }
  v.innerHTML = pageHead('견적·결제', '견적서 발송 · 고객 결제 링크',
    '<button class="btn sm primary" id="qtNew">+ 견적 작성</button>') + '<div id="qtBody" class="empty">불러오는 중…</div>';
  var load = function () {
    guard(api('quotes', {})).then(function (d) {
      var html = '<div class="card"><table><thead><tr><th>날짜</th><th>보호자</th><th>개체</th><th>합계</th><th>상태</th><th></th></tr></thead><tbody>' +
        (d.quotes.length ? d.quotes.map(function (x) {
          return '<tr><td>' + esc(x.날짜) + '</td><td>' + esc(x.보호자) + '</td><td>' + esc(x.개체) + '</td><td>' + money(x.합계) + '</td>' +
            '<td><span class="chip">' + esc(x.상태) + '</span></td><td><a class="btn sm" href="#/quote/' + esc(x.quote_id) + '">열기</a></td></tr>';
        }).join('') : '<tr><td colspan="6" class="muted">견적이 없습니다</td></tr>') + '</tbody></table></div>';
      $('#qtBody').outerHTML = '<div id="qtBody">' + html + '</div>';
    });
  };
  $('#qtNew').onclick = function () { quoteNewModal(load); };
  load();
}

function quoteNewModal(after) {
  api('dogs', {}).then(function (dd) {
    api('prices', {}).then(function (pp) {
      modal('<h3>견적 작성</h3>' +
        '<label class="f"><span class="l">개체</span><select id="qnDog">' + dd.dogs.map(function (x) {
          return '<option value="' + esc(x.dog_id) + '" data-owner="' + esc(x.owner_id) + '">' + esc(x.이름) + ' · ' + esc(x.보호자) + '</option>';
        }).join('') + '</select></label>' +
        '<div class="muted">항목을 고르면 단가가 채워집니다.</div>' +
        '<div id="qnLines"></div><button class="btn sm" id="qnAddRow">+ 항목</button>' +
        '<label class="f" style="margin-top:8px"><span class="l">할인(원)</span><input type="number" id="qnDisc" value="0"></label>' +
        '<label class="f"><span class="l">메모</span><input type="text" id="qnMemo"></label>' +
        '<div class="foot"><button class="btn" id="qnX">닫기</button><button class="btn primary" id="qnSave">저장</button></div>');
      var rowHtml = function () {
        return '<div class="row qn-row" style="gap:4px;margin-bottom:4px"><select class="qnItem" style="flex:1">' +
          pp.items.map(function (p) { return '<option value="' + esc(p.item_id) + '" data-price="' + p.단가 + '" data-name="' + esc(p.항목명) + '">' + esc(p.사업부) + ' · ' + esc(p.항목명) + ' · ' + money(p.단가) + '</option>'; }).join('') +
          '</select><input type="number" class="qnQty" value="1" style="width:60px"></div>';
      };
      $('#qnAddRow').onclick = function () { $('#qnLines').insertAdjacentHTML('beforeend', rowHtml()); };
      $('#qnAddRow').click();
      $('#qnX').onclick = closeModal;
      $('#qnSave').onclick = function () {
        var items = [];
        $$('.qn-row').forEach(function (r) {
          var sel = r.querySelector('.qnItem'), opt = sel.options[sel.selectedIndex];
          items.push({ item_id: sel.value, 항목명: opt.getAttribute('data-name'), 단가: +opt.getAttribute('data-price'), 수량: +r.querySelector('.qnQty').value || 1 });
        });
        var dsel = $('#qnDog'), dopt = dsel.options[dsel.selectedIndex];
        guard(api('quote_save', { owner_id: dopt.getAttribute('data-owner'), dog_id: dsel.value, items: items,
          discount: $('#qnDisc').value, memo: $('#qnMemo').value })).then(function () { closeModal(); toast('견적을 만들었습니다'); after(); });
      };
    });
  });
}

function viewQuote(id) {
  guard(api('quote_view', { id: id })).then(function (d) {
    var html = '<div class="card" style="max-width:560px;margin:20px auto">' +
      '<div class="card-t"><span class="dot"></span>견적서 · ' + esc(d.날짜) + '</div>' +
      '<div class="muted">' + esc(d.보호자) + ' · ' + esc(d.개체) + '</div><div class="dotline"></div>' +
      d.items.map(function (x) {
        return '<div class="cart-line"><b>' + esc(x.항목명) + '</b><span class="muted">' + x.수량 + '개</span><span class="spacer"></span>' + money(x.금액) + '원</div>';
      }).join('') +
      '<div class="pay-sum"><div>소계 ' + money(d.소계) + '원</div><div>할인 ' + money(d.할인) + '원</div><div class="big">합계 ' + money(d.합계) + '원</div></div>' +
      '<div class="muted">상태: ' + esc(d.상태) + (d.입금계좌 ? ' · 입금계좌 ' + esc(d.입금계좌) : '') + '</div>' +
      (d.상태 !== '결제완료' && d.상태 !== '취소' ? '<button class="btn primary block" id="qPay" style="margin-top:10px">결제 완료로 표시</button>' : '') +
      '</div>';
    $('#view').innerHTML = html;
    $('#hdr').hidden = true; $('#side').hidden = true; $('#tabs').hidden = true;
    if ($('#qPay')) $('#qPay').onclick = function () {
      guard(api('quote_pay', { quote_id: id, method: '방문결제' })).then(function () { toast('결제 완료로 표시했습니다'); viewQuote(id); });
    };
  });
}

function viewPay(id) {
  guard(api('pay_view', { pay_id: id })).then(function (r) {
    var html = '<div class="card" style="max-width:560px;margin:20px auto">' +
      '<div class="card-t"><span class="dot"></span>' + esc(r.회사) + ' 영수증</div>' +
      '<div class="muted">' + esc(r.영수증번호) + ' · ' + esc(r.결제시각) + '</div>' +
      '<div class="dotline"></div><div class="muted">' + esc(r.보호자) + ' · ' + esc(r.개체) + ' · ' + esc(r.결제수단) + (r.회차권 ? ' (' + esc(r.회차권) + ')' : '') + '</div>' +
      r.items.map(function (l) {
        return '<div class="cart-line"><b>' + esc(l.항목명) + '</b><span class="muted">' + l.수량 + '개 · ' + money(l.정가) + '원</span><span class="spacer"></span>' + money(l.금액) + '원</div>';
      }).join('') +
      '<div class="pay-sum"><div>정가 ' + money(r.정가합계) + '원</div><div>할인 ' + money(r.할인액) + '원</div><div class="big">최종 ' + money(r.최종결제액) + '원</div></div>' +
      '<a class="btn block" href="#/cart">장바구니로</a></div>';
    $('#view').innerHTML = html;
    $('#hdr').hidden = true; $('#side').hidden = true; $('#tabs').hidden = true;
  });
}

/* ------------------------------ 보호자 뷰(고객용) ------------------------------ */
function viewGuardianPublic(tok) {
  $('#hdr').hidden = true; $('#side').hidden = true; $('#tabs').hidden = true;
  var v = $('#view');
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  api('guardian', { g: tok }).then(function (d) {
    v.innerHTML = guardianHtml(d, true);
    gReqBind(tok);
  }).catch(function (e) {
    v.innerHTML = '<div class="card" style="max-width:520px;margin:40px auto"><div class="card-t"><span class="dot"></span>보호자 화면</div>' +
      '<div class="empty">' + esc(e.message) + '</div></div>';
  });
}
/* ---- v1.7.4 — 펫코도니아 내일 등원 요청 (2026-12-10 사용자 지시) ---------- */
var G_PICK_ROUNDS = ['8시', '1차 09:00', '2차 10:00~10:30'];
var G_DROP_ROUNDS = ['4시', '1차 18:00', '2차 19:30~20:00'];

function gReqCardHtml(dog) {
  var n = dog['내일등원'] || {};
  if (!n['날짜']) return '';
  var st = n['상태'] || '없음';
  var tone = st === '요청' ? 'ok' : st === '결석' ? 'bad' : st === '예정' ? '' : 'warn';
  var label = st === '요청' ? '요청 접수' : st === '결석' ? '결석 요청됨'
    : st === '예정' ? (n['자동'] ? '내일 등원 예정 · 자동' : '내일 등원 예정') : '미신청';
  var h = '<div class="card g-req" data-greqcard="' + esc(dog.dog_id) + '">' +
    '<div class="card-t"><span class="dot"></span>📅 내일 등원 요청 <span class="muted small">' +
    esc(n['날짜']) + ' (' + esc(weekdayKo(n['날짜'])) + ')</span>' +
    '<span class="chip mini ' + tone + '" style="margin-left:auto">' + esc(label) + '</span></div>';
  var rq = n['요청'] || null;
  if (rq && rq['고정외']) {
    h += '<div class="small" style="margin-top:4px;color:#B26A00">고정 요일(' + esc(rq['고정요일'] || '') +
      ') 외 요일 변경·추가 신청입니다. 당일 정원 및 픽드랍 배차 확인 후 팀장님이 조율해 드릴 수 있어요.</div>';
  }
  if (rq && rq['등원']) {
    h += '<div class="muted small">요청 — 등원 ' + esc(rq['등원']['방법'] || '') + (rq['등원']['회차'] ? ' ' + esc(rq['등원']['회차']) : '') +
      ' / 하원 ' + esc((rq['하원'] && rq['하원']['방법']) || '') + ((rq['하원'] && rq['하원']['회차']) ? ' ' + esc(rq['하원']['회차']) : '') +
      (rq['메모'] ? ' · ' + esc(rq['메모']) : '') + '</div>';
  } else if (st === '예정') {
    h += '<div class="muted small">' + (n['자동'] ? '평일 매일등원으로 자동 배정되어 있습니다. ' : '') + '필요하면 변경·결석을 요청하세요.</div>';
  } else if (st === '결석') {
    h += '<div class="muted small">결석으로 접수되어 있습니다. 등원으로 다시 요청할 수 있습니다.</div>';
  } else {
    h += '<div class="muted small">내일 등원을 요청하면 선생님께 바로 전달됩니다.</div>';
  }
  /* v1.7.4 — 유효 바우처 컨디션 안에서만 자유롭게 (2026-12-10 지시) */
  var vb = dog['등원바우처'] || {}, vlist = vb['유효'] || [];
  if (vlist.length) {
    h += '<div class="row" style="gap:4px;flex-wrap:wrap;margin-top:6px">' +
      vlist.slice(0, 3).map(function (v) {
        return '<span class="chip mini ok">' + esc(v['서비스'] || '이용권') + ' 잔여 ' + esc(v['잔여']) + '회' +
          (v['만료일'] ? ' · ' + esc(String(v['만료일']).substring(2, 10)) + '까지' : '') + '</span>';
      }).join('') + '</div>';
  } else if (!n['자동']) {
    h += '<div class="muted small" style="margin-top:6px;color:#C80808">유효한 바우처 잔여가 없어 신청할 수 없어요 (바우처 구매/문의)</div>';
  } else {
    h += '<div class="muted small" style="margin-top:6px">평일 매일등원이라 바우처 확인 없이 자동 배정됩니다.</div>';
  }
  var blocked = !n['자동'] && !vlist.length && st === '없음';
  h += '<div class="row" style="gap:6px;margin-top:8px">' +
    '<button class="btn sm primary" data-greq="' + esc(dog.dog_id) + '"' + (blocked ? ' disabled' : '') + '>' +
    (st === '없음' ? '내일 등원 요청하기' : '변경 · 결석 요청') + '</button></div>';
  h += '<div class="g-reqform" id="greqf_' + esc(dog.dog_id) + '" hidden>' +
    '<div class="grid g2">' +
    '<label class="f"><span class="l">등원 방법</span><select data-gpick>' + optHtml(['직접 등원', '픽업 요청'], '직접 등원') + '</select></label>' +
    '<label class="f"><span class="l">픽업 회차</span><select data-gpickr>' + optHtml(G_PICK_ROUNDS, '1차 09:00') + '</select></label>' +
    '<label class="f"><span class="l">하원 방법</span><select data-gdrop>' + optHtml(['직접 하원', '드랍 요청'], '직접 하원') + '</select></label>' +
    '<label class="f"><span class="l">드랍 회차</span><select data-gdropr>' + optHtml(G_DROP_ROUNDS, '1차 18:00') + '</select></label>' +
    '</div>' +
    '<label class="f"><span class="l">전달 메모</span><input type="text" data-gmemo placeholder="예: 내일은 조금 늦게 도착해요"></label>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap">' +
    '<button class="btn sm primary" data-gsend="' + esc(dog.dog_id) + '">요청 보내기</button>' +
    '<button class="btn sm ghost" data-gabs="' + esc(dog.dog_id) + '">내일 결석 요청</button></div></div>';
  return h + '</div>';
}

function gReqBind(tok) {
  var v = document.querySelector('#view');
  if (!v || v.__greqBound) return;
  v.__greqBound = true;
  v.addEventListener('click', function (e) {
    var open = e.target.closest('[data-greq]');
    if (open) {
      var id = open.getAttribute('data-greq');
      var f = document.getElementById('greqf_' + id);
      if (f) f.hidden = !f.hidden;
      return;
    }
    var send = e.target.closest('[data-gsend]');
    var abs = e.target.closest('[data-gabs]');
    if (!send && !abs) return;
    var dogId = (send || abs).getAttribute(send ? 'data-gsend' : 'data-gabs');
    var box = document.getElementById('greqf_' + dogId);
    if (!box) return;
    var pick = box.querySelector('[data-gpick]'), pickr = box.querySelector('[data-gpickr]');
    var drop = box.querySelector('[data-gdrop]'), dropr = box.querySelector('[data-gdropr]');
    var memo = box.querySelector('[data-gmemo]');
    var mode = abs ? '결석' : '등원';
    var btn = send || abs;
    btn.disabled = true;
    api('guardian_request', {
      g: tok, dog_id: dogId, mode: mode,
      pick: pick ? pick.value : '', pick_round: pickr ? pickr.value : '',
      drop: drop ? drop.value : '', drop_round: dropr ? dropr.value : '',
      memo: memo ? memo.value : ''
    }).then(function (r) {
      if (!r) return;
      if (r['바우처부족']) { toast(r['안내'] || '유효한 바우처 잔여가 없어 신청할 수 없어요', 3200); btn.disabled = false; return; }
      if (r['이미등원']) { toast(r['안내'] || '이미 등원 예정입니다'); btn.disabled = false; return; }
      toast(r['안내'] || ((mode === '결석' ? '결석 요청' : '등원 요청') + '을 보냈습니다 · ' + r['날짜']), r['안내'] ? 4000 : 2400);
      if (typeof v161GuardianView === 'function') v161GuardianView(tok);
      else viewGuardianPublic(tok);
    }).catch(function (e2) {
      btn.disabled = false;
      toast((e2 && e2.message) || '요청을 보내지 못했습니다');
    });
  });
}

function guardianHtml(d, isPublic) {
  var html = '<div class="guardian">' +
    '<div class="g-head"><div class="g-mark">PETKODONIA</div><div class="g-sub">' + esc(d.회사.이름) + ' · 보호자 알림장</div>' +
    '<div class="g-who">' + esc(d.보호자.이름) + ' 보호자님</div></div>';
  if (d.미결제합계 && (d.미결제합계.금액 > 0)) {
    html += '<div class="card" style="border-color:#F0D89A;background:#FFFDF5"><div class="card-t"><span class="dot"></span>미결제 안내</div>' +
      '<div class="row"><b>' + d.미결제합계.건수 + '건 · ' + money(d.미결제합계.금액) + '원</b><span class="muted">결제 전 항목은 계속 유지됩니다.</span></div></div>';
  }
  d.개체.forEach(function (dog) {
    html += '<div class="card"><div class="row"><div class="avatar">' + esc(initial(dog.이름)) + '</div>' +
      '<div><b>' + esc(dog.이름) + '</b> <span class="muted">' + esc(dog.견종) + ' · ' + esc(dog.체중구간) + '</span>' +
      '<div class="row" style="gap:4px;margin-top:4px">' + svcChips(dog.현이용서비스) + '</div></div></div>';
    html += gReqCardHtml(dog);
    if (dog.다음미용예약) {
      var nb = dog.다음미용예약;
      html += '<div class="g-next">다음 미용 · ' + esc(nb.날짜) + '(' + weekdayKo(nb.날짜) + ') ' + esc(nb.시작) + ' · ' + esc(nb.메뉴) + ' · ' + esc(nb.미용사) +
        (nb.예약금 ? ' <span class="muted">(예약금 ' + money(nb.예약금) + '원)</span>' : '') + '</div>';
    }
    if (dog.미결제 && dog.미결제.건수) {
      html += '<div class="dotline"></div><div class="muted"><b>미결제 ' + dog.미결제.건수 + '건 · ' + money(dog.미결제.금액) + '원</b></div>';
      dog.미결제.항목.forEach(function (l) {
        html += '<div class="cart-line"><span class="muted">' + esc(l.날짜) + '</span> ' + esc(l.항목명) +
          '<span class="spacer"></span>' + money(l.금액) + '원</div>';
      });
    }
    if (dog.미용기록 && dog.미용기록.length) {
      html += '<div class="dotline"></div><div class="card-t"><span class="dot"></span>미용 알림장</div>';
      dog.미용기록.forEach(function (r) {
        html += '<div class="g-rec"><div class="row" style="justify-content:space-between"><b>' + esc(r.날짜) + ' · ' + esc(r.메뉴) + '</b></div>' +
          (r.beforeURL || r.afterURL ? '<div class="ba">' +
            (r.beforeURL ? '<figure><img src="' + esc(r.beforeURL) + '" alt="before"><figcaption>Before</figcaption></figure>' : '') +
            (r.afterURL ? '<figure><img src="' + esc(r.afterURL) + '" alt="after"><figcaption>After</figcaption></figure>' : '') + '</div>' : '') +
          '<div class="cond">' + ['피부', '귀', '눈', '발톱', '항문낭', '치아', '모질', '스트레스'].map(function (k) {
            return r.컨디션[k] ? '<span class="chip mini ' + (r.컨디션[k] === '조치' ? 'bad' : r.컨디션[k] === '주의' ? 'warn' : 'ok') + '">' + esc(k) + ' ' + esc(r.컨디션[k]) + '</span>' : '';
          }).join('') + '</div>' +
          (r.코멘트 ? '<div class="tb"><div class="tb-av">' + esc(initial(r.코멘트작성자)) + '</div><div class="tb-main"><div class="tb-who"><b>' + esc(r.코멘트작성자) + '</b><span class="tb-slot">담당 미용사</span></div><div class="tb-bubble">' + esc(r.코멘트) + '</div></div></div>' : '') +
          '</div>';
      });
    }
    if (dog.타임라인 && dog.타임라인.length) {
      html += '<div class="dotline"></div><div class="card-t"><span class="dot"></span>선생님 알림</div>';
      dog.타임라인.forEach(function (m) {
        html += '<div class="tb"><div class="tb-av">' + esc(initial(m.선생님)) + '</div><div class="tb-main">' +
          '<div class="tb-who"><b>' + esc(m.선생님) + '</b><span class="tb-slot">' + esc(m.slotLabel) + ' · ' + esc(m.날짜) + '</span></div>' +
          '<div class="tb-bubble">' + esc(m.코멘트) + '</div></div></div>';
      });
    }
    html += '</div>';
  });
  html += '<div class="muted" style="text-align:center;padding:10px">' + esc(d.안내) + '</div></div>';
  return html;
}

/* ------------------------------ 미용 동의서(보호자 모바일) ------------------------------ */
function viewConsentPublic(tok) {
  $('#hdr').hidden = true; $('#side').hidden = true; $('#tabs').hidden = true;
  var v = $('#view');
  v.innerHTML = '<div class="empty">불러오는 중…</div>';
  api('salon_consent', { token: tok }).then(function (d) {
    if (d.저장) {
      v.innerHTML = '<div class="card" style="max-width:520px;margin:30px auto"><div class="card-t"><span class="dot"></span>미용 동의서</div>' +
        '<div class="empty">이미 서명했습니다.<div class="muted">' + esc(d.저장.서명자명) + ' · ' + esc(d.저장.서명시각) + '</div></div></div>';
      return;
    }
    v.innerHTML = '<div class="card" style="max-width:520px;margin:16px auto">' +
      '<div class="card-t"><span class="dot"></span>미용 동의서 · ' + esc(d.개체) + '</div>' +
      '<div class="muted">' + esc(d.보호자) + ' 보호자님 · ' + esc(d.견종) + '</div><div class="dotline"></div>' +
      '<ol class="terms">' + d.약관.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' +
      '<label class="f"><span class="l">서명자 이름</span><input type="text" id="csName" value="' + esc(d.보호자) + '"></label>' +
      '<div class="sign"><canvas id="csPad" width="600" height="200"></canvas><div class="muted">손가락으로 서명해 주세요.</div></div>' +
      '<div class="row"><button class="btn sm" id="csClear">지우기</button><button class="btn primary" id="csSave">동의하고 서명</button></div></div>';
    var cv = $('#csPad'), ctx2 = cv.getContext('2d'), drawing = false, has = false;
    ctx2.lineWidth = 3; ctx2.strokeStyle = '#1b1b1b'; ctx2.lineCap = 'round';
    var pos = function (e) {
      var r = cv.getBoundingClientRect();
      var t = e.touches ? e.touches[0] : e;
      return { x: (t.clientX - r.left) * cv.width / r.width, y: (t.clientY - r.top) * cv.height / r.height };
    };
    var start = function (e) { drawing = true; has = true; var p = pos(e); ctx2.beginPath(); ctx2.moveTo(p.x, p.y); e.preventDefault(); };
    var move = function (e) { if (!drawing) return; var p = pos(e); ctx2.lineTo(p.x, p.y); ctx2.stroke(); e.preventDefault(); };
    var end = function () { drawing = false; };
    cv.addEventListener('mousedown', start); cv.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
    cv.addEventListener('touchstart', start); cv.addEventListener('touchmove', move); cv.addEventListener('touchend', end);
    $('#csClear').onclick = function () { ctx2.clearRect(0, 0, cv.width, cv.height); has = false; };
    $('#csSave').onclick = function () {
      if (!has) { toast('서명을 먼저 해 주세요'); return; }
      guard(api('salon_consent_save', { token: tok, 서명: cv.toDataURL('image/png'), 서명자명: $('#csName').value }))
        .then(function () { toast('서명을 저장했습니다'); viewConsentPublic(tok); });
    };
  }).catch(function (e) {
    v.innerHTML = '<div class="card" style="max-width:520px;margin:40px auto"><div class="empty">' + esc(e.message) + '</div></div>';
  });
}

/** 이슈 원클릭 체크 (개체 카드 · 고객리스트 공용) */
function issueModal(dogId) {
  modal('<h3>이슈사항 체크</h3>' +
    '<div class="muted">팀장·원장·경영지원이 확인합니다. 내부 메모는 회사용 화면에만 보입니다.</div>' +
    '<div class="grid g2" style="gap:8px">' +
    '<label class="f"><span class="l">구분</span><select id="isKind"><option>건강</option><option>행동</option><option>사고</option><option>위생</option><option>결제</option><option>기타</option></select></label>' +
    '<label class="f"><span class="l">심각도</span><select id="isLevel"><option>낮음</option><option selected>보통</option><option>높음</option></select></label></div>' +
    '<label class="f"><span class="l">사유</span><input type="text" id="isReason" placeholder="예: 식욕 저하 · 발톱 파손"></label>' +
    '<label class="f"><span class="l">내부 메모(선택)</span><input type="text" id="isMemo"></label>' +
    '<div class="foot"><button class="btn" id="isX">닫기</button><button class="btn primary" id="isSave">체크</button></div>');
  $('#isX').onclick = closeModal;
  $('#isSave').onclick = function () {
    guard(api('issue_save', { dog_id: dogId, 구분: $('#isKind').value, 심각도: $('#isLevel').value,
      사유: $('#isReason').value, 내부메모: $('#isMemo').value })).then(function () {
      closeModal(); toast('이슈를 기록했습니다'); if (location.hash.indexOf('#/dogs/') === 0) route();
    });
  };
}

/* =====================================================================
 * v1.6.0 화면 — 픽드랍 라이브맵 · 1·2회차/1·2호차 최단거리·최단시간 배당
 *   · 보호자 집(목적지)을 Leaflet·OpenStreetMap 라이브맵에 표시
 *   · 집 핀 → 1호차/2호차 선택 → 운행 경로 설정으로 연결
 *   · 완료 체크 → 완료시각·지연율 기록, 특이사항은 팀장 즉시 알림, 다음 ETA 재계산
 *   · 오늘/내일/날짜 지정으로 익일 등원예정견도 전날 미리 배당
 * ===================================================================== */

var PD = {
  date: todayStr(), round: '1차픽업 1호', mode: '최단거리', data: null,
  map: null, layer: null, routeLayer: null, poll: null, geoBusy: false,
  geoDone: {}, routes: {}, focus: '', pickFor: '', lastNotice: '', view: 'map'
};
var PD_MODES = ['최단거리', '최단시간'];
var PD_VEH_COLOR = { '1호차': '#C80808', '2호차': '#1F4FBF', '우주펫': '#0E7C66' };
(function () { try { PD.view = localStorage.getItem('petko_pd_view') || 'map'; } catch (e) { } })();
var PD_TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
var PD_ATTRIB = '© OpenStreetMap contributors';
var PD_NOMINATIM = 'https://nominatim.openstreetmap.org/search';
var PD_OSRM = 'https://router.project-osrm.org';

function pdNum(v) { return (v === null || v === undefined || v === '') ? null : Number(v); }

/** 서버가 시간 셀을 분율(0.3333)이나 ISO 문자열로 줘도 'HH:MM' 으로 맞춘다. */
function pdTime(v) {
  if (v === null || v === undefined || v === '') return '';
  var s = String(v);
  /* '10:14' · '2026-12-09 10:14:00' · '10:14 · 2026-12-09' · '1899-12-30T08:40:00.000Z' 모두 처리 */
  var hm = s.match(/(\d{1,2}):(\d{2})/);
  if (hm) return pad2(+hm[1]) + ':' + hm[2];
  var n = Number(s);
  if (!isNaN(n) && n >= 0 && n < 1) {
    var mins = Math.round(n * 24 * 60);
    return pad2(Math.floor(mins / 60) % 24) + ':' + pad2(mins % 60);
  }
  return s;
}

/** 픽드랍 날짜 칩 — 오늘 / 내일 / 날짜 지정. */
function pdDateRow(d) {
  var today = d ? d.today : todayStr();
  var tmrw = d ? d.tomorrow : addDays(today, 1);
  return '<div class="row pd-datebar">' +
    '<button class="btn sm" id="pdPrev">◀</button>' +
    '<button class="btn sm' + (d && d.isToday ? ' primary' : '') + '" data-pd-date="' + esc(today) + '">오늘</button>' +
    '<button class="btn sm' + (d && d.isTomorrow ? ' primary' : '') + '" data-pd-date="' + esc(tmrw) + '">내일</button>' +
    '<input type="date" id="pdDate" value="' + esc(PD.date) + '" style="width:150px">' +
    '<button class="btn sm" id="pdNext">▶</button>' +
    '<span class="spacer"></span>' +
    '<span class="chip pink" id="pdDateLabel">' + esc(d ? d.dateLabel : dateKo(PD.date)) + '</span>' +
    '<button class="btn sm" id="pdRefresh">↻ 새로고침</button></div>';
}

/** 화면을 다시 그릴 때 Leaflet 인스턴스를 버린다 — DOM 이 새로 만들어져 지도가 유령이 되는 것을 막는다. */
function pdMapReset() {
  try { if (PD.map) PD.map.remove(); } catch (e) { }
  PD.map = null; PD.layer = null; PD.routeLayer = null;
  PD.mapSig = ''; PD.fitSig = ''; PD.drawn = false; PD.routes = {};
}

function viewPickdrop() {
  pdMapReset();
  var v = $('#view');
  v.innerHTML = pageHead('픽드랍 라이브맵', '보호자 집 · 회차·호차 추천경로 · 완료/지연 · 팀장 알림',
    '<a class="btn sm" href="#/cart">미결제 장바구니</a>') +
    pdDateRow(state.pdData || PD.data) +
    '<div class="row" style="gap:6px;align-items:center;margin-bottom:10px">' +
      '<div class="seg" id="pdViewSeg">' +
        '<button class="seg-b' + (PD.view !== 'tt' ? ' on' : '') + '" data-pv="map">지도·목록</button>' +
        '<button class="seg-b' + (PD.view === 'tt' ? ' on' : '') + '" data-pv="tt">타임테이블</button>' +
      '</div></div>' +
    '<div class="grid g5" id="pdKpi" style="margin-bottom:10px"></div>' +
    '<div id="pdNotices"></div>' +
    '<div class="pd-wrap" id="pdMain"' + (PD.view === 'tt' ? ' hidden' : '') + '>' +
      '<div class="card pd-mapcard"><div id="pdMap" class="pd-map"><div class="pd-mapfallback">지도를 불러오는 중…</div></div>' +
        '<div class="pd-legend"><span class="pd-dot" style="background:#C80808"></span>1호차' +
        '<span class="pd-dot" style="background:#1F4FBF"></span>2호차' +
        '<span class="pd-dot" style="background:#9B9B9B"></span>미배정' +
        '<span class="spacer"></span><span class="muted" id="pdGeoNote"></span></div></div>' +
      '<div class="pd-side" id="pdSide"><div class="empty">불러오는 중…</div></div>' +
    '</div>' +
    '<div class="card" id="pdTTCard" style="margin-top:12px"' + (PD.view === 'tt' ? '' : '') + '>' +
      '<div class="card-t"><span class="dot"></span>픽드랍 타임테이블 <span class="chip mini">1호차 · 2호차 · 우주펫</span>' +
      '<span class="spacer"></span><span class="muted small" id="pdTTNote"></span></div>' +
      '<div id="pdTT"><div class="empty">불러오는 중…</div></div></div>';
  $$('#pdViewSeg .seg-b').forEach(function (b) {
    b.onclick = function () {
      PD.view = b.getAttribute('data-pv');
      try { localStorage.setItem('petko_pd_view', PD.view); } catch (e) { }
      $$('#pdViewSeg .seg-b').forEach(function (x) { x.classList.toggle('on', x === b); });
      var main = $('#pdMain');
      if (main) main.hidden = PD.view === 'tt';
      if (PD.view === 'lg') { /* noop */ }
      if (PD.view === 'tt' && PD.data) pdTimetablePaint(PD.data);
      if (PD.view !== 'tt' && PD.data) { pdMapInit(PD.data); pdMapDraw(PD.data); }
    };
  });
  var prev = function () { pdShift(-1); };
  var next = function () { pdShift(1); };
  if ($('#pdPrev')) $('#pdPrev').onclick = prev;
  if ($('#pdNext')) $('#pdNext').onclick = next;
  if ($('#pdRefresh')) $('#pdRefresh').onclick = function () { pdLoad(false); };
  if ($('#pdDate')) $('#pdDate').onchange = function () { PD.date = this.value || todayStr(); pdLoad(false); };
  $$('[data-pd-date]').forEach(function (b) {
    b.onclick = function () { PD.date = b.getAttribute('data-pd-date'); pdLoad(false); };
  });
  pdLoad(true);
  pdPollStart();
}

function pdShift(n) {
  PD.date = addDays(PD.date, n);
  pdLoad(false);
}

function pdPollStart() {
  pdPollStop();
  PD.poll = setInterval(function () {
    if (!location.hash || location.hash.indexOf('#/pickdrop') !== 0) { pdPollStop(); return; }
    if (typeof document !== 'undefined' && document.hidden) return;
    pdLoad(true);
  }, 20000);
}
function pdPollStop() {
  if (PD.poll) { clearInterval(PD.poll); PD.poll = null; }
}

/** 지도를 그리고 데이터를 받는다. force=true 면 진행 중 요청 재사용(apiOnce) 없이 새로 받는다. */
function pdLoad(quiet, force) {
  /* 라우터가 같은 화면을 두 번 그릴 수 있다 — 진행 중 요청은 apiOnce 가 합치므로 막지 않는다. */
  PD.busy = true;
  if (force) {
    /* 쓰기 직후에는 폴링이 물고 있던 옛 응답을 재사용하지 않도록 직접 받아 온다. */
    api('pickdrop_map', { date: PD.date }).then(function (d) {
      if (!d) return;
      PD.data = d; state.pdData = d;
      try { localStorage.setItem('pd_cache_' + PD.date, JSON.stringify({ t: Date.now(), v: d })); } catch (e) { }
      pdRender(d, { cached: false });
      PD.busy = false;
    }).catch(function () { PD.busy = false; });
    return;
  }
  swr('pickdrop_map', { date: PD.date }, function (d, meta) {
    if (!d) return;
    PD.data = d;
    state.pdData = d;
    pdRender(d, meta);
  }).then(function () {
    PD.busy = false;
  }).catch(function () { PD.busy = false; });
}

function pdRender(d, meta) {
  if (!d) return;
  PD.canAuto = !!(d.settings && (d.settings.canAssign || d.settings.canLead));
  /* 화면이 새로 그려져 지도 DOM 이 바뀌었으면 Leaflet 인스턴스를 새로 만든다. */
  if (PD.map && (!PD.map._container || !document.body.contains(PD.map._container))) pdMapReset();
  var head = $('#pdDateLabel');
  if (head) head.textContent = d.dateLabel;
  /* 20초 폴링마다 목록을 통째로 다시 그리면 스크롤·포커스가 튀고 참조가 바뀐다 — 바뀐 게 없으면 그대로 둔다. */
  var sig = PD.round + '#' + (d.date || '') + '#' + JSON.stringify(d.stats || {}) + '#' +
    (d.stops || []).map(function (s2) {
      return [s2.stop_id, s2.호차, s2.순번, s2.상태, s2.도착예상, s2.특이사항, s2.완료시각, (s2.서비스 || {}).연결, (s2.서비스 || {}).금액].join(':');
    }).join('|') + '#' + (d.rounds || []).map(function (r) {
      return (r.차량 || []).map(function (v) { return (v.plan ? v.plan.plan_id + v.plan.모드 + v.plan.총거리km : '-'); }).join(',');
    }).join('/');
  var changed = PD.sideSig !== sig;
  if (changed) PD.sideSig = sig;
  var kpi = $('#pdKpi');
  if (kpi && changed) {
    var st = d.stats || {};
    kpi.innerHTML =
      stat('픽업', nf(st.픽업)) + stat('드랍', nf(st.드랍)) +
      stat('완료', (st.완료 || 0) + '/' + (st.전체 || 0)) +
      stat('지연', nf(st.지연), st.지연 > 0) +
      stat('특이사항', nf(st.특이), st.특이 > 0);
  }
  var side = $('#pdSide');
  if (side && changed) {
    side.innerHTML = pdSideHtml(d);
    pdBindSide(d);
  }
  pdMapInit(d);
  pdMapDraw(d);
  pdNoticeHtml(d);
  pdGeoRun(d);
  if (changed) pdTimetablePaint(d);
  if (d.date) { var inp = $('#pdDate'); if (inp) inp.value = d.date; }
}

/* ---------------- 픽드랍 타임테이블 (1호차 · 2호차 · 우주펫) ---------------- */
var PDT_START = 420, PDT_END = 1260, PDT_PPM = 0.95;   // 07:00 ~ 21:00 (v1.7.2 실제 정규배차표: 8시픽업 08:00 ~ 2차하원 20:00)
var PD_VEH_LANE = ['1호차', '2호차', '우주펫'];

function pdtX(min) { return Math.max(0, min - PDT_START) * PDT_PPM; }

function pdTimetablePaint(d) {
  var box = $('#pdTT');
  if (!box || !d) return;
  box.innerHTML = pdTimetableHtml(d);
  var note = $('#pdTTNote');
  if (note) {
    var st = d.stats || {};
    note.textContent = (st.완료 || 0) + '/' + (st.전체 || 0) + ' 완료 · 지연 ' + (st.지연 || 0);
  }
  $$('#pdTT [data-pd-stop]').forEach(function (el) {
    el.onclick = function () {
      var s = pdStopById(PD.data || d, el.getAttribute('data-pd-stop'));
      if (!s) return;
      PD.round = s.회차 || PD.round;
      var m = modal('<h3>' + esc(s.회차 || '') + ' · ' + esc(s.호차 || '미배정') + ' · ' + esc(s.개체) + '</h3>' +
        pdStopRow(s, s.순번 || 0) + '<div class="foot"><button class="btn ghost" id="pdX">닫기</button></div>');
      m.querySelector('#pdX').onclick = closeModal;
      pdBindSide(PD.data || d);
    };
  });
}

function pdTimetableHtml(d) {
  var stops = (d.stops || []).slice();
  if (!stops.length) return '<div class="empty">이 날짜에 픽드랍 대상이 없습니다. 등록(요일·픽업여부)이나 그날 세션에 픽업이 있으면 자동으로 잡힙니다.</div>';
  var rounds = d.rounds || [];
  function roundDepart(회차) {
    var r = null;
    for (var i = 0; i < rounds.length; i++) if (rounds[i].회차 === 회차) r = rounds[i];
    return minutes(r ? pdTime(r.출발) : '') || 480;
  }
  function stopMin(s) {
    var t = pdTime(s.도착예상) || pdTime(s.예정시각) || pdTime(s.완료시각);
    var m = minutes(t);
    if (!m) m = roundDepart(s.회차 || '') + Math.max(0, (Number(s.순번) || 0) - 1) * 4;
    return m;
  }
  var lanes = [];
  rounds.forEach(function (r) {
    var vehs = [r.호차 || PD_VEH_LANE[0]];
    var hasW = false;
    stops.forEach(function (s) { if (s.회차 === r.회차 && s.호차 === '우주펫') hasW = true; });
    if (hasW && vehs.indexOf('우주펫') < 0) vehs.push('우주펫');
    vehs.forEach(function (v) { lanes.push({ key: r.회차 + '|' + v, 회차: r.회차, 호차: v, 블록: r.블록 || '' }); });
  });
  lanes.forEach(function (l) {
    l.스톱 = stops.filter(function (s) { return (s.회차 || '') === l.회차 && (s.호차 || '') === l.호차; });
    l.스톱.sort(function (a, b) { return stopMin(a) - stopMin(b) || ((Number(a.순번) || 0) - (Number(b.순번) || 0)); });
  });
  /* v1.7.2 — 배정 전(회차 없음) 스톱은 구분별 '미배정' 레인에 모아 보여 준다. */
  ['픽업', '드랍'].forEach(function (g) {
    var free = stops.filter(function (s) { return !s.회차 && (s.구분 || '픽업') === g; });
    if (!free.length) return;
    free.sort(function (a, b) { return ((Number(a.순번) || 0) - (Number(b.순번) || 0)) || (String(a.개체) < String(b.개체) ? -1 : 1); });
    lanes.push({ key: '미배분|' + g, 회차: '미배정', 호차: g === '픽업' ? '픽업' : '드랍', 블록: '미배정', 스톱: free, 미배정: true });
  });
  var used = lanes.filter(function (l) { return l.스톱.length; });
  var empty = lanes.filter(function (l) { return !l.스톱.length; });
  /* v1.7.2 — 배차 전에도 그날 회차 구조가 보이게 빈 레인도 흐리게 그린다. */
  var drawLanes = used.concat(empty);
  var totalW = pdtX(PDT_END);
  var axis = '<div class="tt-axis" style="width:' + totalW + 'px">';
  for (var m = PDT_START; m <= PDT_END; m += 60) axis += '<span class="tt-tick" style="left:' + pdtX(m) + 'px">' + pad2(Math.floor(m / 60)) + ':00</span>';
  axis += '</div>';
  var body = '';
  drawLanes.forEach(function (l) {
    var rows = [0, 0, 0, 0];   // 겹침 방지: 서브행별 마지막 x
    var maxTop = 0;
    var chips = l.스톱.map(function (s, bi) {
      var x, top;
      if (l.미배정) {
        /* 배정 전 스톱은 시각이 없으니 시간축에 찍지 않고 왼쪽부터 차례대로 늘어높는다. */
        x = 4 + (bi % 12) * 96;
        top = 3 + Math.floor(bi / 12) * 34;
      } else {
        x = pdtX(stopMin(s));
        var col = 0;
        for (var r2 = 0; r2 < rows.length; r2++) { col = r2; if (rows[r2] <= x) break; }
        rows[col] = x + 96;
        top = 3 + col * 36;
      }
      if (top > maxTop) maxTop = top;
      var done = s.상태 === '완료';
      var late = Number(s.지연분) > 0 || Number(s.현재지연분) > 0;
      var color = PD_VEH_COLOR[l.호차] || '#4F4F4F';
      var t1 = pdTime(s.예정시각) || pdTime(s.도착예상) || '';
      var t2 = pdTime(s.완료시각) || '';
      return '<div class="tt-ch' + (done ? ' done' : '') + (late ? ' late' : '') + '" data-pd-stop="' + esc(s.stop_id) + '"' +
        ' style="left:' + x + 'px;top:' + top + 'px;border-left-color:' + color + '"' +
        ' title="' + esc((s.회차 || '') + ' ' + l.호차 + ' · ' + s.개체 + ' · ' + (s.보호자 || '') + ' · ' + s.상태) + '">' +
        '<b>#' + (l.미배정 ? '·' : esc(String(s.순번 || '-'))) + '</b> ' + esc(s.개체) +
        '<span>' + esc(t1 || '-') + (t2 ? '→' + esc(t2) : '') + '</span></div>';
    }).join('');
    var h = maxTop + 38;
    body += '<div class="tt-row"' + (l.스톱.length ? '' : ' style="opacity:.5"') + '><div class="tt-who tt-who-pd"><b>' + esc(l.호차) + '</b><span class="tt-dim">' + esc(l.회차) +
      ' · ' + l.스톱.length + '곳</span></div>';    body += '<div class="tt-lane" style="width:' + totalW + 'px;height:' + h + 'px">' +
      '<div class="tt-band" style="left:' + pdtX(roundDepart(l.회차)) + 'px"></div>' + chips + '</div></div>';
  });
  if (!lanes.length) body = '<div class="empty">배정된 차량이 없습니다.</div>';
  /* 시간순 테이블 — 예정·완료·상태·보호자/견명 */
  var sorted = stops.slice().sort(function (a, b) { return stopMin(a) - stopMin(b); });
  var tbl = '<table class="tt-tbl"><thead><tr><th>시각</th><th>회차·호차</th><th>견명</th><th>보호자</th><th>예정→완료</th><th>상태</th></tr></thead><tbody>' +
    sorted.map(function (s) {
      var cls = s.상태 === '완료' ? 'ok' : (Number(s.지연분) > 0 ? 'bad' : 'warn');
      return '<tr data-pd-stop="' + esc(s.stop_id) + '"><td>' + esc(pdTime(s.도착예상) || pdTime(s.예정시각) || '-') + '</td>' +
        '<td>' + esc((s.회차 ? s.회차 + ' ' : '') + (s.호차 || '미배정')) + '</td>' +
        '<td><b>' + esc(s.개체) + '</b></td><td>' + esc(s.보호자 || '-') + '</td>' +
        '<td>' + esc(pdTime(s.예정시각) || '-') + '→' + esc(pdTime(s.완료시각) || '-') + '</td>' +
        '<td><span class="chip ' + cls + ' tiny">' + esc(s.상태 || '대기') + '</span></td></tr>';
    }).join('') + '</tbody></table>';
  return '<div class="tt-wrap"><div class="tt-scroll"><div class="tt-pin">' + axis + '</div>' + body + '</div></div>' + tbl;
}

function pdRound(d, key) {
  var rounds = (d && d.rounds) || [];
  for (var i = 0; i < rounds.length; i++) if (rounds[i].회차 === key) return rounds[i];
  return rounds[0] || null;
}

function pdStopById(d, id) {
  var list = (d && d.stops) || [];
  for (var i = 0; i < list.length; i++) if (list[i].stop_id === id) return list[i];
  return null;
}

/** v1.6.11 자동배차 — 회차·차량 룰(오전 2대×2회전 · 오후 1대 · 저녁 2대×2회전)에 맞춰
 *  요청시간 지각 0 · 방면 클러스터로 하루치를 한 번에 배정한다. 먼저 미리보기 → 확인 후 반영. */
function pdAutoModal() {
  var m = modal('<h3>⚡ 픽드랍 자동배차</h3><div class="muted">요청시간이 있는 건은 <b>예상도착 ≤ 요청시간</b>(지각 0)으로 묶고, ' +
    '없는 건은 방면·동선이 가까운 회차에 채웁니다. 평일 8시픽업 1호차 → 1차픽업(09:00, 1·2호차) → 2차픽업(10:00~10:30) → 정규외(12~14시), 하원은 4시하원 → 1차하원(18:00) → 2차하원(19:30~20:00). 주말은 8시차 없이 1차픽업부터입니다.</div>' +
    '<div class="row" style="gap:6px;margin:10px 0"><label class="f" style="flex:1"><span class="l">기준</span><select id="paMode">' +
    '<option value="최단시간">최단시간(체류 최소)</option><option value="최단거리">최단거리</option></select></label></div>' +
    '<div id="paBody" class="empty">계산 중…</div>' +
    '<div class="row" style="margin-top:10px"><button class="btn ghost" id="paX">닫기</button><span class="spacer"></span>' +
    '<button class="btn primary" id="paGo" disabled>이대로 반영</button></div>');
  m.querySelector('#paX').onclick = closeModal;
  function run() {
    var body = m.querySelector('#paBody');
    body.className = 'empty';
    body.textContent = '계산 중…';
    m.querySelector('#paGo').disabled = true;
    api('pickdrop_auto', { date: PD.date, mode: m.querySelector('#paMode').value }).then(function (d) {
      if (!d) return;
      PD.autoPreview = d;
      var lines = (d.회차 || []).filter(function (x) { return x.스톱수; }).map(function (x) {
        return '<div class="card" style="margin-bottom:6px"><div class="card-t"><span class="dot"></span>' +
          esc(x.회차) + ' · ' + esc(x.호차) + ' <span class="muted small">출발 ' + esc(x.출발) + ' · 복귀 ' + esc(x.복귀 || '-') +
          ' · ' + esc(x.총거리km) + 'km</span>' + (x.지연 ? '<span class="chip bad" style="margin-left:auto">지연 ' + x.지연 + '</span>' : '<span class="chip ok" style="margin-left:auto">지각 0</span>') + '</div>' +
          x.스톱.map(function (st) {
            return '<div class="list-item"><b>' + esc(st.개체) + '</b><span class="muted small">요청 ' + esc(st.요청 || '-') +
              '</span><span class="chip tiny" style="margin-left:auto">도착 ' + esc(st.도착예상 || '-') + '</span></div>';
          }).join('') + '</div>';
      }).join('');
      body.className = '';
      body.innerHTML = '<div class="grid g3" style="margin-bottom:8px">' + stat('배정', d.배정) + stat('위탁(우주펫)', d.우주펫) +
        stat('미배정', (d.미배정 || []).length, (d.미배정 || []).length > 0) + '</div>' +
        lines + ((d.미배정 || []).length ? '<div class="muted small">미배정: ' + esc((d.미배정 || []).map(function (x) { return x.개체 + '(' + x.사유 + ')'; }).join(', ')) + '</div>' : '') +
        ((d.지연 || []).length ? '<div class="bad small">지연 ' + (d.지연 || []).length + '건 — 회차 추가나 요청시간 조정이 필요합니다.</div>' : '');
      m.querySelector('#paGo').disabled = !(d.배정 || d.우주펫);
    }).catch(function (e) {
      body.className = 'empty';
      body.textContent = e.message || '계산 실패';
    });
  }
  m.querySelector('#paMode').onchange = run;
  m.querySelector('#paGo').onclick = function () {
    var btn = this;
    btn.disabled = true;
    api('pickdrop_auto', { date: PD.date, mode: m.querySelector('#paMode').value, apply: '1' }).then(function (d) {
      if (!d) return;
      toast('자동배차 완료 · ' + d.배정 + '건' + (d.우주펫 ? ' · 위탁 ' + d.우주펫 : '') + (d.지연.length ? ' · 지연 ' + d.지연.length : ''));
      closeModal();
      pdLoad(true);
    }).catch(function (e) { btn.disabled = false; toast(e.message || '반영 실패'); });
  };
  run();
}

function pdStatusChip(s) {
  if (s.상태 === '완료') {
    if (Number(s.지연분) > 0) return '<span class="chip bad mini">완료 · ' + s.지연분 + '분 지연</span>';
    return '<span class="chip ok mini">완료' + (s.완료시각 ? ' ' + esc(pdTime(s.완료시각)) : '') + '</span>';
  }
  if (s.상태 === '미도착') return '<span class="chip bad mini">미도착</span>';
  if (s.특이사항) return '<span class="chip warn mini">특이사항</span>';
  if (s.도착예상 && s.현재지연분 > 0) return '<span class="chip bad mini">' + s.현재지연분 + '분 지남</span>';
  if (s.도착예상) return '<span class="chip mini">예상 ' + esc(pdTime(s.도착예상)) + '</span>';
  if (!s.호차) return '<span class="chip mini">미배정</span>';
  return '<span class="chip mini">대기</span>';
}

function pdServiceChip(s) {
  var sv = s.서비스 || {};
  if (sv.연결) return '<span class="chip ok mini">이용 담김' + (sv.금액 ? ' ' + money(sv.금액) + '원' : '') + '</span>';
  return '<span class="chip mini">이용 미청구' + (sv.금액 ? ' ' + money(sv.금액) + '원' : '') + '</span>';
}

function pdStopRow(s, idx) {
  var late = Number(s.지연분) || 0;
  var ph = String(s.연락처 || '').replace(/[^0-9]/g, '');
  var note = s.보호자특이 || s.특이사항 || '';
  var fixed = [];
  if (s.고정요일) fixed.push(s.고정요일);
  if (s.등원회차) fixed.push('등원 ' + s.등원회차);
  if (s.하원회차) fixed.push('하원 ' + s.하원회차);
  return '<div class="pd-stop' + (s.상태 === '완료' ? ' done' : '') + (note ? ' noted' : '') + '" data-pd-stop="' + esc(s.stop_id) + '">' +
    '<span class="pd-seq">' + (idx || s.순번 || '·') + '</span>' +
    dogAva({ 이름: s.개체, 사진URL: s.사진URL }, { w: 32, h: 32, r: 8, cls: 'pd-ava' }) +
    '<div class="pd-stop-main">' +
      '<div class="pd-stop-t"><b>' + esc(s.개체) + '</b> <span class="muted">' + esc(s.견종 || '') + '</span> ' + pdStatusChip(s) +
        (s.예민 ? ' <span class="chip bad tiny">★예민</span>' : '') + '</div>' +
      '<div class="pd-stop-s">' + esc(s.주소 || '주소 없음') + (s.보조주소 ? ' <span class="muted">/ ' + esc(s.보조주소) + '</span>' : '') + '</div>' +
      (s.출입안내 ? '<div class="pd-stop-s" style="color:#8A5A00">🔑 ' + esc(s.출입안내) + '</div>' : '') +
      '<div class="pd-stop-m">' + (ph ? '<a href="tel:' + esc(ph) + '" style="font-weight:600">📞 ' + esc(s.연락처) + '</a> · ' : '') +
        '예정 ' + esc(pdTime(s.예정시각) || '-') + ' · 예상 ' + esc(pdTime(s.도착예상) || '-') +
        (s.주행분 ? ' · ' + s.주행분 + '분 ' + (s.거리km ? s.거리km + 'km' : '') : '') + ' ' + pdServiceChip(s) + '</div>' +
      (fixed.length ? '<div class="pd-stop-s muted">' + esc(fixed.join(' · ')) + (s.픽드랍메모 ? ' · ' + esc(s.픽드랍메모) : '') + '</div>' : (s.픽드랍메모 ? '<div class="pd-stop-s muted">' + esc(s.픽드랍메모) + '</div>' : '')) +
      (note ? '<div class="pd-note">⚠ ' + esc(note) + '</div>' : '') +
    '</div>' +
    '<div class="pd-stop-act">' +
      (s.상태 === '완료'
        ? '<button class="btn sm" data-pd-reopen="' + esc(s.stop_id) + '">되돌리기</button>'
        : '<button class="btn sm primary" data-pd-done="' + esc(s.stop_id) + '">완료</button>' +
          '<button class="btn sm" data-pd-note="' + esc(s.stop_id) + '">특이</button>') +
      '<button class="btn sm" data-pd-veh="' + esc(s.stop_id) + '">호차</button>' +
      (!(s.서비스 || {}).연결 && s.상태 !== '완료' ? '<button class="btn sm" data-pd-svc="' + esc(s.stop_id) + '">이용</button>' : '') +
      ((s.lat === null || s.lat === undefined) ? '<button class="btn sm" data-pd-pin="' + esc(s.주소 || '') + '">위치</button>' : '') +
    '</div></div>';
}

function pdSideHtml(d) {
  var html = '';
  var rounds = d.rounds || [];
  /* v1.7.2 — 회차 12개(8시픽업 1 · 1차픽업 2 · 2차픽업 2 · 정규외 1 · 4시하원 2 · 1차하원 2 · 2차하원 2)를 블록별로 묶어 보여 준다. */
  var blocks = [];
  rounds.forEach(function (r) {
    var b = r.블록 || r.구분;
    if (blocks.indexOf(b) < 0) blocks.push(b);
  });
  html += '<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:wrap">' +
    '<button class="btn sm' + (PD.canAuto ? '' : ' ghost') + '" id="pdAuto"' + (PD.canAuto ? '' : ' disabled') + '>⚡ 자동배차</button>' +
    '<span class="spacer"></span></div>';
  blocks.forEach(function (b) {
    html += '<div class="muted small" style="margin:6px 0 2px">' + esc(b) + '</div><div class="row" style="gap:6px;margin-bottom:4px;flex-wrap:wrap">';
    rounds.forEach(function (r) {
      if ((r.블록 || r.구분) !== b) return;
      html += '<button class="btn sm' + (PD.round === r.회차 ? ' primary' : '') + '" data-pd-round="' + esc(r.회차) + '">' +
        esc(r.회차) + ' <span class="muted">' + esc(r.호차 || '') + '</span> <b>' + (r.완료 || 0) + '/' + (r.전체 || 0) + '</b></button>';
    });
    html += '</div>';
  });
  var round = pdRound(d, PD.round);
  if (!round) return html + '<div class="empty">이 날짜에 픽드랍 대상이 없습니다.</div>';
  /* v1.7.2 — 배정 전(회차 없음) 스톱은 회차와 무관하게 '미배분' 카드로 보여 준다. */
  var freeStops = [];
  var allStops = d.stops || [];
  for (var fs = 0; fs < allStops.length; fs++) {
    var sf = allStops[fs];
    if (sf.호차 || sf.회차) continue;
    if ((sf.구분 || '') !== (round.구분 || '')) continue;
    freeStops.push(sf);
  }
  if (!round.전체) {
    if (freeStops.length) {
      html += '<div class="card pd-veh"><div class="pd-veh-h"><b>미배정</b><span class="muted">' + freeStops.length + '곳 · ' + esc(round.구분 || '') + '</span></div>';
      for (var f0 = 0; f0 < freeStops.length; f0++) html += pdStopRow(freeStops[f0], 0);
      html += '</div>';
      return html;
    }
    html += '<div class="empty">' + esc(d.dateLabel) + ' 픽드랍 대상이 없습니다.<br><span class="muted">등록(요일·픽업여부)이나 그날 세션에 픽업이 있으면 자동으로 잡힙니다.</span></div>';
    return html;
  }
  var veh = round.차량 || [];
  for (var v = 0; v < veh.length; v++) {
    var x = veh[v], plan = x.plan;
    html += '<div class="card pd-veh" style="margin-bottom:8px">' +
      '<div class="pd-veh-h"><b style="color:' + (PD_VEH_COLOR[x.호차] || '#4F4F4F') + '">' + esc(x.호차) + '</b>' +
        (plan ? '<span class="chip mini">' + esc(plan.모드) + '</span><span class="muted">' + (plan.스톱수 || 0) + '곳 · ' + (plan.총거리km || 0) + 'km · 주행 ' + (plan.총시간분 || 0) + '분</span>'
              : '<span class="muted">경로 미배당</span>') +
        '<span class="spacer"></span>' +
        '<button class="btn sm' + (plan ? '' : ' primary') + '" data-pd-route="' + esc(round.회차 + '|' + x.호차) + '">' +
          (plan ? '경로 다시' : '경로 설정') + '</button></div>';
    if (plan) {
      html += '<div class="muted" style="margin:-2px 0 6px">출발 ' + esc(pdTime(plan.출발)) + ' · 계산 ' + esc((plan.계산출처 || ''));
      if (plan.계산시각) html += ' · ' + esc(pdTime(plan.계산시각));
      html += '</div>';
    }
    if (!x.스톱.length) html += '<div class="empty" style="padding:14px">배정된 집이 없습니다.</div>';
    for (var k = 0; k < x.스톱.length; k++) html += pdStopRow(x.스톱[k], k + 1);
    html += '</div>';
  }
  var free = [];
  var allStops = (d && d.stops) || [];
  /* v1.7.2 — 배정 전 스톱은 회차가 비어 있다. 고른 회차와 같은 구분의 미배정 스톱을 모아 보여 준다. */
  for (var s = 0; s < (round.스톱 || []).length; s++) if (!round.스톱[s].호차) free.push(round.스톱[s]);
  for (var s2 = 0; s2 < allStops.length; s2++) {
    var x2 = allStops[s2];
    if (x2.호차 || x2.회차) continue;
    if ((x2.구분 || '') !== (round.구분 || '')) continue;
    if (free.some(function (f) { return f.stop_id === x2.stop_id; })) continue;
    free.push(x2);
  }
  if (free.length) {
    html += '<div class="card pd-veh"><div class="pd-veh-h"><b>미배정</b><span class="muted">' + free.length + '곳</span></div>';
    for (var f = 0; f < free.length; f++) html += pdStopRow(free[f], 0);
    html += '</div>';
  }
  return html;
}

function pdBindSide(d) {
  var auto = $('#pdAuto');
  if (auto) auto.onclick = function () { pdAutoModal(); };
  $$('[data-pd-round]').forEach(function (b) {
    b.onclick = function () { PD.round = b.getAttribute('data-pd-round'); pdRender(PD.data); };
  });
  $$('[data-pd-done]').forEach(function (b) { b.onclick = function () { pdCompleteModal(b.getAttribute('data-pd-done')); }; });
  $$('[data-pd-note]').forEach(function (b) { b.onclick = function () { pdNoteModal(b.getAttribute('data-pd-note')); }; });
  $$('[data-pd-veh]').forEach(function (b) { b.onclick = function () { pdVehicleModal(b.getAttribute('data-pd-veh')); }; });
  $$('[data-pd-svc]').forEach(function (b) { b.onclick = function () { pdServiceLink(b.getAttribute('data-pd-svc')); }; });
  $$('[data-pd-reopen]').forEach(function (b) { b.onclick = function () { pdReopen(b.getAttribute('data-pd-reopen')); }; });
  $$('[data-pd-route]').forEach(function (b) {
    b.onclick = function () {
      var p = b.getAttribute('data-pd-route').split('|');
      pdRouteModal(p[0], p[1], '');
    };
  });
  $$('[data-pd-pin]').forEach(function (b) { b.onclick = function () { pdPickAddress(b.getAttribute('data-pd-pin')); }; });
}

/* ------------------------------ 지도 ------------------------------ */

function pdMapInit(d) {
  if (typeof L === 'undefined' || !L.map) return;
  if (PD.map && (!PD.map._container || !document.body.contains(PD.map._container))) pdMapReset();
  if (PD.map) return;
  var el = $('#pdMap');
  if (!el || !el.getBoundingClientRect) return;
  try {
    PD.map = L.map(el, { zoomControl: true, scrollWheelZoom: true })
      .setView([d.center.lat, d.center.lng], 13);
    L.tileLayer(d.settings && d.settings.tile ? d.settings.tile : PD_TILE, {
      maxZoom: 19, attribution: (d.settings && d.settings.attribution) || PD_ATTRIB
    }).addTo(PD.map);
    PD.layer = L.layerGroup().addTo(PD.map);
    PD.routeLayer = L.layerGroup().addTo(PD.map);
    PD.map.on('click', function (e) {
      if (!PD.pickFor) return;
      pdSaveCoord(PD.pickFor, e.latlng.lat, e.latlng.lng, '지도 클릭');
    });
    setTimeout(function () { try { PD.map.invalidateSize(); } catch (e2) { } }, 120);
    /* 지도가 정상적으로 붙었으면 '불러오는 중/불러오지 못했습니다' 안내문을 지운다(Leaflet 은 컨테이너 자식을 남긴다). */
    try {
      var fbEl = el.querySelector ? el.querySelector('.pd-mapfallback') : null;
      if (fbEl && fbEl.parentNode) fbEl.parentNode.removeChild(fbEl);
    } catch (e3) { }
  } catch (e) { PD.map = null; }
}

function pdPinHtml(text, cls, color) {
  return '<div class="pd-pin ' + cls + '" style="--pin:' + (color || '#C80808') + '">' + esc(text) + '</div>';
}

function pdMapDraw(d) {
  if (!PD.map) {
    var fb = $('#pdMap');
    if (fb && fb.innerHTML && fb.innerHTML.indexOf('pd-mapfallback') >= 0) {
      fb.innerHTML = '<div class="pd-mapfallback">지도 라이브러리를 불러오지 못했습니다. 아래 목록에서 경로를 배당할 수 있습니다.</div>';
    }
    return;
  }
  /* 지도에는 지금 보고 있는 회차의 집 + 아직 배정 전(회차 없음)인 집만 그린다 — 같은 집이 두 번 찍히지 않게. */
  function pinLatLng(s) {
    var lat = pdNum(s.lat), lng = pdNum(s.lng);
    if (lat === null || lng === null) return null;
    return [lat, lng];
  }
  var visStops = (d.stops || []).filter(function (s) { return !s.회차 || s.회차 === PD.round; });
  /* 폴링(20초)마다 마커를 새로 만들면 팝업이 닫히고 깜빡인다 — 바뀐 게 없으면 그대로 둔다. */
  var sig = PD.round + '|' + visStops.map(function (s) {
    return [s.stop_id, s.상태, s.순번, s.호차, s.lat, s.lng, s.도착예상, s.특이사항].join(':');
  }).join('|') + '#' + (d.center ? d.center.lat : '');
  if (PD.mapSig === sig && PD.layer && PD.drawn) {
    try { PD.map.invalidateSize(); } catch (e) { }
    pdDrawRoutes(d);
    return;
  }
  PD.mapSig = sig;
  PD.drawn = true;
  var all = [];
  PD.layer.clearLayers();
  if (d.center && d.center.lat) {
    var cm = L.marker([d.center.lat, d.center.lng], {
      icon: L.divIcon({ className: 'pd-ic', html: pdPinHtml('🏠', 'pd-pin-center', '#1F1F1F'), iconSize: [34, 34], iconAnchor: [17, 17] })
    });
    cm.bindPopup('<b>펫코도니아 센터</b><br><span class="muted">' + esc(d.center.주소) + '</span>');
    PD.layer.addLayer(cm);
    all.push([d.center.lat, d.center.lng]);
  }
  visStops.forEach(function (s) {
    var ll = pinLatLng(s);
    if (!ll) return;
    var lat = ll[0], lng = ll[1];
    var color = PD_VEH_COLOR[s.호차] || '#9B9B9B';
    var label = s.순번 ? String(s.순번) : (s.구분 === '드랍' ? 'D' : 'P');
    var mk = L.marker([lat, lng], {
      icon: L.divIcon({ className: 'pd-ic', html: pdPinHtml(label, s.상태 === '완료' ? 'pd-pin-done' : '', color), iconSize: [30, 30], iconAnchor: [15, 15] })
    });
    mk.bindPopup(pdPopupHtml(s));
    PD.layer.addLayer(mk);
    all.push([lat, lng]);
  });
  pdDrawRoutes(d);
  /* 집 목록이 바뀐 첫 렌더에서만 화면을 맞춘다(운행자가 확대해 둔 화면을 되돌리지 않는다). */
  var fitKey = all.length + ':' + (all.length ? all[0].join(',') + ':' + all[all.length - 1].join(',') : '');
  if (PD.fitSig !== fitKey) {
    PD.fitSig = fitKey;
    try {
      if (all.length > 1) PD.map.fitBounds(all, { padding: [30, 30], maxZoom: 15 });
      else if (all.length === 1) PD.map.setView(all[0], 14);
    } catch (e) { }
  }
}

function pdPopupHtml(s) {
  var q = "'";
  var ph = String(s.연락처 || '').replace(/[^0-9]/g, '');
  var note = s.보호자특이 || s.특이사항 || '';
  var fx = [];
  if (s.고정요일) fx.push(s.고정요일);
  if (s.등원회차) fx.push('등원 ' + s.등원회차);
  if (s.하원회차) fx.push('하원 ' + s.하원회차);
  return '<div class="pd-pop"><b>' + esc(s.개체) + '</b> <span class="muted">' + esc(s.회차) + ' ' + esc(s.구분) + '</span>' +
    (s.예민 ? ' <span class="chip bad tiny">★예민</span>' : '') + '<br>' +
    '<span class="muted">' + esc(s.보호자 || '') + ' · ' + esc(s.연락처 || '') + '</span><br>' +
    esc(s.주소 || '주소 없음') + (s.보조주소 ? '<br><span class="muted">보조 ' + esc(s.보조주소) + '</span>' : '') + '<br>' +
    (s.출입안내 ? '<span style="color:#8A5A00">🔑 ' + esc(s.출입안내) + '</span><br>' : '') +
    (fx.length ? '<span class="muted">' + esc(fx.join(' · ')) + '</span><br>' : '') +
    (note ? '<span style="color:#C80808">⚠ ' + esc(note) + '</span><br>' : '') +
    '예정 ' + esc(pdTime(s.예정시각) || '-') + ' · 예상 ' + esc(pdTime(s.도착예상) || '-') + ' ' + pdStatusChip(s) +
    '<div class="row" style="gap:4px;margin-top:6px">' +
      (ph ? '<a class="btn sm" href="tel:' + esc(ph) + '">📞 전화</a>' : '') +
      '<button class="btn sm primary" onclick="pdPickVehicle(' + q + s.stop_id + q + ',' + q + '1호차' + q + ')">1호차</button>' +
      '<button class="btn sm" onclick="pdPickVehicle(' + q + s.stop_id + q + ',' + q + '2호차' + q + ')">2호차</button>' +
      (s.상태 === '완료' ? '' : '<button class="btn sm" onclick="pdCompleteModal(' + q + s.stop_id + q + ')">완료 체크</button>') +
    '</div></div>';
}

/** 집 핀에서 차량을 고르면 그 회차·차량 경로 설정으로 바로 이어진다. */
function pdPickVehicle(stopId, vehicle) {
  var d = PD.data;
  var s = pdStopById(d, stopId);
  if (!s) return;
  PD.round = s.회차;
  pdRouteModal(s.회차, vehicle, s.dog_id);
}

function pdDrawRoutes(d) {
  if (!PD.map || !PD.routeLayer) return;
  (d.rounds || []).forEach(function (r) {
    (r.차량 || []).forEach(function (x) {
      var plan = x.plan;
      if (!plan || !x.스톱 || x.스톱.length < 1) return;
      var pts = [];
      if (d.center && d.center.lat) pts.push([d.center.lat, d.center.lng]);
      x.스톱.forEach(function (s) {
        var lat = pdNum(s.lat), lng = pdNum(s.lng);
        if (lat !== null && lng !== null) pts.push([lat, lng]);
      });
      if (pts.length < 2) return;
      var key = plan.plan_id + '|' + pts.map(function (p) { return p[0].toFixed(5) + ',' + p[1].toFixed(5); }).join(';');
      var color = PD_VEH_COLOR[x.호차] || '#4F4F4F';
      var draw = function (line) {
        try {
          PD.routeLayer.addLayer(L.polyline(line, { color: color, weight: 4, opacity: .78, dashArray: line._dash ? '6 6' : null }));
        } catch (e) { }
      };
      if (PD.routes[key]) { draw(PD.routes[key]); return; }
      draw(pts);
      pdOsrmRoute(pts).then(function (line) {
        if (line && line.length) { PD.routes[key] = line; }
      });
    });
  });
}

/* ------------------------------ OSRM / Nominatim ------------------------------ */

function pdFetchJson(url) {
  if (typeof fetch !== 'function') return Promise.reject(new Error('no fetch'));
  return fetch(url, { headers: { 'Accept': 'application/json' } }).then(function (r) {

    return r.json();
  }).catch(function (e) {

    throw e;
  });
}

/** OSRM 거리/시간 행렬 — index 0 이 센터. 실패하면 null(서버 직선 추정으로 배당). */
function pdOsrmMatrix(center, stops) {
  var pts = [[center.lng, center.lat]];
  for (var i = 0; i < stops.length; i++) {
    var lat = pdNum(stops[i].lat), lng = pdNum(stops[i].lng);
    if (lat === null || lng === null) return Promise.resolve(null);
    pts.push([lng, lat]);
  }
  var url = PD_OSRM + '/table/v1/driving/' + pts.map(function (p) { return p[0] + ',' + p[1]; }).join(';') +
    '?annotations=duration,distance';
  return pdFetchJson(url).then(function (j) {
    if (!j || j.code !== 'Ok' || !j.durations || !j.distances) return null;
    var min = [], km = [];
    for (var r = 0; r < j.durations.length; r++) {
      var mr = [], kr = [];
      for (var c = 0; c < j.durations[r].length; c++) {
        mr.push(Math.round(Number(j.durations[r][c]) / 60));
        kr.push(Math.round(Number(j.distances[r][c]) / 100) / 10);
      }
      min.push(mr); km.push(kr);
    }
    return { min: min, km: km };
  }).catch(function () { return null; });
}

/** 실제 도로 폴리라인 — [[lat,lng], …] */
function pdOsrmRoute(ptsLatLng) {
  var q = ptsLatLng.map(function (p) { return p[1] + ',' + p[0]; }).join(';');
  return pdFetchJson(PD_OSRM + '/route/v1/driving/' + q + '?overview=full&geometries=geojson')
    .then(function (j) {
      if (!j || j.code !== 'Ok' || !j.routes || !j.routes[0]) return null;
      var co = (j.routes[0].geometry && j.routes[0].geometry.coordinates) || [];
      return co.map(function (c) { return [c[1], c[0]]; });
    }).catch(function () { return null; });
}

function pdGeoStore() {
  try { return JSON.parse(localStorage.getItem('pd_geo') || '{}') || {}; } catch (e) { return {}; }
}
function pdGeoRemember(addr, lat, lng) {
  try {
    var m = pdGeoStore(); m[addr] = { lat: lat, lng: lng, at: Date.now() };
    localStorage.setItem('pd_geo', JSON.stringify(m));
  } catch (e) { }
}

function pdNominatim(addr) {
  var variants = [addr];
  var noGil = addr.replace(/\s*\d+길\s*/g, ' ');
  if (noGil !== addr) variants.push(noGil);
  var noNum = addr.replace(/\s+\d+(-\d+)?\s*$/, '');
  if (noNum && noNum !== addr) variants.push(noNum);
  var i = 0;
  function one() {
    if (i >= variants.length) return Promise.resolve(null);
    var q = variants[i++];
    var url = PD_NOMINATIM + '?format=jsonv2&limit=1&accept-language=ko&q=' + encodeURIComponent(q);
    return pdFetchJson(url).then(function (arr) {
      if (arr && arr.length) {
        var lat = Number(arr[0].lat), lng = Number(arr[0].lon);
        if (!isNaN(lat) && !isNaN(lng)) return { lat: lat, lng: lng, 정확도: q === addr ? '주소' : '부분주소' };
      }
      return one();
    }).catch(function () { return one(); });
  }
  return one();
}

/** 좌표 없는 보호자 주소를 무료 지오코딩(Nominatim)으로 채워 서버에 저장한다. */
function pdGeoRun(d) {
  var miss = (d && d.geoMissing) || [];
  if (!miss.length || PD.geoBusy || typeof fetch !== 'function') { pdGeoNote(d); return; }
  var local = pdGeoStore(), send = [], todo = [], seen = {};
  miss.forEach(function (m) {
    var a = m.주소;
    if (!a || seen[a]) return;
    seen[a] = true;
    /* 실패한 주소도 2분 뒤에는 다시 시도한다(Nominatim 일시 오류 대비). */
    if (PD.geoDone[a] && (Date.now() - PD.geoDone[a]) < 120000) return;
    if (local[a]) send.push({ 주소: a, lat: local[a].lat, lng: local[a].lng, 출처: '캐시' });
    else todo.push(a);
  });
  var note = $('#pdGeoNote');
  if (send.length) {
    apiOnce('pickdrop_geo_save', { items: send }).then(function () { pdLoad(true); }).catch(function () { });
  }
  if (!todo.length) { pdGeoNote(d); return; }
  PD.geoBusy = true;
  if (note) note.textContent = '주소 ' + todo.length + '곳 위치 확인 중…';
  var batch = todo.slice(0, 3), got = [], idx = 0;
  function next() {
    if (idx >= batch.length) {
      PD.geoBusy = false;
      if (got.length) {
        apiOnce('pickdrop_geo_save', { items: got }).then(function () { pdLoad(true); }).catch(function () { });
      } else pdGeoNote(d);
      return;
    }
    var a = batch[idx++];
    PD.geoDone[a] = Date.now();
    pdNominatim(a).then(function (r) {
      if (r) { got.push({ 주소: a, lat: r.lat, lng: r.lng, 정확도: r.정확도, 출처: 'Nominatim' }); pdGeoRemember(a, r.lat, r.lng); }
      setTimeout(next, 1100);
    }).catch(function () { setTimeout(next, 1100); });
  }
  next();
}

function pdGeoNote(d) {
  var note = $('#pdGeoNote');
  if (!note) return;
  var miss = (d && d.geoMissing) || [];
  if (!miss.length) { note.textContent = ''; return; }
  note.innerHTML = '주소 미확인 ' + miss.length + '곳 · 목록의 [위치]로 지도에서 지정할 수 있습니다';
}

function pdPickAddress(addr) {
  PD.pickFor = addr;
  toast('지도를 클릭해 「' + addr + '」 위치를 지정해 주세요.');
}

function pdSaveCoord(addr, lat, lng, src) {
  PD.pickFor = '';
  pdGeoRemember(addr, lat, lng);
  apiOnce('pickdrop_geo_save', { items: [{ 주소: addr, lat: lat, lng: lng, 정확도: '수동', 출처: src || '지도' }] })
    .then(function () { toast('위치를 저장했습니다.'); PD.geoDone[addr] = 1; pdLoad(true); })
    .catch(function (e) { if (e) toast(e.message || '저장 실패'); });
}

/* ------------------------------ 경로 배당 ------------------------------ */

function pdRouteModal(roundKey, vehicle, focusDog) {
  var d = PD.data;
  if (!d) return;
  var round = pdRound(d, roundKey);
  if (!round) return;
  if (!(d.settings || {}).canAssign) { toast('경로 배당은 팀장 이상만 할 수 있습니다.'); return; }
  var stops = round.스톱 || [];
  if (!stops.length) { toast('이 회차에 배정할 대상이 없습니다.'); return; }
  PD.mode = PD.mode || '최단거리';
  var rows = '';
  stops.forEach(function (s) {
    var checked = (focusDog && s.dog_id === focusDog) || s.호차 === vehicle || !s.호차;
    rows += '<label class="pd-check"><input type="checkbox" data-pd-pick="' + esc(s.stop_id) + '"' + (checked ? ' checked' : '') + '>' +
      '<span class="pd-check-t"><b>' + esc(s.개체) + '</b> <span class="muted">' + esc(s.보호자 || '') + '</span><br>' +
      '<span class="muted">' + esc(s.주소 || '주소 없음') + (s.호차 ? ' · 현재 ' + esc(s.호차) : ' · 미배정') + '</span></span></label>';
  });
  var modes = PD_MODES.map(function (m) {
    return '<button class="btn sm' + (PD.mode === m ? ' primary' : '') + '" data-pd-mode="' + esc(m) + '">' + esc(m) + '</button>';
  }).join('');
  modal('<h3>' + esc(round.회차 + ' ' + round.이름) + ' · ' + esc(vehicle) + ' 경로 설정</h3>' +
    '<div class="muted">체크한 집만 배당합니다. 거리·시간은 무료 도로 경로(OSRM)로 계산하고, 응답이 없으면 직선 추정으로 배당합니다.</div>' +
    '<div class="row" style="margin:10px 0"><label class="f" style="max-width:150px"><span class="l">출발 시각</span>' +
      '<input type="time" id="pdDepart" value="' + esc(pdTime(round.출발) || '08:00') + '"></label>' +
      '<div><span class="l" style="display:block;font-size:12px;color:var(--idle);margin-bottom:5px">배당 기준</span><div class="row" id="pdModes">' + modes + '</div></div></div>' +
    '<div class="pd-picks">' + rows + '</div>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button>' +
      '<button class="btn primary" id="pdGo">추천경로 배당</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
  $$('[data-pd-mode]').forEach(function (b) {
    b.onclick = function () { PD.mode = b.getAttribute('data-pd-mode'); pdRouteModalRetitle(roundKey, vehicle, focusDog); };
  });
  if ($('#pdGo')) $('#pdGo').onclick = function () { pdAssign(roundKey, vehicle); };
}

function pdRouteModalRetitle(roundKey, vehicle, focusDog) {
  var keep = {};
  $$('[data-pd-pick]').forEach(function (c) { keep[c.getAttribute('data-pd-pick')] = c.checked; });
  var dep = $('#pdDepart') ? $('#pdDepart').value : '';
  var focus = focusDog;
  if (!focus) {
    for (var k in keep) if (keep[k] && keep.hasOwnProperty(k)) { focus = ''; break; }
  }
  pdRouteModal(roundKey, vehicle, focus);
  if (dep && $('#pdDepart')) $('#pdDepart').value = dep;
  $$('[data-pd-pick]').forEach(function (c) {
    var id = c.getAttribute('data-pd-pick');
    if (keep.hasOwnProperty(id)) c.checked = keep[id];
  });
}

function pdAssign(roundKey, vehicle) {
  var d = PD.data;
  if (!d) return;
  var round = pdRound(d, roundKey);
  var ids = [];
  $$('[data-pd-pick]').forEach(function (c) { if (c.checked) ids.push(c.getAttribute('data-pd-pick')); });
  if (!ids.length) { toast('배당할 집을 하나 이상 체크해 주세요.'); return; }
  var depart = $('#pdDepart') ? $('#pdDepart').value : (pdTime(round.출발) || '');
  var picks = [];
  ids.forEach(function (id) { var s = pdStopById(d, id); if (s) picks.push(s); });
  var go = $('#pdGo');
  if (go) { go.disabled = true; go.textContent = '경로 계산 중…'; }
  var finish = function (mx, note) {
    api('pickdrop_assign', {
      date: d.date, 회차: roundKey, 호차: vehicle, mode: PD.mode, depart: depart,
      stop_ids: ids.join(','), matrix: mx || null
    }).then(function (r) {
      closeModal();
      PD.routes = {};
      toast(r.plan.회차 + ' ' + vehicle + ' · ' + r.plan.모드 + ' ' + (r.plan.스톱수) + '곳 · ' +
        (r.plan.총거리km) + 'km · 주행 ' + (r.plan.총시간분) + '분 배당 완료' + (note ? ' (' + note + ')' : ''));
      pdLoad(false, true);
    }).catch(function (e) {
      if (go) { go.disabled = false; go.textContent = '추천경로 배당'; }
      if (e) toast(e.message || '배당 실패');
    });
  };
  pdOsrmMatrix(d.center, picks).then(function (mx) {
    finish(mx, mx ? '' : '직선 추정');
  }).catch(function () { finish(null, '직선 추정'); });
}

/* ------------------------------ 완료 / 특이사항 ------------------------------ */

function pdCompleteModal(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  modal('<h3>' + esc(s.개체) + ' · ' + esc(s.회차) + ' ' + esc(s.구분) + ' 완료 체크</h3>' +
    '<div class="kv"><div class="k">보호자</div><div>' + esc(s.보호자 || '') + ' ' + esc(s.연락처 || '') + '</div>' +
    '<div class="k">주소</div><div>' + esc(s.주소 || '') + '</div>' +
    '<div class="k">예정 / 예상</div><div>' + esc(pdTime(s.예정시각) || '-') + ' / ' + esc(pdTime(s.도착예상) || '-') + '</div></div>' +
    '<label class="f"><span class="l">실제 완료 시각</span><input type="time" id="pdDoneTime" value="' + esc(nowHM()) + '"></label>' +
    '<label class="f"><span class="l">특이사항 (기재하면 팀장에게 즉시 알림)</span><textarea id="pdDoneNote" rows="3" placeholder="예: 집 앞 공사로 진입 지연, 보호자에게 안내함"></textarea></label>' +
    '<div class="muted">완료하면 다음 목적지 예상 도착시간을 다시 계산해 알려 드립니다.</div>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button><button class="btn primary" id="pdDoneGo">완료 기록</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
  $('#pdDoneGo').onclick = function () {
    var t = $('#pdDoneTime').value || nowHM();
    var note = ($('#pdDoneNote').value || '').trim();
    var btn = $('#pdDoneGo');
    btn.disabled = true; btn.textContent = '기록 중…';
    api('pickdrop_complete', { stop_id: stopId, time: t, note: note }).then(function (r) {
      closeModal();
      pdResultToast(r);
      pdLoad(false, true);
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = '완료 기록';
      if (e) toast(e.message || '완료 기록 실패');
    });
  };
}

function pdResultToast(r) {
  if (!r) return;
  var msg = '완료 ' + (r.완료시각 ? pdTime(r.완료시각) : '');
  if (r.지연분 > 0) msg += ' · ' + r.지연분 + '분 지연(' + r.지연율 + '%)';
  if (r.다음) msg += ' → 다음 ' + r.다음.개체 + ' 예상 ' + r.다음.도착예상;
  else if (r.남은 && r.남은.length) msg += ' → 남은 ' + r.남은.length + '곳';
  if (r.알림 && r.알림.sent) msg += ' · 팀장 알림 발송';
  else if (r.알림) msg += ' · 팀장 알림 큐 적재';
  toast(msg, 4200);
}

function pdNoteModal(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  modal('<h3>' + esc(s.개체) + ' 특이사항</h3>' +
    '<div class="muted">기재하면 팀장에게 즉시 알림이 갑니다.</div>' +
    '<label class="f"><span class="l">특이사항</span><textarea id="pdNoteText" rows="3">' + esc(s.특이사항 || '') + '</textarea></label>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button><button class="btn primary" id="pdNoteGo">저장 · 알림</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
  $('#pdNoteGo').onclick = function () {
    var text = ($('#pdNoteText').value || '').trim();
    api('pickdrop_note', { stop_id: stopId, note: text }).then(function (r) {
      closeModal();
      toast(text ? '특이사항 저장 · 팀장 알림' + (r.알림 && r.알림.sent ? ' 발송' : ' 큐 적재') : '특이사항을 지웠습니다');
      pdLoad(false, true);
    }).catch(function (e) { if (e) toast(e.message || '저장 실패'); });
  };
}

function pdServiceLink(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  api('pickdrop_service', { date: d.date, 구분: s.구분, dog_id: s.dog_id, 호차: s.호차, session_id: s.session_id })
    .then(function (r) {
      toast(r.새로담김 ? '픽드랍 이용 항목을 장바구니에 담았습니다.' : '이미 이용 항목이 연결돼 있습니다.');
      pdLoad(false, true);
    }).catch(function (e) { if (e) toast(e.message || '연결 실패'); });
}

function pdReopen(stopId) {
  if (!confirm('완료 기록을 되돌릴까요?')) return;
  api('pickdrop_reopen', { stop_id: stopId }).then(function () {
    toast('완료를 되돌렸습니다.');
    pdLoad(false, true);
  }).catch(function (e) { if (e) toast(e.message || '되돌리기 실패'); });
}

function pdVehicleModal(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  modal('<h3>' + esc(s.개체) + ' · 호차 선택</h3>' +
    '<div class="muted">' + esc(s.회차) + ' ' + esc(s.구분) + ' · 보호자 ' + esc(s.보호자 || '') + '</div>' +
    '<div class="muted">' + esc(s.주소 || '주소 없음') + '</div>' +
    '<div class="row" style="margin-top:10px">' +
      '<button class="btn primary" id="pdV1">1호차 경로 설정</button>' +
      '<button class="btn" id="pdV2">2호차 경로 설정</button></div>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
  $('#pdV1').onclick = function () { closeModal(); pdRouteModal(s.회차, '1호차', s.dog_id); };
  $('#pdV2').onclick = function () { closeModal(); pdRouteModal(s.회차, '2호차', s.dog_id); };
}

/* ------------------------------ 팀장 알림 ------------------------------ */

function pdNoticeHtml(d) {
  var box = $('#pdNotices');
  if (!box) return;
  var list = d.notices || [];
  if (!list.length) { box.innerHTML = ''; return; }
  var html = '<div class="card pd-notice"><div class="card-t"><span class="dot"></span>픽드랍 특이사항 알림' +
    '<span class="spacer"></span><span class="muted">최근 ' + list.length + '건</span></div>';
  list.forEach(function (n) {
    html += '<div class="pd-notice-row"><span class="chip ' + (n.읽음 ? 'mini' : 'bad mini') + '">' + esc(pdTime(n.시각)) + '</span>' +
      '<div class="pd-notice-t"><b>' + esc(n.제목) + '</b><div class="muted">' + esc(String(n.본문 || '').split('\n').join(' · ')) + '</div></div>' +
      (n.읽음 ? '' : '<button class="btn sm" data-pd-read="' + esc(n.알림_id) + '">확인</button>') + '</div>';
  });
  html += '</div>';
  box.innerHTML = html;
  $$('[data-pd-read]').forEach(function (b) {
    b.onclick = function () {
      api('notice_read', { notice_id: b.getAttribute('data-pd-read') }).then(function () { pdLoad(false); }).catch(function () { });
    };
  });
  var newest = list[0];
  if (newest && newest.알림_id && PD.lastNotice && PD.lastNotice !== newest.알림_id) {
    toast('팀장 알림: ' + newest.제목, 3600);
  }
  if (newest) PD.lastNotice = newest.알림_id;
}





























































































/* ===== v1.6.1 BEGIN ===== */
/* ============================================================
 * v1.6.1 프론트 (A) — 정식 브랜딩 · iOS PWA · 기능 설명서 · 알림센터 · 채팅
 * ============================================================ */

var V161 = {
  brand: { staff: '펫코웍스', staffEn: 'PETKOWORKS', guardian: '펫코도니아', guardianEn: 'PETKODONIA', exec: '펫코포탈', execEn: 'PETKO PORTAL' },
  bellTimer: null,
  chatTimer: null,
  lastNotif: 0
};

function v161AppKind(hash) {
  hash = hash || location.hash || '';
  if (hash.indexOf('#/guardian') === 0 || hash.indexOf('#/consent') === 0 || hash.indexOf('#/pay') === 0 || hash.indexOf('#/quote') === 0) return 'guardian';
  if (hash.indexOf('#/exec') === 0 || hash.indexOf('#/ceo') === 0) return 'exec';
  return 'staff';
}

function v161ApplyBrand() {
  var kind = v161AppKind();
  var vw = document.querySelector('#view');
  if (vw && kind !== 'guardian') vw.hidden = false;
  var b = V161.brand[kind];
  var title = b + ' (' + b2en(kind) + ')';
  try { document.title = title; } catch (e) { }
  var kr = document.querySelector('.brand-kr'), en = document.querySelector('.brand-en');
  if (kr) kr.textContent = kind === 'guardian' ? '보호자 알림장' : (kind === 'exec' ? '경영 포탈' : '크루 업무');
  if (en) en.textContent = b2en(kind);
  try {
    var m = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (m) m.setAttribute('content', b);
  } catch (e2) { }
  try { document.body.setAttribute('data-app', kind); } catch (e3) { }
}
function b2en(kind) { return kind === 'guardian' ? 'PETKODONIA' : (kind === 'exec' ? 'PETKO PORTAL' : 'PETKOWORKS'); }

/** PWA — manifest·아이콘·전체화면 메타를 보장한다(index.html 에도 있지만 구버전 캐시 대비). */
function v161EnsurePwa() {
  try {
    if (!document.querySelector('link[rel="manifest"]')) {
      var l = document.createElement('link');
      l.rel = 'manifest'; l.href = 'manifest.json';
      document.head.appendChild(l);
    }
    if (!document.querySelector('link[rel="apple-touch-icon"]')) {
      var a = document.createElement('link');
      a.rel = 'apple-touch-icon'; a.href = 'icons/apple-touch-icon.png';
      document.head.appendChild(a);
    }
    var metas = [
      ['apple-mobile-web-app-capable', 'yes'],
      ['mobile-web-app-capable', 'yes'],
      ['apple-mobile-web-app-status-bar-style', 'black-translucent']
    ];
    for (var i = 0; i < metas.length; i++) {
      if (document.querySelector('meta[name="' + metas[i][0] + '"]')) continue;
      var m = document.createElement('meta');
      m.setAttribute('name', metas[i][0]); m.setAttribute('content', metas[i][1]);
      document.head.appendChild(m);
    }
  } catch (e) { }
}


/* ------------------------------ 플로팅 채팅 배너 ------------------------------ */

function v161FabInit() {
  if (!document.querySelector('#chatFab')) {
    document.body.insertAdjacentHTML('beforeend',
      '<button id="chatFab" class="chat-fab" type="button" aria-label="채팅" hidden>' +
      '<span class="fab-i">💬</span><span class="fab-t">채팅</span>' +
      '<span class="fab-badge" id="chatFabBadge" hidden>0</span></button>');
  }
  var el = document.querySelector('#chatFab');
  if (el) el.onclick = function () {
    if ((location.hash || '') === '#/chat') { v161ChatStop(); }
    location.hash = '#/chat';
  };
  v161FabSync();
}

function v161FabSync() {
  var el = document.querySelector('#chatFab');
  if (!el) return;
  var hash = location.hash || '';
  var hide = !state.token;
  try {
    var body = document.body;
    if (v161AppKind(hash) === 'guardian') hide = true;
    if (hash.indexOf('#/capture') === 0) hide = true;
    if (hash.indexOf('#/chat') === 0) hide = true;
    if (hash.indexOf('#/login') === 0 || hash.indexOf('#/setup') === 0) hide = true;
    if (body.classList.contains('cap-live')) hide = true;
    if (body.classList.contains('sch-land')) hide = true;
  } catch (e) { }
  el.hidden = !!hide;
}

function v161FabBadge(n) {
  var b = document.querySelector('#chatFabBadge');
  if (!b) return;
  n = Number(n) || 0;
  b.textContent = n > 99 ? '99+' : String(n);
  b.hidden = n === 0;
}

/* ------------------------------ 알림센터 ------------------------------ */

var V161_NOTIF_LABEL = { 픽드랍특이사항: '픽드랍', 근태반경외: '근태', 영상검수: '영상', 영상반려: '반려', 연차결재: '연차', 채팅: '채팅', 보고: '보고', 브리핑: '브리핑', 근태: '근태' };

/* ------------------------------ v1.8.0 알림음 · OS 알림 · APK 연동 ------------------------------ */
/* 인앱 폴링이 '새로 온' 안읽음을 잡으면 짧은 딩동 소리와(가능하면) 브라우저 알림을 낸다.
   APK 안에서는 JS 브리지(PetkoWorks)로 로그인 세션을 네이티브에 넘겨, 화면이 꺼져 있어도 상단 알림을 받는다. */
var PKALERT = { ctx: null, off: false, seen: {}, primed: false };
var PKALERT_MAX = 300;

function pkAlertBoot() {
  try { PKALERT.off = localStorage.getItem('pk_alert_off') === '1'; } catch (e) { }
  try {
    var raw = localStorage.getItem('pk_alert_seen');
    PKALERT.seen = raw ? (JSON.parse(raw) || {}) : {};
  } catch (e2) { PKALERT.seen = {}; }
  /* 첫 손짓에 오디오를 깨워 둔다 — WebView·크롬은 사용자 제스처 없이는 소리를 막는다. */
  var unlock = function () {
    try { var c = pkAudio(); if (c && c.state === 'suspended') c.resume(); } catch (e) { }
  };
  try {
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, unlock, { once: true, passive: true });
    });
  } catch (e3) { }
  pkNativeSession();
  pkAlertSyncNative();
}

function pkAudio() {
  if (PKALERT.ctx) return PKALERT.ctx;
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { PKALERT.ctx = new AC(); } catch (e) { PKALERT.ctx = null; }
  return PKALERT.ctx;
}

/** 짧은 '딩동' — 두 음(1318.5Hz → 1046.5Hz)을 지수 감쇠로. 오디오 파일 없이 Web Audio 로 만든다. */
function pkDingDong() {
  var ctx = pkAudio();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume();
    var t0 = (ctx.currentTime || 0) + 0.02;
    var notes = [[1318.5, 0], [1046.5, 0.17]];
    for (var i = 0; i < notes.length; i++) {
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i][0], t0 + notes[i][1]);
      g.gain.setValueAtTime(0.0001, t0 + notes[i][1]);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + notes[i][1] + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + notes[i][1] + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0 + notes[i][1]);
      osc.stop(t0 + notes[i][1] + 0.5);
    }
  } catch (e) { }
}

function pkAlertMuteLabel() { return PKALERT.off ? '🔕 소리 꺼짐' : '🔔 소리 켜짐'; }

function pkAlertSetMuted(off) {
  PKALERT.off = !!off;
  try { localStorage.setItem('pk_alert_off', off ? '1' : '0'); } catch (e) { }
  pkAlertSyncNative();
  var b = document.querySelector('#nfMute');
  if (b) { b.textContent = pkAlertMuteLabel(); b.className = 'btn sm ' + (off ? 'ghost' : ''); }
  var m = document.querySelector('#moreAlertMute');
  if (m) m.textContent = pkAlertMuteLabel();
  toast(off ? '알림음과 상단 알림을 껐습니다' : '알림음과 상단 알림을 켰습니다');
}
function pkAlertToggle() { pkAlertSetMuted(!PKALERT.off); }

/* APK 안이면 네이티브 알림 스위치도 같이 움직인다(웹에서 끄면 상단 알림도 멈춤). */
function pkAlertSyncNative() {
  try {
    if (window.PetkoWorks && window.PetkoWorks.setNotifyEnabled) window.PetkoWorks.setNotifyEnabled(!PKALERT.off);
  } catch (e) { }
}

/* 로그인 세션을 네이티브에 넘긴다 — 앱이 꺼져 있어도 백그라운드 폴링이 돌 수 있게. */
function pkNativeSession() {
  try {
    var b = window.PetkoWorks || window.PetkoApp;
    if (!b || !b.saveSession) return;
    if (!state.token || !state.user || !state.user.staff_id) return;
    var api = apiUrl();
    /* 미니앱은 'api/gas' 프록시를 쓴다 — 네이티브 폴러는 직접 /exec 만 부를 수 있다. */
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(api || '')) return;
    b.saveSession(state.token, state.user.staff_id, state.user.이름 || '', api);
  } catch (e) { }
}
function pkNativeClearSession() {
  try { if (window.PetkoWorks && window.PetkoWorks.clearSession) window.PetkoWorks.clearSession(); } catch (e) { }
}

/* ---- 브라우저(OS) 알림 — 데스크톱·안드로이드 크롬. WebView 안에서는 조용히 건너뛴다. ---- */
function pkOsNotifySupported() { return typeof window.Notification === 'function'; }
function pkOsNotifyAllowed() { return pkOsNotifySupported() && window.Notification.permission === 'granted'; }

function pkOsNotifyAsk() {
  try {
    if (!pkOsNotifySupported()) { toast('이 브라우저는 알림 팝업을 지원하지 않습니다'); return; }
    if (window.Notification.permission === 'default') {
      window.Notification.requestPermission().then(function (p) {
        toast(p === 'granted' ? '브라우저 알림을 허용했습니다' : '브라우저 알림이 꺼져 있습니다');
      }).catch(function () { });
    } else if (window.Notification.permission === 'denied') {
      toast('브라우저 알림이 차단되어 있습니다. 주소창 왼쪽 자물쇠에서 허용해 주세요.', 3200);
    } else {
      toast('브라우저 알림이 이미 허용되어 있습니다');
    }
  } catch (e) { }
}

function pkOsNotify(title, body, tag) {
  try {
    if (!pkOsNotifyAllowed() || !document.hidden) return;
    var n = new window.Notification(title, {
      body: body || '', tag: tag || 'petko', silent: true,
      icon: 'icons/icon-192.png?v=20261210'
    });
    n.onclick = function () {
      try { window.focus(); } catch (e) { }
      try { n.close(); } catch (e2) { }
    };
  } catch (e) { }
}

/**
 * 새로 온 안읽음만 골라 알린다.
 *  · 같은 방에 또 오면 '시각'이 바뀌므로 새 알림으로 본다.
 *  · 화면을 막 열었을 때(첫 폴링)는 기준선만 잡는다 — 앱을 열자마자 소리가 나지 않게.
 *  · 본인 발신은 서버(notif_center)가 이미 빼고 준다.
 */
function pkAlertScan(d) {
  try {
    var items = (d && d.items) || [];
    var seen = PKALERT.seen || {}, changed = false, fresh = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || !it.key || it.읽음) continue;
      var ts = String(it.시각 || '');
      var prev = seen[it.key];
      if (prev === undefined || ts > prev) {
        seen[it.key] = ts;
        changed = true;
        fresh.push(it);
      }
    }
    if (changed) {
      var keys = Object.keys(seen);
      if (keys.length > PKALERT_MAX) {
        for (var k = 0; k <= keys.length - PKALERT_MAX; k++) delete seen[keys[k]];
      }
      PKALERT.seen = seen;
      try { localStorage.setItem('pk_alert_seen', JSON.stringify(seen)); } catch (e2) { }
    }
    if (!PKALERT.primed) { PKALERT.primed = true; return 0; }
    if (!fresh.length) return 0;
    if (!PKALERT.off) {
      pkDingDong();
      var one = fresh[0];
      var more = fresh.length > 1 ? (' 외 ' + (fresh.length - 1) + '건') : '';
      pkOsNotify(one.제목 || '펫코웍스', String(one.본문 || '') + more, one.key || 'petko');
    }
    return fresh.length;
  } catch (e) { return 0; }
}

function v161BellInit() {
  var right = document.querySelector('.hdr-right');
  if (!right || document.querySelector('#btnBell')) return;
  right.insertAdjacentHTML('afterbegin',
    '<button class="hdr-bell" id="btnBell" aria-label="알림"><span class="bell-i">🔔</span>' +
    '<span class="bell-badge" id="bellBadge" hidden>0</span></button>');
  var b = document.querySelector('#btnBell');
  if (b) b.onclick = v161NotifOpen;
  /* v1.7.18 — 첫 화면을 먼저 띄운 뒤에 알림을 받는다(앱 첫 진입 0.9초 지연). */
  if (typeof setTimeout === 'function') setTimeout(function () { v161BellRefresh(); }, 900);
  else v161BellRefresh();
  if (V161.bellTimer) clearInterval(V161.bellTimer);
  V161.bellTimer = setInterval(function () {
    if (!state.token) return;
    v161BellRefresh();
  }, 60000);
}

function v161BellRefresh() {
  if (!state.token) return;
  /* v1.8.0 — 알림 배지 계산과 함께 '새로 온 것' 판정을 위해 40건까지 받는다(서버 15초 캐시). */
  api('notif_center', { limit: 40 }).then(function (d) {
    if (!d) return;
    try { pkAlertScan(d); } catch (e2) { }
    /* v1.7.13 — 플로팅 채팅 배너 배지도 같은 응답의 채팅 안읽음으로 맞춘다(추가 호출 없음). */
    try { v161FabBadge((d.counts && d.counts.채팅) || 0); } catch (e0) { }
    var badge = document.querySelector('#bellBadge');
    if (!badge) return;
    var n = d.안읽음 || 0;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.hidden = n === 0;
    if (d.안읽음 > V161.lastNotif && V161.lastNotif !== 0) toast('새 알림 ' + d.안읽음 + '건', 2600);
    V161.lastNotif = d.안읽음;
  }).catch(function () { });
}

function v161NotifOpen() {
  /* v1.8.0 — 알림을 열어 보는 이 손짓에 브라우저 알림 권한을 물어 둔다(권한이 없으면 팝업이 안 뜨다). */
  try { if (!pkOsNotifyAllowed()) pkOsNotifyAsk(); } catch (e0) { }
  api('notif_center', { limit: 40 }).then(function (d) {
    var items = (d && d.items) || [];
    var html = '<h3>알림센터 <span class="muted">' + (d.안읽음 || 0) + '건 안읽음</span></h3>' +
      '<div class="row" style="gap:6px;margin-bottom:8px">' +
      '<button class="btn sm" data-nf-filter="all">전체</button>' +
      '<button class="btn sm" data-nf-filter="채팅">채팅</button>' +
      '<button class="btn sm" data-nf-filter="영상검수">영상</button>' +
      '<button class="btn sm" data-nf-filter="연차결재">연차</button>' +
      '<span class="spacer"></span>' +
      /* v1.8.0 — 알림음·상단 알림 음소거 토글 */
      '<button class="btn sm ' + (PKALERT.off ? 'ghost' : '') + '" id="nfMute">' + pkAlertMuteLabel() + '</button>' +
      '<button class="btn sm ghost" id="nfAll">모두 읽음</button></div>';
    if (!items.length) html += '<div class="empty">새 알림이 없습니다.</div>';
    else {
      html += '<div class="nf-list">';
      items.forEach(function (it) {
        html += '<div class="nf-item' + (it.읽음 ? '' : ' unread') + '" data-nf-key="' + esc(it.key) + '" data-nf-link="' + esc(it.링크 || '') + '" data-nf-type="' + esc(it.유형) + '">' +
          '<div class="nf-head"><span class="chip mini">' + esc(V161_NOTIF_LABEL[it.유형] || it.유형) + '</span>' +
          '<b>' + esc(it.제목) + '</b><span class="spacer"></span><span class="muted">' + esc(String(it.시각 || '').substring(5, 16)) + '</span></div>' +
          '<div class="muted">' + esc(it.본문 || '') + '</div></div>';
      });
      html += '</div>';
    }
    html += '<div class="foot"><button class="btn" id="nfX">닫기</button></div>';
    modal(html);
    var closer = document.querySelector('#nfX'); if (closer) closer.onclick = closeModal;
    var muteBtn = document.querySelector('#nfMute');
    if (muteBtn) muteBtn.onclick = function () { pkAlertToggle(); };
    var all = document.querySelector('#nfAll');
    if (all) all.onclick = function () {
      guard(api('notif_read', { all: 1 })).then(function () { closeModal(); v161BellRefresh(); toast('모두 읽음 처리했습니다'); });
    };
    var filter = 'all';
    function applyFilter() {
      var nodes = document.querySelectorAll('.nf-item');
      for (var i = 0; i < nodes.length; i++) {
        var t = nodes[i].getAttribute('data-nf-type');
        nodes[i].style.display = (filter === 'all' || t === filter) ? '' : 'none';
      }
    }
    var fbtns = document.querySelectorAll('[data-nf-filter]');
    for (var f = 0; f < fbtns.length; f++) {
      fbtns[f].onclick = function () { filter = this.getAttribute('data-nf-filter'); applyFilter(); };
    }
    var rows = document.querySelectorAll('.nf-item');
    for (var r = 0; r < rows.length; r++) {
      rows[r].onclick = function () {
        var key = this.getAttribute('data-nf-key'), link = this.getAttribute('data-nf-link');
        guard(api('notif_read', { key: key })).then(function () { }).catch(function () { });
        closeModal();
        if (link) location.hash = link;
        if (link.indexOf('#/chat') === 0) v161ChatStart();
        v161BellRefresh();
      };
    }
  }).catch(function (e) { toast(e.message || '알림을 불러오지 못했습니다'); });
}

/* ------------------------------ 채팅 ------------------------------ */

/* 팀·전체방 · 직원 1:1/그룹 · 보호자 상담을 한 화면에서. 모바일은 목록↔대화 전환. */
var CHAT = { rooms: [], room: '', messages: [], data: null, timer: null, lastTs: '', tab: 'staff', members: null, group: [], groupName: '', polling: false };

function v161ChatMobile() {
  try { return window.matchMedia('(max-width:819px)').matches; } catch (e) { return (window.innerWidth || 0) <= 819; }
}

function v161ChatStart() {
  v161ChatStop();
  if ((location.hash || '').indexOf('#/chat') !== 0 || !state.token) return;
  CHAT.timer = setInterval(function () {
    if ((location.hash || '').indexOf('#/chat') !== 0) { v161ChatStop(); return; }
    if (CHAT.room) v161ChatPoll();
    else v161ChatRoomsLoad(true);
  }, (CHAT.data && CHAT.data.폴링초 ? CHAT.data.폴링초 : 8) * 1000);
}
function v161ChatStop() { if (CHAT.timer) { clearInterval(CHAT.timer); CHAT.timer = null; } }

function viewChat() {
  var q = (location.hash.split('?')[1] || '');
  var m = q.match(/room=([^&]+)/);
  if (m) CHAT.room = decodeURIComponent(m[1]);
  var v = $('#view');
  v.innerHTML = pageHead('채팅', '구성원 우선 — 사내 전체 · 팀방 · 그룹 · 1:1 · 보호자 상담',
    '<button class="btn sm primary" id="chatNew">+ 새 대화</button>' +
    '<a class="btn sm ghost" href="#/manual#manual-chat">사용법</a>') +
    '<div class="chat-wrap' + (CHAT.room ? ' open' : '') + '" id="chatWrap">' +
      '<div class="chat-rooms" id="chatRooms"><div class="empty">불러오는 중…</div></div>' +
      '<div class="chat-thread" id="chatThread">' + v161ChatEmptyHtml() + '</div>' +
    '</div>';
  var nw = $('#chatNew');
  if (nw) nw.onclick = v161ChatNewModal;
  /* v1.7.18 — 지난 목록·구성원을 localStorage 에서 0ms 로 먼저 그리고, 최신은 백그라운드로 받는다. */
  if (!v1718ChatPaintCache()) {
    var rb = document.querySelector('#chatRooms');
    if (rb) rb.innerHTML = v1718ChatSkeleton();
  }
  v1718ChatBoot();
  if (CHAT.room) v161ChatPick(CHAT.room); else v161ChatEmptyThread();
  v161ChatStart();
  v161FabSync();
}

/* ===== v1.7.18 — 채팅 첫 화면 즉시 표시 · 낙관적 전송 ===== */
function v1718ChatSkeleton() {
  var h = '<div class="cr-sec">불러오는 중…</div>';
  for (var i = 0; i < 4; i++) {
    h += '<div class="chat-room sk"><div class="cr-av sk-av"></div><div class="cr-main">' +
      '<div class="cr-top"><b class="sk-line w60"></b></div><div class="cr-last sk-line w90"></div></div></div>';
  }
  return h;
}

function v1718ChatPaintCache() {
  var hit = cacheRead(cacheKey('chat_boot', {}));
  var d = hit && hit.v;
  if (!d) return false;
  if (d.rooms) CHAT.rooms = d.rooms;
  if (d.members) CHAT.members = d.members;
  CHAT.data = d;
  v161ChatRoomsRender();
  return true;
}

/** v1.7.18 — 첫 화면 1회 호출(방 목록 + 구성원). 캐시로 먼저 그린 뒤 최신만 조용히 교체한다. */
function v1718ChatBoot() {
  var key = cacheKey('chat_boot', {});
  var p = api('chat_boot', {});
  p.then(function (d) {
    if (!d) return;
    CHAT.data = d;
    CHAT.rooms = d.rooms || [];
    CHAT.members = d.members || CHAT.members || [];
    cacheWrite(key, d);
    v161ChatRoomsRender();
    v161ChatStart();
  });
  p.catch(function () {
    /* 실패해도 캐시로 그린 화면은 그대로 둔다 — 스피너로 되돌리지 않는다. */
    if (!CHAT.rooms || !CHAT.rooms.length) v1718ChatBootLegacy();
  });
  return p;
}

/** chat_boot 이 없는 구버전 백엔드 대비(방 목록 + 구성원 따로). */
function v1718ChatBootLegacy() {
  v161ChatMembersLoad();
  return v161ChatRoomsLoad(true);
}

function v1718MsgsCached(roomId) {
  var hit = cacheRead(cacheKey('chatmsgs', { room: roomId }));
  var v = hit && hit.v;
  return (v && v.msgs && v.msgs.length) ? v.msgs : null;
}
function v1718MsgsStore(roomId, msgs) {
  if (!roomId || !msgs) return;
  var keep = [];
  for (var i = 0; i < msgs.length; i++) if (!msgs[i]._sending && !msgs[i]._failed) keep.push(msgs[i]);
  if (keep.length > 80) keep = keep.slice(keep.length - 80);
  cacheWrite(cacheKey('chatmsgs', { room: roomId }), { msgs: keep });
}
function v1718Stamp() {
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
/** 메시지 목록만 다시 그린다 — 입력창·포커스·스크롤을 건드리지 않는다(한글 조합 보호). */
function v1718PaintMessages(list) {
  CHAT.messages = list;
  var box = document.querySelector('#chatMsgs');
  if (!box) { v161ChatRender({}); return; }
  var near = v161ChatNearBottom();
  var h = '';
  for (var i = 0; i < list.length; i++) h += v161MsgHtml(list[i]);
  if (!list.length) h = '<div class="empty">첫 메시지를 보내 보세요.</div>';
  box.innerHTML = h;
  v1718BindResend();
  if (near) v161ChatScrollEnd();
}
function v1718BindResend() {
  $$('#chatMsgs [data-resend]').forEach(function (b) {
    b.onclick = function () { v1718Resend(this.getAttribute('data-resend')); };
  });
}
function v1718Resend(mid) {
  var m = null, i;
  for (i = 0; i < CHAT.messages.length; i++) if (CHAT.messages[i].msg_id === mid) { m = CHAT.messages[i]; break; }
  if (!m) return;
  CHAT.messages.splice(i, 1);
  v1718PaintMessages(CHAT.messages);
  v1718SendText(m.본문);
}
/** 방 목록의 내 방 최근 메시지를 즉시 갱신한다(서버 재조회 없음). */
function v1718RoomTouchLocal(body) {
  var r = v161CurrentRoom();
  if (!r) return;
  r.최근메시지 = String(body || '').substring(0, 80);
  r.최근시각 = v1718Stamp();
  r.안읽음 = 0;
  v161ChatRoomsRender();
  var hit = cacheRead(cacheKey('chat_boot', {}));
  if (hit && hit.v) {
    try {
      hit.v.rooms = CHAT.rooms; hit.v.members = CHAT.members || hit.v.members;
      cacheWrite(cacheKey('chat_boot', {}), hit.v);
    } catch (e) { }
  }
}

function v161ChatEmptyHtml() {
  return '<div class="chat-empty" id="chatEmpty"><div class="ce-i">💬</div>' +
    '<b>대화방을 선택하세요</b>' +
    '<div class="muted small">위 목록에서 방을 고르거나, 직원 이름을 눌러 1:1을 시작하세요.</div>' +
    '<button class="btn sm primary" id="chatEmptyNew">새 대화 시작</button></div>';
}
function v161ChatEmptyThread() {
  var t = document.querySelector('#chatThread');
  if (t && !CHAT.room) t.innerHTML = v161ChatEmptyHtml();
  var b = document.querySelector('#chatEmptyNew');
  if (b) b.onclick = v161ChatNewModal;
}

function v161ChatMembersLoad() {
  if (CHAT.members) { v161ChatRoomsRender(); return; }
  api('chat_members', {}).then(function (d) {
    CHAT.members = (d && d.members) || [];
    v161ChatRoomsRender();
  }).catch(function () { CHAT.members = CHAT.members || []; });
}

function v161ChatRoomsLoad(quiet) {
  return api('chat_rooms', {}).then(function (d) {
    if (!d) return;
    CHAT.rooms = d.rooms || []; CHAT.data = d;
    v161ChatRoomsRender();
  }).catch(function () { });
}

function v161CurrentRoom() {
  for (var i = 0; i < CHAT.rooms.length; i++) if (CHAT.rooms[i].room_id === CHAT.room) return CHAT.rooms[i];
  return null;
}
function v161RoomIcon(r) {
  if (r.유형 === '사내전체') return '📢';
  if (r.유형 === '팀방') return r.room_id === 'R_LEAD' ? '🧑‍💼' : '👥';
  if (r.유형 === '그룹채팅') return '👨‍👩‍👧';
  if (r.유형 === '보호자상담방') return '🐾';
  return '💬';
}
/* 방 목록의 최근 메시지 시각 — 'YYYY-MM-DD HH:mm:ss', 시트 날짜값(엑셀 직렬), Date 모두 받는다. */
function v161RoomTime(v) {
  if (v === null || v === undefined || v === '') return '';
  var s = String(v);
  var m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) return (m[1].length < 2 ? '0' + m[1] : m[1]) + ':' + m[2];
  var n = parseFloat(s);
  if (!isNaN(n) && n > 0) {
    var f = n % 1, mins = Math.round(f * 1440);
    if (mins >= 1440) mins = 1439;
    var h = Math.floor(mins / 60), mm = mins % 60;
    if (h === 0 && mm === 0) return '';
    return (h < 10 ? '0' + h : h) + ':' + (mm < 10 ? '0' + mm : mm);
  }
  return '';
}

function v161RoomItem(r) {
  var av = (r.유형 === '직원DM' && r.상대id)
    ? staffAvatar({ staff_id: r.상대id, 이름: r.이름 }, 36, 10)
    : '<div class="cr-av">' + v161RoomIcon(r) + '</div>';
  var last = r.최근메시지 || (r.유형 === '직원DM' ? '1:1 대화를 시작해 보세요' : '대화를 시작해 보세요');
  /* 대화가 없는 방은 시각을 비운다(개설 시각 표기 오해 방지) */
  var t = r.최근메시지 ? v161RoomTime(r.최근시각) : '';
  return '<div class="chat-room' + (r.room_id === CHAT.room ? ' on' : '') + '" data-room="' + esc(r.room_id) + '">' + av +
    '<div class="cr-main"><div class="cr-top"><b>' + esc(r.이름 || '대화') + '</b>' +
    (t ? '<span class="cr-time">' + esc(t) + '</span>' : '') +
    (r.안읽음 ? '<span class="cr-badge">' + r.안읽음 + '</span>' : '') + '</div>' +
    '<div class="cr-last">' + esc(last) + '</div></div></div>';
}
function v161QuickDms() {
  var ms = CHAT.members || [], out = [], seen = {}, byId = {};
  if (!ms.length) return out;
  for (var i = 0; i < ms.length; i++) byId[ms[i].staff_id] = ms[i];
  for (var j = 0; j < CHAT.rooms.length; j++) {
    var r = CHAT.rooms[j];
    if (r.유형 !== '직원DM' || !r.상대id || seen[r.상대id] || !byId[r.상대id]) continue;
    seen[r.상대id] = 1; out.push(byId[r.상대id]);
  }
  for (var k = 0; k < ms.length && out.length < 8; k++) {
    if (seen[ms[k].staff_id] || ms[k].역할 === '크루') continue;
    seen[ms[k].staff_id] = 1; out.push(ms[k]);
  }
  for (var l = 0; l < ms.length && out.length < 8; l++) {
    if (seen[ms[l].staff_id]) continue;
    seen[ms[l].staff_id] = 1; out.push(ms[l]);
  }
  return out.slice(0, 8);
}
function v161DmBarHtml() {
  var ms = CHAT.members;
  var h = '<div class="cr-sec">직원에게 바로 1:1<button class="dm-all" id="dmAll">' +
    (ms ? ms.length + '명 전체' : '불러오는 중') + '</button></div>';
  if (!ms) return h + '<div class="cr-none">구성원 명단을 불러오는 중…</div>';
  var top = v161QuickDms();
  if (!top.length) return h + '<div class="cr-none">“전체”에서 직원을 골라 대화를 시작하세요.</div>';
  h += '<div class="dm-bar">';
  for (var i = 0; i < top.length; i++) {
    var s = top[i];
    h += '<button class="dm-chip" data-dm="' + esc(s.staff_id) + '" title="' + esc(s.이름 + ' · ' + (s.팀명 || '')) + '">' +
      staffAvatar(s, 42, 13) + '<span>' + esc(s.이름) + '</span></button>';
  }
  return h + '</div>';
}
function v161ChatRoomsRender() {
  var box = document.querySelector('#chatRooms');
  if (!box) return;
  var rooms = CHAT.rooms || [], staffRooms = [], guardRooms = [], i;
  /* v1.7.13b — 같은 room_id 행이 중복으로 내려와도 목록에는 한 번만 그린다. */
  var seenRoom = {}, uniq = [];
  for (i = 0; i < rooms.length; i++) {
    if (!rooms[i].room_id || seenRoom[rooms[i].room_id]) continue;
    seenRoom[rooms[i].room_id] = 1; uniq.push(rooms[i]);
  }
  rooms = uniq;
  for (i = 0; i < rooms.length; i++) {
    if (rooms[i].유형 === '보호자상담방') guardRooms.push(rooms[i]); else staffRooms.push(rooms[i]);
  }
  var tab = CHAT.tab || 'staff', gUnread = 0;
  for (i = 0; i < guardRooms.length; i++) gUnread += (guardRooms[i].안읽음 || 0);
  var html = '<div class="cr-tabs">' +
    '<button data-ct="staff" class="' + (tab === 'staff' ? 'on' : '') + '">👥 구성원</button>' +
    '<button data-ct="guardian" class="' + (tab === 'guardian' ? 'on' : '') + '">🐾 보호자' +
    (gUnread ? '<span class="cr-tbadge">' + gUnread + '</span>' : '') + '</button></div>';
  if (tab === 'staff') {
    var teams = [], dms = [];
    for (i = 0; i < staffRooms.length; i++) {
      if (staffRooms[i].유형 === '직원DM') dms.push(staffRooms[i]); else teams.push(staffRooms[i]);
    }
    html += v161DmBarHtml();
    html += '<div class="cr-sec">팀 · 전체 · 그룹방</div>' +
      (teams.length ? teams.map(v161RoomItem).join('') : '<div class="cr-none">참여 중인 팀방이 없습니다.</div>');
    html += '<div class="cr-sec">직원 1:1</div>' +
      (dms.length ? dms.map(v161RoomItem).join('') : '<div class="cr-none">아직 1:1 대화가 없습니다. 위에서 직원을 고르세요.</div>');
  } else {
    html += v161KakaoCardHtml();
    html += '<div class="cr-sec">보호자 상담방</div>' +
      (guardRooms.length ? guardRooms.map(v161RoomItem).join('') : '<div class="cr-none">상담방이 없습니다. “새 대화 → 보호자”로 열 수 있어요.</div>');
  }
  box.innerHTML = html;
  $$('#chatRooms [data-ct]').forEach(function (b) {
    b.onclick = function () { CHAT.tab = this.getAttribute('data-ct'); v161ChatRoomsRender(); };
  });
  $$('#chatRooms [data-room]').forEach(function (b) {
    b.onclick = function () { v161ChatPick(this.getAttribute('data-room')); };
  });
  $$('#chatRooms [data-dm]').forEach(function (b) {
    b.onclick = function () { v161ChatOpenDm(this.getAttribute('data-dm')); };
  });
  var all = box.querySelector('#dmAll');
  if (all) all.onclick = v161ChatNewModal;
  var kk = box.querySelector('#kkEdit');
  if (kk) kk.onclick = v161KakaoModal;
}

/** 보호자 탭 상단 — 카카오톡 공식 채널 연결 상태(미연결이면 개통 안내). */
function v161KakaoCardHtml() {
  var k = (CHAT.data && CHAT.data.카카오채널) || {};
  var st = k.연결 ? '<b class="kk-on">연결됨</b>' : '<b class="kk-off">미연결</b>';
  var link = k.연결
    ? '<a class="btn sm" target="_blank" rel="noopener" href="' + esc(k.URL || ('https://pf.kakao.com/' + esc(k.ID))) + '">채널 열기</a>'
    : '';
  return '<div class="kk-card"><div class="kk-t">💛 카카오톡 공식 채널 ' + st + '</div>' +
    '<div class="muted small">고객 안내는 기본적으로 앱(펫코도니아) 메시지로 나갑니다. ' +
    '앱을 쓰지 않거나 쓰기 어려운 보호자(어르신)에게만 카카오톡 공식 채널로 안내하세요.</div>' +
    '<div class="row" style="margin-top:6px">' + link +
    '<button class="btn sm ghost" id="kkEdit">' + (k.연결 ? '채널 변경' : '채널 ID/URL 입력') + '</button></div></div>';
}

function v161KakaoModal() {
  var k = (CHAT.data && CHAT.data.카카오채널) || {};
  var html = '<h3>카카오톡 공식 채널</h3>' +
    '<div class="muted small">대표님 명의 업무폰·카카오톡 공식 채널 개통 후 아래에 채널 URL 또는 ID를 넣으면 바로 연결됩니다.</div>' +
    '<label class="f"><span class="l">채널 URL</span><input id="kkUrl" type="text" placeholder="https://pf.kakao.com/_xxxxx" value="' + esc(k.URL || '') + '"></label>' +
    '<label class="f"><span class="l">채널 ID</span><input id="kkId" type="text" placeholder="_xxxxx" value="' + esc(k.ID || '') + '"></label>' +
    '<div class="foot"><button class="btn" id="kkX">닫기</button><button class="btn primary" id="kkGo">저장</button></div>';
  modal(html);
  var x = document.querySelector('#kkX'); if (x) x.onclick = closeModal;
  var go = document.querySelector('#kkGo');
  if (go) go.onclick = function () {
    var url = document.querySelector('#kkUrl').value.trim();
    var cid = document.querySelector('#kkId').value.trim();
    guard(api('settings_save', { items: [
      { '키': '카카오채널_URL', '값': url }, { '키': '카카오채널_ID', '값': cid }] }))
      .then(function () {
        closeModal();
        toast(url || cid ? '카카오톡 공식 채널을 연결했습니다' : '연결을 해제했습니다');
        if (CHAT.data) CHAT.data.카카오채널 = { URL: url, ID: cid, 연결: !!(url || cid) };
        v161ChatRoomsRender();
      });
  };
}

function v161ChatPick(roomId) {
  if (!roomId) return;
  CHAT.room = roomId; CHAT.lastTs = '';
  var w = document.querySelector('#chatWrap');
  if (w) w.classList.add('open');
  var box = document.querySelector('#chatRooms');
  if (box) {
    var on = box.querySelectorAll('.chat-room');
    for (var i = 0; i < on.length; i++) on[i].classList.toggle('on', on[i].getAttribute('data-room') === roomId);
  }
  v161ChatOpenRoom(roomId);
  try { window.scrollTo(0, 0); } catch (e) { }
}
function v161ChatBack() {
  CHAT.room = ''; CHAT.lastTs = '';
  var w = document.querySelector('#chatWrap'); if (w) w.classList.remove('open');
  v161ChatEmptyThread();
  v161ChatRoomsRender();
  if ((location.hash || '').indexOf('room=') > 0) { try { history.replaceState(null, '', '#/chat'); } catch (e) { } }
  v161ChatRoomsLoad(true);
}
function v161ChatEnter(roomId) {
  if (!roomId) return;
  CHAT.room = roomId; CHAT.lastTs = '';
  if ((location.hash || '').indexOf('#/chat') !== 0) {
    location.hash = '#/chat?room=' + encodeURIComponent(roomId);
    return;
  }
  var w = document.querySelector('#chatWrap'); if (w) w.classList.add('open');
  v161ChatRoomsLoad(true).then(function () { v161ChatOpenRoom(roomId); });
}
function v161ChatOpenDm(staffId) {
  if (!staffId) return;
  guard(api('chat_open', { kind: 'DM', staff_id: staffId })).then(function (r) {
    if (!r || !r.room_id) return;
    closeModal();
    CHAT.tab = 'staff';
    v161ChatEnter(r.room_id);
  });
}

function v161ChatOpenRoom(roomId) {
  CHAT.room = roomId; CHAT.lastTs = '';
  /* v1.7.18 — 이미 연 방/저장된 대화는 0ms 로 먼저 그린다(스피너 없음). */
  var cached = v1718MsgsCached(roomId);
  if (cached) {
    CHAT.messages = cached.slice();
    CHAT.lastTs = cached[cached.length - 1].시각 || '';
    v161ChatRender({ room_id: roomId, 이름: (v161CurrentRoom() || {}).이름, 유형: (v161CurrentRoom() || {}).유형 });
    var r0 = v161CurrentRoom();
    if (r0 && r0.안읽음) { r0.안읽음 = 0; v161ChatRoomsRender(); }
  }
  api('chat_messages', { room_id: roomId, mark: 1 }).then(function (d) {
    if (!d) return;
    var list = d.messages || [];
    var same = cached && cached.length === list.length;
    if (same) {
      for (var i = 0; i < list.length; i++) { if (cached[i].msg_id !== list[i].msg_id) { same = false; break; } }
    }
    CHAT.messages = list;
    CHAT.lastTs = list.length ? list[list.length - 1].시각 : '';
    v1718MsgsStore(roomId, list);
    if (same && document.querySelector('#chatMsgs')) {
      /* 캐시와 동일 — 그린 화면을 그대로 두고 배지만 맞춘다. */
      v161ChatRoomsRender();
    } else {
      v161ChatRender(d);
      v161ChatRoomsRender();
    }
    v161BellRefresh();
  }).catch(function (e) {
    if (!cached) toast(e.message || '대화를 불러오지 못했습니다');
  });
}

function v161ChatPoll() {
  if (!CHAT.room || CHAT.polling) return;
  CHAT.polling = true;
  api('chat_messages', { room_id: CHAT.room, after: CHAT.lastTs, mark: 1 }).then(function (d) {
    if (!d || !d.messages || !d.messages.length) return;
    /* v1.7.13b — 전송 직후 폴링과 주기 폴링이 겹쳐도 같은 메시지를 두 번 그리지 않는다. */
    var have = {}, fresh = [];
    for (var h = 0; h < CHAT.messages.length; h++) have[CHAT.messages[h].msg_id] = 1;
    for (var i = 0; i < d.messages.length; i++) {
      if (d.messages[i].msg_id && have[d.messages[i].msg_id]) continue;
      have[d.messages[i].msg_id] = 1;
      CHAT.messages.push(d.messages[i]);
      fresh.push(d.messages[i]);
    }
    if (!fresh.length) { CHAT.lastTs = d.messages[d.messages.length - 1].시각; return; }
    CHAT.lastTs = d.messages[d.messages.length - 1].시각;
    var box = document.querySelector('#chatMsgs');
    if (!box) { v161ChatRender(d); return; }
    var ph = box.querySelector('.empty');
    if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
    var near = v161ChatNearBottom();
    for (var j = 0; j < fresh.length; j++) box.insertAdjacentHTML('beforeend', v161MsgHtml(fresh[j]));
    if (near) v161ChatScrollEnd();
    v1718MsgsStore(CHAT.room, CHAT.messages);
  }).catch(function () { }).then(function () { CHAT.polling = false; });
}

function v161ChatNearBottom() {
  try {
    var b = document.querySelector('#chatMsgs');
    if (b) return (b.scrollHeight - b.scrollTop - b.clientHeight) < 140;
  } catch (e) { }
  try { return (window.innerHeight + window.scrollY) >= document.body.scrollHeight - 160; } catch (e2) { return true; }
}
function v161ChatScrollEnd() {
  try { var b = document.querySelector('#chatMsgs'); if (b) b.scrollTop = b.scrollHeight; } catch (e) { }
  try { if (!v161ChatMobile()) window.scrollTo(0, document.body.scrollHeight); } catch (e2) { }
}

function v161MsgHtml(m) {
  var mine = m.내가보냄 ? ' mine' : '';
  var who = m.보낸이유형 === 'guardian' ? '👤 ' : (m.보낸이유형 === 'system' ? '🔔 ' : '');
  var mid = esc(m.msg_id || '');
  var html = '<div class="chat-msg' + mine + (m._sending ? ' sending' : '') + (m._failed ? ' failed' : '') +
    '" data-mid="' + mid + '">' +
    '<div class="cm-who">' + esc(who + (m.보낸이 || '')) + '<span class="muted"> ' + esc(String(m.시각 || '').substring(5, 16)) + '</span></div>';
  if (m.카드) html += v161CardHtml(m.카드);
  if (m.본문) html += '<div class="cm-bubble">' + esc(m.본문) + (m._sending ? '<span class="cm-send">전송 중…</span>' : '') + '</div>';
  if (m._failed) html += '<div class="cm-send bad">전송하지 못했습니다 · <button class="btn sm" data-resend="' + mid + '">다시 보내기</button></div>';
  html += '</div>';
  return html;
}

function v161CardHtml(c) {
  if (!c) return '';
  var img = c.image ? '<img src="' + esc(c.image) + '" alt="" class="cmc-img">' : '';
  var price = c.price ? '<b>' + money(c.price) + '원</b>' : '';
  var btn = c.url ? '<a class="btn sm primary" href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.button || '열기') + '</a>' : '';
  return '<div class="chat-card">' + img +
    '<div class="cmc-body"><div class="muted">' + esc(c.kind || '카드') + '</div><b>' + esc(c.title || '') + '</b>' +
    (c.body ? '<div class="muted">' + esc(c.body) + '</div>' : '') +
    '<div class="row" style="margin-top:6px">' + price + '<span class="spacer"></span>' + btn + '</div></div></div>';
}

function v161ChatRender(d) {
  var box = document.querySelector('#chatThread');
  if (!box) return;
  var room = v161CurrentRoom();
  var nm = (room && room.이름) || (d && d.이름) || '대화';
  var kind = (room && room.유형) || (d && d.유형) || '';
  var canInvite = kind === '직원DM' || kind === '그룹채팅';
  var n = (room && room.참여자) ? String(room.참여자).split(',').filter(function (x) { return !!x; }).length : 0;
  var KIND_LABEL = { '사내전체': '전체 공지방', '팀방': '팀방', '직원DM': '1:1', '보호자상담방': '보호자 상담' };
  var label = kind === '그룹채팅' ? ('그룹 ' + n + '명') : (KIND_LABEL[kind] || kind);
  var av = (kind === '직원DM' && room && room.상대id) ? staffAvatar({ staff_id: room.상대id, 이름: nm }, 30, 9) : '';
  var html = '<div class="ct-head">' +
    '<button class="btn sm ghost ct-back" id="chatBack">← 목록</button>' + av +
    '<div class="ct-tt"><b>' + esc(nm) + '</b><span class="muted small">' + esc(label) + '</span></div>' +
    '<span class="spacer"></span>' +
    (canInvite ? '<button class="btn sm" id="chatInvite">+ 초대</button>' : '') +
    '<button class="btn sm" id="chatCard">🛍</button></div>' +
    '<div class="chat-msgs" id="chatMsgs">';
  for (var m = 0; m < CHAT.messages.length; m++) html += v161MsgHtml(CHAT.messages[m]);
  if (!CHAT.messages.length) html += '<div class="empty">첫 메시지를 보내 보세요.</div>';
  html += '</div><div class="chat-in"><textarea id="chatBody" rows="2" placeholder="메시지를 입력하세요 (Enter 전송)"></textarea>' +
    '<button class="btn primary" id="chatSend">전송</button></div>';
  box.innerHTML = html;
  var send = document.querySelector('#chatSend');
  if (send) send.onclick = v161ChatSend;
  var ta = document.querySelector('#chatBody');
  if (ta) ta.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); v161ChatSend(); } };
  var card = document.querySelector('#chatCard');
  if (card) card.onclick = v161ChatCardModal;
  var back = document.querySelector('#chatBack');
  if (back) back.onclick = v161ChatBack;
  var inv = document.querySelector('#chatInvite');
  if (inv) inv.onclick = function () { v161ChatPickModal('invite', CHAT.room); };
  var w = document.querySelector('#chatWrap');
  if (w) w.classList.add('open');
  v161ChatScrollEnd();
}

function v161GroupName(ids) {
  var byId = {}, names = [], i;
  for (i = 0; i < (CHAT.members || []).length; i++) byId[CHAT.members[i].staff_id] = CHAT.members[i];
  for (i = 0; i < (ids || []).length; i++) names.push((byId[ids[i]] && byId[ids[i]].이름) || ids[i]);
  if (!names.length) return '그룹 대화';
  if (names.length <= 3) return names.join(', ');
  return names.slice(0, 2).join(', ') + ' 외 ' + (names.length - 2) + '명';
}

function v161ChatNewModal() { v161ChatPickModal('new', ''); }

function v161ChatPickModal(mode, roomId) {
  if (!CHAT.members) {
    api('chat_members', {}).then(function (d) {
      CHAT.members = (d && d.members) || []; v161ChatPickModal(mode, roomId);
    }).catch(function () { CHAT.members = CHAT.members || []; v161ChatPickModal(mode, roomId); });
    return;
  }
  var invite = mode === 'invite';
  var room = invite ? v161CurrentRoom() : null;
  var have = {};
  if (invite && room) {
    String(room.참여자 || '').split(',').forEach(function (x) { if (x) have[x] = 1; });
    if (room.상대id) have[room.상대id] = 1;
  }
  CHAT.group = []; CHAT.groupName = '';
  var html = '<h3>' + (invite ? '대화방에 초대' : '새 대화') + '</h3>' +
    (invite ? '<div class="muted small">' + esc(room ? room.이름 : '') + ' 방에 함께할 구성원을 고르세요.</div>'
            : '<div class="ng-tabs"><button class="on" data-ng="staff">👥 사내 구성원</button>' +
              '<button data-ng="guardian">🐾 보호자 상담</button></div>') +
    '<div id="ngStaff">' +
      '<input class="inp ng-q" id="ngQ" placeholder="이름 · 팀으로 찾기" autocomplete="off">' +
      (invite ? '' : '<div class="muted small ng-hint">한 명을 고르면 1:1, 여러 명을 고르면 그룹 대화가 열립니다.</div>') +
      '<div class="ng-grid" id="ngGrid"></div>' +
      '<div class="ng-sel" id="ngSel"></div>' +
      '<div class="foot"><button class="btn" id="ngX">닫기</button>' +
      '<button class="btn primary" id="ngGo">' + (invite ? '초대하기' : '대화 열기') + '</button></div>' +
    '</div>' +
    (invite ? '' : '<div id="ngGuard" hidden><div class="muted small">보호자 아이를 고르면 상담방이 열립니다.</div>' +
      '<label class="f"><span class="l">보호자 아이</span><select id="ngDog"><option value="">불러오는 중…</option></select></label>' +
      '<div class="foot"><button class="btn" id="ngGX">닫기</button>' +
      '<button class="btn primary" id="ngGGo">상담방 열기</button></div></div>');
  modal(html);
  var x = document.querySelector('#ngX');
  if (x) x.onclick = closeModal;

  function paintGrid() {
    var qEl = document.querySelector('#ngQ');
    var q = qEl ? qEl.value.trim() : '';
    var g = document.querySelector('#ngGrid');
    if (!g) return;
    var list = CHAT.members || [], h = '';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (have[s.staff_id]) continue;
      if (q && (s.이름 + ' ' + (s.팀명 || '') + ' ' + (s.역할 || '')).indexOf(q) < 0) continue;
      var on = CHAT.group.indexOf(s.staff_id) >= 0;
      h += '<button class="ng-card' + (on ? ' on' : '') + '" data-ng-id="' + esc(s.staff_id) + '">' +
        staffAvatar(s, 42, 12) + '<b>' + esc(s.이름) + '</b>' +
        '<span class="muted small">' + esc(s.팀명 || '') + ' · ' + esc(s.역할 || '') + '</span>' +
        (on ? '<em class="ng-chk">✓</em>' : '') + '</button>';
    }
    if (!h) h = '<div class="empty">해당하는 구성원이 없습니다.</div>';
    g.innerHTML = h;
    $$('#ngGrid [data-ng-id]').forEach(function (b) {
      b.onclick = function () {
        var id = this.getAttribute('data-ng-id');
        var k = CHAT.group.indexOf(id);
        if (k >= 0) CHAT.group.splice(k, 1); else CHAT.group.push(id);
        paintGrid(); paintSel();
      };
    });
  }
  function paintSel() {
    var box = document.querySelector('#ngSel');
    if (!box) return;
    if (!CHAT.group.length) { box.innerHTML = ''; return; }
    var byId = {}, i;
    for (i = 0; i < (CHAT.members || []).length; i++) byId[CHAT.members[i].staff_id] = CHAT.members[i];
    var h = '<div class="ng-chips">';
    for (i = 0; i < CHAT.group.length; i++) {
      var id = CHAT.group[i];
      h += '<span class="ng-chip" data-rm="' + esc(id) + '">' + esc((byId[id] && byId[id].이름) || id) + ' ✕</span>';
    }
    h += '</div>';
    if (!invite && CHAT.group.length > 1) {
      h += '<input class="inp" id="ngName" placeholder="방 이름 (비우면 ' + esc(v161GroupName(CHAT.group)) + ')" value="' + esc(CHAT.groupName) + '">';
    }
    box.innerHTML = h;
    $$('#ngSel [data-rm]').forEach(function (n) {
      n.onclick = function () {
        var rid = this.getAttribute('data-rm');
        CHAT.group = CHAT.group.filter(function (v) { return v !== rid; });
        paintGrid(); paintSel();
      };
    });
    var nm = document.querySelector('#ngName');
    if (nm) nm.oninput = function () { CHAT.groupName = this.value; };
  }
  paintGrid(); paintSel();
  var qEl = document.querySelector('#ngQ');
  if (qEl) qEl.oninput = paintGrid;

  var go = document.querySelector('#ngGo');
  if (go) go.onclick = function () {
    var ids = CHAT.group.slice();
    if (!ids.length) { toast('구성원을 선택하세요'); return; }
    var p;
    if (invite) p = api('chat_invite', { room_id: roomId, staff_ids: ids.join(',') });
    else if (ids.length === 1) p = api('chat_open', { kind: 'DM', staff_id: ids[0] });
    else p = api('chat_group', { staff_ids: ids.join(','), 이름: CHAT.groupName || '' });
    guard(p).then(function (r) {
      if (!r || !r.room_id) return;
      closeModal();
      if (invite) {
        toast((r.초대 ? r.초대.length : ids.length) + '명을 초대했습니다');
        CHAT.room = r.room_id; CHAT.lastTs = '';
        v161ChatRoomsLoad(true).then(function () { v161ChatOpenRoom(r.room_id); });
      } else {
        CHAT.tab = 'staff';
        v161ChatEnter(r.room_id);
        if (r.유형 === '그룹채팅') toast('그룹 대화방을 열었습니다');
      }
    });
  };

  /* 보호자 탭 */
  var tabs = document.querySelectorAll('[data-ng]');
  for (var ti = 0; ti < tabs.length; ti++) {
    tabs[ti].onclick = function () {
      var k = this.getAttribute('data-ng'), arr = document.querySelectorAll('[data-ng]'), z;
      for (z = 0; z < arr.length; z++) arr[z].classList.toggle('on', arr[z] === this);
      var st = document.querySelector('#ngStaff'), gd = document.querySelector('#ngGuard');
      if (st) st.hidden = k !== 'staff';
      if (gd) gd.hidden = k !== 'guardian';
      if (k === 'guardian') loadDogs();
    };
  }
  function loadDogs() {
    var sel = document.querySelector('#ngDog');
    if (!sel || sel.getAttribute('data-loaded')) return;
    api('dogs', {}).then(function (d) {
      var dogs = (d && (d.dogs || d.items)) || [];
      sel.innerHTML = dogs.map(function (x) {
        return '<option value="' + esc(x.dog_id || x.id) + '">' + esc(x.이름 || x.dog_id) + '</option>';
      }).join('') || '<option value="">아이가 없습니다</option>';
      sel.setAttribute('data-loaded', '1');
    }).catch(function () { });
  }
  var gx = document.querySelector('#ngGX');
  if (gx) gx.onclick = closeModal;
  var ggo = document.querySelector('#ngGGo');
  if (ggo) ggo.onclick = function () {
    var sel = document.querySelector('#ngDog');
    if (!sel || !sel.value) { toast('보호자 아이를 선택하세요'); return; }
    guard(api('chat_open', { kind: 'GUARDIAN', dog_id: sel.value })).then(function (r) {
      if (!r || !r.room_id) return;
      closeModal();
      CHAT.tab = 'guardian';
      v161ChatEnter(r.room_id);
    });
  };
}

function v161ChatSend() {
  var ta = document.querySelector('#chatBody');
  if (!ta) return;
  var body = ta.value.trim();
  if (!body) return;
  ta.value = '';
  v1718SendText(body);
}

/** v1.7.18 — 전송 버튼을 누르는 순간 내 말풍선을 먼저 띄운다(낙관적 UI).
 *  서버 저장이 끝나면 chat_send 응답의 메시지 객체로 바로 교체하고, room 목록도 다시 부르지 않는다. */
function v1718SendText(body) {
  body = String(body || '').trim();
  if (!body || !CHAT.room) return;
  if (CHAT.sending) { toast('전송 중입니다…'); return; }
  CHAT.sending = true;
  var me = state.user || {};
  var tmp = {
    msg_id: 'tmp' + Date.now() + Math.floor(Math.random() * 1000),
    room_id: CHAT.room, 보낸이유형: 'staff',
    보낸이: me.이름 || me.호칭 || '', 보낸이id: me.staff_id || '',
    본문: body, 시각: v1718Stamp(), 내가보냄: true, _sending: true
  };
  CHAT.messages.push(tmp);
  v1718PaintMessages(CHAT.messages);
  v161ChatScrollEnd();
  v1718RoomTouchLocal(body);
  api('chat_send', { room_id: CHAT.room, 본문: body }).then(function (r) {
    var saved = (r && r.message) || {};
    var fixed = Object.assign({}, tmp, saved, { 내가보냄: true, _sending: false, _failed: false });
    if (!fixed.시각) fixed.시각 = v1718Stamp();
    for (var i = 0; i < CHAT.messages.length; i++) {
      if (CHAT.messages[i].msg_id !== tmp.msg_id) continue;
      CHAT.messages[i] = fixed;
      break;
    }
    CHAT.lastTs = fixed.시각 || CHAT.lastTs;
    v1718MsgsStore(CHAT.room, CHAT.messages);
    /* 말풍선 하나만 바꾸면 DOM 구현에 따라 어긋날 수 있어 목록만 다시 그린다(입력창·포커스는 유지). */
    v1718PaintMessages(CHAT.messages);
    var ta2 = document.querySelector('#chatBody');
    if (ta2 && v161ChatMobile()) { try { ta2.focus(); } catch (e) { } }
  }).catch(function (e) {
    for (var j = 0; j < CHAT.messages.length; j++) {
      if (CHAT.messages[j].msg_id !== tmp.msg_id) continue;
      CHAT.messages[j] = Object.assign({}, CHAT.messages[j], { _sending: false, _failed: true });
      break;
    }
    v1718PaintMessages(CHAT.messages);
    toast('전송 실패 — 다시 보내기를 눌러 주세요' + (e && e.message ? ' (' + e.message + ')' : ''));
  }).then(function () { CHAT.sending = false; });
}

function v161ChatNewModal() { v161ChatPickModal('new', ''); }

function v161ChatCardModal() {
  api('pb_list', {}).then(function (d) {
    var items = (d && d.items) || [];
    var html = '<h3>카드 보내기</h3><div class="muted">추천 상품·동의서·리포트·결제 링크를 카드로 보냅니다.</div>' +
      '<label class="f"><span class="l">상품</span><select id="ccSku"><option value="">(상품 선택)</option>' +
      items.map(function (x) { return '<option value="' + esc(x.sku) + '">' + esc(x.품목명) + ' · ' + money(x.판매가) + '원</option>'; }).join('') +
      '</select></label>' +
      '<label class="f"><span class="l">제목</span><input id="ccTitle" type="text" placeholder="예: 겨울 보습 추천"></label>' +
      '<label class="f"><span class="l">링크(선택)</span><input id="ccUrl" type="text" placeholder="https://... 또는 #/cart"></label>' +
      '<div class="foot"><button class="btn" id="ccX">닫기</button><button class="btn primary" id="ccGo">보내기</button></div>';
    modal(html);
    var x = document.querySelector('#ccX'); if (x) x.onclick = closeModal;
    var go = document.querySelector('#ccGo');
    if (go) go.onclick = function () {
      var sku = document.querySelector('#ccSku').value;
      var pick = null;
      for (var i = 0; i < items.length; i++) if (items[i].sku === sku) pick = items[i];
      var card = {
        kind: pick ? pick.구분 : '안내',
        title: document.querySelector('#ccTitle').value || (pick ? pick.품목명 : '안내'),
        body: pick ? (pick.추천문구 || pick.협업브랜드 || '') : '',
        price: pick ? pick.판매가 : 0,
        image: pick ? pick.이미지URL : '',
        url: document.querySelector('#ccUrl').value || (pick && pick.외부링크) || '',
        button: pick && pick.외부링크 ? '콜라보 보기' : '열기'
      };
      guard(api('chat_send', { room_id: CHAT.room, 본문: '', 카드: card })).then(function () {
        closeModal(); v161ChatPoll();
      });
    };
  });
}

/* ------------------------------ 기능 설명서(#/manual) ------------------------------ */

var V161_MANUAL = [
  { id: 'manual-exec', title: '경영총괄 · 펫코포탈', icon: '📊', link: '#/exec',
    desc: '오늘 매출·등원·픽드랍·미결제·특이사항·영상 검수·연차를 한 화면에서 보는 경영 요약입니다.',
    why: '현장은 화면을 여러 번 오갈 시간이 없습니다. 의사결정에 필요한 숫자만 먼저 보여 주고, 누르면 해당 화면으로 바로 들어가게 설계했습니다.',
    use: ['상단 KPI에서 오늘 등원·매출·미결제·픽드랍 진행을 확인합니다.', '특이사항·검수 대기 카드에서 바로 처리 화면으로 이동합니다.', '일일업무계획 문장은 07:30 자동 생성분과 같은 기준입니다.'] },
  { id: 'manual-board', title: '타임라인 · 집중훈련/교대휴게', icon: '◧', link: '#/board',
    desc: '아이별 하루 흐름과 선생님 근무를 시간축으로 보여 주고, 집중훈련과 교대 휴게·영상검토/발송 슬롯을 구분해 배정합니다.',
    why: '촬영은 집중훈련 때 몰아서 하고, 편집·승인 요청은 휴게·검토 시간에 하도록 분리하면 촬영 품질과 발송 속도가 함께 올라갑니다.',
    use: ['타임라인에서 아이를 누르면 그 날 블록이 보입니다.', '집중훈련 블록은 촬영만 누적되고, 검토발송 블록에서 편집·코멘트·승인 요청을 합니다.', '겹치는 시간은 저장 시 경고합니다.'] },
  { id: 'manual-capture', title: '📸 영상촬영 — 인앱 촬영 / 드래프트 · 편집함', icon: '📹', link: '#/capture',
    desc: '촬영(#/capture)과 편집(#/capture/drafts)을 페이지로 나눴습니다. 촬영 화면은 스마트폰 카메라처럼 화면을 가득 채우는 뷰파인더에 개체·슬롯·비율·전면/후면 전환, 72px 셔터와 녹화 경과(00:05 / 00:15)만 두었습니다. 찍은 것은 기기(IndexedDB)에 임시 보관되고, 드래프트·편집함에서 구간·음소거·크롭·밝기를 만져 승인 요청합니다.',
    why: '촬영하는 동안에는 목록이 보이지 않아 버튼이 커지고 손이 덜 미끄러집니다. 승인 전 초안은 서버에 올리지 않아 개인정보 노출 위험도 줄어듭니다.',
    use: ['#/capture에서 아이·슬롯을 고르고 아래 원형 셔터를 누릅니다(영상은 최대 15초, 다시 누르면 정지).',
          '찍은 영상은 이 기기에만 저장되고, [드래프트 · 편집함]에서 다시 봅니다.',
          '[편집]에서 구간·음소거·크롭·밝기를 조정하고 한마디를 적은 뒤 [승인 요청]을 누릅니다.'] },
  { id: 'manual-media', title: '영상피드 · 포토제닉', icon: '▤', link: '#/media/board',
    desc: '영상 1·2, 훈련, 식사 등 영상피드 촬영 상황과 승인 상태를 한눈에 봅니다. ⭐ 포토제닉은 SNS 동의가 확인된 아이만 지정할 수 있습니다.',
    why: '슬롯을 비워 두면 보호자 알림장이 빕니다. 촬영·승인·발송 상태를 같은 판에서 보여 주어 누가 무엇을 해야 하는지 즉시 보이게 했습니다.',
    use: ['슬롯 셀을 눌러 촬영·승인·발송 상태를 확인합니다.', '팀장은 영상 승인함에서 반려 사유를 남길 수 있습니다.', '포토제닉 지정은 동의 미확인 아이에게는 막힙니다.'] },
  { id: 'manual-pickdrop', title: '픽드랍 라이브맵 · 자체 내비', icon: '🚐', link: '#/pickdrop',
    desc: '회차·호차별로 보호자 집을 배차하고, 실제 도로 경로를 따라가는 앱 내 내비게이션과 카카오내비·티맵 길안내를 함께 씁니다. 각 스톱에 보호자 연락처·주소·공동현관/집 비번·특이사항·고정 요일·차량이 함께 보입니다. 센터 1.5km 이내는 1호차, 초과는 우주펫 위탁으로 자동 분류합니다.',
    why: '기사가 다른 앱을 오가면 도착이 늦어집니다. 앱 안에서 다음 목적지·남은 거리·회전 안내를 주고, 익숙한 내비는 한 번에 넘길 수 있게 했습니다.',
    use: ['#/pickdrop(배차·라이브맵)에서 지도와 회차·스톱을 봅니다.',
          '#/pickdrop/timetable(운행 타임테이블)에서 회차 시간축(8시픽업~2차하원)을 봅니다.',
          '#/pickdrop/driver(현장 운행 모드)는 큰 버튼으로 완료 사진·다음 목적지·전화까지 한 화면입니다.',
          '#/pickdrop/spacepet(우주펫 위탁 관리)에서 1.5km 초과 위탁 건과 운임을 확인합니다.'] },
  { id: 'manual-att', title: 'GPS 50m 자동 출퇴근 위젯', icon: '📍', link: '#/attendance',
    desc: '센터(서울 강남구 언주로 627) 반경 50m 안에서 출근·퇴근을 자동·원터치로 기록합니다(출근 기준 ±30분·퇴근 기준 이후 자동). 로그인 상태면 어느 화면에서든 위젯 바가 떠 있습니다.',
    why: '태블릿을 들고 다니지 않아도 되게, 그리고 대리 출퇴근을 막기 위해 위치를 함께 남깁니다. 반경 밖은 사유를 남기고 팀장에게 알립니다.',
    use: ['상단 위젯 바에서 [출근 체크]를 누릅니다.', '반경 밖이면 사유(외근·픽업 등)를 입력합니다.', '#/attendance에서 오늘 기록과 거리(m)·정상/지각/반경외를 확인합니다.'] },
  { id: 'manual-salon', title: '펫살롱', icon: '✂️', link: '#/salon',
    desc: '미용 예약·요금·동의서·Before/After 기록을 관리합니다.',
    why: '전화 예약을 종이에 적으면 중복·누락이 생깁니다. 예약과 동의서를 같은 흐름에 묶어 고객에게 링크로 보낼 수 있게 했습니다.',
    use: ['날짜별 예약을 확인하고 빈 시간에 예약을 넣습니다.', '동의서 링크를 보내고 서명 여부를 확인합니다.', 'Before/After 사진과 컨디션을 기록하면 보호자 알림장에 표시됩니다.'] },
  { id: 'manual-body', title: '멍바디 건강체크', icon: '🐾', link: '#/bodycheck',
    desc: '체중·체온·심박·호흡·CRT를 기록하고 판정과 메모를 남깁니다.',
    why: '작은 변화가 큰 신호입니다. 매일 같은 항목을 같은 순서로 남겨 비교할 수 있게 하고, 특이사항은 보호자 알림과 PB 추천에 함께 씁니다.',
    use: ['오늘 대상 아이 목록에서 체크합니다.', '판정·메모를 남기면 추천 상품 매칭에 반영됩니다.', '이상 시 이슈 체크로 팀장에게 알립니다.'] },
  { id: 'manual-cart', title: '장바구니 · 재고 · PB/콜라보 추천', icon: '🛍', link: '#/cart',
    desc: '서비스·용품을 담아 통합 결제하고, 견종·나이·멍바디 이슈·오늘 날씨에 맞는 PB·온라인 콜라보 상품을 추천합니다.',
    why: '보호자는 “우리 아이에게 맞는 것”을 원합니다. 상품 등록 시 추천 조건을 걸어 두면 앱이 오늘 날씨까지 반영해 자동으로 골라 줍니다.',
    use: ['#/master 상품 마스터에서 구분·협업 브랜드·추천 조건을 입력합니다.', '펫코도니아·펫코웍스에서 추천 카드를 눌러 장바구니에 담습니다.', '콜라보 상품은 외부 결제 링크로 바로 이동합니다.'] },
  { id: 'manual-voucher', title: '바우처(회차권) · 인앱 쿠폰', icon: '🎟', link: '#/voucher',
    desc: '개체별 서비스 횟수(총·사용·잔여·만료)를 관리하고, 쿠폰을 발행해 펫코도니아 쿠폰함과 통합결제에 바로 연결합니다.',
    why: '회차권은 종이·메모로 관리하면 분실과 분쟁이 생깁니다. 잔여가 2회 이하면 미리 알리고, 결제 때 쿠폰을 한 번에 적용해 혜택이 새지 않게 했습니다.',
    use: ['#/voucher에서 아이·서비스를 골라 바우처를 발행하거나 [바우처 차감]을 누릅니다.', '잔여 2회 이하 배지가 뜨면 [재결제 담기]로 장바구니에 회차권을 담습니다.', '#/coupon에서 쿠폰을 발행하면 대상 보호자의 펫코도니아 쿠폰함에 즉시 뜹니다. 통합결제 화면에서 쿠폰을 골라 적용합니다.'] },
  { id: 'manual-kakao', title: '카톡 대화내역 가져오기', icon: '💬', link: '#/owners',
    desc: '카카오톡 [대화 내보내기] .txt를 올리면 대화상대를 보호자와 자동 매칭하고, 날짜·발신자·메시지·사진/파일/링크 이력을 소통 기록으로 저장합니다.',
    why: '상담이 카톡에만 남으면 담당자가 바뀔 때 맥락이 끊깁니다. 보호자·개체에 붙여 크루 누구나 이어서 응대하게 했습니다.',
    use: ['#/owners/{id} 또는 #/dogs/{id}에서 [💬 카톡 대화내역(.txt) 가져오기]를 누릅니다.', '.txt 파일을 올리거나 내용을 붙여넣고 [미리보기]로 건수·대화상대·발송 정보를 확인합니다.', '자동 매칭이 안 되면 보호자를 직접 고른 뒤 [저장]합니다. 같은 메시지는 중복 저장되지 않습니다.'] },
  { id: 'manual-chat', title: '알림 · 사내/보호자 채팅', icon: '💬', link: '#/chat',
    desc: '상단 🔔 알림센터에서 픽드랍 특이사항·영상 검수/반려·연차·반경외 출퇴근·새 채팅을 모아 보고, #/chat에서 사내방과 보호자 상담방을 함께 응대합니다.',
    why: '알림이 메일·메신저로 흩어지면 놓칩니다. 앱 안에 모으고, 보호자에게는 추천 상품·동의서·리포트·결제 링크를 카드로 보낼 수 있게 했습니다.',
    use: ['🔔을 누르면 유형별로 필터해 확인하고 바로 이동합니다.', '채팅방에서 [카드 보내기]로 상품·링크 카드를 전송합니다.', '보호자는 펫코도니아에서 실시간으로 답장합니다.'] },
  { id: 'manual-hr', title: '인사 · 연차 · 평가 · 퇴직금', icon: '👥', link: '#/org',
    desc: '조직도, 연차 신청·대체자 수락, 인사평가, 퇴직원과 퇴직금 정산을 관리합니다.',
    why: '규정과 실제 근무표가 어긋나면 분쟁이 생깁니다. 최신 규정집을 기준으로 계산하고, 모든 변경을 수정로그에 남깁니다.',
    use: ['연차는 신청 → 대체자 수락 → 팀장 확인 순서로 진행됩니다.', '평가는 회차를 열고 자기/상호/회사 평가를 입력합니다.', '퇴직원 제출 시 중간정산 여부를 확인합니다.'] },
  { id: 'manual-master', title: '마스터 · 시트/엑셀 연동', icon: '🗂', link: '#/master',
    desc: '직원·개체·보호자·상품·가격·설정을 앱과 구글 시트 양쪽에서 고칩니다. [시트 즉시 동기화]와 UTF-8 BOM CSV 내려받기/올리기를 지원합니다.',
    why: '현장은 시트로, 경영은 앱으로 입력합니다. 앞자리 0(비밀번호·전화번호)과 날짜가 엑셀에서 깨지지 않도록 텍스트로 고정해 왕복시킵니다.',
    use: ['[시트 즉시 동기화]를 누르면 앱 캐시가 즉시 비워집니다.', '[CSV 내려받기]로 엑셀 양식을 받아 채웁니다.', '[CSV 올리기]로 한 번에 최대 500행을 반영합니다.'] },
  { id: 'manual-note', title: '펫코도니아 · iOS PWA', icon: '📱', link: '#/guardian',
    desc: '보호자는 토큰 링크로 펫코도니아를 열어 타임라인·멍바디·미용·결제·채팅을 봅니다. 홈 화면에 추가하면 전체화면 앱처럼 동작합니다.',
    why: '앱 설치를 요구하면 보호자가 떠납니다. 링크 하나로 열리고, 아이폰에서는 홈 화면 추가만으로 앱과 같은 경험을 주게 했습니다.',
    use: ['보호자에게 #/guardian/{토큰} 링크를 보냅니다.', '아이폰 사파리 [공유] → [홈 화면에 추가]를 안내합니다.', '앱 안 [📘 이용 가이드]에서 고객용 사용법을 확인합니다.'] }
];

var V161_CHANGELOG = [
  { v: '1.7.19', date: '2026-12-10', items: [
    '⚙️ 홈 편집 — 첫 화면(경영·팀장·메디컬·내 홈)의 블록을 직접 켜고 끄고 ▲▼로 순서 변경',
    '빠른 바로가기·하단 메뉴바 탭도 내가 고르기 · 기본값 복원 버튼',
    '직무별 하단 메뉴바 — 경영지원은 영상피드·케어노트 대신 결재·근무·채팅·AI',
    '영상피드(옛 4슬롯) 로 이름 변경 — 라우트 #/media/board 그대로' ] },
  { v: '1.7.17', date: '2026-12-10', items: [
    '🐶 코비 AI 비서 — 3D 코비 아바타를 상단 헤더·사이드바·#/ai·말풍선에 적용',
    '아바타 이미지 icons/coby-assistant.png(256px) — 흰 원형 프레임 그대로 원형 처리'] },
  { v: '1.7.16', date: '2026-12-10', items: [
    'AI 키 저장 직후 Gemini 호출을 한 번 확인 — 키 오류·외부 요청 권한 미승인을 화면에 바로 표시',
    'aiAuthCheck() — 편집기에서 한 번 실행해 외부 요청 권한을 승인받는 진단 함수(웹앱 불필요)',
    '폴백 경고 문구를 사람이 읽는 안내로 교체'] },
  { v: '1.7.15', date: '2026-12-10', items: [
    '코비 AI 비서(#/ai) — 키 없이 동작하는 내장 데이터 비서 + Gemini 키 등록 시 생성형',
    '오늘 등원견·투약·특이사항 · 오늘 근무표·칠판 역할 · 미처리 항목 · 연차·근태 사규',
    '상단 코비 아이콘·사이드바에서 바로 진입, 답변의 #/… 바로가기 버튼',
    'API 키는 저장 즉시 다음 질문부터 적용(재배포·캐시 대기 없음), 화면엔 마스킹'] },
  { v: '1.7.14', date: '2026-12-10', items: [
    '사내 업무내용 유출 금지 및 비밀유지 서약서 — 최초 로그인 1회 전자서명 게이트',
    '동의 체크 + 캔버스 서명(또는 성명 확인) → 보안서약 기록(서명일시·서약버전·서명데이터)',
    '경영진 보안 현황 — 경영지원 홈 카드 · #/security · 인사카드 서약 상태' ] },
  { v: '1.7.12', date: '2026-12-10', items: [
    '보호자용 펫코도니아 파스텔 톤 — 크루·경영 화면(#C80808)과 완전 분리',
    '오늘 알림장 한 화면: 우리 아이 상태 · 오늘의 영상피드 · 선생님 케어노트',
    '오늘의 등·하원 배차·인증샷 타임라인(20초 자동 갱신)',
    '내일 등원 원터치 요청 · 시간·픽드랍 지정 · 이용권 잔여/유효기간',
    '이번 달 멍바디 요약(체중·체온·판정) · 센터 안내(02-512-2575)'] },
  { v: '1.7.3', date: '2026-12-10', items: [
    '사이드바 대분류 · 중분류 · 소분류 3단 메뉴 — 대 5 · 중 14 · 소 50',
    '지금 보는 페이지의 대분류·중분류만 자동으로 펼침 · 펼침 상태 기억(localStorage)',
    '권한 없는 소분류와 잎이 빈 중분류·대분류는 자동 숨김'
  ] },
  { v: '1.7.2', date: '2026-12-10', items: [
    '픽드랍 정규배차표 현행화 — 평일 8시픽업(1호만)·1차 09:00·2차 10:00~10:30·정규외 12~14시, 하원 4시·18:00·19:30 (주말 8시차 없음)',
    '케어센터 주소록 69집 반영 — 보호자 69명·개체 78마리 연결(연락처 32·주소 66·출입/비번 46)',
    '픽드랍 스톱·핀 팝업에 보호자 연락처(전화 걸기)·주소·출입/비번·특이사항·고정 요일·회차 표시',
    '개체 카드에 🚐 픽드랍 카드(고정 요일·등원/하원 회차·출입 안내·예민 고객 배지)',
    '보호자에 보조주소·출입안내·특이사항·픽드랍메모 필드 추가(출입 안내는 크루 전용, 보호자 화면 비노출)',
    '주소 좌표 캐시 52곳 — 지도·동선 최적화가 실제 주소로 동작',
    '타임테이블에 미배정 레인 · 07:30~20:30 시간축'] },
  { v: '1.7.1', date: '2026-12-09', items: [
    '근무표 역할명 정비 — 오픈픽업→등원운행 · 마감픽업→하원운행 (전체근무는 그대로)',
    '오전 출근조(오픈)와 오후 출근조(전체근무) 중복 배정 금지 — 화면 잠금 + 서버 검증',
    '팀장 브리핑 → 일일업무계획 명칭 통일', '김수진 직위 표기 수정(실장→수의테크니션)'] },
  { v: '1.7.0', date: '2026-12-09', items: [
    '직군·역할별 첫 화면 — 크루 #/home · 팀장 #/lead · 메디컬 #/medical-home · 경영 #/exec',
    '당일 근무표 임무 → 자동 섹터 내비게이터(등원운행·하원운행 → 현장 운행)',
    '크루 홈 — 일일업무계획 · 전체/내 타임테이블 · 내 담당견 카드 · 특이사항 노티',
    '팀장 홈 — 미처리 큐(근무표·등원·픽드랍·훈련·검토) + 업무보고 분리',
    '메디컬 홈 — 일일업무계획 · 투약 대상 · 수의 테크니션 교대 인수인계서',
    '경영 홈 — 팀장 미처리 점검 · 출퇴근 현황 · 보고 제출/열람 · 대표 보고 일일보고 자동 생성',
    '오늘의 훈련 지정(경영 주간 테마 → 일일업무계획 기본값) + 시뮬레이션 학습 카드',
    '🎓 훈련 가이드 페이지 — 테마별 시범 영상 등록·단계 설명·15초 팁·미니 퀴즈',
    '등원견 소지품(약·용품·멍바디노트) 픽업 수령 → 드랍 인계 체크',
    '펫코 공식 BGM 4곡 — 편집 모달 선택·미리듣기·영상 내보내기 믹싱'] },
  { v: '1.6.12', date: '2026-12-09', items: ['인앱 촬영 — 풀스크린 뷰파인더·72px 셔터·녹화 경과',
    '촬영(#/capture)과 드래프트·편집함(#/capture/drafts) 페이지 분리',
    '사이드바 📸 영상촬영 · 🚐 픽드랍 서비스 섹션 분리',
    '픽드랍 — 라이브맵 / 타임테이블 / 현장 운행 모드 / 우주펫 위탁 페이지 분리',
    '로그인 직후 프리페치·지도 지연 로딩·목록 40마리씩 렌더·낙관적 체크로 체감 속도 개선'] },
  { v: '1.6.11', date: '2026-12-09', items: ['주간·월간 일괄 근무배치(경영지원 전용)', '맡은 임무·직무·등급별 내 업무 필터', '픽드랍 자동배차 — 오전 2대×2회전·오후 1대·저녁 2대×2회전', '요청시간 지각 0 · 방면 클러스터 동선'] },
  { v: '1.6.10', date: '2026-12-09', items: ['칠판 근무자 성 포함 풀네임', '임원·경영지원 현장 보드 제외', '연차대기 동적 계산'] },
  { v: '1.6.1', date: '2026-12-09', items: ['알림센터·사내/보호자 채팅', 'GPS 30m 출퇴근 위젯', 'PB·온라인 콜라보 추천과 펫코도니아 스토어', '픽드랍 운행자 위치·자체 내비', '인앱 촬영·임시보관·편집', '집중훈련/교대휴게·검토 슬롯', '마스터 시트 동기화·CSV 양방향', '펫코웍스/펫코포탈/펫코도니아 브랜딩·iOS PWA', '기능 설명서·고객용 이용 가이드', '픽드랍 우주펫 위탁 · 편도 1.5km 자체배송 자동 분류', '픽업/드랍 완료 인증샷 · 다음 목적지 안내', '보호자 펫코도니아 실시간 배너·출발 알림', '픽드랍 기본운임 15,000원(1.5km 이내)'] },
  { v: '1.6.0', date: '2026-12-09', items: ['픽드랍 라이브맵', '1·2회차 최단거리/최단시간 배당', '완료·지연·특이사항 팀장 알림', '익일 등원예정견 배당'] },
  { v: '1.5.1', date: '2026-12-09', items: ['CacheService 교차 캐시·batchGet', 'SWR 즉시 표시', '경영총괄 캐시'] },
  { v: '1.5.0', date: '2026-12-08', items: ['펫살롱·장바구니·통합결제·재고', '마스터 설계·보호자 뷰'] }
];

function v161Version() {
  return (typeof window !== 'undefined' && window.PETKO_VERSION) ? window.PETKO_VERSION : '1.6.1';
}

function viewManual() {
  var v = $('#view');
  var html = pageHead('📘 기능 설명서', '펫코웍스 · 펫코포탈 사용법 — 항목을 누르면 해당 설명으로 이동합니다',
    '<span class="chip ver-badge">v' + esc(v161Version()) + '</span>' +
    '<a class="btn sm" href="#/board">오늘 화면</a>');
  html += '<div class="manual-wrap"><nav class="manual-toc" id="manualToc"><div class="mt-title">목차</div>';
  V161_MANUAL.forEach(function (m, i) {
    html += '<a href="#/manual" data-mt="' + esc(m.id) + '"><span class="mt-n">' + (i + 1) + '</span>' + esc(m.title) + '</a>';
  });
  html += '<a href="#/manual" data-mt="manual-changelog"><span class="mt-n">★</span>버전 · 변경이력</a>';
  html += '</nav><div class="manual-body">';
  V161_MANUAL.forEach(function (m, i) {
    html += '<section class="card manual-sec" id="' + esc(m.id) + '">' +
      '<div class="ms-head"><span class="ms-icon">' + esc(m.icon) + '</span><div><h2>' + (i + 1) + '. ' + esc(m.title) + '</h2>' +
      '<div class="muted">' + esc(m.desc) + '</div></div><span class="spacer"></span>' +
      '<a class="btn sm primary" href="' + esc(m.link) + '">바로가기</a></div>' +
      '<div class="ms-grid"><div class="ms-box"><div class="ms-lb">설명</div><div>' + esc(m.desc) + '</div></div>' +
      '<div class="ms-box"><div class="ms-lb">설계 의도</div><div>' + esc(m.why) + '</div></div>' +
      '<div class="ms-box"><div class="ms-lb">사용법</div><ol>' + m.use.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ol></div></div>' +
      '</section>';
  });
  html += '<section class="card manual-sec" id="manual-changelog"><div class="ms-head"><span class="ms-icon">🏷</span><div><h2>버전 · 변경이력</h2>' +
    '<div class="muted">이 설명서는 앱 버전(PETKO_VERSION)과 함께 갱신됩니다. 현재 <b>v' + esc(v161Version()) + '</b></div></div>' +
    '<span class="spacer"></span><span class="chip ver-badge">v' + esc(v161Version()) + '</span></div>';
  V161_CHANGELOG.forEach(function (c) {
    html += '<div class="chg-row' + (c.v === v161Version() ? ' on' : '') + '"><div class="chg-v">v' + esc(c.v) + '</div>' +
      '<div class="muted">' + esc(c.date) + '</div><div class="chg-i">' + c.items.map(function (x) { return '<span class="chip mini">' + esc(x) + '</span>'; }).join(' ') + '</div></div>';
  });
  html += '</section></div></div>';
  v.innerHTML = html;
  var links = document.querySelectorAll('[data-mt]');
  for (var i = 0; i < links.length; i++) {
    links[i].onclick = function (e) {
      if (e && e.preventDefault) e.preventDefault();
      var id = this.getAttribute('data-mt');
      var el = document.getElementById(id);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      var acts = document.querySelectorAll('[data-mt]');
      for (var k = 0; k < acts.length; k++) acts[k].classList.remove('on');
      this.classList.add('on');
      return false;
    };
  }
  var hash = (location.hash || '').split('#').slice(2).join('#');
  if (hash) {
    var t = document.getElementById(hash);
    if (t && t.scrollIntoView) t.scrollIntoView({ block: 'start' });
  }
}


/* ============================================================================
 * v1.7.19 — 첫 화면 직접 편집 · 직무별 하단 메뉴바
 *  ① #/exec · #/lead · #/medical-home · #/home 을 이루는 실제 블록(섹션 컨테이너 div)을
 *     레지스트리로 구조화한다. 화면은 이 목록의 '내 순서·내 ON/OFF' 대로만 그린다.
 *  ② 편집은 localStorage 에 (staff_id + homeKind) 로 먼저 저장 → 새로고침·재진입 0ms 반영.
 *  ③ 백엔드(home_layout_get/save)와는 화면을 그린 뒤 백그라운드로만 주고받는다(체감 속도 무관).
 *  ④ 하단 메뉴바도 직무별 기본값을 갖고, 편집 모달에서 가운데 탭 4개를 바꿀 수 있다.
 * ========================================================================== */

var V1719_LS = 'petko_home_v1719:';
var V1719_TABS_LS = 'petko_home_tabs_v1719:';
var V1719_CACHE = {};
var V1719_TABS_CACHE = {};

/** 첫 화면 블록 레지스트리 — h 는 데이터가 채워지기 전의 컨테이너 HTML 그대로. */
var V1719_SEC = {
  exec: [
    { id: 'quick', t: '빠른 바로가기', i: '⚡' },
    { id: 'exQueue', t: '팀장 미처리 · 결재 큐', i: '📌', h: '<div id="exQueue"></div>' },
    { id: 'exAttBoard', t: '출퇴근 현황판', i: '🕘', h: '<div id="exAttBoard"></div>' },
    { id: 'exAtt', t: '당일 출퇴근 현황', i: '👥', h: '<div id="exAtt"></div>' },
    { id: 'exRoot', t: '오늘 매출 · 운영 · 결재', i: '📊', h: '<div id="exRoot"><div class="empty">불러오는 중…</div></div>' },
    { id: 'exReport', t: '업무 보고서 제출 현황', i: '✎', h: '<div id="exReport"></div>' },
    { id: 'exBrief', t: '대표 보고용 일일보고', i: '📝', h: '<div id="exBrief"></div>' }
  ],
  lead: [
    { id: 'quick', t: '빠른 바로가기', i: '⚡' },
    { id: 'ldNav', t: '오늘 내 임무', i: '🧭', h: '<div id="ldNav"></div>' },
    { id: 'ldQueue', t: '팀장 미처리 · 일과', i: '📌', h: '<div id="ldQueue"></div>' },
    { id: 'ldTrain', t: '오늘의 훈련 지정', i: '🎯', h: '<div id="ldTrain"></div>' },
    { id: 'ldBrief', t: '오늘 브리핑', i: '🗞', h: '<div id="ldBrief"></div>' },
    { id: 'ldTeam', t: '팀 근무 현황', i: '👥', h: '<div id="ldTeam"></div>' },
    { id: 'ldReport', t: '업무 보고서 현황', i: '✎', h: '<div id="ldReport"></div>' },
    { id: 'ldChalk', t: '오늘 칠판', i: '🖍', h: '<div id="ldChalk"></div>' }
  ],
  medical: [
    { id: 'quick', t: '빠른 바로가기', i: '⚡' },
    { id: 'mdNav', t: '오늘 내 임무', i: '🧭', h: '<div id="mdNav"></div>' },
    { id: 'mdShift', t: '메디컬 근무 · 교대', i: '🩺', h: '<div id="mdShift"></div>' },
    { id: 'mdBrief', t: '일일업무계획 · 메디컬', i: '🗒', h: '<div id="mdBrief"></div>' },
    { id: 'mdClose', t: '마감 Checklist · 3층', i: '✅', h: '<div id="mdClose"></div>' },
    { id: 'mdMeds', t: '오늘 투약 · 관찰', i: '💊', h: '<div id="mdMeds"></div>' },
    { id: 'mdHand', t: '수의 테크니션 인수인계', i: '🔁', h: '<div id="mdHand"></div>' }
  ],
  home: [
    { id: 'quick', t: '빠른 바로가기', i: '⚡' },
    { id: 'hmNav', t: '오늘 내 임무', i: '🧭', h: '<div id="hmNav"></div>' },
    { id: 'hmDuty', t: '내가 쓸 기록', i: '✎', h: '<div id="hmDuty"></div>' },
    { id: 'hmBrief', t: '오늘 브리핑', i: '🗞', h: '<div id="hmBrief"></div>' },
    { id: 'hmNoti', t: '확인할 일 · 알림', i: '🔔', h: '<div id="hmNoti"></div>' },
    { id: 'hmDogs', t: '오늘 등원견', i: '🐶', h: '<div id="hmDogs"></div>' },
    { id: 'hmMine', t: '내 업무 타임테이블', i: '⏱', h: '<div id="hmMine"></div>' },
    { id: 'hmAll', t: '전체 타임테이블', i: '▤', h: '<div id="hmAll"></div>' }
  ]
};

/* ---------------- 사용자·키 ---------------- */

function v1719Sid() {
  var u = (typeof state !== 'undefined' && state && state.user) || {};
  return String(u.staff_id || u.이름 || 'anon');
}
function v1719Key(kind) { return V1719_LS + v1719Sid() + ':' + kind; }
function v1719TabsKey() { return V1719_TABS_LS + v1719Sid(); }
function v1719KindLabel(kind) {
  return ({ exec: '경영총괄 홈', lead: '팀장 홈', medical: '메디컬 홈', home: '내 홈' })[kind] || '첫 화면';
}
function v1719ViewFn(kind) {
  return ({ exec: viewExec, lead: viewLead, medical: viewMedicalHome, home: viewHome })[kind] || null;
}

/* ---------------- 메뉴 카탈로그(권한 통과한 것만) ---------------- */

function v1719SplitLabel(s) {
  s = String(s || '').trim();
  var m = s.match(/^([^\w가-힣]+)\s*(.+)$/);
  if (m && m[2]) return { i: m[1].trim(), label: m[2].trim() };
  return { i: '', label: s };
}
var V1719_MENU_CACHE = null;
function v1719Menu() {
  if (V1719_MENU_CACHE) return V1719_MENU_CACHE;
  var out = [], seen = {};
  function add(href, label, perm) {
    if (!href || seen[href]) return;
    if (perm && !v173Perm(perm)) return;
    seen[href] = 1;
    var p = v1719SplitLabel(label);
    out.push({ href: href, label: p.label, i: p.i, perm: perm || '' });
  }
  /* 직군 홈·결재함은 메뉴 트리에 없으므로 먼저 넣는다. */
  add('#/exec', '📊 경영총괄 홈', 'exec');
  add('#/approvals', '✅ 결재 · 확인', 'exec');
  add('#/lead', '🧭 팀장 홈', 'lead');
  add('#/medical-home', '🏥 메디컬 홈', '');
  add('#/home', '🏠 내 홈', '');
  var i, j, k;
  for (i = 0; i < V173_MENU.length; i++) {
    var mids = V173_MENU[i].mids || [];
    for (j = 0; j < mids.length; j++) {
      var leaves = mids[j].leaves || [];
      for (k = 0; k < leaves.length; k++) add(leaves[k].href, leaves[k].label, leaves[k].perm);
    }
  }
  V1719_MENU_CACHE = out;
  return out;
}
function v1719MenuMap() {
  var m = {}, list = v1719Menu();
  for (var i = 0; i < list.length; i++) m[list[i].href] = list[i];
  return m;
}
function v1719MenuPerm(href) {
  var m = v1719MenuMap()[href];
  return m ? !!m.perm : false;
}
function v1719MenuOk(href) {
  var list = v1719Menu();
  for (var i = 0; i < list.length; i++) if (list[i].href === href) return true;
  return false;
}
function v1719MenuLabel(href, fallback) {
  var m = v1719MenuMap()[href];
  return m ? { label: m.label, i: m.i } : { label: fallback || String(href || '').replace('#/', ''), i: '•' };
}

/* ---------------- 빠른 바로가기 기본값 ---------------- */

function v1719DutyTab() {
  var wd = writeDuty();
  if (wd['보고']) return '#/report-form';
  if (wd.ojt) return '#/onboarding';
  if (wd['케어노트']) return '#/carenote';
  return '#/report-form';
}
function v1719QuickDefault(kind) {
  var pool = ({
    exec: ['#/approvals', '#/report-form/status', '#/supplies', '#/media/review', '#/org'],
    lead: ['#/board', '#/shift', '#/carenote', '#/handover', '#/chat'],
    medical: ['#/handover', '#/dogs', '#/bodycheck', '#/report-form/close', '#/chat'],
    home: ['#/tasks', '#/board', '#/capture', '#/handover', '#/chat']
  })[kind] || [];
  var mm = v1719MenuMap(), out = [];
  for (var i = 0; i < pool.length; i++) {
    var m = mm[pool[i]];
    if (m) out.push({ href: m.href, label: m.label, i: m.i });
  }
  return out;
}

/* ---------------- 레이아웃 읽기/쓰기 (localStorage = 0ms) ---------------- */

function v1719Ids(kind) {
  var out = [], sec = V1719_SEC[kind] || [];
  for (var i = 0; i < sec.length; i++) out.push(sec[i].id);
  return out;
}
function v1719Default(kind) {
  return { v: 1, order: v1719Ids(kind), off: {}, quick: null, ts: 0 };
}
function v1719Get(kind) {
  var k = v1719Key(kind);
  if (V1719_CACHE[k]) return V1719_CACHE[k];
  var ids = v1719Ids(kind), lay = v1719Default(kind), raw = null;
  try { raw = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { raw = null; }
  if (raw && typeof raw === 'object') {
    var order = [], i;
    var src = raw.order || [];
    for (i = 0; i < src.length; i++) {
      if (ids.indexOf(src[i]) >= 0 && order.indexOf(src[i]) < 0) order.push(src[i]);
    }
    for (i = 0; i < ids.length; i++) if (order.indexOf(ids[i]) < 0) order.push(ids[i]);  /* 새 블록은 뒤에 */
    lay.order = order;
    var off = {}, ro = raw.off || {};
    for (var key in ro) {
      if (ro.hasOwnProperty(key) && ro[key] && ids.indexOf(key) >= 0) off[key] = 1;
    }
    lay.off = off;
    if (raw.quick && typeof raw.quick.length === 'number') {
      var q = [];
      for (i = 0; i < raw.quick.length; i++) {
        var t = raw.quick[i];
        if (t && t.href) q.push({ href: String(t.href), label: String(t.label || ''), i: String(t.i || '') });
      }
      lay.quick = q;
    }
    lay.ts = raw.ts || 0;
  }
  if (!lay.quick) lay.quick = v1719QuickDefault(kind);
  V1719_CACHE[k] = lay;
  return lay;
}
function v1719Put(kind, lay) {
  lay = lay || v1719Get(kind);
  lay.ts = Date.now();
  V1719_CACHE[v1719Key(kind)] = lay;
  var blob = { v: 1, order: lay.order, off: lay.off, quick: lay.quick, ts: lay.ts };
  try { localStorage.setItem(v1719Key(kind), JSON.stringify(blob)); } catch (e) { }
  v1719Push(kind, blob);
  return lay;
}
function v1719Reset(kind) {
  try { localStorage.removeItem(v1719Key(kind)); } catch (e) { }
  delete V1719_CACHE[v1719Key(kind)];
  var lay = v1719Get(kind);
  var blob = { v: 1, order: lay.order, off: lay.off, quick: lay.quick, ts: 0, reset: 1 };
  v1719Push(kind, blob);
  return lay;
}

/* ---------------- 백엔드 동기화(화면을 막지 않는다) ---------------- */

var V1719_PUSH_T = {}, V1719_PULLED = 0;
function v1719Push(kind, blob) {
  if (!state.token) return;
  clearTimeout(V1719_PUSH_T[kind]);
  V1719_PUSH_T[kind] = setTimeout(function () {
    try {
      api('home_layout_save', { kind: kind, blob: JSON.stringify(blob) }).catch(function () { });
    } catch (e) { }
  }, 1200);
}
function v1719PullSoon() {
  if (V1719_PULLED || !state.token) return;
  V1719_PULLED = 1;
  setTimeout(v1719Pull, 1500);
}
/** 다른 기기(APK·PC)에서 저장한 레이아웃을 뒤늦게 가져와, 이 기기 것보다 새로울 때만 적용한다. */
function v1719Pull() {
  try {
    api('home_layout_get', {}).then(function (d) {
      if (!d || !d.layouts) return;
      var changed = [], kind;
      for (kind in d.layouts) {
        if (!d.layouts.hasOwnProperty(kind)) continue;
        var remote = d.layouts[kind];
        if (!remote || typeof remote !== 'object') continue;
        var lk = (kind === 'tabs') ? v1719TabsKey() : (V1719_SEC[kind] ? v1719Key(kind) : '');
        if (!lk) continue;
        var local = null;
        try { local = JSON.parse(localStorage.getItem(lk) || 'null'); } catch (e) { local = null; }
        var lts = 0;
        if (local) lts = (kind === 'tabs') ? (local.ts || 0) : (local.ts || 0);
        if (remote.reset) { lts = 0; }
        if (lts >= (remote.ts || 0) && !remote.reset) continue;
        if (remote.reset) { try { localStorage.removeItem(lk); } catch (e2) { } continue; }
        try { localStorage.setItem(lk, JSON.stringify(remote)); } catch (e3) { }
        if (kind === 'tabs') { V1719_TABS_CACHE[v1719Sid()] = null; }
        else delete V1719_CACHE[lk];
        changed.push(kind);
      }
      for (var i = 0; i < changed.length; i++) {
        if (changed[i] === 'tabs') v1719TabsPaint(state.user);
        else v1719Rerender(changed[i]);
      }
    }).catch(function () { });
  } catch (e) { }
}

/* ---------------- 첫 화면 그리기 ---------------- */

function v1719QuickHtml(kind) {
  var lay = v1719Get(kind), list = lay.quick || [];
  if (!list.length) return '';
  var h = '<div class="card v1719-qw"><div class="card-t"><span class="dot"></span>빠른 바로가기' +
    '<span class="spacer"></span><button type="button" class="btn sm ghost" data-hl-edit="' + esc(kind) + '">⚙️ 편집</button></div>' +
    '<div class="v1719-qw-list">';
  for (var i = 0; i < list.length; i++) {
    h += '<a class="v1719-q" href="' + esc(list[i].href) + '">' +
      (list[i].i ? '<span class="v1719-qi">' + esc(list[i].i) + '</span>' : '') + esc(list[i].label) + '</a>';
  }
  return h + '</div></div>';
}
/** 이 화면의 블록들을 '내 순서 · 내 ON/OFF' 대로 이어 붙인 HTML. 저장값이 없으면 직군 기본. */
function v1719Body(kind) {
  var lay = v1719Get(kind), sec = V1719_SEC[kind] || [], map = {}, i, n = 0, h = '';
  for (i = 0; i < sec.length; i++) map[sec[i].id] = sec[i];
  for (i = 0; i < lay.order.length; i++) {
    var id = lay.order[i], s = map[id];
    if (!s || lay.off[id]) continue;
    if (id === 'quick') {
      var q = v1719QuickHtml(kind);
      if (q) { h += q; n++; }
      continue;
    }
    h += s.h || ('<div id="' + id + '"></div>');
    n++;
  }
  if (!n) {
    h = '<div class="card empty">표시할 블록이 없습니다. <button type="button" class="btn sm" data-hl-edit="' +
      esc(kind) + '">⚙️ 홈 편집</button> 에서 다시 켜 주세요.</div>';
  }
  return '<div class="v1719-home" data-hl-kind="' + esc(kind) + '">' + h + '</div>';
}
function v1719Mount(kind) {
  var btns = document.querySelectorAll('[data-hl-edit]');
  for (var i = 0; i < btns.length; i++) {
    (function (b, k) {
      b.onclick = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        v1719EditOpen(k);
        return false;
      };
    })(btns[i], kind);
  }
}
function v1719Rerender(kind) {
  var hash = location.hash || '';
  var map = { exec: '#/exec', lead: '#/lead', medical: '#/medical-home', home: '#/home' };
  if (hash.indexOf(map[kind] || '#/none') === 0) {
    var fn = v1719ViewFn(kind);
    if (fn) fn();
  }
  v1719TabsPaint(state.user);
}

/* ---------------- 하단 메뉴바(직무별) ---------------- */

/* 하단 탭은 폭이 좁아 메뉴 정식 이름 대신 짧은 이름·아이콘을 쓴다(390px 6칸). */
var V1719_TAB_NAME = {
  '#/exec': ['경영', '🏢'], '#/lead': ['팀장', '🧭'], '#/medical-home': ['메디컬', '🏥'], '#/home': ['홈', '🏠'],
  '#/approvals': ['결재', '✅'], '#/schedule': ['근무', '◷'], '#/shift': ['근무', '◷'], '#/shift/me': ['근무', '◷'],
  '#/chat': ['채팅', '💬'], '#/ai': ['AI', '🤖'], '#/dogs': ['아이들', '🐾'],
  '#/media/board': ['영상피드', '▤'], '#/carenote': ['케어노트', '🐾'], '#/report-form': ['보고', '✎'],
  '#/report-form/status': ['제출현황', '📋'], '#/report-form/close': ['마감', '🧮'],
  '#/tasks': ['내 업무', '✅'], '#/handover': ['인수인계', '🔁'], '#/attendance': ['근태', '⏱'],
  '#/org': ['조직도', '🏢'], '#/board': ['보드', '◧'], '#/media/review': ['승인함', '🎬'],
  '#/supplies': ['소모품', '🧾'], '#/leave/new': ['연차', '🗓'], '#/break': ['휴게', '☕'],
  '#/salon': ['살롱', '✂️'], '#/cart': ['결제', '🛒'], '#/inventory': ['재고', '📦'],
  '#/eval': ['인사평가', '📝'], '#/onboarding': ['OJT', '🎓'], '#/manual': ['설명서', '📘'],
  '#/capture': ['촬영', '📹'], '#/admit': ['등원배치', '🐶'], '#/bodycheck': ['멍바디', '🩺'],
  '#/more': ['더보기', '⋯']
};
function v1719TabName(href, fallback) {
  var n = V1719_TAB_NAME[href];
  if (n) return { label: n[0], i: n[1] };
  var m = v1719MenuMap()[href];
  if (m) {
    var lab = String(m.label || '');
    return { label: lab.length > 6 ? lab.slice(0, 6) : lab, i: m.i || '•' };
  }
  return { label: fallback || '', i: '•' };
}
function v1719TabsPool(u) {
  var hk = v170Role(u || state.user || {});
  return ({
    exec: ['#/approvals', '#/schedule', '#/chat', '#/ai', '#/attendance', '#/report-form/status', '#/org'],
    lead: ['#/media/board', '#/shift', '#/carenote', '#/chat', '#/report-form/status', '#/dogs', '#/handover'],
    medical: ['#/dogs', '#/shift', '#/chat', '#/ai', '#/report-form/close', '#/handover', '#/board'],
    crew: ['#/dogs', '#/media/board', '#/shift/me', v1719DutyTab(), '#/tasks', '#/chat', '#/handover']
  })[hk] || [];
}
/** 직무 기본 하단 메뉴바(중간 4칸) — 권한 없는 메뉴는 자동으로 빠지고 다음 후보가 채운다. */
function v1719TabsDefault(u) {
  var mm = v1719MenuMap(), out = [], seen = {}, i;
  var pool = v1719TabsPool(u);
  for (i = 0; i < pool.length; i++) {
    var h = pool[i], m = mm[h];
    if (out.length >= 4 || !m || seen[h]) continue;
    seen[h] = 1;
    var nm = v1719TabName(h);
    out.push({ href: h, label: nm.label, i: nm.i });
  }
  if (out.length < 4) {
    var all = v1719Menu();
    for (i = 0; i < all.length && out.length < 4; i++) {
      if (seen[all[i].href]) continue;
      seen[all[i].href] = 1;
      var n2 = v1719TabName(all[i].href);
      out.push({ href: all[i].href, label: n2.label, i: n2.i });
    }
  }
  return out;
}
function v1719TabsGet(u) {
  u = u || state.user || {};
  var sid = v1719Sid();
  if (V1719_TABS_CACHE[sid]) return V1719_TABS_CACHE[sid];
  var def = v1719TabsDefault(u), out = [], seen = {}, i;
  var raw = null;
  try { raw = JSON.parse(localStorage.getItem(v1719TabsKey()) || 'null'); } catch (e) { raw = null; }
  var list = (raw && typeof raw.list !== 'undefined') ? raw.list : raw;
  if (list && typeof list.length === 'number' && list.length) {
    var mm = v1719MenuMap();
    for (i = 0; i < list.length && out.length < 4; i++) {
      var t = list[i] || {}, h = t.href;
      if (!h || seen[h] || !mm[h]) continue;      /* 권한이 없어진 메뉴는 자동 제외 */
      seen[h] = 1;
      var nm = v1719TabName(h, t.label);
      out.push({ href: h, label: nm.label, i: nm.i });
    }
  }
  for (i = 0; i < def.length && out.length < 4; i++) {
    if (seen[def[i].href]) continue;
    seen[def[i].href] = 1;
    out.push(def[i]);
  }
  V1719_TABS_CACHE[sid] = out;
  return out;
}
function v1719TabsPut(list) {
  V1719_TABS_CACHE[v1719Sid()] = null;
  var blob = { v: 1, list: list || [], ts: Date.now() };
  try { localStorage.setItem(v1719TabsKey(), JSON.stringify(blob)); } catch (e) { }
  v1719Push('tabs', blob);
}
function v1719TabsReset() {
  try { localStorage.removeItem(v1719TabsKey()); } catch (e) { }
  V1719_TABS_CACHE[v1719Sid()] = null;
  v1719Push('tabs', { v: 1, list: [], ts: 0, reset: 1 });
}
function v1719NavKey(href) {
  var h = String(href || '');
  for (var i = 0; i < routes.length; i++) {
    try { if (h.match(routes[i][0])) return routes[i][2]; } catch (e) { }
  }
  return 'v1719';
}
function v1719TabsHtml(u) {
  u = u || state.user || {};
  var hk = v170Role(u), home = v170HomeHash(u);
  var hl = hk === 'exec' ? '경영' : hk === 'lead' ? '팀장' : hk === 'medical' ? '메디컬' : '홈';
  var hi = hk === 'exec' ? '🏢' : hk === 'lead' ? '🧭' : hk === 'medical' ? '🏥' : '🏠';
  var out = '<a href="' + esc(home) + '" data-nav="' + esc(v1719NavKey(home)) + '">' +
    '<span class="ti">' + hi + '</span><span>' + esc(hl) + '</span></a>';
  var list = v1719TabsGet(u);
  for (var i = 0; i < list.length; i++) {
    out += '<a href="' + esc(list[i].href) + '" data-nav="' + esc(v1719NavKey(list[i].href)) + '">' +
      '<span class="ti">' + esc(list[i].i || '•') + '</span><span>' + esc(list[i].label) + '</span></a>';
  }
  out += '<a href="#/more" data-nav="more"><span class="ti">⋯</span><span>더보기</span></a>';
  return out;
}
function v1719TabsPaint(u) {
  var host = document.querySelector('#tabs');
  if (!host) return;
  try { host.innerHTML = v1719TabsHtml(u || state.user || {}); } catch (e) { }
  try { setNav(v1719NavKey(location.hash)); } catch (e2) { }
}

/* ---------------- 편집 모달 ---------------- */

var V1719_ED = null;

function v1719EditOpen(kind) {
  var lay = v1719Get(kind);
  var tabs = v1719TabsGet(state.user);
  V1719_ED = {
    kind: kind,
    order: lay.order.slice(0),
    off: JSON.parse(JSON.stringify(lay.off || {})),
    quick: (lay.quick || []).map(function (t) { return { href: t.href, label: t.label, i: t.i }; }),
    tabs: tabs.map(function (t) { return { href: t.href, label: t.label, i: t.i }; })
  };
  v1719EditPaint();
}
function v1719EdRow(id) {
  var ed = V1719_ED, sec = {}, list = V1719_SEC[ed.kind] || [], i;
  for (i = 0; i < list.length; i++) sec[list[i].id] = list[i];
  var s = sec[id];
  if (!s) return '';
  var on = !ed.off[id], idx = ed.order.indexOf(id), last = idx === ed.order.length - 1;
  return '<div class="v1719-row' + (on ? '' : ' off') + '" data-hl-row="' + esc(id) + '">' +
    '<span class="v1719-row-t">' + esc(s.i) + ' ' + esc(s.t) + '</span>' +
    '<button type="button" class="v1719-tg' + (on ? ' on' : '') + '" data-hl-tg="' + esc(id) + '"' +
    ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(s.t) + ' 표시"><span></span></button>' +
    '<button type="button" class="v1719-mv" data-hl-mv="-1" data-hl-id="' + esc(id) + '"' +
    (idx <= 0 ? ' disabled' : '') + ' aria-label="위로">▲</button>' +
    '<button type="button" class="v1719-mv" data-hl-mv="1" data-hl-id="' + esc(id) + '"' +
    (last ? ' disabled' : '') + ' aria-label="아래로">▼</button>' +
    '</div>';
}
function v1719EditPaint() {
  var ed = V1719_ED;
  if (!ed) return;
  var i, h = '';
  h += '<h3>⚙️ 첫 화면 편집 <span class="muted small">' + esc(v1719KindLabel(ed.kind)) + '</span></h3>';
  h += '<div class="muted small" style="margin-bottom:4px">켜고 끄기·순서 바꾸기는 저장을 누르면 바로 적용되고, 이 기기에는 즉시 남습니다.</div>';

  /* ① 화면 블록 */
  h += '<div class="v1719-sec-h">① 화면 블록 <span class="muted small" style="font-weight:600;color:var(--idle)">토글 = 표시, ▲▼ = 순서</span></div>';
  for (i = 0; i < ed.order.length; i++) h += v1719EdRow(ed.order[i]);

  /* ② 빠른 바로가기 */
  h += '<div class="v1719-sec-h">② 빠른 바로가기 <span class="muted small" style="font-weight:600;color:var(--idle)">내 권한 메뉴만</span></div>';
  h += '<div>' + (ed.quick.length ? ed.quick.map(function (t) {
    return '<span class="v1719-qz">' + (t.i ? esc(t.i) + ' ' : '') + '<b>' + esc(t.label) + '</b>' +
      '<button type="button" data-hl-qx="' + esc(t.href) + '" aria-label="' + esc(t.label) + ' 빼기">×</button></span>';
  }).join('') : '<span class="muted small">없음 — 아래에서 추가하세요.</span>') + '</div>';
  h += '<label class="f" style="margin-top:8px"><span class="l">바로가기 추가</span><select id="hlQAdd">' +
    '<option value="">메뉴 선택…</option>' + v1719Menu().filter(function (m) {
      for (var k = 0; k < ed.quick.length; k++) if (ed.quick[k].href === m.href) return false;
      return true;
    }).map(function (m) {
      return '<option value="' + esc(m.href) + '">' + esc((m.i ? m.i + ' ' : '') + m.label) + '</option>';
    }).join('') + '</select></label>';

  /* ③ 하단 메뉴바 */
  h += '<div class="v1719-sec-h">③ 하단 메뉴바 <span class="muted small" style="font-weight:600;color:var(--idle)">첫 탭·더보기는 고정</span></div>';
  var hk = v170Role(state.user || {});
  var hl = hk === 'exec' ? '경영' : hk === 'lead' ? '팀장' : hk === 'medical' ? '메디컬' : '홈';
  var hi = hk === 'exec' ? '🏢' : hk === 'lead' ? '🧭' : hk === 'medical' ? '🏥' : '🏠';
  h += '<div class="v1719-tabfx">' + hi + ' ' + esc(hl) + ' · 고정</div><div class="v1719-tabs-ed">';
  var opts = v1719Menu().map(function (m) {
    return '<option value="' + esc(m.href) + '">' + esc((m.i ? m.i + ' ' : '') + m.label) + '</option>';
  }).join('');
  for (i = 0; i < 4; i++) {
    var cur = ed.tabs[i] ? ed.tabs[i].href : '';
    h += '<select data-hl-tab="' + i + '" aria-label="하단 탭 ' + (i + 1) + '">' +
      '<option value="">(비움)</option>' + opts.replace('value="' + esc(cur) + '"',
        'value="' + esc(cur) + '" selected') + '</select>';
  }
  h += '</div><div class="v1719-tabfx">⋯ 더보기 · 고정</div>';

  /* ④ 저장 */
  h += '<div class="foot"><button type="button" class="btn sm ghost" id="hlReset">기본값 복원</button>' +
    '<span class="spacer"></span><button type="button" class="btn" id="hlCancel">취소</button>' +
    '<button type="button" class="btn primary" id="hlSave">저장</button></div>';

  modal(h, 'v1719-modal');
  v1719EdBind();
}
function v1719EdBind() {
  var root = document.querySelector('#modalRoot');
  if (!root) return;
  function each(sel, fn) {
    var list = root.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) fn(list[i]);
  }
  each('[data-hl-tg]', function (b) {
    b.onclick = function () { v1719EdToggle(b.getAttribute('data-hl-tg')); };
  });
  each('[data-hl-mv]', function (b) {
    b.onclick = function () {
      v1719EdMove(b.getAttribute('data-hl-id'), Number(b.getAttribute('data-hl-mv')));
    };
  });
  each('[data-hl-qx]', function (b) {
    b.onclick = function () { v1719EdQuickDel(b.getAttribute('data-hl-qx')); };
  });
  each('[data-hl-tab]', function (s) {
    s.onchange = function () { v1719EdTabSet(Number(s.getAttribute('data-hl-tab')), s.value); };
  });
  var qa = root.querySelector('#hlQAdd');
  if (qa) qa.onchange = function () { if (qa.value) v1719EdQuickAdd(qa.value); };
  var sv = root.querySelector('#hlSave');
  if (sv) sv.onclick = function () { v1719EdSave(); };
  var cc = root.querySelector('#hlCancel');
  if (cc) cc.onclick = function () { V1719_ED = null; closeModal(); };
  var rs = root.querySelector('#hlReset');
  if (rs) rs.onclick = function () { v1719EdReset(); };
}

/* 편집 동작(모달 없이도 호출 가능 — 테스트용) */
function v1719EdToggle(id) {
  var ed = V1719_ED;
  if (!ed || !id) return;
  if (ed.off[id]) delete ed.off[id]; else ed.off[id] = 1;
  v1719EditPaint();
}
function v1719EdMove(id, dir) {
  var ed = V1719_ED;
  if (!ed || !id || !dir) return;
  var i = ed.order.indexOf(id), j = i + (dir > 0 ? 1 : -1);
  if (i < 0 || j < 0 || j >= ed.order.length) return;
  var t = ed.order[i]; ed.order[i] = ed.order[j]; ed.order[j] = t;
  v1719EditPaint();
}
function v1719EdQuickAdd(href) {
  var ed = V1719_ED;
  if (!ed || !href || !v1719MenuOk(href)) return;
  for (var i = 0; i < ed.quick.length; i++) if (ed.quick[i].href === href) return;
  var m = v1719MenuLabel(href);
  ed.quick.push({ href: href, label: m.label, i: m.i });
  v1719EditPaint();
}
function v1719EdQuickDel(href) {
  var ed = V1719_ED;
  if (!ed) return;
  var out = [];
  for (var i = 0; i < ed.quick.length; i++) if (ed.quick[i].href !== href) out.push(ed.quick[i]);
  ed.quick = out;
  v1719EditPaint();
}
function v1719EdTabSet(i, href) {
  var ed = V1719_ED;
  if (!ed) return;
  if (!href) { ed.tabs[i] = { href: '', label: '', i: '' }; return; }
  if (!v1719MenuOk(href)) return;
  var nm = v1719TabName(href);
  ed.tabs[i] = { href: href, label: nm.label, i: nm.i };
  v1719EditPaint();
}
function v1719EdSave() {
  var ed = V1719_ED;
  if (!ed) return;
  var lay = { v: 1, order: ed.order.slice(0), off: ed.off, quick: ed.quick };
  v1719Put(ed.kind, lay);
  var tabs = [], seen = {};
  for (var i = 0; i < ed.tabs.length && tabs.length < 4; i++) {
    var t = ed.tabs[i];
    if (!t || !t.href || seen[t.href]) continue;
    seen[t.href] = 1;
    tabs.push({ href: t.href, label: t.label, i: t.i });
  }
  v1719TabsPut(tabs);
  V1719_ED = null;
  closeModal();
  v1719Rerender(ed.kind);
  toast('첫 화면과 하단 메뉴를 저장했습니다');
}
function v1719EdReset() {
  var ed = V1719_ED;
  if (!ed) return;
  v1719Reset(ed.kind);
  v1719TabsReset();
  V1719_ED = null;
  closeModal();
  v1719Rerender(ed.kind);
  toast('직군 기본 화면으로 되돌렸습니다');
}

/* ---------------- 결재 · 확인함 (#/approvals) ---------------- */
/*  경영지원·센터장 하단 '결재' 탭. exec_home 이 계산한 대기·영상·보고를 그대로 보여 준다. */

function viewApprovals() {
  var u = state.user || {};
  if (!u.canExec) {
    $('#view').innerHTML = pageHead('결재 · 확인', '권한이 없습니다') +
      '<div class="empty">이 화면은 <b>경영지원 · 센터장 · 대표 · 대표원장</b> 전용입니다.<br>' +
      '연차·보고 확인은 <a href="#/leave/check">연차 확인</a> · <a href="#/report-form/status">제출 현황</a>에서 합니다.</div>';
    return;
  }
  var v = $('#view');
  v.innerHTML = pageHead('결재 · 확인', dateKo(state.date) + ' · 연차·퇴직원·소모품·일일결산·영상·보고',
    dateNav('apDate', state.date)) + '<div id="apBody"><div class="empty">불러오는 중…</div></div>';
  bindDateNav('apDate', viewApprovals);
  swr('exec_home', { date: state.date }, function (d) { v1719ApPaint(d); });
}
function v1719ApPaint(d) {
  var box = $('#apBody');
  if (!box || !d) return;
  var p = d.대기 || {}, o = d.운영 || {}, md = o.영상 || {}, rp = o.보고 || {};
  var items = p.항목 || [];
  var h = '<div class="grid g3" style="margin-bottom:12px">' +
    execKpi('결재·확인 대기', (p.총 || 0) + '건', items.map(function (x) { return x.label + ' ' + x.n; }).join(' · ') || '대기 없음', (p.총 || 0) > 0) +
    execKpi('영상 승인 대기', (md.미승인 || 0) + '건', '반려 ' + (md.반려 || 0) + ' · 미촬영 ' + (md.미촬영 || 0), (md.미승인 || 0) > 0) +
    execKpi('보고 미제출', (rp.미제출 || 0) + '명', '대상 ' + (rp.대상 || 0) + '명', (rp.미제출 || 0) > 0) + '</div>';
  h += '<div class="card"><div class="card-t"><span class="dot"></span>대기 항목</div>';
  if (!items.length) h += '<div class="empty">지금 결재·확인할 항목이 없습니다.</div>';
  else h += items.map(function (x) {
    return '<a class="v1719-ap" href="' + esc(x.hash || '#/exec') + '">' +
      '<span class="v1719-ap-t">' + esc(x.label) + '</span>' +
      '<span class="chip warn">' + x.n + '건</span><span class="v1719-ap-go">열기 ›</span></a>';
  }).join('');
  h += '</div>';
  h += '<div class="card"><div class="card-t"><span class="dot" style="background:#2B4C7E"></span>바로 가기</div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap">' +
    '<a class="btn sm" href="#/media/review">영상 승인함</a>' +
    '<a class="btn sm" href="#/report-form/status">업무보고 제출 현황</a>' +
    '<a class="btn sm" href="#/leave/check">연차 확인</a>' +
    '<a class="btn sm" href="#/supplies">소모품 구매</a>' +
    '<a class="btn sm" href="#/report-form/close">일일결산 · 마감</a>' +
    '<a class="btn sm" href="#/exec">경영총괄 홈</a></div></div>';
  box.innerHTML = h;
}
routes.push([/^#\/approvals\/?$/, viewApprovals, 'approvals']);
/* ===== v1.7.19 END ===== */

/* 라우터 · 사이드 메뉴 연결 */
routes.push([/^#\/manual\/?$/, viewManual, 'manual']);
routes.push([/^#\/chat\/?(?:\?[^]*)?$/, viewChat, 'chat']);
(function () {
  var side = document.querySelector('#side');
  if (!side) return;
  var groups = side.querySelectorAll('.side-group');
  if (!groups.length) return;
  /* '오늘' 그룹 맨 앞에 채팅, '인사·경영' 뒤에 설명서 */
  if (!side.querySelector('a[href="#/chat"]')) groups[0].insertAdjacentHTML('afterbegin', '<a href="#/chat" data-nav="chat">💬 채팅</a>');
  var last = groups[groups.length - 1];
  if (!side.querySelector('a[href="#/manual"]')) last.insertAdjacentHTML('beforeend', '<a href="#/manual" data-nav="manual">📘 기능 설명서</a>');
})();

document.addEventListener('DOMContentLoaded', function () {
  v161EnsurePwa();
  v161ApplyBrand();
  v161BellInit();
  v161AttInit();
  v161FabInit();
});
window.addEventListener('hashchange', function () {
  v161ApplyBrand();
  v161AttOnRoute();
  v161FabSync();
});

/* ============================================================
 * v1.6.1 프론트 (B) — 펫코도니아(보호자): 이용 가이드 · 채팅 · PB 추천
 * ============================================================ */

var GNOTE = { tok: '', timer: null, lastTs: '', data: null, weather: null };

/* ============================================================
 * v1.7.12 — 펫코도니아(보호자) 파스텔 톤 · 펫코 버전
 *   크루용 펫코웍스·경영용 펫코포탈(#C80808)은 그대로 두고,
 *   보호자 화면(body[data-app="guardian"])에서만 파스텔 테마를 쓴다.
 *   구성: 히어로 → 오늘의 케어(영상피드) → 선생님 케어노트 → 오늘의 등·하원
 *         → 내일 등원·이용권 → 이번 달 멍바디 → 이용권·쿠폰 → 결제 → 센터 안내
 * ============================================================ */

var PN = { sel: '', gal: [], lbtarget: 0 };

function pnCompany(d) {
  var c = (d && d.회사) || {};
  return { 이름: txtOr(c.이름, '펫코도니아 토탈케어센터'), 전화: txtOr(c.전화, '02-512-2575'), 계좌: c.계좌 || '' };
}
function txtOr(v, dflt) { return (v === null || v === undefined || String(v).trim() === '') ? dflt : String(v); }
/* 보호자 이름에 이미 '보호자'가 붙어 있으면(예: 금강 보호자) 한 번만 적는다. */
function pnOwnerName(d) {
  var n = txtOr((d && d.보호자 && d.보호자.이름) || '', '보호자');
  n = n.replace(/\s*보호자\s*$/, '').trim();
  return n === '보호자' ? '' : n;
}
function pnDogOf(d, id) {
  var list = (d && d.개체) || [];
  for (var i = 0; i < list.length; i++) if (list[i].dog_id === id) return list[i];
  return list.length ? list[0] : null;
}
function pnTodayOf(dog) { return (dog && dog['오늘']) || {}; }
function pnMmdd(s) { return s ? String(s).substring(5, 7) + '/' + String(s).substring(8, 10) : ''; }
function pnYmd(s) {
  s = String(s || '');
  return s.length >= 10 ? s.substring(0, 4) + '.' + s.substring(5, 7) + '.' + s.substring(8, 10) : s;
}
function pnTel(t) { return String(t || '').replace(/[^0-9]/g, ''); }

/* ---------- 상단 · 껍데기 ---------- */

function pnShellHtml(d) {
  var co = pnCompany(d), own = pnOwnerName(d);
  return '<div class="pn-wrap">' +
    '<div class="pn-top">' +
      '<div class="pn-top-row">' +
        '<div class="pn-brand">PETKO<span>DONIA</span></div>' +
        '<div class="pn-top-act">' +
          '<button class="pn-pill pn-bell" id="gBell" hidden>🔔<i id="gBellN"></i></button>' +
          '<button class="pn-pill" id="gGuide">이용 가이드</button>' +
          '<button class="pn-pill" id="gInstall">홈 화면</button>' +
        '</div>' +
      '</div>' +
      '<div class="pn-hello">' + (own ? '<b>' + esc(own) + '</b> 보호자님, ' : '') + '안녕하세요' +
        '<div class="pn-hello-s">' + esc(co.이름) + ' · 보호자 알림장</div></div>' +
    '</div>' +
    '<div class="gn-tabs pn-tabs" id="gnTabs">' +
      '<button class="on" data-gtab="note">오늘 알림장</button>' +
      '<button data-gtab="store">스토어</button>' +
      '<button data-gtab="chat">상담</button>' +
    '</div>' +
    '<div id="gTabNote">' + pnNoteHtml(d) + '</div>' +
    '<div id="gTabStore" hidden>' +
      '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">🛍</span>오늘 우리 아이 맞춤 추천' +
        '<span class="pn-h-sub" id="gWxText"></span></div>' +
        '<div id="gPbList" class="pn-muted">날씨와 아이 상태를 확인하는 중…</div></section>' +
      '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">🏷</span>스토어' +
        '<span class="pn-h-sub" id="gStoreCount"></span></div>' +
        '<div class="pn-row pn-cats" id="gStoreCats"></div>' +
        '<div id="gStoreList" class="gstore-list"><div class="pn-muted">상품을 불러오는 중…</div></div></section>' +
    '</div>' +
    '<div id="gChatBox" hidden>' +
      '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">💬</span>선생님과 상담' +
        '<span class="pn-h-sub" id="gChatState">연결 중…</span></div>' +
        '<div class="chat-msgs gchat" id="gChatMsgs"></div>' +
        '<div class="chat-in"><textarea id="gChatBody" rows="2" placeholder="궁금한 점을 남겨 주세요"></textarea>' +
        '<button class="pn-btn primary" id="gChatSend">보내기</button></div></section>' +
      /* v1.7.13 — 앱을 쓰기 어려운 보호자는 카카오톡 공식 채널로 안내 */
      '<section class="pn-card pn-kk"><div class="pn-h"><span class="pn-h-i">💛</span>카카오톡 공식 채널' +
        '<span class="pn-h-sub" id="gKakaoState"></span></div>' +
        '<div class="pn-muted" id="gKakaoBody">불러오는 중…</div></section>' +
    '</div>' +
    pnFooterHtml(d) +
  '</div>';
}

/** 카카오톡 공식 채널 — 연결 전에는 개통 안내, 연결 후에는 바로가기. */
function pnKakaoFill(d) {
  var st = document.querySelector('#gKakaoState'), bd = document.querySelector('#gKakaoBody');
  if (!st || !bd) return;
  var k = (d && d.카카오채널) || {};
  var tel = pnCompany(d).전화;
  if (k.연결) {
    st.textContent = '연결됨';
    bd.innerHTML = '앱 사용이 어려우시면 카카오톡 공식 채널로도 문의하실 수 있어요.' +
      '<div class="pn-row" style="margin-top:8px"><a class="pn-btn primary" target="_blank" rel="noopener" href="' +
      esc(k.URL || ('https://pf.kakao.com/' + esc(k.ID))) + '">카카오톡 공식 채널 열기</a></div>';
  } else {
    st.textContent = '개통 준비 중';
    bd.innerHTML = '카카오톡 공식 채널을 준비하고 있어요. 급하시면 센터로 전화 주세요.' +
      (tel ? '<div class="pn-row" style="margin-top:8px"><a class="pn-btn" href="tel:' + esc(String(tel).replace(/[^0-9]/g, '')) + '">' + esc(tel) + ' 전화</a></div>' : '');
  }
}

function pnFooterHtml(d) {
  var co = pnCompany(d);
  return '<footer class="pn-foot">' +
    '<div class="pn-foot-t">' + esc(co.이름) + '</div>' +
    '<a class="pn-call" href="tel:' + esc(pnTel(co.전화)) + '">📞 ' + esc(co.전화) + '</a>' +
    '<div class="pn-foot-n">보호자 화면에는 이용 정보와 승인된 알림장만 보여 드립니다.</div>' +
    '<div class="pn-foot-v">PETKODONIA · v' + esc(v161Version()) + '</div>' +
  '</footer>';
}

/* ---------- 알림장 본문 ---------- */

function pnNoteHtml(d) {
  if (!d || !d.개체 || !d.개체.length) {
    return '<section class="pn-card pn-emptybig"><div class="pn-e-i">🐾</div>' +
      '<div><b>등록된 아이 정보가 없습니다.</b></div>' +
      '<div class="pn-muted">센터에 문의해 주시면 바로 연결해 드릴게요.</div>' +
      '<a class="pn-btn" href="tel:025122575">📞 02-512-2575</a></section>';
  }
  var dog = pnDogOf(d, PN.sel);
  PN.sel = dog.dog_id;
  var h = '';
  if (d.개체.length > 1) {
    h += '<div class="pn-dogs">' + d.개체.map(function (x) {
      return '<button class="pn-dog' + (x.dog_id === dog.dog_id ? ' on' : '') + '" data-pndog="' + esc(x.dog_id) + '">' +
        '<span class="pn-dog-a">' + (x.사진URL ? '<img src="' + esc(x.사진URL) + '" alt="">' : esc(initial(x.이름))) + '</span>' +
        esc(x.이름) + '</button>';
    }).join('') + '</div>';
  }
  if (d.미결제합계 && d.미결제합계.금액 > 0) {
    h += '<div class="pn-soft warn">미결제 ' + d.미결제합계.건수 + '건 · ' + money(d.미결제합계.금액) + '원' +
      '<span class="pn-muted"> · 결제 전 항목은 계속 유지돼요</span></div>';
  }
  h += pnHeroHtml(dog);
  h += pnCareHtml(dog);
  h += pnNoteCardsHtml(dog);
  h += pnTrackCardHtml(dog);
  h += pnNextCard(dog);
  h += pnBodyCard(dog);
  h += pnGroomHtml(dog);
  h += '<section class="pn-card" id="gBenefit"><div class="pn-h"><span class="pn-h-i">🎟</span>이용권 · 쿠폰' +
    '<span class="pn-h-sub" id="gBenefitSum"></span></div>' +
    '<div id="gBenefitBody" class="pn-muted">불러오는 중…</div></section>';
  h += '<section class="pn-card" id="gPays"><div class="pn-h"><span class="pn-h-i">🧾</span>결제 내역' +
    '<span class="pn-h-sub" id="gPaysSum"></span></div>' +
    '<div id="gPaysBody" class="pn-muted">불러오는 중…</div></section>';
  return h;
}

/* 히어로 — 우리 아이 사진 · 이름 · 오늘 상태 · 한 줄 인사 */
function pnHeroHtml(dog) {
  var t = pnTodayOf(dog), n = dog.이름;
  var st = pnStatusOf(dog);
  return '<section class="pn-hero">' +
    '<div class="pn-pic">' + (dog.사진URL ? '<img src="' + esc(dog.사진URL) + '" alt="' + esc(n) + '">' : '') +
      '<span class="pn-ini">' + esc(initial(n)) + '</span></div>' +
    '<div class="pn-hero-main">' +
      '<div class="pn-name">' + esc(n) + '</div>' +
      '<div class="pn-breed">' + esc(txtOr(dog.견종, '견종 미등록')) + (dog.체중구간 ? ' · ' + esc(dog.체중구간) + 'kg' : '') + '</div>' +
      '<div class="pn-badge ' + st.tone + '">' + esc(st.text) + '</div>' +
      (dog.현이용서비스 && dog.현이용서비스.length
        ? '<div class="pn-svc">' + dog.현이용서비스.map(function (s) { return '<span class="pn-chip">' + esc(s) + '</span>'; }).join('') + '</div>'
        : '') +
    '</div>' +
    '<div class="pn-greet">' + esc(pnGreeting(dog)) + '</div>' +
  '</section>';
}

function pnStatusOf(dog) {
  var t = pnTodayOf(dog), n = dog['내일등원'] || {};
  if (t.단계 === 'here') return { tone: 'here', text: '오늘 등원 중' + (t.입실 ? ' · ' + t.입실 : '') };
  if (t.단계 === 'home') return { tone: 'home', text: '귀가 완료' + (t.퇴원 ? ' · ' + t.퇴원 : '') };
  if (t.단계 === 'absent') return { tone: 'rest', text: '오늘 결석' };
  if (t.단계 === 'plan') return { tone: 'plan', text: '오늘 등원 예정' + (t.예정등원 ? ' · ' + t.예정등원 : '') };
  if (n['상태'] === '요청') return { tone: 'plan', text: '내일 등원 요청 접수' };
  if (n['상태'] === '예정') return { tone: 'plan', text: '내일 등원 예정' };
  if (n['상태'] === '결석') return { tone: 'rest', text: '내일 결석 요청됨' };
  return { tone: 'none', text: '오늘 등원 기록 없음' };
}

function pnGreeting(dog) {
  var t = pnTodayOf(dog), n = dog.이름;
  if (t.단계 === 'here') return '오늘 ' + n + ', 센터에서 즐겁게 지내고 있어요.';
  if (t.단계 === 'home') return '오늘 하루도 무사히 잘 보냈어요. 내일 또 만나요!';
  if (t.단계 === 'plan') return '오늘 ' + n + ' 등원 예정이에요. 기다리고 있을게요.';
  if (t.단계 === 'absent') return '오늘은 푹 쉬어가는 날이에요.';
  return n + '의 오늘 소식이 아직 없어요. 곧 전해 드릴게요.';
}

/* 오늘의 케어 — 영상피드 사진·영상 */
function pnCareHtml(dog) {
  var list = dog.오늘케어 || [];
  var h = '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">🎬</span>오늘의 케어' +
    '<span class="pn-h-sub">' + (list.length ? list.length + '컷' : '') + '</span></div>';
  if (!list.length) {
    h += '<div class="pn-soft">오늘 사진·영상은 아직 올라오지 않았어요. 촬영되면 이 자리에서 바로 보실 수 있어요.</div>';
  } else {
    h += '<div class="pn-gal">' + list.map(function (c, i) {
      var inner = (c.유형 === 'photo')
        ? '<img src="' + esc(c.URL) + '" alt="' + esc(c.slotLabel) + '" loading="lazy">'
        : '<video src="' + esc(c.URL) + '" muted playsinline preload="metadata"></video><span class="pn-play">▶</span>';
      return '<button class="pn-tile" data-pngal="' + i + '">' + inner +
        '<span class="pn-tile-lb">' + esc(c.slotLabel) + '</span></button>';
    }).join('') + '</div>';
    if (list.some(function (c) { return c.코멘트; })) {
      h += '<div class="pn-caps">' + list.filter(function (c) { return c.코멘트; }).map(function (c) {
        return '<div class="pn-cap"><b>' + esc(c.slotLabel) + '</b>' + esc(c.코멘트) +
          (c.선생님 ? '<span class="pn-who">' + esc(c.선생님) + ' 선생님</span>' : '') + '</div>';
      }).join('') + '</div>';
    }
  }
  return h + '</section>';
}

/* 선생님 케어노트 — 보호자 공개분만 */
function pnNoteCardsHtml(dog) {
  var list = dog.훈련사케어노트 || [];
  if (!list.length) return '';
  return '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">✉️</span>선생님의 케어노트' +
    '<span class="pn-h-sub">' + list.length + '통</span></div>' +
    list.map(function (c) {
      var items = c.항목 || {};
      var chips = Object.keys(items).filter(function (k) { return items[k]; }).map(function (k) {
        return '<span class="pn-chip sage">' + esc(k) + ' · ' + esc(items[k]) + '</span>';
      }).join('');
      return '<div class="pn-letter">' +
        '<div class="pn-letter-h"><b>' + esc(txtOr(c.작성, '선생님')) + '</b>' +
        '<span class="pn-muted">' + esc(pnMmdd(c.날짜)) + ' (' + esc(weekdayKo(c.날짜)) + ')</span></div>' +
        (c.메모 ? '<div class="pn-letter-b">' + esc(c.메모) + '</div>' : '') +
        (chips ? '<div class="pn-chips">' + chips + '</div>' : '') + '</div>';
    }).join('') + '</section>';
}

/* 오늘의 등·하원 (픽드랍 배차 + 인증샷) */
function pnTrackCardHtml(dog) {
  return '<section class="pn-card" id="pnTrackCard"><div class="pn-h"><span class="pn-h-i">🚐</span>오늘의 등·하원' +
    '<span class="pn-h-sub">20초마다 자동 확인</span></div>' +
    '<div id="pnTrack" class="pn-tl"><div class="pn-muted">배차 정보를 확인하는 중…</div></div>' +
    '<div id="gProof" class="pn-proofs"></div></section>';
}

function pnPaintTrack() {
  var box = document.querySelector('#pnTrack');
  if (!box) return;
  var d = GNOTE.data, dog = pnDogOf(d, PN.sel);
  if (!dog) { box.innerHTML = ''; return; }
  var t = pnTodayOf(dog);
  var banners = ((GNOTE.track && GNOTE.track.banners) || []).filter(function (b) { return b.dog_id === dog.dog_id; });
  var rows = [];
  /* 배차가 없으면 직접 등·하원 시각만 보여 준다(중복 표시 방지). */
  if (!banners.length) {
    if (t.입실) rows.push({ 유형: '등원', sub: '직접 등원 · ' + t.입실, done: true });
    if (t.퇴원) rows.push({ 유형: '하원', sub: '직접 하원 · ' + t.퇴원, done: true });
  }
  banners.forEach(function (b) {
    var done = b['상태'] === '완료';
    var move = !done && String(b.텍스트 || '').indexOf('이동 중') >= 0;
    var sub = [];
    if (b.회차) sub.push(b.회차);
    if (b.호차) sub.push(b.호차);
    if (done) { if (b.완료시각) sub.push(String(b.완료시각).substring(11, 16) || b.완료시각); }
    else if (b.ETA) sub.push('도착 예상 ' + String(b.ETA).substring(11, 16));
    if (!done && b.남은분) sub.push('약 ' + b.남은분 + '분');
    rows.push({ 유형: b.유형 === '드랍' ? '하원' : '등원', sub: sub.join(' · '), done: done, move: move, url: b.인증URL });
  });
  if (!rows.length) {
    box.innerHTML = '<div class="pn-soft">오늘은 등·하원 이용 기록이 아직 없어요.</div>';
  } else {
    box.innerHTML = rows.map(function (r) {
      return '<div class="pn-tl-row' + (r.done ? ' done' : '') + '">' +
        '<span class="pn-tl-dot' + (r.done ? ' on' : (r.move ? ' mv' : '')) + '"></span>' +
        '<div class="pn-tl-main"><div class="pn-tl-t">' + esc(r.유형) +
          '<span class="pn-chip ' + (r.done ? 'sage' : (r.move ? 'coral' : '')) + '">' + (r.done ? '완료' : (r.move ? '이동 중' : '배차')) + '</span></div>' +
          '<div class="pn-tl-s">' + esc(r.sub) + '</div></div>' +
        (r.url ? '<button class="pn-thumb" data-pnshot="' + esc(r.url) + '"><img src="' + esc(r.url) + '" alt="" loading="lazy"></button>' : '') +
      '</div>';
    }).join('');
  }
  /* 픽업·드랍 인증샷 — 최근 것만 (id=gProof 는 구버전 카드가 덧붙이지 않게 하는 자리표시) */
  var proofs = (dog.인증샷 || []).slice(0, 4);
  var pb = document.querySelector('#gProof');
  if (pb) {
    pb.innerHTML = proofs.length
      ? '<div class="pn-muted pn-proofs-lb">안심 인증샷</div><div class="pn-proofs-row">' + proofs.map(function (p) {
          return '<button class="pn-thumb" data-pnshot="' + esc(p.URL) + '"><img src="' + esc(p.URL) + '" alt="' + esc(p.유형) + '" loading="lazy">' +
            '<span class="pn-thumb-lb">' + esc(p.유형 || '') + '</span></button>';
        }).join('') + '</div>'
      : '';
  }
  /* 기록도 인증샷도 없는 날은 이 카드를 아예 접는다(빈 카드가 쌓이지 않게). */
  var card = document.querySelector('#pnTrackCard');
  if (card) card.classList.toggle('pn-hide', !rows.length && !proofs.length);
}

/* 내일 등원 요청 + 이용권 */
function pnNextCard(dog) {
  var n = dog['내일등원'] || {};
  if (!n['날짜']) return '';
  var st = n['상태'] || '없음';
  var vb = dog['등원바우처'] || {}, vlist = vb['유효'] || [];
  var auto = !!n['자동'];
  var blocked = !auto && !vlist.length && st === '없음';
  var tone = st === '요청' ? 'sage' : st === '결석' ? 'rest' : st === '예정' ? 'plan' : '';
  var label = st === '요청' ? '요청 접수' : st === '결석' ? '결석 요청됨'
    : st === '예정' ? (auto ? '등원 예정 · 자동' : '등원 예정') : '아직 신청 전';
  var id = dog.dog_id;
  var h = '<section class="pn-card pn-next"><div class="pn-h"><span class="pn-h-i">📅</span>내일 등원' +
    '<span class="pn-h-sub">' + esc(pnMmdd(n['날짜'])) + ' (' + esc(weekdayKo(n['날짜'])) + ')</span>' +
    '<span class="pn-badge sm ' + tone + '">' + esc(label) + '</span></div>';
  var body = '';
  if (st === '요청') body = '내일 등원을 요청했어요. 선생님이 확인하면 바로 알려드릴게요.';
  else if (st === '결석') body = '내일은 결석으로 접수돼 있어요. 등원으로 다시 요청할 수 있어요.';
  else if (st === '예정') body = auto ? '평일 매일등원으로 자동 배정되어 있어요. 필요하면 변경·결석을 요청하세요.' : '내일 등원이 예정되어 있어요.';
  else if (blocked) body = '이용권 잔여가 없어 지금은 바로 신청할 수 없어요. 선생님께 문의해 주세요.';
  else body = '버튼 한 번으로 내일 등원을 요청할 수 있어요.';
  h += '<div class="pn-next-b">' + esc(body) + '</div>';

  if (vlist.length) {
    h += '<div class="pn-chips">' + vlist.slice(0, 3).map(function (v) {
      return '<span class="pn-chip sage">' + esc(txtOr(v['서비스'], '이용권')) + ' ' + esc(v['잔여']) + '회' +
        (v['만료일'] ? ' · ' + esc(pnYmd(v['만료일'])) + '까지' : '') + '</span>';
    }).join('') + '</div>';
  } else if (auto) {
    h += '<div class="pn-chips"><span class="pn-chip">평일 매일등원 · 이용권 확인 없이 자동 배정</span></div>';
  }

  h += '<div class="pn-row pn-next-act">';
  if (blocked) {
    h += '<button class="pn-btn primary" data-pnchat="1">선생님께 문의하기</button>';
  } else if (st === '없음' || st === '결석') {
    h += '<button class="pn-btn primary" data-gsend="' + esc(id) + '">내일 등원 요청하기</button>' +
      '<button class="pn-btn ghost" data-greq="' + esc(id) + '">시간·픽드랍 지정</button>';
  } else {
    h += '<button class="pn-btn" data-greq="' + esc(id) + '">변경 · 결석 요청</button>';
  }
  h += '</div>';
  h += '<div class="pn-reqform" id="greqf_' + esc(id) + '" hidden>' +
    '<div class="pn-grid2">' +
      '<label class="pn-f"><span>등원</span><select data-gpick>' + optHtml(['직접 등원', '픽업 요청'], '직접 등원') + '</select></label>' +
      '<label class="pn-f"><span>픽업 회차</span><select data-gpickr>' + optHtml(G_PICK_ROUNDS, '1차 09:00') + '</select></label>' +
      '<label class="pn-f"><span>하원</span><select data-gdrop>' + optHtml(['직접 하원', '드랍 요청'], '직접 하원') + '</select></label>' +
      '<label class="pn-f"><span>드랍 회차</span><select data-gdropr>' + optHtml(G_DROP_ROUNDS, '1차 18:00') + '</select></label>' +
    '</div>' +
    '<label class="pn-f"><span>전달 메모</span><input type="text" data-gmemo placeholder="예: 내일은 조금 늦게 도착해요"></label>' +
    '<div class="pn-row"><button class="pn-btn primary" data-gsend="' + esc(id) + '">요청 보내기</button>' +
      '<button class="pn-btn ghost" data-gabs="' + esc(id) + '">내일 결석 요청</button></div>' +
  '</div>';
  return h + '</section>';
}

/* 이번 달 멍바디 요약 */
function pnBodyCard(dog) {
  var b = dog['멍바디'] || {};
  var list = b['기록'] || [];
  if (!list.length) return '';
  var last = b['최근'] || list[0] || {};
  var h = '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">🐾</span>이번 달 멍바디' +
    '<span class="pn-h-sub">' + esc(String(b['월'] || '').substring(5)) + '월 · ' + (b['건수'] || list.length) + '회</span></div>';
  h += '<div class="pn-body-top">' +
    (last['체중'] !== null && last['체중'] !== undefined ? '<div class="pn-big"><b>' + esc(last['체중']) + '</b><span>kg</span><i>체중</i></div>' : '') +
    (last['체온'] ? '<div class="pn-big"><b>' + esc(last['체온']) + '</b><span>℃</span><i>체온</i></div>' : '') +
    (last['판정'] ? '<div class="pn-big"><b class="pn-verdict ' + (String(last['판정']).indexOf('정상') >= 0 ? 'ok' : 'warn') + '">' + esc(last['판정']) + '</b><i>판정</i></div>' : '') +
  '</div>';
  h += '<div class="pn-body-list">' + list.map(function (r) {
    return '<div class="pn-body-row"><span class="pn-muted">' + esc(pnMmdd(r['날짜'])) + '</span>' +
      '<span>' + (r['체중'] !== null && r['체중'] !== undefined ? esc(r['체중']) + 'kg' : '') +
      (r['체온'] ? ' · ' + esc(r['체온']) + '℃' : '') + '</span>' +
      (r['판정'] ? '<span class="pn-chip ' + (String(r['판정']).indexOf('정상') >= 0 ? 'sage' : '') + '">' + esc(r['판정']) + '</span>' : '') +
    '</div>';
  }).join('') + '</div>';
  h += '<div class="pn-muted pn-note">체중·체온은 센터에서 같은 기준으로 매주 기록해요.</div>';
  return h + '</section>';
}

/* 미용 알림장 — v1.8.6: 다가오는 예약·지난 예약을 상태와 함께 */
function pnGroomHtml(dog) {
  var next = dog.다음미용예약, recs = dog.미용기록 || [];
  var sg = dog.펫살롱예약 || null;
  var up = (sg && sg.다가오는) || [];
  var past = (sg && sg.지난) || [];
  if (!next && !recs.length && !up.length && !past.length) return '';
  var h = '<section class="pn-card"><div class="pn-h"><span class="pn-h-i">✂️</span>펫살롱' +
    (next ? '<span class="pn-h-sub">다음 ' + esc(pnMmdd(next.날짜)) + ' ' + esc(next.시작 || '') + '</span>' : '') + '</div>';
  if (up.length) {
    h += '<div class="pn-groom-list">' + up.map(function (b) {
      var st = String(b.상태 || '');
      return '<div class="pn-groom-row">' +
        '<div class="pn-groom-when"><b>' + esc(pnMmdd(b.날짜)) + '</b><span>' + esc(b.요일 || weekdayKo(b.날짜)) + ' ' + esc(b.시작) + '~' + esc(b.종료) + '</span></div>' +
        '<div class="pn-groom-what">' + esc(b.메뉴 || '미용') + (b.옵션 && b.옵션.length ? ' + ' + esc(b.옵션.join(',')) : '') +
          '<span class="pn-muted">' + (b.미용사 ? esc(b.미용사) + ' · ' : '') + (b.최종가 ? money(b.최종가) + '원' : '') + '</span></div>' +
        '<span class="pn-chip ' + (st === '확정' ? 'sage' : st === '완료' ? 'sage' : '') + '">' + esc(st || '예약') + '</span></div>';
    }).join('') + '</div>';
    if (up[0].예약금) h += '<div class="pn-muted pn-note">예약금 ' + money(up[0].예약금) + '원 · 방문 전 안내드릴게요.</div>';
  } else if (next) {
    h += '<div class="pn-soft">' + esc(next.메뉴 || '미용') + (next.미용사 ? ' · ' + esc(next.미용사) : '') +
      (next.예약금 ? ' · 예약금 ' + money(next.예약금) + '원' : '') + '</div>';
  }
  if (past.length) {
    h += '<details class="pn-acc"><summary>지난 예약 ' + past.length + '건</summary>' + past.map(function (b) {
      return '<div class="pn-groom-row"><div class="pn-groom-when"><b>' + esc(pnMmdd(b.날짜)) + '</b><span>' + esc(b.시작 || '') + '</span></div>' +
        '<div class="pn-groom-what">' + esc(b.메뉴 || '미용') + '<span class="pn-muted">' + (b.미용사 ? esc(b.미용사) : '') + '</span></div>' +
        '<span class="pn-chip">' + esc(b.상태 || '') + '</span></div>';
    }).join('') + '</details>';
  }
  if (recs.length) {
    h += '<details class="pn-acc"><summary>지난 미용 기록 ' + recs.length + '건</summary>' + recs.map(function (r) {
      return '<div class="pn-groom"><div class="pn-groom-t">' + esc(pnMmdd(r.날짜)) + ' · ' + esc(r.메뉴) + '</div>' +
        (r.beforeURL || r.afterURL ? '<div class="pn-ba">' +
          (r.beforeURL ? '<figure><img src="' + esc(r.beforeURL) + '" alt="before" loading="lazy"><figcaption>Before</figcaption></figure>' : '') +
          (r.afterURL ? '<figure><img src="' + esc(r.afterURL) + '" alt="after" loading="lazy"><figcaption>After</figcaption></figure>' : '') +
        '</div>' : '') +
        (r.코멘트 ? '<div class="pn-letter-b">' + esc(r.코멘트) + '</div>' : '') + '</div>';
    }).join('') + '</details>';
  }
  return h + '</section>';
}

/* ---------- 바인딩 ---------- */

function pnBindNote() {
  var box = document.querySelector('#gTabNote');
  if (!box || box.__pnBound) { pnPaintTrack(); return; }
  box.__pnBound = true;
  box.addEventListener('click', function (e) {
    var dg = e.target.closest('[data-pndog]');
    if (dg) {
      PN.sel = dg.getAttribute('data-pndog');
      box.innerHTML = pnNoteHtml(GNOTE.data);
      pnPaintTrack();
      if (typeof v161GuardianBenefits === 'function') v161GuardianBenefits();
      if (typeof v161GuardianPays === 'function') v161GuardianPays();
      window.scrollTo(0, 0);
      return;
    }
    var gal = e.target.closest('[data-pngal]');
    if (gal) {
      var dog = pnDogOf(GNOTE.data, PN.sel);
      pnLightbox(galItems(dog), +gal.getAttribute('data-pngal'));
      return;
    }
    var shot = e.target.closest('[data-pnshot]');
    if (shot) { pnLightbox([{ 유형: 'photo', URL: shot.getAttribute('data-pnshot'), label: '인증샷' }], 0); return; }
    var ch = e.target.closest('[data-pnchat]');
    if (ch) { v161GuardianTab('chat'); return; }
  });
  pnPaintTrack();
}

function galItems(dog) {
  return ((dog && dog.오늘케어) || []).map(function (c) {
    return { 유형: c.유형, URL: c.URL, label: c.slotLabel, 코멘트: c.코멘트, 선생님: c.선생님 };
  });
}

function pnLightbox(items, idx) {
  if (!items || !items.length) return;
  var it = items[((idx % items.length) + items.length) % items.length];
  var media = (it.유형 === 'photo')
    ? '<img class="pn-lb-img" src="' + esc(it.URL) + '" alt="">'
    : '<video class="pn-lb-img" src="' + esc(it.URL) + '" controls playsinline autoplay></video>';
  var nav = items.length > 1 ? '<button class="pn-btn ghost" data-pnlb="' + (idx - 1) + '">◀</button>' +
    '<span class="pn-muted">' + (idx + 1) + ' / ' + items.length + '</span>' +
    '<button class="pn-btn ghost" data-pnlb="' + (idx + 1) + '">▶</button>' : '';
  var html = '<div class="pn-lb">' + media +
    '<div class="pn-lb-cap"><b>' + esc(it.label || '') + '</b>' + (it.코멘트 ? '<div>' + esc(it.코멘트) + '</div>' : '') +
    (it.선생님 ? '<span class="pn-who">' + esc(it.선생님) + ' 선생님</span>' : '') + '</div>' +
    '<div class="pn-lb-act">' + nav + '<button class="pn-btn" id="pnLbX">닫기</button></div></div>';
  modal(html, 'pn-lb-modal');
  var x = document.querySelector('#pnLbX'); if (x) x.onclick = closeModal;
  var bs = document.querySelectorAll('[data-pnlb]');
  for (var i = 0; i < bs.length; i++) {
    bs[i].onclick = function () { pnLightbox(items, +this.getAttribute('data-pnlb')); };
  }
}

/* ---------- 픽드랍 실시간(20초) ---------- */
function pnTrackLoop() {
  pnTrack();
  if (GTRACK.timer) clearInterval(GTRACK.timer);
  GTRACK.timer = setInterval(function () {
    if ((location.hash || '').indexOf('#/guardian') !== 0) { clearInterval(GTRACK.timer); GTRACK.timer = null; return; }
    pnTrack();
  }, 20000);
}
function pnTrack() {
  api('gtrack', { g: GNOTE.tok }).then(function (d) {
    GNOTE.track = d || { banners: [] };
    pnPaintTrack();
  }).catch(function () { pnPaintTrack(); });
}


/* ---------------- v1.8.6 보호자 알림(펫살롱 예약) ----------------
 * guardian_notices 를 60초마다 폴링해 배지·목록으로 보여 주고, 새 알림은 브라우저 알림으로 띄운다.
 * 백엔드 v1.8.6 이 아직 아니면(없는 action) 조용히 감춘다 — 화면을 방해하지 않는다.
 */
var GNOTIF = { tok: '', timer: null, ok: false, last: '', list: [], permAsked: false };

function gNotifStart(tok) {
  GNOTIF.tok = tok;
  try { GNOTIF.last = localStorage.getItem('petko_gnotif_last_' + String(tok).slice(-12)) || ''; } catch (e) { }
  gNotifPoll();
  if (GNOTIF.timer) clearInterval(GNOTIF.timer);
  GNOTIF.timer = setInterval(function () {
    if ((location.hash || '').indexOf('#/guardian') !== 0) { clearInterval(GNOTIF.timer); GNOTIF.timer = null; return; }
    gNotifPoll();
  }, 60000);
}

function gNotifPoll() {
  if (!GNOTIF.tok) return;
  api('guardian_notices', { g: GNOTIF.tok }).then(function (d) {
    GNOTIF.ok = true;
    GNOTIF.list = (d && d.알림) || [];
    var bell = document.querySelector('#gBell');
    var n = (d && d.안읽음) || 0;
    if (bell) {
      bell.hidden = false;
      var badge = document.querySelector('#gBellN');
      if (badge) badge.textContent = n > 9 ? '9+' : (n ? String(n) : '');
      bell.classList.toggle('on', n > 0);
    }
    /* 새 알림 → 브라우저 알림(한 번에 최신 1건) */
    var top = GNOTIF.list[0];
    if (top && !top.읽음 && top.알림_id !== GNOTIF.last) {
      if (GNOTIF.last) gNotifNotify(top);
      GNOTIF.last = top.알림_id;
      try { localStorage.setItem('petko_gnotif_last_' + String(GNOTIF.tok).slice(-12), GNOTIF.last); } catch (e) { }
    }
  }).catch(function () {
    if (GNOTIF.ok) return;
    var bell = document.querySelector('#gBell');
    if (bell) bell.hidden = true;
    if (GNOTIF.timer) { clearInterval(GNOTIF.timer); GNOTIF.timer = null; }
  });
}

function gNotifNotify(item) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var n = new Notification(item.제목 || '펫코도니아', { body: item.본문 || '', icon: 'icons/coby-assistant.png', tag: item.알림_id });
    n.onclick = function () { window.focus(); gNotifOpen(); n.close(); };
  } catch (e) { }
}

function gNotifOpen() {
  var list = GNOTIF.list || [];
  var html = '<h3>알림</h3><div class="muted">펫살롱 예약 소식이 도착하면 여기에 쌓입니다.</div>';
  html += list.length ? '<div class="gnotif-list">' + list.map(function (x) {
    return '<div class="gnotif-item' + (x.읽음 ? '' : ' unread') + '">' +
      '<div class="gnotif-t">' + esc(x.제목 || '') + '</div>' +
      '<div class="gnotif-b">' + esc(x.본문 || '').replace(/\n/g, '<br>') + '</div>' +
      '<div class="gnotif-d">' + esc(String(x.시각 || '').substring(5, 16)) + '</div></div>';
  }).join('') + '</div>' : '<div class="empty">아직 알림이 없습니다.</div>';
  html += '<div class="foot"><button class="btn" id="gnX">닫기</button>' +
    (list.length ? '<button class="btn primary" id="gnRead">모두 읽음</button>' : '') + '</div>';
  modal(html);
  $('#gnX').onclick = closeModal;
  if ($('#gnRead')) $('#gnRead').onclick = function () {
    guard(api('guardian_notices_read', { g: GNOTIF.tok })).then(function () {
      GNOTIF.list.forEach(function (x) { x.읽음 = true; });
      closeModal();
      gNotifPoll();
    });
  };
}

/** 벨을 처음 누르면 브라우저 알림 권한을 한 번만 묻는다(사용자 손짓 안에서). */
function gNotifAskPermission() {
  try {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default' && !GNOTIF.permAsked) {
      GNOTIF.permAsked = true;
      Notification.requestPermission();
    }
  } catch (e) { }
}

/* ---------- 화면 진입 ---------- */
function v161GuardianView(tok) {
  GNOTE.tok = tok;
  document.body.setAttribute('data-app', 'guardian');
  try { var tm = document.querySelector('meta[name="theme-color"]'); if (tm) tm.setAttribute('content', '#FBF9F6'); } catch (e) { }
  $('#hdr').hidden = true; $('#side').hidden = true; $('#tabs').hidden = true;
  var v = $('#view');
  v.hidden = false;
  v.innerHTML = '<div class="pn-wrap"><div class="pn-load"><div class="pn-load-m">PETKODONIA</div>' +
    '<div class="pn-muted">오늘 알림장을 준비하고 있어요…</div></div></div>';
  api('guardian', { g: tok }).then(function (d) {
    GNOTE.data = d;
    PN.sel = (d.개체 && d.개체.length) ? (pnDogOf(d, PN.sel) || d.개체[0]).dog_id : '';
    v.innerHTML = pnShellHtml(d);
    var gb = document.querySelector('#gGuide'); if (gb) gb.onclick = v161GuideOpen;
    var gbell = document.querySelector('#gBell');
    if (gbell) gbell.onclick = function () { gNotifAskPermission(); gNotifPoll(); gNotifOpen(); };
    var gi = document.querySelector('#gInstall'); if (gi) gi.onclick = v161InstallGuide;
    var tabs = document.querySelectorAll('[data-gtab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].onclick = function () { v161GuardianTab(this.getAttribute('data-gtab')); };
    }
    pnBindNote();
    gNotifStart(tok);   /* v1.8.6 — 알림 폴링을 먼저 걸어 벨이 빨리 뜨게(다른 호출 뒤로 밀리지 않도록) */
    if (typeof gReqBind === 'function') gReqBind(tok);
    v161GuardianStore();
    pnTrackLoop();
    v161GuardianBenefits();
    v161GuardianPays();
    v161GuardianChat(true);
    pnKakaoFill(d);
    if (GNOTE.timer) clearInterval(GNOTE.timer);
    GNOTE.timer = setInterval(function () {
      if ((location.hash || '').indexOf('#/guardian') !== 0) { clearInterval(GNOTE.timer); GNOTE.timer = null; return; }
      v161GuardianChat(false);
    }, 8000);
  }).catch(function (e) {
    v.innerHTML = '<div class="pn-wrap"><section class="pn-card pn-emptybig"><div class="pn-e-i">🌿</div>' +
      '<div><b>' + esc(e.message) + '</b></div>' +
      '<div class="pn-muted">링크가 만료되었다면 센터에 다시 요청해 주세요.</div>' +
      '<a class="pn-btn" href="tel:025122575">📞 02-512-2575</a></section></div>';
  });
}


function v161GuardianTab(key) {
  var map = { note: '#gTabNote', store: '#gTabStore', chat: '#gChatBox' };
  for (var k in map) {
    if (!map.hasOwnProperty(k)) continue;
    var el = document.querySelector(map[k]);
    if (el) el.hidden = (k !== key);
  }
  var tabs = document.querySelectorAll('[data-gtab]');
  for (var i = 0; i < tabs.length; i++) {
    if (tabs[i].getAttribute('data-gtab') === key) tabs[i].classList.add('on'); else tabs[i].classList.remove('on');
  }
  if (key === 'store') v161GuardianPb();
  if (key === 'chat') v161GuardianChat(false);
}

/* ---------------- 실시간 픽드랍 안내 배너 ---------------- */

var GTRACK = { timer: null };

function v161GuardianTrackLoop() {
  v161GuardianTrack();
  if (GTRACK.timer) clearInterval(GTRACK.timer);
  GTRACK.timer = setInterval(function () {
    if ((location.hash || '').indexOf('#/guardian') !== 0) { clearInterval(GTRACK.timer); GTRACK.timer = null; return; }
    v161GuardianTrack();
  }, 20000);
}

function v161GuardianTrack() {
  api('gtrack', { g: GNOTE.tok }).then(function (d) {
    var box = document.querySelector('#gTrack');
    if (!box) return;
    var list = (d && d.banners) || [];
    if (!list.length) { box.innerHTML = ''; return; }
    var html = '';
    list.forEach(function (b) {
      var done = b.상태 === '완료';
      html += '<div class="g-track' + (done ? ' done' : '') + '">' +
        '<div class="gt-main"><div class="gt-t">' + esc(b.텍스트) + '</div>' +
        '<div class="muted">' + esc(b.개체) + ' · ' + esc(b.회차) + ' ' + esc(b.유형) +
        (b.남은km !== null && b.남은km !== undefined ? ' · 약 ' + b.남은km + 'km' : '') + '</div></div>' +
        (b.인증URL ? '<img class="gt-shot" src="' + esc(b.인증URL) + '" alt="인증샷" loading="lazy">' : '') +
        '</div>';
    });
    box.innerHTML = html;
  }).catch(function () { });
}

/* ---------------- 스토어 ---------------- */

var GSTORE = { items: [], cat: '전체', data: null };

function v161GuardianStore() {
  api('gstore', { g: GNOTE.tok }).then(function (d) {
    if (!d) return;
    GSTORE.data = d; GSTORE.items = d.items || [];
    var cnt = document.querySelector('#gStoreCount');
    if (cnt) cnt.textContent = d.total + '개';
    var cats = [['전체', GSTORE.items.length], ['간식', d.categories['간식'] || 0], ['케어', d.categories['케어'] || 0], ['용품', d.categories['용품'] || 0], ['콜라보', d.categories['콜라보'] || 0]];
    var box = document.querySelector('#gStoreCats');
    if (box) {
      box.innerHTML = cats.map(function (c) { return '<button class="btn sm' + (GSTORE.cat === c[0] ? ' primary' : '') + '" data-gcat="' + esc(c[0]) + '">' + esc(c[0]) + ' ' + c[1] + '</button>'; }).join('');
      var btns = document.querySelectorAll('[data-gcat]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].onclick = function () { GSTORE.cat = this.getAttribute('data-gcat'); v161StorePaint(); v161GuardianStoreCats(); };
      }
    }
    v161StorePaint();
  }).catch(function (e) {
    var box = document.querySelector('#gStoreList');
    if (box) box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
  });
}

function v161GuardianStoreCats() {
  var cats = [['전체', GSTORE.items.length], ['간식', 0], ['케어', 0], ['용품', 0], ['콜라보', 0]];
  for (var i = 0; i < GSTORE.items.length; i++) {
    var c = GSTORE.items[i].category;
    for (var j = 0; j < cats.length; j++) if (cats[j][0] === c) cats[j][1]++;
  }
  var box = document.querySelector('#gStoreCats');
  if (!box) return;
  box.innerHTML = cats.map(function (c) { return '<button class="btn sm' + (GSTORE.cat === c[0] ? ' primary' : '') + '" data-gcat="' + esc(c[0]) + '">' + esc(c[0]) + ' ' + c[1] + '</button>'; }).join('');
  var btns = document.querySelectorAll('[data-gcat]');
  for (var k = 0; k < btns.length; k++) btns[k].onclick = function () { GSTORE.cat = this.getAttribute('data-gcat'); v161StorePaint(); v161GuardianStoreCats(); };
}

function v161StorePaint() {
  var box = document.querySelector('#gStoreList');
  if (!box) return;
  var list = GSTORE.items.filter(function (x) { return GSTORE.cat === '전체' || x.category === GSTORE.cat; });
  if (!list.length) { box.innerHTML = '<div class="empty">이 카테고리에 등록된 상품이 없습니다.</div>'; return; }
  var html = '';
  list.forEach(function (it) {
    var discount = it.할인율 > 0 ? '<span class="pb-off">' + it.할인율 + '%</span>' : '';
    var price = it.할인율 > 0 && it.정가 > it.판매가 ? '<s class="muted">' + money(it.정가) + '</s> <b>' + money(it.판매가) + '원</b>' : '<b>' + money(it.판매가) + '원</b>';
    html += '<div class="pb-card store-card">' +
      '<div class="pb-kind">' + esc(it.category) + (it.협업브랜드 ? ' · ' + esc(it.협업브랜드) : '') + discount + '</div>' +
      (it.이미지URL ? '<img src="' + esc(it.이미지URL) + '" alt="">' : '') +
      '<b>' + esc(it.품목명) + '</b><div class="muted">' + esc(it.규격 || '') + (it.현재고 !== null ? ' · 재고 ' + it.현재고 : '') + '</div>' +
      '<div class="pb-price">' + price + '</div>' +
      (it.배너 ? '<div class="pb-banner">' + esc(it.배너) + '</div>' : '') +
      (it.추천문구 ? '<div class="muted">' + esc(it.추천문구) + '</div>' : '') +
      '<div class="row" style="margin-top:6px">' +
      (it.외부링크 ? '<a class="btn sm primary" data-glink="' + esc(it.sku) + '" href="' + esc(it.외부링크) + '" target="_blank" rel="noopener">콜라보 보기</a>' : '') +
      '<button class="btn sm" data-gcart="' + esc(it.sku) + '">장바구니 담기</button></div></div>';
  });
  box.innerHTML = html;
  var btns = document.querySelectorAll('#gStoreList [data-gcart]');
  for (var i = 0; i < btns.length; i++) {
    btns[i].onclick = function () { gstoreAdd(this.getAttribute('data-gcart'), '장바구니'); };
  }
  var links = document.querySelectorAll('#gStoreList [data-glink]');
  for (var j = 0; j < links.length; j++) {
    links[j].onclick = function () { gstoreAdd(this.getAttribute('data-glink'), '콜라보클릭'); };
  }
}

function gstoreAdd(sku, type) {
  var dogId = '';
  if (GNOTE.data && GNOTE.data.개체 && GNOTE.data.개체.length) dogId = GNOTE.data.개체[0].dog_id;
  api('gstore_act', { g: GNOTE.tok, sku: sku, dog_id: dogId, 유형: type }).catch(function () { });
  if (type !== '장바구니') return;
  guard(api('guardian_cart', { g: GNOTE.tok, sku: sku, dog_id: dogId })).then(function (r) {
    toast(r.항목명 + '을(를) 담았습니다 · 선생님이 결제 링크를 보내드립니다');
  });
}

/* ---------------- 날씨(무료 Open-Meteo) ---------------- */

function v161Weather(force) {
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem('petko_wx') || 'null'); } catch (e) { cached = null; }
  if (!force && cached && cached.at && (Date.now() - cached.at) < 30 * 60 * 1000) {
    GNOTE.weather = cached.v; return Promise.resolve(cached.v);
  }
  var lat = 37.5125, lng = 127.0351;
  if (typeof fetch !== 'function') return Promise.resolve({});
  var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng +
    '&current=temperature_2m,relative_humidity_2m,weather_code,precipitation&timezone=Asia%2FSeoul';
  var air = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lat + '&longitude=' + lng +
    '&current=pm10,pm2_5&timezone=Asia%2FSeoul';
  return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
    var c = (j && j.current) || {};
    var v = { temp: c.temperature_2m, humidity: c.relative_humidity_2m, code: c.weather_code, rain: (c.precipitation || 0) > 0 };
    return fetch(air).then(function (r2) { return r2.json(); }).then(function (a2) {
      var ac = (a2 && a2.current) || {};
      v.pm10 = ac.pm10; v.pm25 = ac.pm2_5;
      return v;
    }).catch(function () { return v; });
  }).then(function (v) {
    GNOTE.weather = v;
    try { localStorage.setItem('petko_wx', JSON.stringify({ at: Date.now(), v: v })); } catch (e2) { }
    return v;
  }).catch(function () { return {}; });
}

function v161WxText(w) {
  if (!w) return '';
  var t = (w.temp === undefined || w.temp === null) ? '' : Math.round(w.temp) + '°';
  var bits = [];
  if (w.rain) bits.push('강수');
  if (w.pm10 !== undefined && w.pm10 !== null) bits.push('PM10 ' + Math.round(w.pm10));
  return [t]. concat(bits).filter(Boolean).join(' · ');
}

/* ---------------- PB 추천 ---------------- */

function v161GuardianPb() {
  var d = GNOTE.data;
  if (!d || !d.개체 || !d.개체.length) return;
  v161Weather(false).then(function (w) {
    var dogs = d.개체;
    var jobs = dogs.map(function (dog) {
      return api('gpb', { g: GNOTE.tok, dog_id: dog.dog_id, wx: w || {} }).then(function (r) { return { dog: dog, r: r }; }).catch(function () { return null; });
    });
    Promise.all(jobs).then(function (list) {
      var box = document.querySelector('#gPbList');
      if (!box) return;
      var html = '<div class="muted" style="margin-bottom:8px">' + esc(v161WxText(w)) + (v161WxText(w) ? ' 기준' : '') + '</div>';
      var wt = document.querySelector('#gWxText'); if (wt) wt.textContent = v161WxText(w);
      var any = false;
      list.forEach(function (x) {
        if (!x || !x.r || !x.r.items || !x.r.items.length) return;
        any = true;
        html += '<div class="pb-dog"><div class="pb-dog-t"><b>' + esc(x.dog.이름) + '</b> <span class="muted">' + esc(x.r.dog.견종 || '') +
          (x.r.dog.연령대 ? ' · ' + esc(x.r.dog.연령대) : '') + '</span></div><div class="pb-cards">';
        x.r.items.forEach(function (it) {
          html += '<div class="pb-card"><div class="pb-kind">' + esc(it.구분) + (it.협업브랜드 ? ' · ' + esc(it.협업브랜드) : '') + '</div>' +
            (it.이미지URL ? '<img src="' + esc(it.이미지URL) + '" alt="">' : '') +
            '<b>' + esc(it.품목명) + '</b><div class="pb-price">' + money(it.판매가) + '원</div>' +
            (it.배너 ? '<div class="pb-banner">' + esc(it.배너) + '</div>' : '') +
            (it.이유 && it.이유.length ? '<div class="pb-why">' + it.이유.map(function (y) { return '<span class="chip mini">' + esc(y) + '</span>'; }).join('') + '</div>' : '') +
            '<div class="row" style="margin-top:6px">' +
            (it.외부링크 ? '<a class="btn sm primary" data-grlink="' + esc(it.sku) + '" href="' + esc(it.외부링크) + '" target="_blank" rel="noopener">콜라보 보기</a>' : '') +
            '<button class="btn sm" data-gcart="' + esc(it.sku) + '" data-gdog="' + esc(x.dog.dog_id) + '">장바구니 담기</button>' +
            '</div></div>';
        });
        html += '</div></div>';
      });
      if (!any) html += '<div class="empty">오늘 조건에 맞는 추천 상품이 아직 없습니다. 선생님이 곧 추가할 예정입니다.</div>';
      box.innerHTML = html;
      var btns = document.querySelectorAll('[data-gcart]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].onclick = function () {
          var sku = this.getAttribute('data-gcart'), dog = this.getAttribute('data-gdog');
          api('gstore_act', { g: GNOTE.tok, sku: sku, dog_id: dog, 유형: '추천담기' }).catch(function () { });
          guard(api('guardian_cart', { g: GNOTE.tok, sku: sku, dog_id: dog })).then(function (r) {
            toast(r.항목명 + '을(를) 담았습니다 · 선생님이 결제 링크를 보내드립니다');
          });
        };
      }
      var rlinks = document.querySelectorAll('[data-grlink]');
      for (var r = 0; r < rlinks.length; r++) {
        rlinks[r].onclick = function () {
          api('gstore_act', { g: GNOTE.tok, sku: this.getAttribute('data-grlink'), 유형: '추천클릭' }).catch(function () { });
        };
      }
    });
  });
}

/* ---------------- 바우처 · 쿠폰 · 결제 상세 ---------------- */

function v161GuardianBenefits() {
  api('gvouchers', { g: GNOTE.tok }).then(function (v) {
    api('gcoupons', { g: GNOTE.tok, mark: 1 }).then(function (c) {
      var box = document.querySelector('#gBenefitBody');
      if (!box) return;
      var vs = (v && v.items) || [], cs = (c && c.items) || [];
      var sum = document.querySelector('#gBenefitSum');
      if (sum) sum.textContent = (c && c.새쿠폰 ? '새 쿠폰 ' + c.새쿠폰 + ' · ' : '') + '사용가능 쿠폰 ' + ((c && c.사용가능) || 0);
      var html = '';
      var live = vs.filter(function (x) { return x.상태 === '사용중'; });
      html += '<div class="muted" style="margin:4px 0">바우처 잔여</div>';
      if (!live.length) html += '<div class="empty">등록된 바우처가 없습니다.</div>';
      else html += '<div class="row">' + live.map(function (x) {
        return '<span class="chip ' + (x.경고 ? 'warn' : 'ok') + '">' + esc(x.개체) + ' · ' + esc(x.서비스) + ' ' + x.잔여 + '/' + x.총횟수 + '회' +
          (x.만료일 ? ' · ~' + esc(pnYmd(x.만료일)) : '') + '</span>';
      }).join('') + '</div>';
      html += '<div class="muted" style="margin:8px 0 4px">쿠폰함</div>';
      var usable = cs.filter(function (x) { return x.상태 === '발행'; });
      if (!usable.length) html += '<div class="empty">사용할 수 있는 쿠폰이 없습니다.</div>';
      else html += '<div class="row">' + usable.map(function (x) {
        return '<span class="chip ok">🏷 ' + esc(x.명칭) + ' · ' + esc(x.할인표시) + ' · ' + esc(x.만료일) + '까지</span>';
      }).join('') + '</div>';
      box.innerHTML = html;
    }).catch(function () { });
  }).catch(function () { });
}

function v161GuardianPays() {
  api('gpays', { g: GNOTE.tok }).then(function (d) {
    var box = document.querySelector('#gPaysBody');
    if (!box) return;
    var items = (d && d.items) || [];
    var sum = document.querySelector('#gPaysSum');
    if (sum) sum.textContent = items.length ? items.length + '건' : '';
    if (!items.length) { box.innerHTML = '<div class="empty">결제 내역이 없습니다.</div>'; return; }
    var html = '';
    items.slice(0, 6).forEach(function (p) {
      html += '<div class="gp-row"><div class="row"><b>' + esc(String(p.결제시각 || p.날짜).substring(0, 16)) + '</b>' +
        '<span class="chip mini">' + esc(p.결제수단) + '</span><span class="spacer"></span>' +
        '<b>' + money(p.최종결제액) + '원</b></div>' +
        '<div class="muted">정가 ' + money(p.정가합계) + ' · 할인 ' + money(p.할인액) + '원</div>' +
        payItemsHtml(p.항목) + '</div>';
    });
    box.innerHTML = html;
  }).catch(function () { });
}

/* ---------------- 보호자 채팅 ---------------- */

function v161GuardianChat(first) {
  if (!GNOTE.tok) return;
  api('gchat', { g: GNOTE.tok, after: first ? '' : GNOTE.lastTs, mark: 1 }).then(function (d) {
    if (!d) return;
    var st = document.querySelector('#gChatState');
    if (st) st.textContent = '실시간 연결';
    var box = document.querySelector('#gChatMsgs');
    if (!box) return;
    var msgs = d.messages || [];
    if (first) {
      GNOTE.lastTs = msgs.length ? msgs[msgs.length - 1].시각 : '';
      box.innerHTML = msgs.length ? msgs.map(v161MsgHtml).join('') : '<div class="empty">선생님께 궁금한 점을 남겨 보세요.</div>';
    } else if (msgs.length) {
      GNOTE.lastTs = msgs[msgs.length - 1].시각;
      if (box.querySelector('.empty')) box.innerHTML = '';
      for (var i = 0; i < msgs.length; i++) box.insertAdjacentHTML('beforeend', v161MsgHtml(msgs[i]));
    }
    var send = document.querySelector('#gChatSend');
    if (send && !send._bound) {
      send._bound = true;
      send.onclick = function () {
        var ta = document.querySelector('#gChatBody');
        if (!ta || !ta.value.trim()) return;
        var body = ta.value.trim(); ta.value = '';
        guard(api('gchat_send', { g: GNOTE.tok, 본문: body })).then(function () { v161GuardianChat(false); });
      };
    }
  }).catch(function () {
    var st = document.querySelector('#gChatState');
    if (st) st.textContent = '연결 지연';
  });
}

/* ---------------- 고객용 이용 가이드 ---------------- */

var V161_GUIDE = [
  { id: 'g-timeline', title: '오늘 하루 타임라인 · 영상피드 영상', icon: '🎬', link: '#gNoteBody',
    desc: '오늘 아이가 어떤 활동을 했는지, 선생님이 남긴 영상·사진과 말풍선 코멘트를 시간 순서로 봅니다.',
    why: '보호자가 가장 궁금한 것은 “오늘 우리 아이가 어땠는지”입니다. 하루 흐름과 선생님의 말을 한 화면에 모았습니다.',
    use: ['위 알림장에서 아이를 고릅니다.', '선생님 말풍선과 영상피드(영상 1·2, 훈련, 식사) 기록을 확인합니다.', '영상은 승인된 것만 보호자에게 공개됩니다.'] },
  { id: 'g-body', title: '멍바디 건강체크 · 특이사항', icon: '🐾', link: '#gNoteBody',
    desc: '체중·체온·심박·호흡과 그날의 판정, 특이사항을 확인합니다.',
    why: '집에서 놓치기 쉬운 작은 변화를 센터에서 매일 같은 기준으로 기록해 보호자와 공유합니다.',
    use: ['알림장의 멍바디 기록을 확인합니다.', '이상이 있으면 선생님이 이슈로 남기고 알림을 보냅니다.', '궁금한 점은 아래 채팅으로 바로 물어보세요.'] },
  { id: 'g-salon', title: '펫살롱 예약 · 모바일 동의서', icon: '✂️', link: '#gNoteBody',
    desc: '다음 미용 예약과 Before/After 기록을 보고, 미용 동의서를 휴대폰에서 서명합니다.',
    why: '종이 동의서는 잃어버리기 쉽습니다. 예약과 동의를 같은 링크에서 끝내도록 했습니다.',
    use: ['다음 미용 예약 날짜·메뉴를 확인합니다.', '동의서 링크를 받으면 손가락으로 서명합니다.', '미용 후 Before/After 사진과 코멘트를 확인합니다.'] },
  { id: 'g-pb', title: '맞춤 추천 · 장바구니 통합결제', icon: '🛍', link: '#gPbBox',
    desc: '아이의 견종·나이·건강 상태와 오늘 날씨에 맞는 PB·온라인 콜라보 상품을 추천합니다.',
    why: '모두에게 같은 광고를 보내지 않습니다. 우리 아이에게 필요한 것만 골라 보여 드립니다.',
    use: ['[오늘 우리 아이 맞춤 추천] 카드를 봅니다.', '[장바구니 담기]를 누르면 선생님이 결제 링크를 보내드립니다.', '콜라보 상품은 [콜라보 보기]로 브랜드 페이지에서 바로 결제합니다.'] },
  { id: 'g-chat', title: '실시간 보호자 상담 채팅', icon: '💬', link: '#gChatBox',
    desc: '선생님과 1:1로 대화하고, 추천 상품·동의서·리포트·결제 링크 카드를 받습니다.',
    why: '전화가 어려운 시간에도 바로 물어볼 수 있게 했습니다. 대화는 센터 상담 기록으로 남습니다.',
    use: ['맨 아래 [선생님과 상담 채팅]에 메시지를 씁니다.', '선생님이 보낸 카드에서 상품·동의서·결제로 이동합니다.', '답장은 자동으로 새로 고쳐집니다.'] },
  { id: 'g-benefit', title: '바우처(회차권) · 쿠폰 혜택', icon: '🎟', link: '#gBenefit',
    desc: '남은 회차권 횟수와 보유 쿠폰을 확인하고, 결제할 때 쿠폰을 바로 적용받습니다.',
    why: '횟수가 얼마나 남았는지, 쓸 수 있는 쿠폰이 있는지 모르면 혜택을 놓칩니다. 알림장 첫 화면에 모아 두었습니다.',
    use: ['[바우처 · 쿠폰 혜택]에서 잔여 횟수와 쿠폰을 확인합니다.', '결제할 때 선생님께 쿠폰 코드를 말하거나 앱에서 적용을 요청합니다.', '잔여가 2회 이하이면 재결제 안내를 드립니다.'] },
  { id: 'g-install', title: '아이폰 · 안드로이드 홈 화면 앱', icon: '📱', link: '#gInstall',
    desc: '링크를 홈 화면에 추가하면 주소창 없이 앱처럼 열립니다.',
    why: '앱스토어 설치 없이도 매일 쓰는 알림장을 앱처럼 쓰실 수 있게 했습니다.',
    use: ['아이폰 사파리: 아래 [공유] → [홈 화면에 추가].', '안드로이드 크롬: 오른쪽 위 ⋮ → [홈 화면에 추가].', '홈 화면의 펫코도니아 아이콘으로 바로 열립니다.'] }
];

function v161GuideOpen() {
  var html = '<h3>📘 펫코도니아 이용 가이드</h3><div class="muted">항목을 누르면 설명으로 이동합니다.</div>' +
    '<nav class="guide-toc">' + V161_GUIDE.map(function (g, i) {
      return '<a href="javas' + 'cript:void(0)" data-gt="' + esc(g.id) + '"><span class="mt-n">' + (i + 1) + '</span>' + esc(g.title) + '</a>';
    }).join('') + '</nav><div class="guide-body">';
  V161_GUIDE.forEach(function (g, i) {
    html += '<section class="guide-sec" id="' + esc(g.id) + '"><h4>' + esc(g.icon) + ' ' + (i + 1) + '. ' + esc(g.title) + '</h4>' +
      '<div class="ms-box"><div class="ms-lb">설명</div><div>' + esc(g.desc) + '</div></div>' +
      '<div class="ms-box"><div class="ms-lb">왜 이렇게 만들었나요</div><div>' + esc(g.why) + '</div></div>' +
      '<div class="ms-box"><div class="ms-lb">사용법</div><ol>' + g.use.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ol></div></section>';
  });
  html += '</div><div class="foot"><span class="chip ver-badge">v' + esc(v161Version()) + '</span>' +
    '<span class="muted">가이드는 앱 버전과 함께 갱신됩니다.</span><span class="spacer"></span><button class="btn primary" id="gGuideX">확인</button></div>';
  modal(html);
  var x = document.querySelector('#gGuideX'); if (x) x.onclick = closeModal;
  var as = document.querySelectorAll('[data-gt]');
  for (var i = 0; i < as.length; i++) {
    as[i].onclick = function () {
      var el = document.getElementById(this.getAttribute('data-gt'));
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
      return false;
    };
  }
}

function v161InstallGuide() {
  modal('<h3>📱 홈 화면에 추가</h3>' +
    '<div class="ms-box"><div class="ms-lb">아이폰 (사파리)</div><div>아래 [공유] 버튼 → <b>홈 화면에 추가</b> → [추가]</div></div>' +
    '<div class="ms-box"><div class="ms-lb">안드로이드 (크롬)</div><div>오른쪽 위 ⋮ → <b>홈 화면에 추가</b> → [추가]</div></div>' +
    '<div class="muted">추가하면 주소창 없이 전체화면으로 열리고, 펫코도니아 아이콘이 생깁니다.</div>' +
    '<div class="foot"><button class="btn primary" id="giX">확인</button></div>');
  var x = document.querySelector('#giX'); if (x) x.onclick = closeModal;
}

/* 기존 보호자 라우트를 v1.6.1 화면으로 교체 */
(function () {
  for (var i = 0; i < routes.length; i++) {
    if (String(routes[i][0]).indexOf('guardian') >= 0) routes[i][1] = v161GuardianView;
  }
})();

/* ============================================================
 * v1.6.1 프론트 (C) — GPS 출퇴근 위젯 바 · 근태 화면
 * ============================================================ */

var ATT = { state: null, timer: null, busy: false };

/* v1.7.11 — 출퇴근 체크 제외 대상(2026-12-10 지시 #22075).
 * 지은석·천성욱·김영상·장진희·염지원은 임원·경영진으로 출퇴근 체크 대상이 아니다.
 * 서버가 내려주는 user.attExempt 를 1차로 쓰고, 재로그인 전 옛 세션은 이름·staff_id 로도 가린다. */
var ATT_EXEMPT_IDS = ['S001', 'S002', 'S012', 'S015', 'S018'];
var ATT_EXEMPT_NAMES = ['지은석', '천성욱', '김영상', '장진희', '염지원'];
function attExemptUser() {
  var u = (typeof state !== 'undefined' && state && state.user) ? state.user : null;
  if (!u) return false;
  if (u.attExempt === true || u.출퇴근체크대상 === false) return true;
  if (ATT_EXEMPT_IDS.indexOf(String(u.staff_id || '')) >= 0) return true;
  return ATT_EXEMPT_NAMES.indexOf(String(u.이름 || '')) >= 0;
}
function attExemptStaff(x) {
  if (!x) return false;
  if (x.출퇴근제외 === true) return true;
  if (ATT_EXEMPT_IDS.indexOf(String(x.staff_id || '')) >= 0) return true;
  return ATT_EXEMPT_NAMES.indexOf(String(x.이름 || '')) >= 0;
}

function v161Geo() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.reject(new Error('이 기기에서 위치를 사용할 수 없습니다. 브라우저 위치 권한을 허용해 주세요.'));
  }
  return new Promise(function (resolve, reject) {
    navigator.geolocation.getCurrentPosition(function (pos) {
      resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy || 0) });
    }, function (err) {
      reject(new Error('위치를 가져오지 못했습니다. GPS를 켜고 권한을 허용해 주세요.'));
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  });
}

/** 위치를 한 번 얻고 cb(pos|null) 로 넘긴다. 위치를 못 얻어도 화면은 계속 그린다. */
function v161Locate(cb) {
  var done = false;
  function once(pos) { if (done) return; done = true; cb(pos || null); }
  try {
    var p = v161Geo();
    if (p && p.then) p.then(function (pos) { once(pos); });
    if (p && p.catch) p.catch(function () { once(null); });
  } catch (e) { once(null); }
}

/* v1.7.6 — 50m 반경 자동 출근(기준 ±30분)·자동 퇴근(종료 이후)
 * 위치는 앱이 직접 확인하고, 반경 안일 때만 자동 기록한다(밖이면 수동 버튼). */
var ATT_AUTO_TRY = {};
function v161DistM(lat1, lng1, lat2, lng2) {
  var R = 6371000, rad = Math.PI / 180;
  var dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/* v1.7.6 — 150m 예비신호(1차) → 50m 승인신호(2차) 2단계 접근인증.
 * 상시 대기 업무폰이 50m 안에서만 켜져 있어도 자동 출근하지 않게 막는다(지시 #21357·#21362).
 * 퇴근은 이미 50m 안에서 하는 것이라 예비신호 조건을 적용하지 않는다(지시 #21384). */
var ATT_SCAN_AT = 0, ATT_SCAN_KEY = '';
function v161ApproachKey(date) { return 'attApproach:' + (date || todayStr()); }
function v161ApproachGet(date) {
  try { var v = localStorage.getItem(v161ApproachKey(date)); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
function v161ApproachSet(date, o) {
  try { localStorage.setItem(v161ApproachKey(date), JSON.stringify(o)); } catch (e) { }
}

function v161AttAuto(d) {
  if (!d || !state.token || ATT.busy) return;
  var c = d.기준 || {};
  if (c.lat === undefined || c.lng === undefined) return;
  var phase = d.상태 || '';
  if (phase !== '출근 전' && phase !== '근무중') return;
  var auto = d.자동 || {};
  var now = Date.now(), skey = (d.date || '') + ':' + phase;
  if (ATT_SCAN_KEY === skey && now - ATT_SCAN_AT < 55000) return;
  ATT_SCAN_KEY = skey; ATT_SCAN_AT = now;
  var radius = Number(d.반경 || c.반경 || 50);
  var pre = Number(c.예비반경 || 150);
  v161Geo().then(function (pos) {
    var dist = v161DistM(pos.lat, pos.lng, Number(c.lat), Number(c.lng));
    var ap = v161ApproachGet(d.date);
    /* 1차 — 150m 안(아직 50m 밖)이면 예비신호를 남긴다. 자동 창과 무관하게 잡아 둔다. */
    if (dist > radius && dist <= pre) {
      if (!ap || !ap.시각) {
        v161ApproachSet(d.date, { 시각: new Date().toISOString(), 거리m: dist });
        api('att_presignal', { lat: pos.lat, lng: pos.lng }).catch(function () { });
        toast('예비신호 감지 · ' + dist + 'm (센터로 접근 중)');
      }
      return null;
    }
    if (dist > radius) return null;
    /* 2차 — 50m 안. 출근은 예비신호가 있을 때만 자동, 없으면 수동(기록에 예비신호없음). */
    if (phase === '출근 전') {
      if (!auto.가능) return null;
      if (!ap || !ap.시각) return null;
      var k1 = (d.date || '') + ':checkin';
      if (ATT_AUTO_TRY[k1]) return null;
      ATT_AUTO_TRY[k1] = true;
      return api('att_check', { mode: 'checkin', lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, 자동: 'Y', 접근: '통과' })
        .then(function (r) {
          if (!r || !r.ok) return;
          v161ApproachSet(d.date, { 시각: ap.시각, 승인: new Date().toISOString(), 승인거리m: dist });
          toast('접근 이동 확인 → 자동 출근 완료 · ' + (auto.기준 || '') + ' 기준 · ' + dist + 'm');
          v161AttRefresh();
          if ((location.hash || '').indexOf('#/attendance') === 0) v161AttendanceView();
        });
    }
    /* 퇴근은 예비신호 예외 — 50m 안이고 종료 시각 이후면 바로 자동. */
    if (phase === '근무중' && auto.구분 === '퇴근' && auto.가능) {
      var k2 = (d.date || '') + ':checkout';
      if (ATT_AUTO_TRY[k2]) return null;
      ATT_AUTO_TRY[k2] = true;
      return api('att_check', { mode: 'checkout', lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, 자동: 'Y' })
        .then(function (r) {
          if (!r || !r.ok) return;
          toast('자동 퇴근 완료 · ' + (auto.종료 || '') + ' 이후 · ' + dist + 'm');
          v161AttRefresh();
          if ((location.hash || '').indexOf('#/attendance') === 0) v161AttendanceView();
        });
    }
  }).catch(function () { });
}

function v161AttBarHtml(d) {
  var phase = d.상태 || '출근 전';
  var cls = phase === '근무중' ? 'working' : (phase === '퇴근' ? 'done' : '');
  var sub = '';
  if (phase === '출근 전') sub = d.기준 && d.기준.주소 ? '기준 ' + (d.기준.반경 || 50) + 'm' : '';
  else if (phase === '근무중') sub = '출근 ' + esc(d.출근시각 || '') + (d.운행 && d.운행.운행중 ? ' · 🚗 ' + esc(d.운행.호차) : '');
  else sub = '퇴근 ' + esc(d.퇴근시각 || '') + ' 완료';
  var btn = d.다음 === 'checkout' ? '<button class="btn sm primary" id="attBarBtn">퇴근 체크</button>'
    : (d.다음 === 'checkin' ? '<button class="btn sm primary" id="attBarBtn">출근 체크</button>'
      : '<button class="btn sm ghost" id="attBarBtn" disabled>오늘 완료</button>');
  return '<div class="att-in ' + cls + '"><span class="att-dot"></span>' +
    '<span class="att-lb">' + esc(phase) + '</span><span class="att-sub">' + sub + '</span>' +
    '<span class="spacer"></span>' + btn + '</div>';
}

function v161AttInit() {
  var hdr = document.querySelector('#hdr');
  if (!hdr) return;
  if (!document.querySelector('#attBar')) {
    hdr.insertAdjacentHTML('afterend', '<div id="attBar" class="att-bar" hidden></div>');
  }
  var bar = document.querySelector('#attBar');
  if (bar) bar.onclick = function (e) {
    var b = e.target && e.target.id === 'attBarBtn' ? e.target : null;
    if (!b) return;
    v161AttDo(b.textContent.indexOf('퇴근') >= 0 ? 'checkout' : 'checkin');
  };
  v161AttRefresh();
  /* v1.7.11 — 제외 대상은 60초 자동 갱신·?action 원터치 출근도 걸지 않는다. */
  if (attExemptUser()) {
    if (ATT.timer) { clearInterval(ATT.timer); ATT.timer = null; }
    return;
  }
  if (ATT.timer) clearInterval(ATT.timer);
  ATT.timer = setInterval(v161AttRefresh, 60000);
  /* ?action=checkin 원터치 딥링크 */
  try {
    var sp = new URLSearchParams(location.search || '');
    if (sp.get('action') === 'checkin' || sp.get('action') === 'checkout') {
      var mode = sp.get('action');
      setTimeout(function () { if (state.token) v161AttDo(mode); }, 800);
    }
  } catch (e) { }
}

function v161AttRefresh() {
  var bar = document.querySelector('#attBar');
  if (!bar) return;
  if (!state.token) { bar.hidden = true; return; }
  var kind = v161AppKind();
  if (kind === 'guardian' || (location.hash || '').indexOf('#/login') === 0) { bar.hidden = true; return; }
  /* v1.7.11 — 출퇴근 체크 제외 대상은 상단 바·자동 출근 워처를 돌리지 않는다. */
  if (attExemptUser()) {
    bar.hidden = true;
    bar.innerHTML = '';
    if (ATT.timer) { clearInterval(ATT.timer); ATT.timer = null; }
    return;
  }
  bar.hidden = false;
  api('att_widget', {}).then(function (d) {
    if (!d) return;
    ATT.state = d;
    bar.innerHTML = v161AttBarHtml(d);
    v161AttAuto(d);
  }).catch(function () { bar.hidden = true; });
}

function v161AttOnRoute() {
  var bar = document.querySelector('#attBar');
  if (!bar) return;
  if (!state.token || v161AppKind() === 'guardian' || attExemptUser()) { bar.hidden = true; return; }
  bar.hidden = false;
  v161AttRefresh();
}

function v161AttDo(mode) {
  if (ATT.busy) return;
  ATT.busy = true;
  toast('위치 확인 중…', 1500);
  var 접근 = mode === 'checkin' ? (v161ApproachGet(todayStr()) ? '통과' : '예비신호없음') : '';
  v161Geo().then(function (pos) {
    return api('att_check', { mode: mode, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, 접근: 접근 });
  }).then(function (r) {
    if (r && r.need_reason) {
      ATT.busy = false;
      v161AttReasonModal(mode, r);
      return;
    }
    ATT.busy = false;
    var label = mode === 'checkin' ? '출근' : '퇴근';
    if (r && r.반경내 === false) toast(label + ' ' + r.시각 + ' · 반경외 ' + r.거리m + 'm (팀장님께 알림)');
    else if (mode === 'checkin' && 접근 === '예비신호없음') toast(label + ' ' + (r.시각 || '') + ' · 예비 접근신호 없음(50m 내 최초 감지)으로 기록');
    else toast(label + ' ' + (r.시각 || '') + (r.상태 === '지각' ? ' · 지각' : '') + (r.거리m !== undefined && r.거리m !== null ? ' · ' + r.거리m + 'm' : ''));
    v161AttRefresh();
    if ((location.hash || '').indexOf('#/attendance') === 0) v161AttendanceView();
  }).catch(function (e) {
    ATT.busy = false;
    toast(e.message || '출퇴근 체크에 실패했습니다');
  });
}

function v161AttReasonModal(mode, r) {
  modal('<h3>센터 반경 밖입니다</h3>' +
    '<div class="muted">현재 ' + esc(r.distance) + 'm · 허용 ' + esc(r.반경) + 'm. 사유를 남기면 팀장님께 알림이 갑니다.</div>' +
    '<label class="f"><span class="l">사유</span><select id="arKind"><option>외근</option><option>픽업</option><option>드랍</option><option>출장</option><option>재택</option><option>기타</option></select></label>' +
    '<label class="f"><span class="l">상세(선택)</span><input id="arMemo" type="text" placeholder="예: 학동로 픽업 중"></label>' +
    '<div class="foot"><button class="btn" id="arX">취소</button><button class="btn primary" id="arGo">사유 남기고 체크</button></div>');
  var x = document.querySelector('#arX'); if (x) x.onclick = function () { closeModal(); ATT.busy = false; };
  var go = document.querySelector('#arGo');
  if (go) go.onclick = function () {
    var reason = document.querySelector('#arKind').value + (document.querySelector('#arMemo').value ? ' · ' + document.querySelector('#arMemo').value : '');
    closeModal();
    v161Geo().then(function (pos) {
      return api('att_check', { mode: mode, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, 사유: reason });
    }).then(function (res) {
      toast((mode === 'checkin' ? '출근' : '퇴근') + ' 기록 · 반경외 사유 저장');
      v161AttRefresh();
      if ((location.hash || '').indexOf('#/attendance') === 0) v161AttendanceView();
    }).catch(function (e) { toast(e.message || '체크 실패'); ATT.busy = false; });
  };
}

/* ---------------- 근태 화면 ---------------- */

/* v1.7.11 — 출퇴근 체크 제외 대상의 근태 화면. 체크 버튼·개인 근태 표를 그리지 않는다. */
function v161AttendanceExemptView(v) {
  var u = state.user || {};
  v.innerHTML = pageHead('근태', '출퇴근 체크 제외 대상') +
    '<div class="card"><div class="card-t"><span class="dot"></span>출퇴근 체크 제외</div>' +
    '<div class="muted">' + esc(u.이름 || '') + ' 님은 임원·경영진으로 <b>출퇴근 체크 대상이 아닙니다</b>. ' +
    '상단 출근 바와 GPS 자동 출퇴근(150m 예비·50m 승인)이 뜨지 않고, 출근 기록·미출근/지각/무단결석 집계에도 잡히지 않습니다.</div>' +
    '<div class="muted small" style="margin-top:6px">근무 일정은 근무표에서 확인하세요. ' +
    '<a href="#/shift/me">내 근무</a> · <a href="#/shift">근무표</a></div></div>' +
    (u.canAttBoard ? '<div id="attBoard"></div>' : '');
  if (u.canAttBoard) v161AttBoardLoad();
  if (ATT.timer) { clearInterval(ATT.timer); ATT.timer = null; }
}

function v161AttendanceView() {
  var v = $('#view');
  /* v1.7.11 — 출퇴근 체크 제외 대상: 체크 버튼·개인 근태 대신 제외 안내(권한 있으면 인원 근태 보드). */
  if (attExemptUser()) { v161AttendanceExemptView(v); return; }
  v.innerHTML = pageHead('근태', 'GPS 50m 자동 출퇴근 · 정상/지각/무단결석 · 오늘과 이번 달',
    '<button class="btn sm primary" id="attIn">출근 체크</button><button class="btn sm" id="attOut">퇴근 체크</button>' +
    '<a class="btn sm" href="#/manual#manual-att">사용법</a>') +
    '<div id="attBoard"></div><div id="attState" class="empty">위치 확인 중…</div><div id="attToday" class="empty">불러오는 중…</div><div id="attMonth"></div>';
  var bi = document.querySelector('#attIn'); if (bi) bi.onclick = function () { v161AttDo('checkin'); };
  var bo = document.querySelector('#attOut'); if (bo) bo.onclick = function () { v161AttDo('checkout'); };
  v161Locate(function (pos) {
    api('att_state', pos ? { lat: pos.lat, lng: pos.lng } : {}).then(function (d) {
    if (!d) return;
    var box = document.querySelector('#attState');
    if (!box) return;
    var rec = d.기록 || {};
    var dist = d.거리m === null || d.거리m === undefined ? '-' : d.거리m + 'm';
    var inr = d.반경내 === null || d.반경내 === undefined ? '' : (d.반경내 ? '<span class="chip ok">반경 내</span>' : '<span class="chip bad">반경 밖</span>');
    var html = '<div class="card att-card"><div class="grid g4">' +
      stat('오늘 상태', d.상태) + stat('센터 거리', dist) + stat('허용 반경', (d.반경 || 50) + 'm') + stat('출근 기준', d.기준시각 || '-') +
      '</div><div class="row" style="margin-top:10px">' + inr +
      (d.지각예상 ? '<span class="chip warn">지각 예상</span>' : '') +
      '<span class="muted">' + esc((d.기준 && d.기준.주소) || '') + '</span><span class="spacer"></span>' +
      '<button class="btn sm" id="attMap">지도에서 보기</button></div>' +
      '<div class="muted" style="margin-top:8px">출근 ' + esc(rec.출근시각 || '-') + ' (' + esc(rec.출근상태 || '-') + ')' +
      ' · 퇴근 ' + esc(rec.퇴근시각 || '-') + ' (' + esc(rec.퇴근상태 || '-') + ')' +
      (rec.사유 ? ' · 사유 ' + esc(rec.사유) : '') + '</div></div>';
    box.outerHTML = '<div id="attState">' + html + '</div>';
    var mb = document.querySelector('#attMap');
    if (mb) mb.onclick = function () {
      var c = d.기준 || {};
      var url = 'https://map.kakao.com/link/map/' + encodeURIComponent('펫코도니아 센터') + ',' + c.lat + ',' + c.lng;
      window.open(url, '_blank');
    };
    });
  });
  v161AttBoardLoad();
  api('att_list', { date: todayStr() }).then(function (d) {
    if (!d) return;
    var box = document.querySelector('#attToday');
    if (!box) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(d.date) + ' 근태' +
      '<span class="spacer"></span><span class="muted">출근 ' + d.summary.출근 + ' · 퇴근 ' + d.summary.퇴근 + ' · 지각 ' + d.summary.지각 + ' · 반경외 ' + d.summary.반경외 + '</span></div>';
    if (!d.rows.length) html += '<div class="empty">오늘 기록이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>이름</th><th>출근</th><th>거리</th><th>상태</th><th>퇴근</th><th>퇴근 거리</th><th>사유</th></tr></thead><tbody>';
      d.rows.forEach(function (r) {
        html += '<tr><td><b>' + esc(r.이름) + '</b></td><td>' + esc(r.출근시각 || '-') + '</td><td>' + (r.출근거리m === null ? '-' : r.출근거리m + 'm') + '</td>' +
          '<td>' + attChip(r.출근상태) + '</td><td>' + esc(r.퇴근시각 || '-') + '</td>' +
          '<td>' + (r.퇴근거리m === null ? '-' : r.퇴근거리m + 'm') + '</td><td class="muted">' + esc(r.사유 || '') + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';
    box.outerHTML = '<div id="attToday">' + html + '</div>';
  });
  api('attendance', { month: monthOf(state.date) }).then(function (d) {
    if (!d) return;
    var box = document.querySelector('#attMonth');
    if (!box) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(d.month) + ' 월 기록' +
      '<span class="spacer"></span><span class="muted">연차 ' + d.연차사용 + '일 · 지각 ' + (d.지각횟수 || 0) + '회</span></div>';
    if (!d.rows.length) html += '<div class="empty">기록이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>날짜</th><th>근무</th><th>기준</th><th>출근</th><th>퇴근</th><th>지각</th></tr></thead><tbody>';
      d.rows.slice(-14).reverse().forEach(function (r) {
        html += '<tr><td>' + esc(r.날짜.substring(5)) + '(' + esc(r.요일) + ')</td><td>' + esc(r.예정) + (r.종료 ? '~' + esc(r.종료) : '') + '</td>' +
          '<td>' + esc(r.기준 || '') + '</td><td>' + esc(r.출근) + '</td><td>' + esc(r.퇴근) + '</td>' +
          '<td>' + (r.지각분 ? '<span class="chip bad">' + r.지각분 + '분</span>' : '-') + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';
    box.innerHTML = html;
  });
}


/* ---------------- 인원 근태 보드 (지은석·박종관·천성욱 전용, 수정·종합은 박종관·지은석) ---------------- */
function v161AttBoardCard(d) {
  var s = d.요약 || {};
  var chip = d.종합 ? '<span class="chip ok mini">종합 완료 ' + esc(d.종합.확정시각 || '') + '</span>'
    : '<span class="chip mini">종합 전</span>';
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>인원 근태 보드' +
    '<span class="muted small">' + esc(d.date || '') + ' · 전체 ' + (s.전체 || 0) + '명 · 특이 ' + (s.특이 || 0) + ' · 정상 ' + (s.정상 || 0) + '</span>' +
    '<span class="spacer"></span>' + chip +
    (d.canClose ? '<button class="btn sm primary" id="attDayClose">' + (d.종합 ? '종합 다시 확정' : '일일 근태 종합') + '</button>' : '') +
    '</div>';
  /* 1) 특이사항 — 상세 */
  h += '<div class="muted small" style="margin:8px 0 4px"><b>⚠️ 특이사항 ' + (d.특이 || []).length + '명</b> · 지각 · 30분↑(무단결석 환산) · 미출근 · 반경외 · 조퇴</div>';
  if ((d.특이 || []).length) {
    h += '<div style="display:flex;flex-direction:column;gap:6px">' + d.특이.map(function (r) {
      return '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;border:1px solid var(--line,#eee);border-radius:10px;padding:8px 10px">' +
        '<b>' + esc(r.이름) + '</b><span class="muted small">' + esc(r.팀 || '') + '</span>' +
        '<span class="chip bad mini">' + esc(r.유형) + '</span>' +
        '<span class="muted small">기준 ' + esc(r.기준 || '-') + ' · 실제 ' + esc(r.출근 || '미출근') + '</span>' +
        (r.지각분 ? '<span class="chip warn mini">+' + r.지각분 + '분</span>' : '') +
        (r.사유 ? '<span class="muted small">사유 ' + esc(r.사유) + '</span>' : '') +
        (d.canEdit ? '<button class="btn sm ghost" style="margin-left:auto" data-attedit="' + esc(r.staff_id) + '">수정</button>' : '') +
        '</div>';
    }).join('') + '</div>';
  } else h += '<div class="muted small">특이사항 없음</div>';
  /* 2) 정상 출근 — 묶음 */
  h += '<div class="muted small" style="margin:10px 0 4px"><b>✅ 정상 출근 ' + (d.정상 || []).length + '명</b></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
    ((d.정상 || []).length ? d.정상.map(function (r) {
      return '<span class="chip ok mini">' + esc(r.이름) + ' ' + esc(r.출근 || '') + '</span>';
    }).join('') : '<span class="muted small">없음</span>') + '</div>';
  /* 3) 출근 전 */
  if ((d.대기 || []).length) {
    h += '<div class="muted small" style="margin:10px 0 4px"><b>🕗 출근 전 ' + d.대기.length + '명</b></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px">' + d.대기.map(function (r) {
        return '<span class="chip mini">' + esc(r.이름) + ' ' + esc(r.기준 || '') + '</span>';
      }).join('') + '</div>';
  }
  /* 4) 휴무·연차 */
  h += '<div class="muted small" style="margin:10px 0 4px"><b>🌿 휴무·연차 ' + (d.휴무 || []).length + '명</b></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
    ((d.휴무 || []).length ? d.휴무.map(function (r) {
      return '<span class="chip mini">' + esc(r.이름) + ' · ' + esc(r.구분 || '휴무') + '</span>';
    }).join('') : '<span class="muted small">없음</span>') + '</div>';
  /* v1.7.11 — 출퇴근 체크 제외 인원(임원·경영진) 안내. 보드 집계에는 들어가지 않는다. */
  if ((d.제외인원 || []).length) {
    h += '<div class="muted small" style="margin-top:10px">🚫 출퇴근 체크 제외 ' + d.제외인원.length + '명 — ' +
      d.제외인원.map(function (x) { return esc(x.이름); }).join(' · ') +
      ' <span class="muted">(임원·경영진 · 미출근/지각/무단결석 집계 없음)</span></div>';
  }
  h += '</div>';
  return h;
}

function v161AttBoardLoad() {
  var box = document.querySelector('#attBoard');
  if (!box) return;
  if (!state.user || !state.user.canAttBoard) { box.innerHTML = ''; return; }
  api('att_board', { date: todayStr() }).then(function (d) {
    if (!d) return;
    box.innerHTML = v161AttBoardCard(d);
    var b = document.querySelector('#attDayClose');
    if (b) b.onclick = function () {
      if (!confirm('오늘 근태를 종합 확정할까요? 확정자와 시각이 기록됩니다.')) return;
      api('att_day_close', { date: d.date }).then(function (r) {
        if (r) { toast('근태 종합 확정 · ' + ((r.종합 && r.종합.확정시각) || '')); v161AttBoardLoad(); }
      }).catch(function (e) { toast(e.message || '종합하지 못했습니다.'); });
    };
    Array.prototype.forEach.call(box.querySelectorAll('[data-attedit]'), function (el) {
      el.onclick = function () { v161AttEditModal(d, el.getAttribute('data-attedit')); };
    });
  }).catch(function () { box.innerHTML = ''; });
}

function v161AttEditModal(d, staffId) {
  var all = (d.특이 || []).concat(d.정상 || [], d.대기 || []).concat(d.휴무 || []);
  var r = all.filter(function (x) { return x.staff_id === staffId; })[0] || { 이름: staffId };
  modal('<h3>' + esc(r.이름 || '') + ' 근태 수정</h3>' +
    '<div class="muted small">기준 ' + esc(r.기준 || '-') + ' · ' + esc(r.팀 || '') + '</div>' +
    '<label class="f"><span class="l">출근 시각</span><input id="aeIn" type="time" value="' + esc(r.출근 || '') + '"></label>' +
    '<label class="f"><span class="l">퇴근 시각</span><input id="aeOut" type="time" value="' + esc(r.퇴근 || '') + '"></label>' +
    '<label class="f"><span class="l">출근 상태</span><select id="aeState">' +
      ['', '정상', '지각', '지각(무단결석)', '반경외'].map(function (x) {
        return '<option value="' + x + '"' + ((r.상태 || '') === x ? ' selected' : '') + '>' + (x || '자동') + '</option>';
      }).join('') + '</select></label>' +
    '<label class="f"><span class="l">사유 메모</span><input id="aeMemo" type="text" value="' + esc(r.사유 || '') + '" placeholder="예: 병원 진료 후 출근"></label>' +
    '<button class="btn primary block" id="aeGo">저장</button>' +
    '<button class="btn ghost block" data-close="1" style="margin-top:8px">닫기</button>');
  var m = document.body.lastElementChild ? document.querySelector('.modal #aeGo') : null;
  m = document.querySelector('#aeGo');
  if (m) m.onclick = function () {
    api('att_edit', { date: d.date, staff_id: staffId,
      출근시각: document.querySelector('#aeIn').value,
      퇴근시각: document.querySelector('#aeOut').value,
      출근상태: document.querySelector('#aeState').value,
      사유: document.querySelector('#aeMemo').value })
      .then(function (x) { if (x) { toast('근태를 수정했습니다 · ' + r.이름); closeModal(); v161AttBoardLoad(); } })
      .catch(function (e) { toast(e.message || '수정하지 못했습니다.'); });
  };
  var c = document.querySelector('[data-close]');
  if (c) c.onclick = closeModal;
}

/* #/exec 인원 근태 카드(지은석·박종관·천성욱 전용) */
function v161AttBoardExec() {
  var box = document.querySelector('#exAttBoard');
  if (!box) return;
  if (!state.user || !state.user.canAttBoard) { box.innerHTML = ''; return; }
  api('att_board', { date: state.date || todayStr() }).then(function (d) {
    if (!d) return;
    var s = d.요약 || {};
    box.innerHTML = '<div class="card" style="margin-bottom:12px"><div class="card-t"><span class="dot"></span>인원 근태' +
      '<span class="muted small">특이 ' + s.특이 + '명 · 정상 ' + s.정상 + '명 · 휴무·연차 ' + s.휴무 + '명</span>' +
      '<a class="btn sm ghost" style="margin-left:auto" href="#/attendance">근태 보드</a></div>' +
      ((d.특이 || []).length ? '<div style="display:flex;flex-wrap:wrap;gap:6px">' + d.특이.map(function (r) {
        return '<span class="chip bad mini">' + esc(r.이름) + ' ' + esc(r.유형) + (r.지각분 ? ' +' + r.지각분 + '분' : '') + '</span>';
      }).join('') + '</div>' : '<div class="muted small">특이사항 없음</div>') +
      '<div class="muted small" style="margin-top:6px">' + (d.종합 ? '일일 종합 완료 · ' + esc(d.종합.확정시각 || '') : '일일 종합 전') + '</div></div>';
  }).catch(function () { box.innerHTML = ''; });
}

function attChip(s) {
  if (!s) return '-';
  if (s === '반경외') return '<span class="chip bad">반경외</span>';
  if (s === '지각') return '<span class="chip warn">지각</span>';
  return '<span class="chip ok">' + esc(s) + '</span>';
}

(function () {
  for (var i = 0; i < routes.length; i++) {
    if (String(routes[i][0]).indexOf('#\\/attendance') >= 0 || String(routes[i][0]).indexOf('#/attendance') >= 0) routes[i][1] = v161AttendanceView;
  }
})();

/* ============================================================
 * v1.6.1 프론트 (D) — 인앱 촬영 · 임시보관(IndexedDB) · 편집/승인요청
 *               · 집중훈련 / 교대휴게·검토 슬롯 배정
 * ============================================================ */

var CAP = { db: null, drafts: [], stream: null, rec: null, chunks: [], timer: null, tick: null, recStart: 0,
            lastDur: 0, dog: '', slot: 'V1', mode: 'video', ratio: '4:5', facing: 'environment',
            dbWarn: false, thUrl: '' };

/* v1.6.12 — 슬롯 이름을 현장 용어로 줄이고 마감(CLOSE)을 더했다. 저장값(V1/V2/TR/MEAL/CLOSE)은 그대로. */
var CAP_SLOTS = [['V1', '1차'], ['V2', '2차'], ['TR', '훈련'], ['MEAL', '밥'], ['CLOSE', '마감']];

/* ---------------- IndexedDB ---------------- */

function capDbOpen() {
  if (CAP.db) return Promise.resolve(CAP.db);
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('이 브라우저는 임시보관을 지원하지 않습니다.'));
  return new Promise(function (resolve, reject) {
    var req = indexedDB.open('petko_capture', 1);
    req.onupgradeneeded = function (e) {
      var db = e.target.result;
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
    };
    req.onsuccess = function (e) { CAP.db = e.target.result; resolve(CAP.db); };
    req.onerror = function () { reject(new Error('임시보관함을 열지 못했습니다.')); };
  });
}

function capSave(draft) {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('이 브라우저는 임시보관을 지원하지 않습니다.'));
  return capDbOpen().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').put(draft);
      tx.oncomplete = function () { resolve(draft); };
      tx.onerror = function () { reject(new Error('임시보관 저장 실패')); };
    });
  });
}

function capList() {
  if (typeof indexedDB === 'undefined') return Promise.resolve([]);
  return capDbOpen().then(function (db) {
    return new Promise(function (resolve) {
      var tx = db.transaction('drafts', 'readonly');
      var req = tx.objectStore('drafts').getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { resolve([]); };
    });
  });
}

function capDelete(id) {
  if (typeof indexedDB === 'undefined') return Promise.resolve(false);
  return capDbOpen().then(function (db) {
    return new Promise(function (resolve) {
      var tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').delete(id);
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  });
}

/* ---------------- 촬영 화면 (v1.6.12 풀스크린 뷰파인더) ---------------- */

var CAP_RATIOS = ['9:16', '4:5', '1:1', '16:9', '원본'];

/** 비율 문자열 → 가로/세로 비율(0이면 원본). */
function capRatioVal(r) {
  if (r === '1:1') return 1;
  if (r === '9:16') return 9 / 16;
  if (r === '16:9') return 16 / 9;
  if (r === '4:5') return 4 / 5;
  return 0;
}
function capSecStr(s) {
  s = Math.max(0, Number(s) || 0);
  return (Math.round(s * 10) / 10).toFixed(1) + '초';
}
function capClockStr(s) {
  s = Math.max(0, Number(s) || 0);
  return pad2(Math.floor(s / 60)) + ':' + pad2(Math.floor(s % 60));
}

/** #/capture — 카메라만. 임시보관함 목록은 #/capture/drafts 로 분리했다. */
function viewCapture() {
  capTeardown();
  var v = $('#view');
  v.innerHTML = '<div class="cap-page">' + pageHead('인앱 촬영', '풀스크린 뷰파인더 · 원터치 촬영 · 기기에만 보관',
    '<a class="btn sm" href="#/capture/drafts" id="capGoDrafts">드래프트 · 편집함 <span id="capGoDraftsN"></span></a>' +
    '<a class="btn sm ghost" href="#/manual#manual-capture">사용법</a>') +
    '<div class="cap-card">' +
      '<div class="capv-studio" id="capStudio">' +
        '<div class="capv-stage" id="capStage">' +
          '<video id="capPrev" autoplay muted playsinline></video>' +
          '<div class="capv-guide" id="capGuide" hidden></div>' +
          '<div class="capv-hint" id="capHint">[카메라 열기]를 누르면 촬영 화면이 켜집니다.<br>아래 <b>촬영 버튼</b>을 눌러도 바로 열립니다.</div>' +
          '<button class="capv-open" id="capOpen" type="button">📷 카메라 열기</button>' +
        '</div>' +
        '<div class="capv-top">' +
          '<div class="capv-r1">' +
            '<label class="capv-pill capv-dog"><span class="capv-pi">🐶</span><select id="capDog" aria-label="아이 선택"></select></label>' +
            '<label class="capv-pill capv-sq" title="파일에서 올리기" aria-label="파일에서 올리기">📁<input type="file" id="capFile" accept="video/*,image/*" hidden></label>' +
            '<button class="capv-pill capv-sq" id="capFlip" type="button" aria-label="전면·후면 카메라 전환" title="전면/후면 전환">🔄</button>' +
            '<button class="capv-pill capv-sq" id="capClose" type="button" aria-label="카메라 닫기" title="닫기">✕</button>' +
          '</div>' +
          '<div class="capv-slots" id="capSlots">' +
            CAP_SLOTS.map(function (s, i) {
              return '<button class="capv-slot' + (i === 0 ? ' on' : '') + '" type="button" data-slot="' + s[0] + '">' + s[1] + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="capv-bar">' +
          '<div class="capv-ratios" id="capRatios">' +
            CAP_RATIOS.map(function (r) {
              return '<button class="capv-rbtn' + (r === CAP.ratio ? ' on' : '') + '" type="button" data-ratio="' + r + '">' + r + '</button>';
            }).join('') +
          '</div>' +
          '<div class="capv-clock" id="capClockBox" hidden><i></i><b id="capClock">00:00 / 00:15</b></div>' +
          '<button class="capv-recent" id="capRecent" type="button" aria-label="드래프트·편집함 열기" title="드래프트 · 편집함"><span id="capRecentTh">＋</span><em id="capRecentN" hidden>0</em></button>' +
          '<button class="capv-shutter" id="capShutter" type="button" aria-label="촬영"><span class="capv-sh-in" id="capShIn"></span></button>' +
          '<div class="capv-modes" id="capModes">' +
            '<button type="button" data-mode="video" class="on">영상</button>' +
            '<button type="button" data-mode="photo">사진</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="capv-tip">영상 최대 <b>15초</b> · <b id="capRatioN">' + esc(CAP.ratio || '4:5') + '</b> 크롭 · 자동 음소거·밝기 보정 · 촬영본은 이 기기에만 보관됩니다</div>' +
      '<div id="capTrainTip"></div>' +
    '</div></div>';

  var sel = document.querySelector('#capDog');
  if (sel) {
    sel.innerHTML = '<option value="">아이 불러오는 중…</option>';
    sel.onchange = function () { CAP.dog = this.value; };
    /* v1.6.12 — 로그인 직후 프리페치해 둔 dogs 캐시를 그대로 쓴다(대기 없이 바로 뜸). */
    swr('dogs', { q: '' }, function (d) {
      if (!d) return;
      var dogs = (d && (d.dogs || d.items)) || [];
      var html = dogs.length
        ? dogs.map(function (x) { return '<option value="' + esc(x.dog_id || x.id) + '">' + esc(x.이름 || x.dog_id) + '</option>'; }).join('')
        : '<option value="">아이 없음</option>';
      if (sel.innerHTML !== html) sel.innerHTML = html;
      if (!CAP.dog && dogs.length) CAP.dog = dogs[0].dog_id || dogs[0].id;
    });
  }
  var flip = document.querySelector('#capFlip'); if (flip) flip.onclick = capFlipCamera;
  var close = document.querySelector('#capClose'); if (close) close.onclick = capCloseLive;
  var open = document.querySelector('#capOpen'); if (open) open.onclick = function () { capCameraOpen(); };
  var sh = document.querySelector('#capShutter'); if (sh) sh.onclick = capShutterPress;
  var file = document.querySelector('#capFile'); if (file) file.onchange = capFilePick;
  var recent = document.querySelector('#capRecent'); if (recent) recent.onclick = function () { location.hash = '#/capture/drafts'; };
  capBindSlots();
  if (typeof v170CapTrainBind === 'function') v170CapTrainBind();
  capBindRatios();
  capBindModes();
  capGuidePaint();
  document.body.classList.remove('cap-live', 'cap-recording');
  capPaintRecent();
  capList().then(function (list) {
    var n = document.querySelector('#capGoDraftsN');
    if (n) n.textContent = (list && list.length) ? '(' + list.length + ')' : '';
  }).catch(function () { });
}

/** #/capture/drafts — 임시보관함 · 편집 · 승인 요청. */
function viewCaptureDrafts() {
  capTeardown();
  var v = $('#view');
  v.innerHTML = pageHead('드래프트 · 편집함', '찍어 둔 촬영본을 구간·크롭·밝기 편집 후 승인 요청',
    '<a class="btn sm primary" href="#/capture">📹 촬영하러 가기</a>') +
    '<div class="card"><div class="card-t"><span class="dot"></span>임시보관함 <span class="muted" id="capCount"></span><span class="spacer"></span>' +
    '<label class="btn sm" style="display:inline-block;margin:0">＋ 파일<input type="file" id="capFile" accept="video/*,image/*" hidden></label></div>' +
    '<div id="capDrafts" class="cap-drafts cap-drafts-page"><div class="empty">불러오는 중…</div></div></div>' +
    '<div class="muted cap-drafts-note">촬영본은 이 기기(IndexedDB)에만 있습니다. 승인 요청을 누르면 보정 후 Drive에 올리고 업무폰으로 검수 요청이 갑니다.</div>';
  var file = document.querySelector('#capFile'); if (file) file.onchange = capFilePick;
  capRenderDrafts();
}

function capBindSlots() {
  var box = document.querySelector('#capSlots');
  if (!box) return;
  $$('.capv-slot', box).forEach(function (b) {
    b.onclick = function () {
      CAP.slot = b.getAttribute('data-slot');
      $$('.capv-slot', box).forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  });
}

function capBindRatios() {
  var box = document.querySelector('#capRatios');
  if (!box) return;
  $$('.capv-rbtn', box).forEach(function (b) {
    b.onclick = function () {
      CAP.ratio = b.getAttribute('data-ratio');
      $$('.capv-rbtn', box).forEach(function (x) { x.classList.toggle('on', x === b); });
      var n = document.querySelector('#capRatioN'); if (n) n.textContent = CAP.ratio;
      capGuidePaint();
    };
  });
}

function capBindModes() {
  var box = document.querySelector('#capModes');
  if (!box) return;
  var set = function (m) {
    CAP.mode = m;
    $$('button', box).forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-mode') === m); });
    var st = document.querySelector('#capStudio');
    if (st) st.classList.toggle('capv-mode-photo', m === 'photo');
  };
  $$('button', box).forEach(function (b) {
    b.onclick = function () {
      if (CAP.rec && CAP.rec.state === 'recording') { toast('녹화를 멈춘 뒤 사진/영상 모드를 바꿀 수 있습니다.'); return; }
      set(b.getAttribute('data-mode'));
    };
  });
  set(CAP.mode || 'video');
}

/** 뷰파인더 위 크롭 가이드 — 고른 비율만큼 밝게 남기고 바깥을 어둡게 덮는다. */
function capGuidePaint() {
  var st = document.querySelector('#capStage');
  var g = document.querySelector('#capGuide');
  if (!st || !g) return;
  var r = capRatioVal(CAP.ratio);
  if (!r) { g.hidden = true; return; }
  var w = st.clientWidth, h = st.clientHeight;
  if (!w || !h) return;
  var gw = w, gh = Math.round(w / r);
  if (gh > h) { gh = h; gw = Math.round(h * r); }
  g.hidden = false;
  g.style.width = gw + 'px'; g.style.height = gh + 'px';
  g.style.left = Math.round((w - gw) / 2) + 'px';
  g.style.top = Math.round((h - gh) / 2) + 'px';
}

/* ---------------- 카메라 ---------------- */

function capStopStream() {
  if (CAP.stream) {
    try { CAP.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
    CAP.stream = null;
  }
  var vid = document.querySelector('#capPrev');
  if (vid) { try { vid.srcObject = null; } catch (e2) { } }
}

function capTeardown() {
  capUiIdle();
  capStopStream();
  document.body.classList.remove('cap-live');
  try { document.removeEventListener('keydown', capKeyEsc); } catch (e) { }
}

function capKeyEsc(e) { if (e && (e.key === 'Escape' || e.keyCode === 27)) capCloseLive(); }

function capPaintLive(on) {
  var o = document.querySelector('#capOpen'); if (o) o.hidden = !!on;
  var h = document.querySelector('#capHint'); if (h) h.hidden = !!on;
  if (on) document.body.classList.add('cap-live');
}

/* v1.8.4 — 마이크(오디오) 때문에 카메라까지 막히던 문제.
 * 안드로이드 WebView·일부 기기에서 audio 트랙만 못 열어도('Could not start audio source',
 * NotReadableError/AbortError/NotAllowedError) getUserMedia 전체가 실패해 카메라 화면이 뜨지 않았다.
 * → 영상이면 소리까지 시도하되, 실패하면 곧바로 무음(video only)으로 다시 열어 카메라는 반드시 뜨게 한다. */
function capCameraOpen(facing) {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('이 기기/브라우저에서는 카메라를 열 수 없습니다. [📁]로 올려 주세요.', 3500);
    return;
  }
  var want = facing || CAP.facing || 'environment';
  capStopStream();
  var hint = document.querySelector('#capHint');
  if (hint) { hint.hidden = false; hint.innerHTML = '카메라를 여는 중…'; }
  var wantAudio = CAP.mode !== 'photo';
  var video = { facingMode: { ideal: want }, width: { ideal: 1080 }, height: { ideal: 1920 } };
  var tries = [];
  if (wantAudio) tries.push({ video: video, audio: true });   /* ① 소리까지 */
  tries.push({ video: video, audio: false });                 /* ② 무음 — 마이크 때문에 막혔을 때 */
  tries.push({ video: true, audio: false });                  /* ③ 제약도 빼고 기본 카메라 */
  var idx = 0, lastErr = null;
  function attempt() {
    if (idx >= tries.length) return Promise.reject(lastErr || new Error('카메라를 열 수 없습니다.'));
    var c = tries[idx++];
    return navigator.mediaDevices.getUserMedia(c).catch(function (e) { lastErr = e; return attempt(); });
  }
  attempt().then(function (s) {
    CAP.stream = s; CAP.facing = want;
    var hasAudio = !!(s.getAudioTracks && s.getAudioTracks().length);
    CAP.silent = !!wantAudio && !hasAudio;
    var vid = document.querySelector('#capPrev');
    if (vid) { vid.srcObject = s; vid.play().catch(function () { }); }
    capPaintLive(true);
    document.addEventListener('keydown', capKeyEsc);
    setTimeout(capGuidePaint, 60);
    toast((want === 'user' ? '전면' : '후면') + ' 카메라 준비 완료' +
      (CAP.silent ? ' · 마이크를 열지 못해 무음으로 촬영합니다' : ''));
  }).catch(function (e) {
    var h2 = document.querySelector('#capHint');
    if (h2) { h2.hidden = false; h2.innerHTML = '[카메라 열기]를 누르면 촬영 화면이 켜집니다.<br>아래 <b>촬영 버튼</b>을 눌러도 바로 열립니다.'; }
    toast('카메라를 열지 못했습니다: ' + (e && e.message ? e.message : e) +
      ' · 권한(설정 > 사이트 권한 > 카메라)을 확인하거나 📁로 올려 주세요.', 4200);
  });
}

function capFlipCamera() {
  capCameraOpen(CAP.facing === 'user' ? 'environment' : 'user');
}

function capCloseLive() {
  capUiIdle();
  capStopStream();
  document.body.classList.remove('cap-live');
  try { document.removeEventListener('keydown', capKeyEsc); } catch (e) { }
  var o = document.querySelector('#capOpen'); if (o) o.hidden = false;
  var h = document.querySelector('#capHint');
  if (h) { h.hidden = false; h.innerHTML = '[카메라 열기]를 누르면 촬영 화면이 켜집니다.<br>아래 <b>촬영 버튼</b>을 눌러도 바로 열립니다.'; }
}

/* ---------------- 촬영 ---------------- */

function capShutterPress() {
  if (!CAP.stream) { capCameraOpen(); return; }
  if (CAP.mode === 'photo') { capPhoto(); return; }
  if (CAP.rec && CAP.rec.state === 'recording') capStopRecord(); else capStartRecord();
}

function capPaintClock() {
  var el = document.querySelector('#capClock');
  if (!el) return;
  var sec = CAP.recStart ? (Date.now() - CAP.recStart) / 1000 : 0;
  el.textContent = capClockStr(Math.min(15, Math.max(0, sec))) + ' / 00:15';
}

function capUiIdle() {
  if (CAP.tick) { clearInterval(CAP.tick); CAP.tick = null; }
  if (CAP.timer) { clearTimeout(CAP.timer); CAP.timer = null; }
  document.body.classList.remove('cap-recording');
  var box = document.querySelector('#capClockBox'); if (box) box.hidden = true;
  var el = document.querySelector('#capClock'); if (el) el.textContent = '00:00 / 00:15';
  CAP.recStart = 0;
}

function capStartRecord() {
  if (!CAP.stream || typeof MediaRecorder === 'undefined') {
    toast('녹화를 지원하지 않습니다. 📁로 올려 주세요.', 3000); return;
  }
  CAP.chunks = [];
  var types = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  var mime = '';
  for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) { mime = types[i]; break; }
  try { CAP.rec = mime ? new MediaRecorder(CAP.stream, { mimeType: mime }) : new MediaRecorder(CAP.stream); }
  catch (e) { toast('녹화를 시작할 수 없습니다.'); return; }
  CAP.rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) CAP.chunks.push(ev.data); };
  CAP.rec.onstop = function () {
    var secs = CAP.recStart ? (Date.now() - CAP.recStart) / 1000 : 0;
    CAP.lastDur = Math.max(0.5, Math.min(15, secs));
    var blob = new Blob(CAP.chunks, { type: (CAP.rec && CAP.rec.mimeType) || 'video/webm' });
    capUiIdle();
    capSaveDraft(blob, 'video');
  };
  try { CAP.rec.start(200); } catch (e2) { toast('녹화를 시작할 수 없습니다.'); return; }
  CAP.recStart = Date.now();
  document.body.classList.add('cap-recording');
  var box = document.querySelector('#capClockBox'); if (box) box.hidden = false;
  capPaintClock();
  CAP.tick = setInterval(capPaintClock, 100);
  CAP.timer = setTimeout(capStopRecord, 15000);
}

function capStopRecord() {
  if (CAP.rec && CAP.rec.state === 'recording') { try { CAP.rec.stop(); } catch (e) { } }
  else capUiIdle();
}

function capFlash() {
  var st = document.querySelector('#capStage');
  if (!st) return;
  st.classList.add('capv-flash');
  setTimeout(function () { st.classList.remove('capv-flash'); }, 200);
}

function capPhoto() {
  var vid = document.querySelector('#capPrev');
  if (!vid || !vid.videoWidth) { toast('카메라 화면이 아직 준비되지 않았습니다.'); return; }
  var cv = document.createElement('canvas');
  var rect = capCropRect(vid.videoWidth, vid.videoHeight, CAP.ratio);
  cv.width = rect.w; cv.height = rect.h;
  var ctx = cv.getContext('2d');
  ctx.filter = 'brightness(1.05)';
  ctx.drawImage(vid, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  if (cv.toBlob) cv.toBlob(function (blob) { capFlash(); capSaveDraft(blob, 'photo'); }, 'image/jpeg', 0.92);
  else toast('사진 저장을 지원하지 않습니다.');
}

function capFilePick(e) {
  var f = e && e.target && e.target.files ? e.target.files[0] : null;
  if (!f) return;
  capSaveDraft(f, (f.type || '').indexOf('video') >= 0 ? 'video' : 'photo');
  try { e.target.value = ''; } catch (e2) { }
}

/** 크롭 영역(픽셀). 비율은 '4:5','1:1','9:16','16:9','원본'. */
function capCropRect(w, h, ratio) {
  var target = capRatioVal(ratio);
  if (!target) target = w / h;
  var cur = w / h, cw, ch, x, y;
  if (cur > target) { ch = h; cw = Math.round(h * target); x = Math.round((w - cw) / 2); y = 0; }
  else { cw = w; ch = Math.round(w / target); x = 0; y = Math.round((h - ch) / 2); }
  return { x: x, y: y, w: cw, h: ch };
}

function capSaveDraft(blob, kind) {
  if (!blob) return;
  var sel = document.querySelector('#capDog');
  var dogId = sel ? sel.value : CAP.dog;
  var dogName = (sel && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) ? sel.options[sel.selectedIndex].text : '';
  var slot = CAP.slot || 'V1';
  if (!dogId) { toast('아이를 먼저 선택해 주세요'); return; }
  var ratio = CAP.ratio || '4:5';
  var dur = kind === 'video' ? Math.max(0.5, Math.min(15, CAP.lastDur || 15)) : 0;
  var draft = {
    id: 'CAP' + Date.now() + Math.floor(Math.random() * 900 + 100),
    dog_id: dogId, dogName: dogName, date: todayStr(), slot: slot, kind: kind,
    blob: blob, size: blob.size || 0, dur: dur, created: new Date().toISOString(),
    edit: { start: 0, end: dur || 0, mute: true, crop: ratio, bright: 1.05 },
    comment: '', status: 'draft'
  };
  CAP.lastDur = 0;
  capSave(draft).then(function () {
    toast('임시보관함에 저장했습니다 · 자동 음소거·크롭·밝기 적용');
    capRenderDrafts();
  }).catch(function (e) {
    CAP.drafts.push(draft);
    toast(e.message + ' (이번 화면에서만 보관됩니다)');
    capRenderDrafts();
  });
}

function capRenderDrafts() {
  capList().then(function (list) {
    CAP.drafts = list || [];
    capPaintDrafts();
  }).catch(function () { capPaintDrafts(); });
}

function capPaintDrafts() {
  var box = document.querySelector('#capDrafts');
  var cnt = document.querySelector('#capCount');
  var goN = document.querySelector('#capGoDraftsN');
  if (cnt) cnt.textContent = CAP.drafts.length + '건';
  if (goN) goN.textContent = CAP.drafts.length ? '(' + CAP.drafts.length + ')' : '';
  CAP.drafts.sort(function (a, b) { return a.created < b.created ? 1 : -1; });
  capPaintRecent();
  if (!box) return;
  if (!CAP.drafts.length) { box.innerHTML = '<div class="empty">임시보관된 촬영본이 없습니다.<br>촬영하면 여기에 쌓입니다.</div>'; return; }
  var html = '';
  CAP.drafts.forEach(function (d) {
    var url = '';
    try { url = URL.createObjectURL(d.blob); } catch (e) { url = ''; }
    var ed = d.edit || {};
    html += '<div class="cap-draft"><div class="cd-thumb">' +
      (d.kind === 'video' ? '<video src="' + url + '" muted playsinline preload="metadata"></video><span class="cd-tag">▶ ' + Math.round(d.dur || 0) + '초</span>'
                          : '<img src="' + url + '" alt="">') +
      '</div><div class="cd-main"><b>' + esc(d.dogName || d.dog_id) + ' · ' + esc(capSlotLabel(d.slot)) + '</b>' +
      '<div class="muted">' + esc(String(d.created || '').substring(5, 16).replace('T', ' ')) + ' · ' +
      (d.kind === 'video' ? '영상' : '사진') + (d.size ? ' · ' + Math.round(d.size / 1024) + 'KB' : '') + '</div>' +
      '<div class="muted">음소거 ' + (ed.mute ? 'ON' : 'OFF') + ' · ' + esc(ed.crop || '') + ' 크롭' +
      (d.status === 'sent' ? ' · <span class="chip ok">승인 요청함</span>' : '') + '</div></div>' +
      '<div class="cd-act"><button class="btn sm primary" data-cedit="' + esc(d.id) + '">편집</button>' +
      '<button class="btn sm ghost" data-cdel="' + esc(d.id) + '">삭제</button></div></div>';
  });
  box.innerHTML = html;
  var es = document.querySelectorAll('[data-cedit]');
  for (var i = 0; i < es.length; i++) {
    es[i].onclick = function () { capEdit(this.getAttribute('data-cedit')); };
  }
  var ds = document.querySelectorAll('[data-cdel]');
  for (var j = 0; j < ds.length; j++) {
    ds[j].onclick = function () {
      var id = this.getAttribute('data-cdel');
      capDelete(id).then(function () { capRenderDrafts(); toast('삭제했습니다'); });
    };
  }
}

/** 하단 바 최근 촬영본 썸네일(→ 드래프트·편집함). */
function capPaintRecent() {
  var th = document.querySelector('#capRecentTh');
  var n = document.querySelector('#capRecentN');
  if (!th) return;
  if (CAP.thUrl) { try { URL.revokeObjectURL(CAP.thUrl); } catch (e) { } CAP.thUrl = ''; }
  var top = CAP.drafts[0];
  if (!top) { th.innerHTML = '＋'; if (n) n.hidden = true; return; }
  var url = '';
  try { url = URL.createObjectURL(top.blob); CAP.thUrl = url; } catch (e2) { }
  th.innerHTML = top.kind === 'video'
    ? (url ? '<video src="' + url + '" muted playsinline preload="metadata"></video>' : '▶')
    : (url ? '<img src="' + url + '" alt="">' : '▣');
  if (n) { n.hidden = CAP.drafts.length < 2; n.textContent = CAP.drafts.length; }
}

function capSlotLabel(s) {
  for (var i = 0; i < CAP_SLOTS.length; i++) if (CAP_SLOTS[i][0] === s) return CAP_SLOTS[i][1];
  return s;
}

/* ---------------- 편집 (모바일 대화면 · 44px+ 터치) ---------------- */

function capEdit(id) {
  var d = null;
  for (var i = 0; i < CAP.drafts.length; i++) if (CAP.drafts[i].id === id) d = CAP.drafts[i];
  if (!d) { toast('촬영본을 찾지 못했습니다.'); return; }
  var url = '';
  try { url = URL.createObjectURL(d.blob); } catch (e) { }
  var ed = d.edit || { start: 0, end: 15, mute: true, crop: '4:5', bright: 1.05, bgmOn: false, bgm: 'sunny' };
  var dur = Math.max(0.5, Math.min(15, d.dur || 15));
  var isVid = d.kind === 'video';
  var crop = ed.crop || '4:5';
  var end0 = Math.min(dur, Number(ed.end) || dur);
  var html = '<div class="ce-head"><h3>편집 · ' + esc(d.dogName || d.dog_id) + ' · ' + esc(capSlotLabel(d.slot)) + '</h3>' +
    '<button class="ce-x" id="ceX" type="button" aria-label="닫기">✕</button></div>' +
    '<div class="ce-prev">' +
    (isVid ? '<video id="ceVid" src="' + url + '" controls playsinline preload="metadata"></video>'
           : '<img id="ceImg" src="' + url + '" alt="">') +
    '<div class="ce-badge">' + (isVid ? '영상 ' + Math.round(dur) + '초' : '사진') + ' · ' + esc(crop) + '</div>' +
    '</div><div class="ce-ctl">' +
    (isVid ?
      '<div class="ce-sec">구간 자르기</div>' +
      '<label class="ce-f"><span class="ce-l">시작</span><input type="range" id="ceStart" min="0" max="' + dur + '" step="0.1" value="' + (ed.start || 0) + '"><b class="ce-v" id="ceStartV">' + capSecStr(ed.start || 0) + '</b></label>' +
      '<label class="ce-f"><span class="ce-l">끝</span><input type="range" id="ceEnd" min="0.5" max="' + dur + '" step="0.1" value="' + end0 + '"><b class="ce-v" id="ceEndV">' + capSecStr(end0) + '</b></label>' +
      '<label class="ce-sw"><input type="checkbox" id="ceMute"' + (ed.mute ? ' checked' : '') + '><i></i><span>음소거 <small class="muted">(기본 켜짐)</small></span></label>'
      : '') + (isVid ? capBgmHtml(ed) : '') +
    '<div class="ce-sec">크롭 비율</div>' +
    '<div class="ce-seg" id="ceCropBtns">' +
    ['9:16', '4:5', '1:1', '16:9', '원본'].map(function (r) {
      return '<button type="button" data-crop="' + r + '"' + (r === crop ? ' class="on"' : '') + '>' + r + '</button>';
    }).join('') + '</div>' +
    '<input type="hidden" id="ceCrop" value="' + esc(crop) + '">' +
    '<div class="ce-sec">밝기</div>' +
    '<label class="ce-f"><span class="ce-l">밝기</span><input type="range" id="ceBright" min="0.6" max="1.6" step="0.01" value="' + (ed.bright || 1.05) + '"><b class="ce-v" id="ceBrightV">' + Math.round((ed.bright || 1.05) * 100) + '%</b></label>' +
    '<div class="ce-sec">선생님 한마디</div>' +
    '<textarea id="ceComment" rows="3" maxlength="90" placeholder="보호자에게 보일 코멘트">' + esc(d.comment || '') + '</textarea>' +
    '</div>' +
    '<div class="ce-foot"><button class="btn ce-btn" id="ceSave" type="button">임시저장</button>' +
    '<button class="btn primary ce-btn" id="ceSend" type="button">승인 요청</button></div>';
  modal(html, 'ce-modal');
  var x = document.querySelector('#ceX'); if (x) x.onclick = closeModal;
  var vid = document.querySelector('#ceVid');
  var st = document.querySelector('#ceStart'), en = document.querySelector('#ceEnd');
  if (st) st.oninput = function () {
    var sv = document.querySelector('#ceStartV'); if (sv) sv.textContent = capSecStr(this.value);
    if (vid) { try { vid.currentTime = Number(this.value); } catch (e) { } }
  };
  if (en) en.oninput = function () {
    var ev = document.querySelector('#ceEndV'); if (ev) ev.textContent = capSecStr(this.value);
    if (vid && Number(this.value) < Number(st ? st.value : 0)) { try { vid.currentTime = Number(this.value); } catch (e) { } }
  };
  var br = document.querySelector('#ceBright');
  if (br) br.oninput = function () {
    var bv = document.querySelector('#ceBrightV'); if (bv) bv.textContent = Math.round(this.value * 100) + '%';
    var pv = document.querySelector('.ce-prev');
    if (pv) pv.style.filter = 'brightness(' + this.value + ')';
  };
  $$('#ceCropBtns button').forEach(function (b) {
    b.onclick = function () {
      var r = b.getAttribute('data-crop');
      var hid = document.querySelector('#ceCrop'); if (hid) hid.value = r;
      $$('#ceCropBtns button').forEach(function (x2) { x2.classList.toggle('on', x2 === b); });
      var bd = document.querySelector('.ce-badge');
      if (bd) bd.textContent = (isVid ? '영상 ' + Math.round(dur) + '초' : '사진') + ' · ' + r;
    };
  });
  /* v1.7.0 — 공식 BGM 선택·미리듣기 */
  capBgmBind(isVid);
  function readEdit() {
    return {
      start: st ? Number(st.value) : 0, end: en ? Number(en.value) : 0,
      mute: document.querySelector('#ceMute') ? document.querySelector('#ceMute').checked : true,
      bgmOn: !!(document.querySelector('#ceBgm') && document.querySelector('#ceBgm').checked),
      bgm: capBgmPick(),
      crop: document.querySelector('#ceCrop').value, bright: Number(document.querySelector('#ceBright').value)
    };
  }
  var sv2 = document.querySelector('#ceSave');
  if (sv2) sv2.onclick = function () {
    d.edit = readEdit(); d.comment = document.querySelector('#ceComment').value;
    capSave(d).then(function () { closeModal(); capRenderDrafts(); toast('임시보관함에 저장했습니다'); });
  };
  var sd = document.querySelector('#ceSend');
  if (sd) sd.onclick = function () {
    if (sd.disabled) return;
    d.edit = readEdit(); d.comment = document.querySelector('#ceComment').value;
    sd.disabled = true; sd.textContent = '보정·업로드 중…';
    toast('보정해서 올리는 중입니다…', 5000);
    capExport(d).then(function (blob) {
      return capUpload(blob, d);
    }).then(function (r) {
      if (!r || !r.url) throw new Error('업로드 주소를 받지 못했습니다.');
      return api('media_save', {
        dog_id: d.dog_id, date: d.date, slot: d.slot, op: 'done', immediate: 1,
        media_type: d.kind, url: r.url, 코멘트: d.comment, 처리도구: 'inapp-canvas',
        비율: d.edit.crop, 밝기값: String(d.edit.bright)
      });
    }).then(function (res) {
      d.status = 'sent';
      capSave(d).then(function () { });
      closeModal();
      toast('승인 요청을 보냈습니다' + (res && res.승인상태 ? ' · ' + res.승인상태 : ''));
      capRenderDrafts();
    }).catch(function (e) {
      sd.disabled = false; sd.textContent = '승인 요청';
      toast((e && e.message) || '발송에 실패했습니다', 4000);
    });
  };
}

/** 편집값(구간·크롭·밝기·음소거)을 적용해 다시 인코딩한다. */
function capExport(d, cb) {
  return new Promise(function (resolve, reject) {
    if (!d || !d.blob) { reject(new Error('촬영본이 없습니다.')); return; }
    if (d.kind !== 'video') {
      var img = new Image();
      img.onload = function () {
        var cv = document.createElement('canvas');
        var rect = capCropRect(img.width, img.height, d.edit.crop);
        cv.width = rect.w; cv.height = rect.h;
        var ctx = cv.getContext('2d');
        ctx.filter = 'brightness(' + (d.edit.bright || 1) + ')';
        ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
        if (cv.toBlob) cv.toBlob(function (b) { resolve(b); }, 'image/jpeg', 0.92);
        else resolve(d.blob);
      };
      img.onerror = function () { reject(new Error('사진을 읽지 못했습니다.')); };
      try { img.src = URL.createObjectURL(d.blob); } catch (e) { reject(e); }
      return;
    }
    if (typeof MediaRecorder === 'undefined') { resolve(d.blob); return; }
    var vid = document.createElement('video');
    vid.muted = true; vid.playsInline = true; vid.src = URL.createObjectURL(d.blob);
    vid.onloadedmetadata = function () {
      var start = Math.max(0, Number(d.edit.start) || 0);
      var end = Number(d.edit.end) || vid.duration || 15;
      if (end > vid.duration) end = vid.duration;
      if (end <= start) end = Math.min(vid.duration, start + 1);
      var cv = document.createElement('canvas');
      var rect = capCropRect(vid.videoWidth || 720, vid.videoHeight || 900, d.edit.crop);
      cv.width = rect.w; cv.height = rect.h;
      var ctx = cv.getContext('2d');
      var stream = cv.captureStream ? cv.captureStream(30) : null;
      if (!stream) { resolve(d.blob); return; }
      var out = new MediaStream(stream.getVideoTracks());
      var bgmGraph = null;
      try {
        /* v1.7.0 — BGM 포함이면 원본 소리(음소거 OFF)와 함께 한 스트림으로 믹싱한다. */
        if (d.edit.bgmOn || !d.edit.mute) {
          bgmGraph = capBgmExportGraph(vid, d.edit);
          if (bgmGraph && bgmGraph.stream) {
            var at = bgmGraph.stream.getAudioTracks()[0];
            if (at) out.addTrack(at);
          }
        }
      } catch (eA) { }
      var rec;
      try { rec = new MediaRecorder(out, { mimeType: 'video/webm;codecs=vp8' }); }
      catch (e2) { try { rec = new MediaRecorder(out); } catch (e3) { resolve(d.blob); return; } }
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        try { if (bgmGraph && bgmGraph.close) bgmGraph.close(); } catch (eB) { }
        resolve(new Blob(chunks, { type: 'video/webm' }));
      };
      vid.currentTime = start;
      vid.onseeked = function () {
        vid.play();
        rec.start();
        var stopAt = function () {
          if (vid.currentTime >= end || vid.ended) {
            try { rec.stop(); } catch (e4) { }
            vid.pause();
            return;
          }
          requestAnimationFrame(stopAt);
        };
        var draw = function () {
          if (vid.paused && vid.currentTime >= end) return;
          ctx.filter = 'brightness(' + (d.edit.bright || 1) + ')';
          ctx.drawImage(vid, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
          if (vid.currentTime < end && !vid.ended) requestAnimationFrame(draw);
        };
        draw();
        stopAt();
      };
    };
    vid.onerror = function () { reject(new Error('영상을 읽지 못했습니다.')); };
  });
}

function capUpload(blob, d) {
  return new Promise(function (resolve, reject) {
    if (!blob) { reject(new Error('보낼 파일이 없습니다.')); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var name = 'petko_' + (d.dog_id || 'dog') + '_' + d.slot + '_' + Date.now() + (d.kind === 'video' ? '.webm' : '.jpg');
      api('media_upload', { data: fr.result, name: name, mime: blob.type || (d.kind === 'video' ? 'video/webm' : 'image/jpeg') })
        .then(resolve).catch(reject);
    };
    fr.onerror = function () { reject(new Error('파일을 읽지 못했습니다.')); };
    fr.readAsDataURL(blob);
  });
}

/* ---------------- 집중훈련 · 교대휴게/검토 슬롯 ---------------- */

var TP = { date: '', data: null };

/* v1.7.7 — 집중훈련 + 재활(재활훈련·아쿠아재활·일반재활) 묶음 + 영상검토/발송.
 * 직원 교대 휴게는 이 화면에서 빼고 #/break 로 분리했다(지시 #21734·#21745·#21752). */
function viewTrainingPlan() {
  var v = $('#view');
  v.innerHTML = pageHead('집중·재활훈련 · 영상검토', '집중훈련 촬영 누적 + 재활훈련(아쿠아·일반) + 영상검토/발송 · 직원 휴게는 별도 화면',
    '<button class="btn sm primary" id="tpAdd">+ 배정</button><a class="btn sm" href="#/media/board">영상피드</a>' +
    '<a class="btn sm ghost" href="#/break">☕ 직원 휴게</a>') +
    dateNav('tpDate', state.date) + '<div id="tpBody" class="empty">불러오는 중…</div>';
  bindDateNav('tpDate', viewTrainingPlan);
  TP.date = state.date;
  api('training_plan', { date: state.date }).then(function (d) {
    TP.data = d;
    var c = d.counts || {};
    var html = '<div class="grid g4" style="margin:10px 0">' +
      stat('집중훈련', c.집중훈련 || 0) + stat('재활훈련(아쿠아·일반)', c.재활합계 || 0) +
      stat('영상검토/발송', c.검토발송 || 0) + stat('검수 대기', d.검수대기, d.검수대기 > 0) + '</div>';

    /* 카드 1 — 집중 · 재활훈련 (유형 칩으로 구분) */
    var train = d.훈련묶음 || [];
    html += '<div class="card"><div class="card-t"><span class="dot"></span>🎯 집중 · 재활훈련' +
      '<span class="muted small">집중훈련 ' + (c.집중훈련 || 0) + ' · 재활 ' + (c.재활합계 || 0) + '</span>' +
      '<span class="spacer"></span><span class="muted">' + train.length + '건</span></div>';
    if (!train.length) html += '<div class="empty">배정이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>시간</th><th>구분</th><th>선생님</th><th>아이</th><th>상태</th><th></th></tr></thead><tbody>';
      train.forEach(function (b) {
        html += '<tr><td>' + esc(b.start) + '~' + esc(b.end) + '</td>' +
          '<td><span class="chip mini ' + (b.집중 ? 'warn' : 'ok') + '">' + esc(b.유형표시 || b.유형) + '</span></td>' +
          '<td><b>' + esc(b.staff) + '</b></td>' +
          '<td>' + esc(b.개체 || '-') + '</td><td>' + esc(b.상태) + '</td>' +
          '<td>' + (d.canEdit ? '<button class="btn sm" data-tdel="' + esc(b.block_id) + '">취소</button>' : '') + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';

    /* 카드 2 — 영상검토/발송 (교대 휴게 문구 제거) */
    var rev = d.검토발송 || [];
    html += '<div class="card"><div class="card-t"><span class="dot"></span>🎬 영상검토/발송' +
      '<span class="spacer"></span><span class="muted">' + rev.length + '건</span></div>';
    if (!rev.length) html += '<div class="empty">배정이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>시간</th><th>선생님</th><th>아이</th><th>상태</th><th></th></tr></thead><tbody>';
      rev.forEach(function (b) {
        html += '<tr><td>' + esc(b.start) + '~' + esc(b.end) + '</td><td><b>' + esc(b.staff) + '</b></td>' +
          '<td>' + esc(b.개체 || '-') + '</td><td>' + esc(b.상태) + '</td>' +
          '<td>' + (d.canEdit ? '<button class="btn sm" data-tdel="' + esc(b.block_id) + '">취소</button>' : '') + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';

    html += '<div class="card"><div class="card-t"><span class="dot"></span>오늘 영상피드' +
      '<a class="btn sm ghost" style="margin-left:auto" href="#/break">☕ 직원 휴게 ' + (c.휴게 || 0) + '건</a></div>' +
      (d.슬롯.length ? '<div class="row">' + d.슬롯.map(function (s) {
        return '<span class="chip ' + (s.승인상태 === 'pending' ? 'warn' : s.승인상태 === 'approved' ? 'ok' : 'mini') + '">' +
          esc(s.개체) + ' · ' + esc(s.slotLabel) + ' · ' + esc(s.승인상태 || '-') + '</span>';
      }).join('') + '</div>' : '<div class="empty">오늘 촬영 기록이 없습니다.</div>') + '</div>';
    var box = document.querySelector('#tpBody');
    if (box) box.outerHTML = '<div id="tpBody">' + html + '</div>';
    bindTpDelete(null, viewTrainingPlan);
  });
  var add = document.querySelector('#tpAdd');
  if (add) add.onclick = tpAddModal;
}

function bindTpDelete(_x, refresh) {
  var dels = document.querySelectorAll('[data-tdel]');
  for (var i = 0; i < dels.length; i++) {
    dels[i].onclick = function () {
      var id = this.getAttribute('data-tdel');
      guard(api('training_block', { op: 'remove', block_id: id })).then(function () { toast('취소했습니다'); refresh(); });
    };
  }
}

/* ☕ 직원 휴게 — 직원 교대 휴게·식사 시간 배정(집중·재활훈련과 분리) */
function viewBreak() {
  var v = $('#view');
  v.innerHTML = pageHead('☕ 직원 휴게', '직원 교대 휴게 · 식사 시간 배정',
    '<button class="btn sm primary" id="brAdd">+ 휴게 배정</button>') +
    dateNav('brDate', state.date) + '<div id="brBody" class="empty">불러오는 중…</div>';
  bindDateNav('brDate', viewBreak);
  TP.date = state.date;
  api('training_plan', { date: state.date }).then(function (d) {
    if (!d) return;
    var list = (d.휴게 || []).slice().sort(function (a, b) { return a.start < b.start ? -1 : (a.start > b.start ? 1 : 0); });
    var who = {};
    list.forEach(function (b) { who[b.staff_id] = true; });
    var people = Object.keys(who).length;
    var html = '<div class="grid g3" style="margin:10px 0">' + stat('휴게 슬롯', list.length) +
      stat('배정 직원', people + '명') + stat('총 휴게', (function () {
        var m = 0; list.forEach(function (b) { var s = b.start.split(':'), e = b.end.split(':'); if (s.length === 2 && e.length === 2) m += (e[0] * 60 + +e[1]) - (s[0] * 60 + +s[1]); });
        return m + '분';
      })()) + '</div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>오늘 직원 휴게' +
      '<span class="muted small">' + esc(d.date || '') + '</span><span class="spacer"></span><span class="muted">' + list.length + '건</span></div>';
    if (!list.length) html += '<div class="empty">배정된 직원 휴게가 없습니다. [+ 휴게 배정]에서 직원과 시간을 넣으세요.</div>';
    else {
      html += '<table><thead><tr><th>시간</th><th>직원</th><th>메모</th><th>상태</th><th></th></tr></thead><tbody>';
      list.forEach(function (b) {
        html += '<tr><td>' + esc(b.start) + '~' + esc(b.end) + '</td><td><b>' + esc(b.staff) + '</b>' +
          (b.호칭 ? ' <span class="muted small">' + esc(b.호칭) + '</span>' : '') + '</td>' +
          '<td>' + esc(b.메모 || '-') + '</td><td>' + esc(b.상태) + '</td>' +
          '<td>' + (d.canEdit ? '<button class="btn sm" data-tdel="' + esc(b.block_id) + '">취소</button>' : '') + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';
    var box = document.querySelector('#brBody');
    if (box) box.outerHTML = '<div id="brBody">' + html + '</div>';
    bindTpDelete(null, viewBreak);
  });
  var add = document.querySelector('#brAdd');
  if (add) add.onclick = brAddModal;
}

/* 직원 휴게 배정 모달 — 강아지 선택 없이 직원·시작·종료·메모만 */
function brAddModal() {
  api('staffs', {}).then(function (sd) {
    var staff = (sd && sd.staff) || [];
    var html = '<h3>☕ 직원 휴게 배정</h3>' +
      '<label class="f"><span class="l">직원</span><select id="brStaff">' + staff.map(function (s) {
        return '<option value="' + esc(s.staff_id) + '">' + esc(s.이름) + ' · ' + esc(s.팀 || '') + '</option>';
      }).join('') + '</select></label>' +
      '<div class="grid g2"><label class="f"><span class="l">시작 시각</span><input type="time" id="brStart" value="12:00"></label>' +
      '<label class="f"><span class="l">종료 시각</span><input type="time" id="brEnd" value="12:40"></label></div>' +
      '<label class="f"><span class="l">메모 (선택)</span><input type="text" id="brMemo" placeholder="예: 점심 / 교대 휴게"></label>' +
      '<div class="foot"><button class="btn" id="brX">닫기</button><button class="btn primary" id="brGo">저장</button></div>';
    modal(html);
    var x = document.querySelector('#brX'); if (x) x.onclick = closeModal;
    var go = document.querySelector('#brGo');
    if (go) go.onclick = function () {
      guard(api('training_block', { date: TP.date || state.date, 유형: '휴게',
        staff_id: document.querySelector('#brStaff').value,
        start: document.querySelector('#brStart').value, end: document.querySelector('#brEnd').value,
        메모: document.querySelector('#brMemo').value }))
        .then(function () { closeModal(); toast('휴게를 배정했습니다'); viewBreak(); });
    };
  });
}

function tpAddModal() {
  api('staffs', {}).then(function (sd) {
    api('dogs', {}).then(function (dd) {
      var staff = (sd && sd.staff) || [], dogs = (dd && (dd.dogs || dd.items)) || [];
      var html = '<h3>집중 · 재활훈련 · 영상검토 배정</h3>' +
        '<div class="grid g2"><label class="f"><span class="l">구분</span><select id="tpType">' +
        '<option value="집중훈련">집중훈련(촬영 누적)</option>' +
        '<option value="재활훈련">재활훈련</option>' +
        '<option value="아쿠아재활">아쿠아재활</option>' +
        '<option value="일반재활">일반재활</option>' +
        '<option value="검토발송">영상검토/발송</option></select></label>' +
        '<label class="f"><span class="l">선생님</span><select id="tpStaff">' + staff.map(function (s) { return '<option value="' + esc(s.staff_id) + '">' + esc(s.이름) + ' · ' + esc(s.팀 || '') + '</option>'; }).join('') + '</select></label></div>' +
        '<div class="grid g2"><label class="f"><span class="l">시작</span><input type="time" id="tpStart" value="10:30"></label>' +
        '<label class="f"><span class="l">종료</span><input type="time" id="tpEnd" value="11:10"></label></div>' +
        '<label class="f"><span class="l">아이(선택)</span><select id="tpDog"><option value="">(없음)</option>' +
        dogs.map(function (x) { return '<option value="' + esc(x.dog_id || x.id) + '">' + esc(x.이름 || x.dog_id) + '</option>'; }).join('') + '</select></label>' +
        '<div class="muted small" style="margin-top:6px">직원 교대 휴게는 <a href="#/break">☕ 직원 휴게</a> 화면에서 따로 배정합니다.</div>' +
        '<div class="foot"><button class="btn" id="tpX">닫기</button><button class="btn primary" id="tpGo">저장</button></div>';
      modal(html);
      var x = document.querySelector('#tpX'); if (x) x.onclick = closeModal;
      var go = document.querySelector('#tpGo');
      if (go) go.onclick = function () {
        guard(api('training_block', { date: TP.date || state.date, 유형: document.querySelector('#tpType').value,
          staff_id: document.querySelector('#tpStaff').value, dog_id: document.querySelector('#tpDog').value,
          start: document.querySelector('#tpStart').value, end: document.querySelector('#tpEnd').value }))
          .then(function () { closeModal(); toast('배정했습니다'); viewTrainingPlan(); });
      };
    });
  });
}

/* 영상피드 위에 오늘의 훈련/휴게 요약을 붙인다. */
function v161MediaBoardWrap() {
  viewMediaBoard();
  setTimeout(function () {
    if ((location.hash || '').indexOf('#/media/board') !== 0) return;
    var head = document.querySelector('#view .page-h');
    if (!head || document.querySelector('#tpMini')) return;
    api('training_plan', { date: state.date }).then(function (d) {
      if (!d) return;
      head.insertAdjacentHTML('afterend',
        '<div class="card tpm-mini" id="tpMini"><div class="card-t"><span class="dot"></span>오늘 훈련·휴게 슬롯' +
        '<span class="spacer"></span><a class="btn sm" href="#/training-plan">배정/수정</a>' +
        '<button class="btn sm primary" id="tpCapture">📹 인앱 촬영</button></div>' +
        '<div class="row">' +
        '<a class="chip" href="#/training-plan">🎯 집중·재활훈련 ' + ((d.counts.집중재활 || d.counts.집중훈련) || 0) + '</a>' +
        '<a class="chip" href="#/training-plan">🎬 영상검토/발송 ' + d.counts.검토발송 + '</a>' +
        '<a class="chip" href="#/break">☕ 직원 휴게 ' + d.counts.휴게 + '</a>' +
        '<span class="chip ' + (d.검수대기 ? 'warn' : 'ok') + '">검수 대기 ' + d.검수대기 + '</span></div></div>');
      var b = document.querySelector('#tpCapture');
      if (b) b.onclick = function () { location.hash = '#/capture'; };
    }).catch(function () { });
  }, 0);
}

routes.push([/^#\/capture\/drafts\/?$/, viewCaptureDrafts, 'capture-drafts']);
routes.push([/^#\/capture\/?$/, viewCapture, 'capture']);
routes.push([/^#\/training-plan\/?$/, viewTrainingPlan, 'training']);
routes.push([/^#\/break\/?$/, viewBreak, 'break']);
(function () {
  for (var i = 0; i < routes.length; i++) {
    if (String(routes[i][0]).indexOf('#\\/media\\/board') >= 0) routes[i][1] = v161MediaBoardWrap;
  }
  /* v1.6.12 — 촬영·픽드랍은 사이드바의 독립 섹션(index.html)이 담당한다. */
  var side = document.querySelector('#side');
  if (side && !side.querySelector('a[href="#/capture/drafts"]')) {
    var grp = side.querySelector('[data-group="capture"]');
    if (grp) grp.insertAdjacentHTML('beforeend', '<a href="#/capture/drafts" data-nav="capture-drafts">🗂 드래프트 · 편집함</a>');
  }
})();

/* ============================================================
 * v1.6.1 프론트 (E) — 픽드랍 운행자 실시간 위치 · 앱 내 자체 내비 · 카카오/티맵
 * ============================================================ */

var VEH = { data: null, timer: null, markers: {}, nav: null, navTimer: null, layer: null, routeLine: null, follow: false };

function v161DriveLink(service, name, lat, lng) {
  var n = encodeURIComponent(name || '목적지');
  if (service === 'kakao') return 'kakaonavi://navigate?name=' + n + '&x=' + lng + '&y=' + lat + '&coord_type=wgs84&rp=' + n;
  return 'tmap://route?goalname=' + n + '&goalx=' + lng + '&goaly=' + lat;
}
function v161DriveWeb(service, name, lat, lng) {
  if (service === 'kakao') return 'https://map.kakao.com/link/to/' + encodeURIComponent(name || '목적지') + ',' + lat + ',' + lng;
  return 'https://tmap.life/'; /* 티맵 웹은 목적지 프리필을 지원하지 않아 앱 실행 안내로 대체 */
}

function v161VehiclePanelHtml(d) {
  var veh = (d && d.vehicles) || [];
  var html = '<div class="card veh-card" id="vehCard"><div class="card-t"><span class="dot"></span>🚗 실시간 운행 위치' +
    '<span class="spacer"></span><span class="muted">' + esc((d && d.폴링초) || 30) + '초 갱신 · ' + esc(String((d && d.시각) || '').substring(11, 16)) + '</span>' +
    '<button class="btn sm" id="vehRefresh">↻</button></div>';
  if (!veh.length) {
    html += '<div class="empty">운행 기록이 없습니다. 운행자가 [운행 시작]을 누르면 여기에 표시됩니다.</div></div>';
    return html;
  }
  veh.forEach(function (v) {
    var run = v.운행중;
    var stale = v.정지분 !== null && v.정지분 !== undefined ? v.정지분 : null;
    html += '<div class="veh-row' + (run ? ' on' : '') + '">' +
      '<div class="veh-ic">🚗</div><div class="veh-main"><div><b>' + esc(v.호차) + ' · ' + esc(v.담당자) + '</b> ' +
      '<span class="chip ' + (run ? (stale !== null && stale > 5 ? 'warn' : 'ok') : 'mini') + '">' + (run ? (stale !== null ? '운행중 · ' + stale + '분 전 수신' : '운행중') : '운행 종료') + '</span></div>';
    if (v.다음) {
      html += '<div class="muted">다음 ' + esc(v.다음.회차 || '') + ' · <b>' + esc(v.다음.개체) + '</b> ' +
        esc(v.다음.주소 || '') + (v.다음.남은km !== null && v.다음.남은km !== undefined ? ' · ' + v.다음.남은km + 'km / 약 ' + v.다음.eta분 + '분' : '') + '</div>';
    } else {
      html += '<div class="muted">' + (run ? '배정된 다음 목적지가 없습니다.' : '마지막 수신 ' + esc(String(v.시각 || '').substring(5, 16))) + '</div>';
    }
    html += '</div><div class="veh-act">';
    if (v.다음) {
      html += '<button class="btn sm primary" data-nav="' + esc(v.호차) + '">앱 내비</button>' +
        '<a class="btn sm" href="' + esc(v161DriveLink('kakao', v.다음.개체, v.다음.lat, v.다음.lng)) + '">카카오내비</a>' +
        '<a class="btn sm" href="' + esc(v161DriveLink('tmap', v.다음.개체, v.다음.lat, v.다음.lng)) + '">티맵</a>';
    }
    html += '</div></div>';
  });
  html += '<div class="muted" style="margin-top:6px">운행 위치는 업무·운행 중에만 수집되고 퇴근·운행 종료 시 자동 중단됩니다.</div></div>';
  return html;
}

function v161VehLoad() {
  if (!state.token) return;
  api('drive_positions', { date: PD.date || todayStr() }).then(function (d) {
    VEH.data = d;
    var card = document.querySelector('#vehCard');
    if (card) card.outerHTML = v161VehiclePanelHtml(d);
    else {
      var anchor = document.querySelector('#pdNotices') || document.querySelector('.pd-wrap');
      if (anchor && anchor.insertAdjacentHTML) anchor.insertAdjacentHTML('beforebegin', v161VehiclePanelHtml(d));
    }
    var rf = document.querySelector('#vehRefresh'); if (rf) rf.onclick = v161VehLoad;
    var nbs = document.querySelectorAll('[data-nav]');
    for (var i = 0; i < nbs.length; i++) nbs[i].onclick = function () { v161NavStart(this.getAttribute('data-nav')); };
    v161VehMapDraw(d);
  }).catch(function () { });
}

function v161VehMapDraw(d) {
  if (typeof L === 'undefined' || !PD.map) return;
  if (!VEH.layer) VEH.layer = L.layerGroup().addTo(PD.map);
  VEH.layer.clearLayers();
  VEH.markers = {};
  var list = (d && d.vehicles) || [];
  list.forEach(function (v) {
    if (v.lat === null || v.lat === undefined) return;
    var color = PD_VEH_COLOR[v.호차] || '#1F1F1F';
    var mk = L.marker([v.lat, v.lng], {
      icon: L.divIcon({ className: 'pd-ic', html: '<div class="veh-pin" style="--pin:' + color + '">🚗</div>', iconSize: [36, 36], iconAnchor: [18, 18] }),
      zIndexOffset: 900
    });
    mk.bindPopup('<b>🚗 ' + esc(v.호차) + ' · ' + esc(v.담당자) + '</b><br>' +
      (v.운행중 ? '운행중' : '운행 종료') + (v.시각 ? ' · ' + esc(String(v.시각).substring(5, 16)) : '') +
      (v.다음 ? '<br>다음: ' + esc(v.다음.개체) + ' (' + (v.다음.남은km === null ? '-' : v.다음.남은km + 'km') + ')' : ''));
    VEH.layer.addLayer(mk);
    VEH.markers[v.호차] = mk;
  });
  if (VEH.nav) v161NavUpdate();
}

function v161NavStart(vehLabel) {
  var list = (VEH.data && VEH.data.vehicles) || [], v = null;
  for (var i = 0; i < list.length; i++) if (list[i].호차 === vehLabel) v = list[i];
  if (!v) { toast('차량 위치를 찾을 수 없습니다'); return; }
  if (!v.다음) { toast('다음 목적지가 없습니다'); return; }
  VEH.nav = { 호차: v.호차, 다음: v.다음, lastRoute: null, lastKey: '' };
  VEH.follow = true;
  v161NavUpdate(true);
  if (VEH.navTimer) clearInterval(VEH.navTimer);
  VEH.navTimer = setInterval(function () {
    if (!VEH.nav || (location.hash || '').indexOf('#/pickdrop') !== 0) { clearInterval(VEH.navTimer); VEH.navTimer = null; return; }
    v161VehLoad();
  }, 10000);
}

function v161NavStop() {
  VEH.nav = null; VEH.follow = false;
  if (VEH.navTimer) { clearInterval(VEH.navTimer); VEH.navTimer = null; }
  var b = document.querySelector('#navBar'); if (b) b.innerHTML = '';
  if (VEH.routeLine && PD.map) { try { PD.map.removeLayer(VEH.routeLine); } catch (e) { } }
  VEH.routeLine = null;
}

function v161NavUpdate(force) {
  if (!VEH.nav) return;
  var list = (VEH.data && VEH.data.vehicles) || [], v = null;
  for (var i = 0; i < list.length; i++) if (list[i].호차 === VEH.nav.호차) v = list[i];
  if (!v) return;
  if (v.다음) VEH.nav.다음 = v.다음;
  var d = VEH.nav.다음;
  var bar = document.querySelector('#navBar');
  if (!bar) {
    var host = document.querySelector('#view .page-h');
    if (host && host.insertAdjacentHTML) host.insertAdjacentHTML('afterend', '<div id="navBar"></div>');
    bar = document.querySelector('#navBar');
  }
  if (!bar) return;
  var head = '<div class="nav-bar"><div class="nav-i">🧭</div><div class="nav-main"><div class="nav-t">앱 내 자체 내비 · ' + esc(VEH.nav.호차) + '</div>' +
    '<div class="nav-turn" id="navTurn">경로 계산 중…</div>' +
    '<div class="muted" id="navRest">다음 ' + esc(d.개체) + ' · ' + esc(d.주소 || '') + '</div></div>' +
    '<div class="nav-act"><button class="btn sm" id="navFollow">중심 ' + (VEH.follow ? 'ON' : 'OFF') + '</button>' +
    '<a class="btn sm" href="' + esc(v161DriveLink('kakao', d.개체, d.lat, d.lng)) + '">카카오</a>' +
    '<a class="btn sm" href="' + esc(v161DriveLink('tmap', d.개체, d.lat, d.lng)) + '">티맵</a>' +
    '<button class="btn sm ghost" id="navX">종료</button></div></div>';
  bar.innerHTML = head;
  var fx = document.querySelector('#navX'); if (fx) fx.onclick = v161NavStop;
  var ff = document.querySelector('#navFollow');
  if (ff) ff.onclick = function () { VEH.follow = !VEH.follow; v161NavUpdate(true); };

  if (v.lat === null || v.lat === undefined) return;
  var key = v.호차 + '|' + d.stop_id + '|' + Math.round(v.lat * 10000) + ',' + Math.round(v.lng * 10000);
  if (!force && VEH.nav.lastKey === key) {
    v161NavPaintDistance(v, d);
    return;
  }
  VEH.nav.lastKey = key;
  v161OsrmRoute(v, d).then(function (r) {
    if (!r) { v161NavPaintDistance(v, d); return; }
    VEH.nav.lastRoute = r;
    v161NavPaintDistance(v, d, r);
    v161NavDrawLine(r);
    if (VEH.follow && PD.map) {
      try { PD.map.setView([v.lat, v.lng], Math.max(PD.map.getZoom(), 15), { animate: true }); } catch (e) { }
    }
  });
}

function v161NavPaintDistance(v, d, route) {
  var turn = document.querySelector('#navTurn'), rest = document.querySelector('#navRest');
  if (!turn) return;
  var km = d.남은km, min = d.eta분;
  var instr = '직진';
  if (route) {
    km = Math.round((route.distance || 0) / 100) / 10;
    min = Math.max(1, Math.round((route.duration || 0) / 60));
    instr = v161TurnText(route.next);
  } else {
    for (var i = 0; i < ((VEH.data && VEH.data.vehicles) || []).length; i++) {
      var x = VEH.data.vehicles[i];
      if (x.호차 === v.호차 && x.다음) { km = x.다음.남은km; min = x.다음.eta분; }
    }
  }
  turn.innerHTML = '<b>' + esc(instr) + '</b>' + (km !== null && km !== undefined ? ' · <b>' + km + 'km</b> · 약 ' + min + '분' : '');
  rest.innerHTML = '다음 ' + esc(d.개체) + ' · ' + esc(d.주소 || '') + ' · 예정 ' + esc(pdTime(d.예정시각) || '-');
}

function v161TurnText(step) {
  if (!step) return '경로를 따라 직진';
  var m = step.maneuver || {};
  var type = m.type || '', mod = m.modifier || '';
  var road = step.name ? ' (' + step.name + ')' : '';
  var map = {
    'turn': '회전', 'new name': '직진', 'continue': '직진', 'merge': '합류', 'on ramp': '진입',
    'off ramp': '진출', 'fork': '갈림길', 'end of road': '도로 끝', 'roundabout': '회전교차로', 'arrive': '목적지 도착'
  };
  if (type === 'arrive') return '목적지 도착';
  var dir = { 'left': '좌회전', 'right': '우회전', 'slight left': '좌측', 'slight right': '우측',
              'sharp left': '급좌회전', 'sharp right': '급우회전', 'straight': '직진', 'uturn': '유턴' }[mod] || '';
  var dist = step.distance ? ' · ' + Math.round(step.distance) + 'm' : '';
  return (dir || map[type] || '직진') + road + dist;
}

function v161OsrmRoute(from, to) {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  if (from.lat === null || from.lat === undefined || to.lat === null || to.lat === undefined) return Promise.resolve(null);
  var url = PD_OSRM + '/route/v1/driving/' + from.lng + ',' + from.lat + ';' + to.lng + ',' + to.lat +
    '?overview=full&geometries=geojson&steps=true';
  return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
    var rt = j && j.routes && j.routes[0];
    if (!rt) return null;
    var step = null, legs = rt.legs || [];
    if (legs[0] && legs[0].steps && legs[0].steps.length) step = legs[0].steps[0];
    return { distance: rt.distance, duration: rt.duration, coords: rt.geometry.coordinates, next: step };
  }).catch(function () { return null; });
}

function v161NavDrawLine(r) {
  if (typeof L === 'undefined' || !PD.map || !r || !r.coords) return;
  if (VEH.routeLine) { try { PD.map.removeLayer(VEH.routeLine); } catch (e) { } }
  var pts = [];
  for (var i = 0; i < r.coords.length; i++) pts.push([r.coords[i][1], r.coords[i][0]]);
  VEH.routeLine = L.polyline(pts, { color: '#0E7C66', weight: 6, opacity: 0.85, dashArray: '1 0' }).addTo(PD.map);
}

/* 기존 팝업에 목적지별 카카오/티맵 버튼을 덧붙인다. */
(function () {
  if (typeof pdPopupHtml !== 'function') return;
  var orig = pdPopupHtml;
  pdPopupHtml = function (s) {
    var h = orig(s);
    if (s.lat === null || s.lat === undefined) return h;
    var k = v161DriveLink('kakao', s.개체, s.lat, s.lng), t = v161DriveLink('tmap', s.개체, s.lat, s.lng);
    return h.replace(/<\/div>\s*$/, '') +
      '<div class="row" style="gap:4px;margin-top:4px"><a class="btn sm" href="' + esc(k) + '">카카오내비</a>' +
      '<a class="btn sm" href="' + esc(t) + '">티맵</a>' +
      '<a class="btn sm ghost" href="' + esc(v161DriveWeb('kakao', s.개체, s.lat, s.lng)) + '" target="_blank" rel="noopener">웹지도</a></div></div>';
  };
})();

function v161PickdropWrap() {
  viewPickdrop();
  setTimeout(function () {
    if ((location.hash || '').indexOf('#/pickdrop') !== 0) return;
    v161VehLoad();
    if (VEH.timer) clearInterval(VEH.timer);
    VEH.timer = setInterval(function () {
      if ((location.hash || '').indexOf('#/pickdrop') !== 0) { clearInterval(VEH.timer); VEH.timer = null; return; }
      if (typeof document !== 'undefined' && document.hidden) return;
      v161VehLoad();
    }, 30000);
  }, 0);
}

/* 경영포탈에도 차량 요약 카드 */
function v161ExecWrap() {
  viewExec();
  setTimeout(function () {
    if ((location.hash || '').indexOf('#/exec') !== 0 && (location.hash || '').indexOf('#/ceo') !== 0) return;
    var head = document.querySelector('#view .page-h') || document.querySelector('#view h1');
    if (!head || document.querySelector('#execVeh')) return;
    head.insertAdjacentHTML('afterend', '<div class="card" id="execVeh"><div class="card-t"><span class="dot"></span>🚗 픽드랍 운행' +
      '<span class="spacer"></span><a class="btn sm" href="#/pickdrop">라이브맵</a></div>' +
      '<div class="muted">오늘 운행 기록을 불러오는 중…</div></div>');
    var box = document.querySelector('#execVeh');
    api('drive_positions', { date: todayStr() }).then(function (d) {
      if (!box) return;
      var veh = (d && d.vehicles) || [];
      var html = '<div class="card-t"><span class="dot"></span>🚗 픽드랍 운행' +
        '<span class="spacer"></span><a class="btn sm" href="#/pickdrop">라이브맵</a></div>';
      if (!veh.length) html += '<div class="muted">오늘 운행 기록이 없습니다.</div>';
      else html += '<div class="row">' + veh.map(function (v) {
        return '<span class="chip ' + (v.운행중 ? 'ok' : 'mini') + '">🚗 ' + esc(v.호차) + ' · ' + esc(v.담당자) +
          (v.다음 ? ' → ' + esc(v.다음.개체) + (v.다음.eta분 ? ' ' + v.다음.eta분 + '분' : '') : '') + '</span>';
      }).join('') + '</div>';
      box.innerHTML = html;
    }).catch(function () {
      setTimeout(function () {
        api('drive_positions', { date: todayStr() }).then(function (d) {
          var veh = (d && d.vehicles) || [];
          if (!box) return;
          box.innerHTML = '<div class="card-t"><span class="dot"></span>🚗 픽드랍 운행' +
            '<span class="spacer"></span><a class="btn sm" href="#/pickdrop">라이브맵</a></div>' +
            (veh.length ? '<div class="row">' + veh.map(function (v) {
              return '<span class="chip ' + (v.운행중 ? 'ok' : 'mini') + '">🚗 ' + esc(v.호차) + ' · ' + esc(v.담당자) + '</span>';
            }).join('') + '</div>' : '<div class="muted">오늘 운행 기록이 없습니다.</div>');
        }).catch(function () {
          if (box) box.innerHTML = '<div class="card-t"><span class="dot"></span>🚗 픽드랍 운행</div><div class="muted">운행 정보를 불러오지 못했습니다. 새로고침해 주세요.</div>';
        });
      }, 1500);
    });
  }, 0);
}

(function () {
  for (var i = 0; i < routes.length; i++) {
    var src = String(routes[i][0]);
    if (src.indexOf('#\\/pickdrop') >= 0) routes[i][1] = v161PickdropWrap;
    if (src.indexOf('#\\/exec') >= 0) routes[i][1] = v161ExecWrap;
  }
})();

/* ============================================================
 * v1.6.1 프론트 (F) — 마스터 동기화/CSV · 견주 상세(스토어·채팅·동의) · PB
 * ============================================================ */

/* ---------------- 마스터 툴바 ---------------- */

function v161MasterView() {
  viewMaster();
  setTimeout(function () {
    if ((location.hash || '').indexOf('#/master') !== 0) return;
    var head = document.querySelector('#view .page-h');
    if (!head || document.querySelector('#msSyncBar')) return;
    head.insertAdjacentHTML('afterend',
      '<div class="card ms-toolbar" id="msSyncBar"><div class="card-t"><span class="dot"></span>시트 · 엑셀 양방향' +
      '<span class="spacer"></span><span class="muted">앞자리 0·날짜 보존(UTF-8 BOM)</span></div>' +
      '<div class="row">' +
      '<button class="btn sm primary" id="msSync">↻ 시트 즉시 동기화</button>' +
      '<button class="btn sm" id="msExport">⬇ CSV 내려받기</button>' +
      '<button class="btn sm" id="msImport">⬆ CSV 올리기</button>' +
      '<button class="btn sm" id="msValid">▣ 시트 드롭다운 적용</button>' +
      '<span class="spacer"></span><span class="muted" id="msSyncInfo"></span></div></div>');
    var s = document.querySelector('#msSync'); if (s) s.onclick = v161MasterSync;
    var ex = document.querySelector('#msExport'); if (ex) ex.onclick = v161MasterExport;
    var im = document.querySelector('#msImport'); if (im) im.onclick = v161MasterImport;
    var va = document.querySelector('#msValid'); if (va) va.onclick = v161MasterValidation;
  }, 0);
}

function v161MasterSync() {
  var info = document.querySelector('#msSyncInfo');
  if (info) info.textContent = '동기화 중…';
  guard(api('master_sync', { table: MASTER_TABLE })).then(function (r) {
    var keys = [];
    for (var k in (r.counts || {})) if (r.counts.hasOwnProperty(k)) keys.push(k + ' ' + r.counts[k]);
    toast('시트 즉시 동기화 완료 · ' + keys.slice(0, 4).join(' · '));
    if (info) info.textContent = '동기화 ' + String(r.시각 || '').substring(11, 19);
    cacheBust('');
    loadMaster();
  });
}

function v161MasterExport() {
  guard(api('master_export', { table: MASTER_TABLE })).then(function (r) {
    if (!r || !r.csv) { toast('내보낼 데이터가 없습니다'); return; }
    try {
      var blob = new Blob([r.csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = r.filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      toast(r.rows + '행 CSV를 내려받았습니다 · 엑셀에서 바로 열립니다');
    } catch (e) {
      modal('<h3>CSV</h3><div class="muted">' + esc(r.filename) + '</div><textarea rows="12" style="width:100%">' + esc(r.csv) + '</textarea>' +
        '<div class="foot"><button class="btn" id="cexCsv">닫기</button></div>');
      var x = document.querySelector('#cexCsv'); if (x) x.onclick = closeModal;
    }
  });
}

function v161MasterImport() {
  modal('<h3>CSV · 엑셀 일괄 올리기</h3>' +
    '<div class="muted">[⬇ CSV 내려받기]로 받은 양식에 값을 채워 올리면 됩니다. 최대 500행 · ' + esc(MASTER_TABLE) + '</div>' +
    '<label class="f"><span class="l">파일</span><input type="file" id="miFile" accept=".csv,text/csv"></label>' +
    '<label class="f"><span class="l">또는 붙여넣기</span><textarea id="miText" rows="6" placeholder="헤더 포함 CSV"></textarea></label>' +
    '<div class="foot"><button class="btn" id="miX">닫기</button><button class="btn primary" id="miGo">반영</button></div>');
  var x = document.querySelector('#miX'); if (x) x.onclick = closeModal;
  var file = document.querySelector('#miFile');
  if (file) file.onchange = function () {
    var f = file.files && file.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () { var t = document.querySelector('#miText'); if (t) t.value = fr.result; };
    fr.readAsText(f, 'utf-8');
  };
  var go = document.querySelector('#miGo');
  if (go) go.onclick = function () {
    var csv = document.querySelector('#miText').value;
    if (!csv.trim()) { toast('CSV 내용이 없습니다'); return; }
    guard(api('master_import', { table: MASTER_TABLE, csv: csv })).then(function (r) {
      closeModal();
      toast('반영 완료 · 신규 ' + r.created + ' · 수정 ' + r.updated + ' · 건너뜀 ' + r.skipped);
      if (r.errors && r.errors.length) {
        modal('<h3>일부 행 오류</h3><div class="muted">' + r.errors.length + '건</div><table><thead><tr><th>행</th><th>키</th><th>오류</th></tr></thead><tbody>' +
          r.errors.map(function (e) { return '<tr><td>' + e.row + '</td><td>' + esc(e.id) + '</td><td>' + esc(e.error) + '</td></tr>'; }).join('') +
          '</tbody></table><div class="foot"><button class="btn" id="miErrX">닫기</button></div>');
        var e2 = document.querySelector('#miErrX'); if (e2) e2.onclick = closeModal;
      }
      cacheBust(''); loadMaster();
    });
  };
}

function v161MasterValidation() {
  guard(api('master_validation', {})).then(function (r) {
    toast('시트 드롭다운 ' + r.applied + '개 열 적용');
    var skipped = (r.details || []).filter(function (x) { return x.error; });
    if (skipped.length) toast('일부 열은 시트 권한/형식 때문에 건너뛰었습니다', 3000);
  });
}

/* ---------------- 견주 상세 — 스토어·채팅·동의 이력 ---------------- */

function v161OwnerView(id) {
  viewOwner(id);
  var v = $('#view');
  if (v && v.insertAdjacentHTML) v.insertAdjacentHTML('beforeend', '<div id="owAct" class="empty">활동 불러오는 중…</div>');
  v161OwnerActivity(id, '');
}

function v161OwnerActivity(ownerId, dogId) {
  var wx = GNOTE.weather || {};
  api('owner_activity', { owner_id: ownerId, wx: wx }).then(function (d) {
    var box = document.querySelector('#owAct');
    if (!box || !d) return;
    var html = '<div class="card"><div class="card-t"><span class="dot"></span>견주 활동 · 스토어/채팅/동의' +
      '<span class="spacer"></span><a class="btn sm" href="#/chat?room=' + esc(d.chat.room_id) + '">채팅 열기</a></div>' +
      '<div class="grid g4" style="margin-bottom:8px">' + stat('미결제', money(d.미결제합계) + '원', d.미결제합계 > 0) +
      stat('스토어 활동', d.store.length + '건') + stat('채팅 안읽음', d.chat.안읽음, d.chat.안읽음 > 0) +
      stat('동의서', d.consents.length + '건') + '</div>' +
      '<div class="grid g4" style="margin-bottom:8px">' +
      stat('바우처 잔여', (d.vouchers || []).filter(function (x) { return x.상태 === '사용중'; }).reduce(function (a, b) { return a + b.잔여; }, 0) + '회') +
      stat('사용가능 쿠폰', (d.coupons || []).filter(function (x) { return x.상태 === '발행'; }).length) +
      stat('카톡 이력', (d.kakaoTotal || 0) + '건') +
      stat('결제', (d.pays || []).length + '건') + '</div>';

    if (d.추천 && d.추천.length) {
      html += '<div class="muted" style="margin:6px 0 2px">추천 매칭</div><div class="row">';
      d.추천.forEach(function (r) {
        html += '<span class="chip">' + esc(r.개체) + ' · ' + (r.items.length ? esc(r.items[0].품목명) + ' 외 ' + r.items.length : '매칭 없음') + '</span>';
      });
      html += '</div>';
    }

    html += '<div class="muted" style="margin:10px 0 2px">바우처 · 쿠폰</div>';
    var vlist = (d.vouchers || []).filter(function (x) { return x.상태 !== '취소'; });
    if (!vlist.length) html += '<div class="empty">보유 바우처가 없습니다.</div>';
    else html += '<div class="row">' + vlist.map(function (v) {
      return '<span class="chip ' + (v.상태 !== '사용중' ? 'mini' : (v.경고 ? 'warn' : 'ok')) + '">' + esc(v.개체) + ' · ' + esc(v.서비스) + ' ' + v.잔여 + '/' + v.총횟수 + '회' + (v.만료일 ? ' · ~' + esc(v.만료일) : '') + '</span>';
    }).join('') + '</div>';
    var clist = (d.coupons || []).filter(function (x) { return x.상태 === '발행'; });
    if (clist.length) html += '<div class="row" style="margin-top:6px">' + clist.map(function (c) {
      return '<span class="chip ok">🏷 ' + esc(c.명칭) + ' · ' + esc(c.할인표시) + ' · ' + esc(c.코드) + '</span>';
    }).join('') + '</div>';
    else html += '<div class="muted" style="margin-top:4px">사용 가능한 쿠폰이 없습니다. <a href="#/coupon">쿠폰 발행</a></div>';

    html += '<div class="muted" style="margin:10px 0 2px">카톡 상담/소통 이력</div>';
    html += '<div class="row" style="margin-bottom:6px"><button class="btn sm primary" id="owKakao">💬 카톡 대화내역(.txt) 가져오기</button>' +
      '<span class="muted">' + (d.kakaoTotal || 0) + '건 저장됨</span></div>';
    if (!(d.kakao || []).length) html += '<div class="empty">가져온 카톡 이력이 없습니다.</div>';
    else html += '<div class="ow-chat">' + d.kakao.slice(0, 8).map(function (k) {
      return '<div class="cm-line"><span class="muted">' + esc(k.날짜 + ' ' + k.시각) + ' · ' + esc(k.발신자) + '</span> ' +
        (k.유형 && k.유형 !== '텍스트' ? '<span class="chip mini">' + esc(k.유형) + '</span> ' : '') + esc(String(k.내용 || '').replace(/\n/g, ' ').substring(0, 80)) + '</div>';
    }).join('') + '</div>';

    html += '<div class="muted" style="margin:10px 0 2px">스토어 활동(추천·장바구니·구매)</div>';
    if (!d.store.length) html += '<div class="empty">스토어 활동이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>시각</th><th>유형</th><th>개체</th><th>상품</th><th>금액</th></tr></thead><tbody>';
      d.store.slice(0, 12).forEach(function (s) {
        html += '<tr><td>' + esc(String(s.시각).substring(5, 16)) + '</td><td>' + storeChip(s.유형) + '</td>' +
          '<td>' + esc(s.개체 || s.dog_id) + '</td><td>' + esc(s.품목명 || s.sku) + '</td><td>' + (s.금액 ? money(s.금액) + '원' : '-') + '</td></tr>';
      });
      html += '</tbody></table>';
    }

    html += '<div class="muted" style="margin:10px 0 2px">장바구니 · 결제</div>';
    if (!d.cart.length) html += '<div class="empty">장바구니 이력이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>날짜</th><th>개체</th><th>항목</th><th>금액</th><th>상태</th></tr></thead><tbody>';
      d.cart.slice(0, 10).forEach(function (c) {
        html += '<tr><td>' + esc(c.날짜) + '</td><td>' + esc(c.개체) + '</td><td>' + esc(c.항목명) + '</td>' +
          '<td>' + money(c.금액) + '원</td><td>' + esc(c.상태) + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    if (d.pays && d.pays.length) {
      html += '<div class="muted" style="margin:10px 0 2px">결제 내역 (항목별)</div>';
      d.pays.slice(0, 5).forEach(function (p) {
        html += '<div class="gp-row"><div class="row"><b>' + esc(String(p.결제시각).substring(0, 16)) + '</b>' +
          '<span class="chip mini">' + esc(p.결제수단) + '</span>' + (p.개체 ? '<span class="chip mini">' + esc(p.개체) + '</span>' : '') +
          '<span class="spacer"></span><b>' + money(p.금액) + '원</b></div>' +
          '<div class="muted">정가 ' + money(p.정가합계) + ' · 할인 ' + money(p.할인액) + '원</div>' +
          payItemsHtml(p.항목) + '</div>';
      });
    }

    html += '<div class="muted" style="margin:10px 0 2px">보호자 상담 채팅</div>';
    if (!d.chat.messages.length) html += '<div class="empty">아직 대화가 없습니다. <a href="#/chat?room=' + esc(d.chat.room_id) + '">첫 메시지 보내기</a></div>';
    else {
      html += '<div class="ow-chat">' + d.chat.messages.slice(-4).map(function (m) {
        return '<div class="cm-line' + (m.내가보냄 ? ' mine' : '') + '"><b>' + esc(m.보낸이) + '</b> ' + esc(m.본문 || '[' + (m.카드 && m.카드.title || '카드') + ']') + '</div>';
      }).join('') + '</div>';
    }

    if (d.consents.length) {
      html += '<div class="muted" style="margin:10px 0 2px">미용 동의서</div><div class="row">' +
        d.consents.map(function (c) { return '<span class="chip ok">' + esc(c.개체) + ' · ' + esc(c.서명자명 || '') + ' · ' + esc(String(c.서명시각 || c.날짜).substring(0, 10)) + '</span>'; }).join('') + '</div>';
    }

    html += '<div class="row" style="margin-top:10px"><button class="btn sm primary" id="owLink">펫코도니아 링크</button>' +
      '<button class="btn sm" id="owStore">스토어 추천 새로고침</button>' +
      '<a class="btn sm" href="#/cart">장바구니</a></div></div>';
    box.outerHTML = '<div id="owAct">' + html + '</div>';
    var kk = document.querySelector('#owKakao');
    if (kk) kk.onclick = function () { v161KakaoImportModal(ownerId, ''); };
    var lk = document.querySelector('#owLink');
    if (lk) lk.onclick = function () {
      guard(api('guardian_link', { owner_id: ownerId })).then(function (r) {
        modal('<h3>펫코도니아 링크</h3><div class="muted">' + esc(r.owner_id) + '</div>' +
          '<textarea rows="3" style="width:100%" id="owLinkTxt" readonly>' + esc(r.url) + '</textarea>' +
          '<div class="muted">보호자에게 보내면 알림장·스토어·채팅이 열립니다.</div>' +
          '<div class="foot"><button class="btn" id="owLinkX">닫기</button></div>');
        var x = document.querySelector('#owLinkX'); if (x) x.onclick = closeModal;
      });
    };
    var st = document.querySelector('#owStore');
    if (st) st.onclick = function () { v161Weather(true).then(function (w) { v161OwnerActivity(ownerId, dogId); }); };
  }).catch(function (e) { toast(e.message || '활동을 불러오지 못했습니다'); });
}

function storeChip(t) {
  var cls = t === '구매' ? 'ok' : (t === '장바구니' ? 'warn' : 'mini');
  return '<span class="chip ' + cls + '">' + esc(t) + '</span>';
}

/* ---------------- 카톡 대화내역 가져오기 ---------------- */

function v161KakaoImportModal(ownerId, dogId) {
  KAK = { ownerId: ownerId, dogId: dogId, items: [], previews: [], results: [] };
  var html = '<h3>💬 카톡 대화내역 가져오기</h3>' +
    '<div class="muted">카카오톡 [대화 내보내기] .txt 파일을 <b>여러 개 한 번에</b> 선택할 수 있습니다. 파일마다 대화상대를 자동 인식해 보호자를 매칭합니다.</div>' +
    '<label class="f"><span class="l">.txt 파일 (여러 개 선택 가능)</span><input type="file" id="kiFile" accept=".txt,text/plain" multiple></label>' +
    '<label class="f"><span class="l">또는 붙여넣기</span><textarea id="kiText" rows="4" placeholder="○○○ 님과 카카오톡 대화\n--------------- 2026년 3월 5일 화요일 ---------------\n오후 2:33, 김서연 : 안녕하세요"></textarea></label>' +
    '<div id="kiPreview" class="muted"></div>' +
    '<div class="foot"><button class="btn" id="kiX">닫기</button><button class="btn" id="kiParse">미리보기</button>' +
    '<button class="btn primary" id="kiGo">일괄 저장</button></div>';
  modal(html);
  var x = document.querySelector('#kiX'); if (x) x.onclick = closeModal;
  var file = document.querySelector('#kiFile');
  if (file) file.onchange = function () { v161KakaoReadFiles(file.files); };
  var pv = document.querySelector('#kiParse');
  if (pv) pv.onclick = function () {
    var ta = document.querySelector('#kiText');
    if (ta && ta.value.trim()) { KAK.items.push({ name: '붙여넣기', text: ta.value }); ta.value = ''; }
    v161KakaoPreviewAll();
  };
  var go = document.querySelector('#kiGo');
  if (go) go.onclick = function () {
    var ta2 = document.querySelector('#kiText');
    if (ta2 && ta2.value.trim()) { KAK.items.push({ name: '붙여넣기', text: ta2.value }); ta2.value = ''; }
    v161KakaoSaveAll();
  };
}

var KAK = { ownerId: '', dogId: '', items: [], previews: [], results: [] };

function v161KakaoReadFiles(list) {
  if (!list || !list.length) return;
  var i = 0;
  function next() {
    if (i >= list.length) { v161KakaoPreviewAll(); return; }
    var f = list[i++];
    var fr = new FileReader();
    fr.onload = function () { KAK.items.push({ name: f.name || ('kakao' + KAK.items.length + '.txt'), text: String(fr.result || '') }); next(); };
    fr.onerror = function () { next(); };
    fr.readAsText(f, 'utf-8');
  }
  next();
}

function v161KakaoPreviewAll() {
  var box = document.querySelector('#kiPreview');
  if (!KAK.items.length) { if (box) box.textContent = '파일을 선택하거나 내용을 붙여넣어 주세요.'; return; }
  if (box) box.innerHTML = '<div class="muted">대화상대 확인 중…</div>';
  KAK.previews = [];
  var i = 0;
  function next() {
    if (i >= KAK.items.length) { v161KakaoPaintPreview(); return; }
    var it = KAK.items[i++];
    guard(api('kakao_parse', { text: it.text })).then(function (r) {
      KAK.previews.push({ name: it.name, text: it.text, p: r || {} });
      next();
    }).catch(function () { KAK.previews.push({ name: it.name, text: it.text, p: { count: 0, error: '파싱 실패' } }); next(); });
  }
  next();
}

function v161KakaoPaintPreview() {
  var box = document.querySelector('#kiPreview');
  if (!box) return;
  if (!KAK.previews.length) { box.textContent = '미리보기 결과가 없습니다.'; return; }
  var html = '<div class="muted" style="margin:8px 0 4px">' + KAK.previews.length + '개 파일 · 자동 매칭 결과</div>';
  KAK.previews.forEach(function (pv, idx) {
    var p = pv.p || {};
    var kinds = [];
    for (var k in (p.kinds || {})) if (p.kinds.hasOwnProperty(k)) kinds.push(k + ' ' + p.kinds[k]);
    html += '<div class="gp-row"><div class="row"><b>' + esc(pv.name) + '</b>' +
      '<span class="chip mini">' + (p.count || 0) + '건</span>' +
      (p.counterpart ? '<span class="chip">' + esc(p.counterpart) + '</span>' : '<span class="chip warn">대화상대 미확인</span>') +
      '<span class="spacer"></span><span class="muted">' + esc(p.from || '') + ' ~ ' + esc(p.to || '') + '</span></div>' +
      '<div class="muted">' + (kinds.length ? '발송 정보: ' + esc(kinds.join(', ')) + ' · ' : '') +
      (p.matched ? '→ <b>' + esc(p.matched.이름) + '</b> 보호자 자동 매칭' : '→ 보호자를 직접 선택하세요') + '</div>' +
      (KAK.ownerId || p.matched ? '' :
        '<label class="f"><span class="l">보호자 연결</span><select data-kaksel="' + idx + '"><option value="">선택</option>' +
        (p.candidates || []).map(function (c) { return '<option value="' + esc(c.owner_id) + '">' + esc(c.이름) + ' · ' + esc(c.match) + '</option>'; }).join('') +
        '</select></label>') +
      '</div>';
  });
  box.innerHTML = html;
  if (!KAK.ownerId) {
    var sels = document.querySelectorAll('[data-kaksel]');
    for (var i = 0; i < sels.length; i++) {
      sels[i].onchange = function () {
        var idx = Number(this.getAttribute('data-kaksel'));
        if (KAK.previews[idx]) KAK.previews[idx].selected = this.value;
      };
    }
  }
}

function v161KakaoSaveAll() {
  if (!KAK.previews.length && KAK.items.length) { v161KakaoPreviewAll(); setTimeout(v161KakaoSaveAll, 300); return; }
  if (!KAK.previews.length) { toast('먼저 파일을 선택하거나 내용을 붙여넣어 주세요'); return; }
  var added = 0, skipped = 0, need = [];
  var i = 0;
  function next() {
    if (i >= KAK.previews.length) {
      var msg = '카톡 ' + added + '건 저장' + (skipped ? ' · 중복 ' + skipped + '건' : '');
      if (need.length) msg += ' · 보호자 미연결 ' + need.length + '개';
      closeModal();
      toast(msg, 3600);
      if (location.hash.indexOf('#/owners/') === 0) v161OwnerActivity(KAK.ownerId || '', '');
      else if (location.hash.indexOf('#/dogs/') === 0) route();
      return;
    }
    var pv = KAK.previews[i++];
    var p = pv.p || {};
    var oid = KAK.ownerId || pv.selected || (p.matched && p.matched.owner_id) || '';
    if (!oid) { need.push(pv.name); next(); return; }
    guard(api('kakao_import', { owner_id: oid, dog_id: KAK.dogId || '', text: pv.text, filename: pv.name }))
      .then(function (r) {
        if (r && r.needs_owner) need.push(pv.name);
        else { added += (r.added || 0); skipped += (r.skipped || 0); }
        next();
      }).catch(function (e) { KAK.results.push({ name: pv.name, error: e.message }); next(); });
  }
  next();
}

/* 개체 화면 — 견주 활동/스토어 링크 */
function v161DogView(id) {
  viewDog(id);
  var v = $('#view');
  if (v && v.insertAdjacentHTML) v.insertAdjacentHTML('beforeend', '<div id="dogAct"></div>');
  api('dog', { id: id }).then(function (d) {
    if (!d || !d.dog) return;
    var ownerId = d.dog.owner_id;
    api('owner_activity', { owner_id: ownerId }).then(function (a) {
      var box = document.querySelector('#dogAct');
      if (!box) return;
      var mine = (a.store || []).filter(function (s) { return s.dog_id === id; });
      var vdog = (a.vouchers || []).filter(function (x) { return x.dog_id === id && x.상태 === '사용중'; });
      var cd = (a.coupons || []).filter(function (x) { return x.상태 === '발행'; });
      var pdog = (a.pays || []).filter(function (p) { return p.dog_id === id; });
      var html = '<div class="card"><div class="card-t"><span class="dot"></span>이 아이 바우처·쿠폰·결제</div>' +
        '<div class="row"><a class="btn sm" href="#/owners/' + esc(ownerId) + '">견주 상세</a>' +
        '<a class="btn sm" href="#/chat?room=' + esc(a.chat.room_id) + '">보호자 채팅</a>' +
        '<a class="btn sm" href="#/cart">장바구니</a>' +
        '<a class="btn sm" href="#/voucher">바우처</a>' +
        '<button class="btn sm primary" id="dogKakao">💬 카톡 가져오기</button>' +
        '<span class="spacer"></span><span class="muted">스토어 ' + mine.length + '건 · 동의서 ' + (a.consents || []).filter(function (c) { return c.dog_id === id; }).length + '건</span></div>' +
        '<div class="row" style="margin-top:6px">' +
        (vdog.length ? vdog.map(function (v) { return '<span class="chip ' + (v.경고 ? 'warn' : 'ok') + '">' + esc(v.서비스) + ' ' + v.잔여 + '/' + v.총횟수 + '회</span>'; }).join('') : '<span class="muted">바우처 없음</span>') +
        (cd.length ? cd.map(function (c) { return '<span class="chip ok">🏷 ' + esc(c.명칭) + ' ' + esc(c.할인표시) + '</span>'; }).join('') : '') + '</div>';
      if (mine.length) {
        html += '<div class="row" style="margin-top:8px">' + mine.slice(0, 6).map(function (s) {
          return '<span class="chip mini">' + esc(s.유형) + ' · ' + esc(s.품목명 || s.sku) + '</span>';
        }).join('') + '</div>';
      } else html += '<div class="muted" style="margin-top:6px">아직 스토어 활동이 없습니다.</div>';
      if (pdog.length) {
        html += '<div class="muted" style="margin:8px 0 2px">결제 내역 (항목별)</div>';
        pdog.slice(0, 3).forEach(function (p) {
          html += '<div class="gp-row"><div class="row"><b>' + esc(String(p.결제시각).substring(0, 16)) + '</b>' +
            '<span class="chip mini">' + esc(p.결제수단) + '</span><span class="spacer"></span><b>' + money(p.금액) + '원</b></div>' +
            '<div class="muted">정가 ' + money(p.정가합계) + ' · 할인 ' + money(p.할인액) + '원</div>' + payItemsHtml(p.항목) + '</div>';
        });
      }
      var kk2 = (a.kakao || []).filter(function (k) { return !k.dog_id || k.dog_id === id; });
      if (kk2.length) html += '<div class="muted" style="margin:8px 0 2px">카톡 이력</div><div class="ow-chat">' + kk2.slice(0, 4).map(function (k) {
        return '<div class="cm-line"><span class="muted">' + esc(k.날짜 + ' ' + k.시각 + ' · ' + k.발신자) + '</span> ' + esc(String(k.내용 || '').substring(0, 60)) + '</div>';
      }).join('') + '</div>';
      html += '</div>';
      box.innerHTML = html;
      var bk = document.querySelector('#dogKakao');
      if (bk) bk.onclick = function () { v161KakaoImportModal(ownerId, id); };
    }).catch(function () { });
  }).catch(function () { });
}

/* 장바구니 — 보호자 묶음마다 [견주 상세] 링크 */
function v161CartWrap() {
  viewCart();
  setTimeout(function () {
    if ((location.hash || '').indexOf('#/cart') !== 0) return;
    var body = document.querySelector('#cartBody');
    if (!body) return;
    var obs = null;
    try {
      if (typeof MutationObserver !== 'undefined') {
        obs = new MutationObserver(function () { v161CartLinks(); });
        obs.observe(body, { childList: true, subtree: true });
      }
    } catch (e) { obs = null; }
    setTimeout(v161CartLinks, 300);
  }, 0);
}

function v161CartLinks() {
  var pays = document.querySelectorAll('[data-pay]');
  for (var i = 0; i < pays.length; i++) {
    var btn = pays[i], oid = btn.getAttribute('data-pay');
    var card = btn.closest ? btn.closest('.card') : null;
    if (!card || !oid) continue;
    if (card.querySelector('[data-owlink]')) continue;
    var a = document.createElement('a');
    a.className = 'btn sm';
    a.setAttribute('data-owlink', oid);
    a.setAttribute('href', '#/owners/' + oid);
    a.textContent = '견주 상세';
    if (btn.parentNode) btn.parentNode.insertBefore(a, btn);
  }
}

/* 재고 화면 — PB/콜라보 배지 */
function v161InventoryWrap() {
  viewInventory();
  setTimeout(function () {
    if ((location.hash || '').indexOf('#/inventory') !== 0) return;
    var head = document.querySelector('#view .page-h');
    if (!head || document.querySelector('#invPb')) return;
    api('pb_list', {}).then(function (d) {
      var items = (d && d.items) || [];
      var html = '<div class="card" id="invPb"><div class="card-t"><span class="dot"></span>PB · 온라인 콜라보' +
        '<span class="spacer"></span><a class="btn sm" href="#/master?table=sku">상품 등록/수정</a></div>';
      if (!items.length) html += '<div class="muted">아직 PB·콜라보 상품이 없습니다. 마스터에서 구분을 지정해 등록하세요.</div>';
      else html += '<div class="row">' + items.slice(0, 12).map(function (x) {
        return '<span class="chip ' + (x.구분 === '온라인 콜라보' ? 'warn' : 'ok') + '">' + esc(x.구분) + ' · ' + esc(x.품목명) + (x.협업브랜드 ? ' · ' + esc(x.협업브랜드) : '') + '</span>';
      }).join('') + '</div></div>';
      head.insertAdjacentHTML('afterend', html);
    }).catch(function () { });
  }, 0);
}

(function () {
  for (var i = 0; i < routes.length; i++) {
    var src = String(routes[i][0]);
    if (src.indexOf('#\\/master') >= 0) routes[i][1] = v161MasterView;
    if (src.indexOf('#\\/owners\\/([^/]+)\\/?$') >= 0 && src.indexOf('edit') < 0) routes[i][1] = v161OwnerView;
    if (src.indexOf('#\\/dogs\\/([^/]+)\\/?$') >= 0 && src.indexOf('edit') < 0) routes[i][1] = v161DogView;
    if (src.indexOf('#\\/cart') >= 0) routes[i][1] = v161CartWrap;
    if (src.indexOf('#\\/inventory') >= 0) routes[i][1] = v161InventoryWrap;
  }
})();

/* ============================================================
 * v1.6.1 프론트 (G) — 바우처(회차권) · 인앱 쿠폰 · 결제 항목 상세
 * ============================================================ */

var VC = { dogId: '', service: '', vouchers: [], coupons: [] };
/* v1.7.7 — 바우처 서비스 8종(재활훈련·아쿠아재활·일반재활 추가, 기존 '재활' 호환) */
var VC_SERVICES = ['유치원', '호텔', '펫살롱', '재활', '재활훈련', '아쿠아재활', '일반재활', '픽드랍'];

/* ---------------- 바우처 화면 ---------------- */

function viewVoucher() {
  var v = $('#view');
  v.innerHTML = pageHead('바우처 · 회차권', '개체별 서비스 횟수 · 잔여 · 만료 · 차감/재결제',
    '<button class="btn sm primary" id="vcAdd">+ 바우처 발행</button><a class="btn sm" href="#/manual#manual-voucher">사용법</a>') +
    '<div class="row" style="margin-bottom:8px"><select id="vcDog" style="max-width:220px"><option value="">전체 아이</option></select>' +
    '<span id="vcSvc" class="row" style="gap:4px"></span><span class="spacer"></span><span class="muted" id="vcSum"></span></div>' +
    '<div id="vcBody" class="empty">불러오는 중…</div>';
  api('dogs', {}).then(function (d) {
    var dogs = (d && (d.dogs || d.items)) || [];
    var sel = document.querySelector('#vcDog');
    if (sel) {
      sel.innerHTML = '<option value="">전체 아이</option>' + dogs.map(function (x) {
        return '<option value="' + esc(x.dog_id || x.id) + '">' + esc(x.이름 || x.dog_id) + '</option>';
      }).join('');
      sel.onchange = function () { VC.dogId = this.value; v161VoucherLoad(); };
    }
  });
  var add = document.querySelector('#vcAdd');
  if (add) add.onclick = function () { v161VoucherModal(null); };
  v161VoucherLoad();
}

function v161VoucherLoad() {
  api('voucher_list', { dog_id: VC.dogId, 서비스: VC.service }).then(function (d) {
    VC.vouchers = d.items || [];
    var sum = document.querySelector('#vcSum');
    if (sum) sum.textContent = '사용중 ' + VC.vouchers.filter(function (x) { return x.상태 === '사용중'; }).length + '건 · 잔여 ' + d.잔여합계 + '회 · 경고 ' + d.경고;
    var svc = document.querySelector('#vcSvc');
    if (svc) {
      svc.innerHTML = [''].concat(VC_SERVICES).map(function (s) {
        return '<button class="btn sm' + ((VC.service || '') === s ? ' primary' : '') + '" data-vsvc="' + esc(s) + '">' + esc(s || '전체') + '</button>';
      }).join('');
      var bs = document.querySelectorAll('[data-vsvc]');
      for (var i = 0; i < bs.length; i++) bs[i].onclick = function () { VC.service = this.getAttribute('data-vsvc'); v161VoucherLoad(); };
    }
    var box = document.querySelector('#vcBody');
    if (!box) return;
    if (!VC.vouchers.length) { box.outerHTML = '<div id="vcBody"><div class="empty">등록된 바우처가 없습니다. [+ 바우처 발행]으로 시작하세요.</div></div>'; return; }
    var html = '<div class="grid g3">';
    VC.vouchers.forEach(function (x) {
      var pct = x.총횟수 ? Math.round(x.잔여 / x.총횟수 * 100) : 0;
      var chip = x.상태 === '사용중' ? (x.경고 ? 'warn' : 'ok') : (x.상태 === '만료' ? 'bad' : 'mini');
      html += '<div class="card vc-card"><div class="card-t"><span class="dot"></span>' + esc(x.개체) + ' · ' + esc(x.서비스) +
        '<span class="spacer"></span><span class="chip ' + chip + '">' + esc(x.상태) + '</span></div>' +
        '<div class="vc-nums"><b>' + x.잔여 + '</b><span class="muted"> / ' + x.총횟수 + '회</span>' +
        (x.경고 ? '<span class="chip bad">잔여 ' + x.잔여 + '회 — 재결제 필요</span>' : '') +
        (x.만료임박 ? '<span class="chip warn">만료 ' + x.남은일 + '일 전</span>' : '') + '</div>' +
        '<div class="vc-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="muted">사용 ' + x.사용횟수 + '회 · ' + esc(x.시작일) + ' ~ ' + esc(x.만료일 || '제한 없음') + '</div>' +
        (x.메모 ? '<div class="muted">' + esc(x.메모) + '</div>' : '') +
        '<div class="row" style="margin-top:8px">' +
        (x.상태 === '사용중' ? '<button class="btn sm primary" data-vuse="' + esc(x.voucher_id) + '">바우처 차감</button>' : '') +
        '<button class="btn sm" data-vedit="' + esc(x.voucher_id) + '">수정</button>' +
        '<button class="btn sm" data-vrebuy="' + esc(x.dog_id) + '" data-vsvc2="' + esc(x.서비스) + '">재결제 담기</button>' +
        '<a class="btn sm ghost" href="#/owners/' + esc(x.owner_id) + '">견주</a></div></div>';
    });
    html += '</div>';
    box.outerHTML = '<div id="vcBody">' + html + '</div>';
    var us = document.querySelectorAll('[data-vuse]');
    for (var u = 0; u < us.length; u++) {
      us[u].onclick = function () { v161VoucherRedeem(this.getAttribute('data-vuse')); };
    }
    var ed = document.querySelectorAll('[data-vedit]');
    for (var e = 0; e < ed.length; e++) {
      ed[e].onclick = function () {
        var id = this.getAttribute('data-vedit'), hit = null;
        VC.vouchers.forEach(function (x) { if (x.voucher_id === id) hit = x; });
        v161VoucherModal(hit);
      };
    }
    var rb = document.querySelectorAll('[data-vrebuy]');
    for (var r = 0; r < rb.length; r++) {
      rb[r].onclick = function () { v161VoucherRebuy(this.getAttribute('data-vrebuy'), this.getAttribute('data-vsvc2')); };
    }
  }).catch(function (e) {
    var box = document.querySelector('#vcBody');
    if (box) box.outerHTML = '<div id="vcBody"><div class="empty">' + esc(e.message) + '</div></div>';
  });
}

function v161VoucherRedeem(id) {
  modal('<h3>바우처 차감</h3><div class="muted">오늘 이용분으로 차감하고 장바구니에 회차차감 기록을 남깁니다.</div>' +
    '<div class="foot"><button class="btn" id="vrX">취소</button><button class="btn primary" id="vrGo">차감</button></div>');
  var x = document.querySelector('#vrX'); if (x) x.onclick = closeModal;
  var go = document.querySelector('#vrGo');
  if (go) go.onclick = function () {
    guard(api('voucher_redeem', { voucher_id: id })).then(function (r) {
      closeModal();
      toast(r.개체 + ' ' + r.서비스 + ' 차감 · 잔여 ' + r.잔여 + '회' + (r.경고 ? ' (재결제 필요)' : ''));
      v161VoucherLoad();
    });
  };
}

function v161VoucherModal(row) {
  api('dogs', {}).then(function (d) {
    var dogs = (d && (d.dogs || d.items)) || [];
    var html = '<h3>' + (row ? '바우처 수정' : '바우처 발행') + '</h3>' +
      '<label class="f"><span class="l">아이</span><select id="vmDog">' + dogs.map(function (x) {
        return '<option value="' + esc(x.dog_id || x.id) + '"' + (row && row.dog_id === (x.dog_id || x.id) ? ' selected' : '') + '>' + esc(x.이름 || x.dog_id) + '</option>';
      }).join('') + '</select></label>' +
      '<div class="grid g2"><label class="f"><span class="l">서비스</span><select id="vmSvc">' +
      VC_SERVICES.map(function (s) { return '<option' + (row && row.서비스 === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
      '</select></label><label class="f"><span class="l">총 횟수</span><input type="number" id="vmTotal" min="1" value="' + (row ? row.총횟수 : 10) + '"></label></div>' +
      '<div class="grid g2"><label class="f"><span class="l">사용 횟수</span><input type="number" id="vmUsed" min="0" value="' + (row ? row.사용횟수 : 0) + '"></label>' +
      '<label class="f"><span class="l">상태</span><select id="vmStatus">' + ['사용중', '소진', '만료', '취소'].map(function (s) { return '<option' + (row && row.상태 === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="grid g2"><label class="f"><span class="l">시작일</span><input type="date" id="vmStart" value="' + (row ? row.시작일 : todayStr()) + '"></label>' +
      '<label class="f"><span class="l">만료일</span><input type="date" id="vmEnd" value="' + (row ? row.만료일 : addDays(todayStr(), 180)) + '"></label></div>' +
      '<label class="f"><span class="l">메모</span><input type="text" id="vmMemo" value="' + esc(row ? row.메모 : '') + '"></label>' +
      '<div class="foot"><button class="btn" id="vmX">닫기</button><button class="btn primary" id="vmGo">저장</button></div>';
    modal(html);
    var x = document.querySelector('#vmX'); if (x) x.onclick = closeModal;
    var go = document.querySelector('#vmGo');
    if (go) go.onclick = function () {
      guard(api('voucher_save', {
        voucher_id: row ? row.voucher_id : '', dog_id: document.querySelector('#vmDog').value,
        서비스: document.querySelector('#vmSvc').value, 총횟수: document.querySelector('#vmTotal').value,
        사용횟수: document.querySelector('#vmUsed').value, 상태: document.querySelector('#vmStatus').value,
        시작일: document.querySelector('#vmStart').value, 만료일: document.querySelector('#vmEnd').value,
        메모: document.querySelector('#vmMemo').value
      })).then(function (r) { closeModal(); toast('저장했습니다 · 잔여 ' + r.잔여 + '회'); v161VoucherLoad(); });
    };
  });
}

function v161VoucherRebuy(dogId, service) {
  api('voucher_suggest', { dog_id: dogId }).then(function (d) {
    var item = null;
    (d.items || []).forEach(function (x) { if (x.서비스 === service) item = x; });
    var price = item && item.재결제단가 ? item.재결제단가 : 0;
    if (!price) { toast('가격표에 ' + service + ' 단가가 없습니다. #/master 에서 먼저 등록하세요.'); return; }
    guard(api('cart_add', { dog_id: dogId, 구분: '서비스', 항목명: service + ' 회차권(재결제)', 정가: price, 수량: 1, memo: '바우처 재결제' }))
      .then(function () { toast(service + ' 회차권을 장바구니에 담았습니다 · ' + money(price) + '원'); });
  });
}

/* ---------------- 쿠폰 화면 ---------------- */

function viewCoupon() {
  var v = $('#view');
  v.innerHTML = pageHead('인앱 쿠폰', '발행 즉시 펫코도니아 쿠폰함에 노출 · 통합결제에서 원클릭 적용',
    '<button class="btn sm primary" id="cpIssue">+ 쿠폰 발행</button><a class="btn sm" href="#/manual#manual-voucher">사용법</a>') +
    '<div id="cpBody" class="empty">불러오는 중…</div>';
  var b = document.querySelector('#cpIssue');
  if (b) b.onclick = v161CouponModal;
  api('coupon_list', {}).then(function (d) {
    VC.coupons = d.items || [];
    var box = document.querySelector('#cpBody');
    if (!box) return;
    var html = '<div class="grid g4" style="margin-bottom:10px">' + stat('전체', d.total) + stat('사용가능', d.사용가능) +
      stat('사용', VC.coupons.filter(function (x) { return x.상태 === '사용'; }).length) +
      stat('만료', VC.coupons.filter(function (x) { return x.상태 === '만료'; }).length) + '</div>';
    html += '<div class="card"><div class="card-t"><span class="dot"></span>쿠폰 목록</div>';
    if (!VC.coupons.length) html += '<div class="empty">발행된 쿠폰이 없습니다.</div>';
    else {
      html += '<table><thead><tr><th>코드</th><th>명칭</th><th>할인</th><th>대상</th><th>범위</th><th>기간</th><th>상태</th><th></th></tr></thead><tbody>';
      VC.coupons.forEach(function (c) {
        var chip = c.상태 === '발행' ? 'ok' : (c.상태 === '사용' ? 'mini' : 'bad');
        html += '<tr><td><b>' + esc(c.코드) + '</b></td><td>' + esc(c.명칭) + '</td><td>' + esc(c.할인표시) + '</td>' +
          '<td>' + esc(c.대상유형 === '보호자' ? '보호자 ' + c.대상id : '전체') + '</td><td>' + esc(c.적용범위) + '</td>' +
          '<td class="muted">' + esc(c.시작일) + '~' + esc(c.만료일) + '</td>' +
          '<td><span class="chip ' + chip + '">' + esc(c.상태) + '</span></td>' +
          '<td><button class="btn sm" data-cpcopy="' + esc(c.코드) + '">코드 복사</button></td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';
    box.outerHTML = '<div id="cpBody">' + html + '</div>';
    var bs = document.querySelectorAll('[data-cpcopy]');
    for (var i = 0; i < bs.length; i++) {
      bs[i].onclick = function () {
        var code = this.getAttribute('data-cpcopy');
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code);
        } catch (e) { }
        modal('<h3>쿠폰 코드</h3><div class="muted">보호자에게 이 코드를 알려 주세요. 펫코도니아 쿠폰함에도 함께 표시됩니다.</div>' +
          '<div class="cp-code">' + esc(code) + '</div><div class="foot"><button class="btn primary" id="ccx">확인</button></div>');
        var x = document.querySelector('#ccx'); if (x) x.onclick = closeModal;
      };
    }
  }).catch(function (e) {
    var box = document.querySelector('#cpBody');
    if (box) box.outerHTML = '<div id="cpBody"><div class="empty">' + esc(e.message) + '</div></div>';
  });
}

function v161CouponModal() {
  api('owners', {}).then(function (d) {
    var owners = (d && (d.owners || d.items)) || [];
    var html = '<h3>쿠폰 발행</h3>' +
      '<label class="f"><span class="l">명칭</span><input id="ciName" type="text" placeholder="예: 겨울 감사 5,000원 할인"></label>' +
      '<div class="grid g2"><label class="f"><span class="l">코드(비우면 자동)</span><input id="ciCode" type="text" placeholder="PK..."></label>' +
      '<label class="f"><span class="l">할인유형</span><select id="ciType"><option value="정액">정액(원)</option><option value="정률">정률(%)</option></select></label></div>' +
      '<div class="grid g2"><label class="f"><span class="l">할인값</span><input id="ciValue" type="number" min="1" value="5000"></label>' +
      '<label class="f"><span class="l">적용범위</span><select id="ciScope">' + ['전체', '서비스', '스토어'].map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="grid g2"><label class="f"><span class="l">대상</span><select id="ciTarget"><option value="전체">전체 보호자</option><option value="보호자">특정 보호자</option></select></label>' +
      '<label class="f"><span class="l">보호자</span><select id="ciOwner"><option value="">(대상=특정일 때)</option>' +
      owners.map(function (o) { return '<option value="' + esc(o.owner_id || o.id) + '">' + esc(o.이름 || o.owner_id) + ' · ' + esc(o.연락처 || '') + '</option>'; }).join('') +
      '</select></label></div>' +
      '<div class="grid g2"><label class="f"><span class="l">시작일</span><input type="date" id="ciStart" value="' + todayStr() + '"></label>' +
      '<label class="f"><span class="l">만료일</span><input type="date" id="ciEnd" value="' + addDays(todayStr(), 30) + '"></label></div>' +
      '<label class="f"><span class="l">메모</span><input id="ciMemo" type="text"></label>' +
      '<div class="foot"><button class="btn" id="ciX">닫기</button><button class="btn primary" id="ciGo">발행 · 펫코도니아 노출</button></div>';
    modal(html);
    var x = document.querySelector('#ciX'); if (x) x.onclick = closeModal;
    var go = document.querySelector('#ciGo');
    if (go) go.onclick = function () {
      var target = document.querySelector('#ciTarget').value;
      guard(api('coupon_issue', {
        명칭: document.querySelector('#ciName').value, 코드: document.querySelector('#ciCode').value,
        할인유형: document.querySelector('#ciType').value, 할인값: document.querySelector('#ciValue').value,
        적용범위: document.querySelector('#ciScope').value, 대상유형: target,
        대상id: target === '보호자' ? document.querySelector('#ciOwner').value : '',
        시작일: document.querySelector('#ciStart').value, 만료일: document.querySelector('#ciEnd').value,
        메모: document.querySelector('#ciMemo').value
      })).then(function (r) {
        closeModal(); toast('쿠폰 ' + r.코드 + ' 발행 · ' + r.할인표시);
        viewCoupon();
      });
    };
  });
}

/* ---------------- 결제 항목 상세 렌더(공용) ---------------- */

function payItemsHtml(items) {
  if (!items || !items.length) return '';
  var html = '<table class="pay-items"><thead><tr><th>구분</th><th>항목</th><th>수량</th><th>정가</th><th>할인</th><th>실결제</th></tr></thead><tbody>';
  items.forEach(function (l) {
    html += '<tr><td>' + esc(l.구분) + (l.바우처 ? '<span class="chip mini">바우처</span>' : '') + '</td>' +
      '<td>' + esc(l.항목명) + (l.sku ? '<div class="muted">' + esc(l.sku) + '</div>' : '') + '</td>' +
      '<td>' + l.수량 + '</td><td>' + money(l.정가) + '</td>' +
      '<td>' + (l.할인 ? '-' + money(l.할인) + (l.할인사유 ? '<div class="muted">' + esc(l.할인사유) + '</div>' : '') : '-') + '</td>' +
      '<td><b>' + money(l.금액) + '</b></td></tr>';
  });
  html += '</tbody></table>';
  return html;
}

/* 라우트 · 메뉴 */
routes.push([/^#\/voucher\/?$/, viewVoucher, 'voucher']);
routes.push([/^#\/coupon\/?$/, viewCoupon, 'coupon']);
(function () {
  var side = document.querySelector('#side');
  if (!side) return;
  /* v1.6.12 — 섹션 순서가 바뀌어도 아이들 섹션에 붙도록 이름(data-group)으로 찾는다. */
  var grp = side.querySelector('[data-group="kids"]') || side.querySelector('[data-group="today"]');
  if (grp && !side.querySelector('a[href="#/voucher"]')) grp.insertAdjacentHTML('beforeend',
    '<a href="#/voucher" data-nav="voucher">🎟 바우처·회차권</a><a href="#/coupon" data-nav="coupon">🏷 인앱 쿠폰</a>');
})();

/* ============================================================
 * v1.6.1 프론트 (H) — 우주펫 위탁 · 1.5km 자체반경 · 자동 배정
 * ============================================================ */

var WOROO = '우주펫';

function v161WorooFare() {
  var s = (PD.data && PD.data.settings) || {};
  return s.우주펫운임 || 10900;
}
function v161SelfRadiusKm() {
  var s = (PD.data && PD.data.settings) || {};
  return s.자체반경km || 1.5;
}

/* 핀 팝업 — 자동 추천(1.5km) 표시 + 우주펫 버튼 */
(function () {
  if (typeof pdPopupHtml !== 'function') return;
  var orig = pdPopupHtml;
  pdPopupHtml = function (s) {
    var h = orig(s);
    var auto = s.자동호차 || '';
    var km = (s.센터거리km === null || s.센터거리km === undefined) ? null : s.센터거리km;
    var chip = auto ? '<div class="pd-auto">편도 ' + (km === null ? '-' : km + 'km') + ' · 자동 추천 <b>' +
      (auto === WOROO ? '우주펫 위탁' : auto) + '</b></div>' : '';
    var wo = '<button class="btn sm" onclick="pdPickVehicle(\'' + s.stop_id + '\',\'' + WOROO + '\')">우주펫</button>';
    return h.replace(/<\/div>\s*$/, chip + wo + '</div>');
  };
})();

/* 1호차/2호차/우주펫 선택 — 우주펫은 경로 최적화 없이 위탁 배정 */
(function () {
  var orig = pdPickVehicle;
  pdPickVehicle = function (stopId, vehicle) {
    if (vehicle !== WOROO) { orig(stopId, vehicle); return; }
    var d = PD.data, s = pdStopById(d, stopId);
    if (!s) return;
    if (!(d.settings || {}).canAssign) { toast('배정은 팀장 이상만 할 수 있습니다.'); return; }
    var fare = v161WorooFare();
    modal('<h3>' + esc(s.개체) + ' · 우주펫 위탁</h3>' +
      '<div class="muted">' + esc(s.회차) + ' ' + esc(s.구분) + ' · ' + esc(s.주소 || '') + '</div>' +
      '<div class="muted">편도 ' + (s.센터거리km === null || s.센터거리km === undefined ? '-' : s.센터거리km + 'km') +
      ' · 예상 운임 <b>' + money(fare) + '원</b> (편도 기준)</div>' +
      '<div class="muted" style="margin-top:6px">1호차 추천경로에서 자동으로 빠지고, 위탁 건수·운임으로 집계됩니다.</div>' +
      '<div class="foot"><button class="btn" data-pd-close="1">취소</button>' +
      '<button class="btn primary" id="woGo">우주펫 위탁 배정</button></div>');
    $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
    var go = document.querySelector('#woGo');
    if (go) go.onclick = function () {
      go.disabled = true; go.textContent = '배정 중…';
      api('pickdrop_assign', { date: d.date, 회차: s.회차, 호차: WOROO, stop_ids: s.stop_id })
        .then(function (r) {
          closeModal(); PD.routes = {};
          toast('우주펫 위탁 ' + r.plan.스톱수 + '건 · 예상 ' + money((r.우주펫 || {}).운임 || fare) + '원');
          pdLoad(false, true);
        }).catch(function (e) { go.disabled = false; go.textContent = '우주펫 위탁 배정'; toast(e.message || '배정 실패'); });
    };
  };
})();

/* 경로 설정 모달 — 우주펫은 체크박스+운임 요약으로 간단히 */
(function () {
  var orig = pdRouteModal;
  pdRouteModal = function (roundKey, vehicle, focusDog) {
    if (vehicle !== WOROO) { orig(roundKey, vehicle, focusDog); return; }
    var d = PD.data;
    if (!d) return;
    var round = pdRound(d, roundKey);
    if (!round) return;
    if (!(d.settings || {}).canAssign) { toast('배정은 팀장 이상만 할 수 있습니다.'); return; }
    var fare = v161WorooFare(), picks = 0;
    var rows = '';
    (round.스톱 || []).forEach(function (s) {
      var far = s.자동호차 === WOROO;
      var checked = focusDog ? s.dog_id === focusDog : (s.호차 === WOROO || far);
      if (checked) picks++;
      rows += '<label class="pd-check"><input type="checkbox" data-wo-pick="' + esc(s.stop_id) + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="pd-check-t"><b>' + esc(s.개체) + '</b> <span class="muted">' + esc(s.주소 || '') + '</span><br>' +
        '<span class="muted">편도 ' + (s.센터거리km === null || s.센터거리km === undefined ? '-' : s.센터거리km + 'km') +
        (far ? ' · 1.5km 초과 자동 추천' : ' · 1.5km 이내') + (s.호차 ? ' · 현재 ' + esc(s.호차) : '') + '</span></span></label>';
    });
    modal('<h3>' + esc(round.회차 + ' ' + round.이름) + ' · ' + esc(WOROO) + ' 위탁 배정</h3>' +
      '<div class="muted">편도 ' + money(fare) + '원 기준으로 건수·예상 운임을 집계합니다. 위탁한 집은 1호차 추천경로에서 자동 제외됩니다.</div>' +
      '<div class="pd-picks">' + rows + '</div>' +
      '<div class="foot"><button class="btn" data-pd-close="1">닫기</button>' +
      '<button class="btn primary" id="woAssign">위탁 배정</button></div>');
    $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
    var go = document.querySelector('#woAssign');
    if (go) go.onclick = function () {
      var ids = [];
      $$('[data-wo-pick]').forEach(function (c) { if (c.checked) ids.push(c.getAttribute('data-wo-pick')); });
      if (!ids.length) { toast('위탁할 집을 하나 이상 체크해 주세요.'); return; }
      go.disabled = true; go.textContent = '배정 중…';
      api('pickdrop_assign', { date: d.date, 회차: roundKey, 호차: WOROO, stop_ids: ids.join(',') })
        .then(function (r) {
          closeModal(); PD.routes = {};
          toast('우주펫 위탁 ' + r.plan.스톱수 + '건 · 예상 ' + money((r.우주펫 || {}).운임 || (ids.length * fare)) + '원');
          pdLoad(false, true);
        }).catch(function (e) { go.disabled = false; go.textContent = '위탁 배정'; toast(e.message || '배정 실패'); });
    };
  };
})();

/* 지도 — 센터 반경 1.5km 점선 원 */
(function () {
  if (typeof pdMapDraw !== 'function') return;
  var orig = pdMapDraw;
  pdMapDraw = function (d) {
    orig(d);
    if (!PD.map || typeof L === 'undefined') return;
    var c = d.center || {};
    if (!c.lat || !c.lng) return;
    var km = v161SelfRadiusKm();
    try {
      if (PD.woroCircle && PD.woroMap === PD.map) {
        PD.woroCircle.setRadius(km * 1000);
      } else {
        if (PD.woroCircle) { try { PD.map.removeLayer(PD.woroCircle); } catch (e) { } }
        PD.woroCircle = L.circle([c.lat, c.lng], {
          radius: km * 1000, color: '#C80808', weight: 2, opacity: 0.7,
          dashArray: '8 7', fill: true, fillColor: '#C80808', fillOpacity: 0.04
        }).addTo(PD.map);
        PD.woroMap = PD.map;
        try {
          PD.woroCircle.bindTooltip('자체배송 반경 ' + km + 'km', { permanent: false });
        } catch (e2) { }
      }
    } catch (e3) { }
  };
})();

/* 사이드 — 우주펫 요약 + 1.5km 자동 배정 */
(function () {
  if (typeof pdRender !== 'function') return;
  var orig = pdRender;
  pdRender = function (d, meta) {
    orig(d, meta);
    if (!d || PD.round === undefined) return;
    var side = document.querySelector('#pdSide');
    if (!side || document.querySelector('#woroSummary')) return;
    var round = pdRound(d, PD.round);
    if (!round) return;
    var far = [], near = 0;
    (round.스톱 || []).forEach(function (s) {
      var auto = s.자동호차 || '';
      if (auto === WOROO) far.push(s);
      else if (auto === '1호차') near++;
    });
    var fare = v161WorooFare();
    var assigned = 0;
    (round.스톱 || []).forEach(function (s) { if (s.호차 === WOROO) assigned++; });
    var html = '<div class="card woro-card" id="woroSummary"><div class="card-t"><span class="dot"></span>🚕 우주펫 위탁' +
      '<span class="spacer"></span><span class="chip mini">편도 ' + money(fare) + '원</span></div>' +
      '<div class="row"><span class="chip ok">1호차 추천 ' + near + '</span>' +
      '<span class="chip warn">우주펫 추천 ' + far.length + '</span>' +
      '<span class="chip">배정 ' + assigned + ' · 예상 ' + money(assigned * fare) + '원</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn sm primary" id="woroAuto">1.5km 자동 배정</button>' +
      '<button class="btn sm" id="woroManual">위탁 선택</button></div>' +
      '<div class="muted" style="margin-top:4px">반경 ' + v161SelfRadiusKm() + 'km 이내는 1호차, 초과는 우주펫으로 자동 분류합니다. 핀을 눌러 직접 바꿀 수 있습니다.</div></div>';
    side.insertAdjacentHTML('afterbegin', html);
    var b = document.querySelector('#woroAuto');
    if (b) b.onclick = function () { v161AutoAssign(round.회차); };
    var m = document.querySelector('#woroManual');
    if (m) m.onclick = function () { pdRouteModal(round.회차, WOROO, ''); };
  };
})();

/** 1.5km 자동 배정 — 1호차(이내) → 우주펫(초과) 순서. */
function v161AutoAssign(roundKey) {
  var d = PD.data;
  if (!d) return;
  if (!(d.settings || {}).canAssign) { toast('배정은 팀장 이상만 할 수 있습니다.'); return; }
  toast('1.5km 기준 자동 배정 중…', 2000);
  api('pickdrop_assign', { date: d.date, 회차: roundKey, 호차: '1호차', mode: '최단거리', auto: 1 })
    .then(function (r1) {
      return api('pickdrop_assign', { date: d.date, 회차: roundKey, 호차: WOROO, auto: 1 })
        .then(function (r2) {
          PD.routes = {};
          toast('1호차 ' + r1.plan.스톱수 + '곳 · 우주펫 ' + r2.plan.스톱수 + '건(' +
            money((r2.우주펫 || {}).운임 || 0) + '원) 배정');
          pdLoad(false, true);
        });
    }).catch(function (e) {
      /* 1호차 대상이 0곳이어도 우주펫은 배정한다. */
      if (String(e.message || '').indexOf('대상이 없') >= 0) {
        api('pickdrop_assign', { date: d.date, 회차: roundKey, 호차: WOROO, auto: 1 })
          .then(function (r2) {
            PD.routes = {};
            toast('우주펫 ' + r2.plan.스톱수 + '건(' + money((r2.우주펫 || {}).운임 || 0) + '원) 배정');
            pdLoad(false, true);
          }).catch(function (e2) { toast(e2.message || '자동 배정 실패'); });
      } else toast(e.message || '자동 배정 실패');
    });
}

/* ============================================================
 * v1.6.1 프론트 (I) — 픽드랍 완료 인증 촬영 · 다음 목적지 안내 · 보호자 인증샷
 * ============================================================ */

var PDSHOT = { stop: null, stream: null, blob: null, url: '' };

function v161StopLabel(s) {
  return s.구분 === '드랍' ? '드랍 완료' : '픽업 완료';
}

/* 완료 버튼 문구·동작 교체 */
(function () {
  if (typeof pdStopRow !== 'function') return;
  var orig = pdStopRow;
  pdStopRow = function (s, idx) {
    var h = orig(s, idx);
    if (s.상태 === '완료') return h;
    return h.replace(/<button class="btn sm primary" data-pd-done="([^"]+)">완료<\/button>/,
      '<button class="btn sm primary" data-pd-shot="$1">' + v161StopLabel(s) + '</button>');
  };
})();

(function () {
  if (typeof pdRender !== 'function') return;
  var orig = pdRender;
  pdRender = function (d, meta) {
    orig(d, meta);
    setTimeout(function () {
      var btns = document.querySelectorAll('[data-pd-shot]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].onclick = function () { v161ShotOpen(this.getAttribute('data-pd-shot')); };
      }
    }, 0);
  };
})();

function v161ShotOpen(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  PDSHOT = { stop: s, stream: null, blob: null, url: '' };
  modal('<h3>' + esc(v161StopLabel(s)) + ' · ' + esc(s.개체) + '</h3>' +
    '<div class="muted">' + esc(s.회차) + ' ' + esc(s.구분) + ' · ' + esc(s.주소 || '') + '</div>' +
    '<div class="muted" style="margin-bottom:6px">' + (s.구분 === '드랍' ? '전달·대문 인증' : '차량 켄넬 탑승 인증') + ' 사진을 남겨 주세요.</div>' +
    '<div class="cap-stage pd-shot-stage"><video id="pdShotV" autoplay muted playsinline></video>' +
    '<img id="pdShotImg" alt="" hidden><div class="cap-hint" id="pdShotHint">[카메라 열기] 또는 [파일 선택]</div></div>' +
    '<div class="row" style="margin-top:8px">' +
    '<button class="btn" id="pdShotCam">📷 카메라 열기</button>' +
    '<button class="btn" id="pdShotTake" disabled>📸 촬영</button>' +
    '<label class="btn" style="display:inline-block">파일 선택<input type="file" id="pdShotFile" accept="image/*" hidden></label></div>' +
    '<label class="f"><span class="l">특이사항(선택)</span><input type="text" id="pdShotNote" placeholder="예: 대문 앞 전달, 보호자 확인"></label>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button>' +
    '<button class="btn primary" id="pdShotGo" disabled>' + esc(v161StopLabel(s)) + ' 저장</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = v161ShotClose; });
  var cam = document.querySelector('#pdShotCam'); if (cam) cam.onclick = v161ShotCamera;
  var take = document.querySelector('#pdShotTake'); if (take) take.onclick = v161ShotCapture;
  var file = document.querySelector('#pdShotFile'); if (file) file.onchange = v161ShotFile;
  var go = document.querySelector('#pdShotGo'); if (go) go.onclick = v161ShotSubmit;
}

function v161ShotClose() {
  try { if (PDSHOT.stream) { var t = PDSHOT.stream.getTracks(); for (var i = 0; i < t.length; i++) t[i].stop(); } } catch (e) { }
  PDSHOT.stream = null;
  closeModal();
}

function v161ShotCamera() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('카메라를 열 수 없습니다. [파일 선택]을 사용해 주세요.');
    return;
  }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1080 }, height: { ideal: 1350 } }, audio: false })
    .then(function (s) {
      PDSHOT.stream = s;
      var v = document.querySelector('#pdShotV');
      if (v) { v.srcObject = s; v.play().catch(function () { }); v.hidden = false; }
      var hint = document.querySelector('#pdShotHint'); if (hint) hint.textContent = '준비 완료 · [촬영]을 누르세요';
      var t = document.querySelector('#pdShotTake'); if (t) t.disabled = false;
    }).catch(function (e) { toast('카메라 오류: ' + (e.message || e) + ' · 파일 선택을 사용해 주세요.'); });
}

function v161ShotCapture() {
  var v = document.querySelector('#pdShotV');
  if (!v || !v.videoWidth) { toast('카메라가 아직 준비되지 않았습니다'); return; }
  var cv = document.createElement('canvas');
  var rect = capCropRect(v.videoWidth, v.videoHeight, '4:5');
  cv.width = rect.w; cv.height = rect.h;
  var ctx = cv.getContext('2d');
  ctx.filter = 'brightness(1.06) contrast(1.02)';
  ctx.drawImage(v, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  var done = function (blob) {
    PDSHOT.blob = blob;
    var url = ''; try { url = URL.createObjectURL(blob); } catch (e) { }
    var img = document.querySelector('#pdShotImg');
    if (img) { img.src = url; img.hidden = false; }
    var vv = document.querySelector('#pdShotV'); if (vv) vv.hidden = true;
    var go = document.querySelector('#pdShotGo'); if (go) go.disabled = false;
    var hint = document.querySelector('#pdShotHint'); if (hint) hint.textContent = '촬영 완료 · 저장을 누르세요';
  };
  if (cv.toBlob) cv.toBlob(done, 'image/jpeg', 0.9); else toast('사진 저장을 지원하지 않습니다');
}

function v161ShotFile(e) {
  var f = e && e.target && e.target.files ? e.target.files[0] : null;
  if (!f) return;
  PDSHOT.blob = f;
  var url = ''; try { url = URL.createObjectURL(f); } catch (err) { }
  var img = document.querySelector('#pdShotImg');
  if (img) { img.src = url; img.hidden = false; }
  var v = document.querySelector('#pdShotV'); if (v) v.hidden = true;
  var go = document.querySelector('#pdShotGo'); if (go) go.disabled = false;
}

function v161ShotSubmit() {
  var s = PDSHOT.stop;
  if (!s) return;
  if (!PDSHOT.blob) { toast('인증 사진을 먼저 촬영해 주세요'); return; }
  var go = document.querySelector('#pdShotGo');
  if (go) { go.disabled = true; go.textContent = '업로드 중…'; }
  var note = (document.querySelector('#pdShotNote') || {}).value || '';
  capUpload(PDSHOT.blob, { dog_id: s.dog_id, slot: s.구분 === '드랍' ? 'DR' : 'PU', kind: 'photo' })
    .then(function (r) {
      return api('pickdrop_complete', { stop_id: s.stop_id, note: note, photo_url: r.url, 호차: s.호차 });
    }).then(function (r) {
      v161ShotClose();
      toast(v161StopLabel(s) + ' · 인증 저장');
      var roundKey = s.회차, veh = s.호차;
      pdLoad(false, true);
      setTimeout(function () { v161NextStopModal(roundKey, veh, s.stop_id); }, 600);
    }).catch(function (e) {
      if (go) { go.disabled = false; go.textContent = v161StopLabel(s) + ' 저장'; }
      toast(e.message || '완료 저장에 실패했습니다');
    });
}

/* 다음 미완료 목적지 안내 */
function v161NextStopModal(roundKey, vehicle, doneId) {
  var d = PD.data;
  if (!d) return;
  var round = pdRound(d, roundKey);
  if (!round) return;
  var next = null, after = null;
  (round.스톱 || []).forEach(function (s) {
    if (s.stop_id === doneId) return;
    if (s.상태 === '완료') return;
    if (vehicle && s.호차 && s.호차 !== vehicle) return;
    if (after) { if ((num_(s.순번) || 0) < (num_(after.순번) || 0)) after = s; return; }
    if (!next) next = s;
  });
  if (after) next = after;
  if (!next) {
    modal('<h3>' + esc(roundKey) + ' 완료</h3><div class="muted">이 회차에 남은 목적지가 없습니다. 수고하셨습니다.</div>' +
      '<div class="foot"><button class="btn primary" data-pd-close="1">닫기</button></div>');
    $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
    return;
  }
  var eta = next.도착예상 || next.예정시각 || '-';
  var tel = String(next.연락처 || '').replace(/[^0-9+]/g, '');
  var kUrl = v161DriveLink('kakao', next.개체, next.lat, next.lng);
  var tUrl = v161DriveLink('tmap', next.개체, next.lat, next.lng);
  modal('<h3>다음 목적지 안내</h3>' +
    '<div class="next-card"><div class="next-name">' + esc(next.개체) + ' <span class="muted">' + esc(next.견종 || '') + '</span></div>' +
    '<div class="next-row">보호자 <b>' + esc(next.보호자 || '') + '</b>' +
    (tel ? ' <a class="btn sm" href="tel:' + esc(tel) + '">📞 ' + esc(next.연락처) + '</a>' : '') + '</div>' +
    '<div class="next-row">' + esc(next.주소 || '주소 없음') + '</div>' +
    '<div class="next-row">예상 도착 <b>' + esc(pdTime(eta)) + '</b> · ' + esc(next.회차) + ' ' + esc(next.구분) +
    (next.센터거리km !== null && next.센터거리km !== undefined ? ' · 편도 ' + next.센터거리km + 'km' : '') + '</div>' +
    '<div class="row" style="margin-top:8px"><a class="btn primary" href="' + esc(kUrl) + '">카카오내비</a>' +
    '<a class="btn" href="' + esc(tUrl) + '">티맵</a>' +
    '<button class="btn" id="nextMap">지도에서 보기</button></div></div>' +
    '<div class="foot"><button class="btn primary" data-pd-close="1">확인</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
  var mp = document.querySelector('#nextMap');
  if (mp) mp.onclick = function () {
    closeModal();
    try {
      if (PD.map && next.lat) { PD.map.setView([next.lat, next.lng], 16); }
      PD.focus = next.stop_id;
      pdRender(PD.data);
    } catch (e) { }
  };
}

/* 보호자 펫코도니아 — 픽업/드랍 인증샷 */
(function () {
  if (typeof v161GuardianView !== 'function') return;
  var orig = v161GuardianView;
  v161GuardianView = function (tok) {
    orig(tok);
    setTimeout(function () {
      var d = GNOTE.data;
      if (!d || !d.개체) return;
      var note = document.querySelector('#gTabNote');
      if (!note || document.querySelector('#gProof')) return;
      var html = '<div class="card" id="gProof"><div class="card-t"><span class="dot"></span>안심 인증샷' +
        '<span class="spacer"></span><span class="muted">픽업·드랍 완료 사진</span></div>';
      var any = false;
      d.개체.forEach(function (dog) {
        var proofs = dog.인증샷 || [];
        if (!proofs.length) return;
        any = true;
        html += '<div class="g-proof-dog"><b>' + esc(dog.이름) + '</b><div class="g-proofs">';
        proofs.forEach(function (p) {
          html += '<figure class="g-proof"><img src="' + esc(p.URL) + '" alt="' + esc(p.유형) + '" loading="lazy">' +
            '<figcaption>' + esc(p.유형) + '<span class="muted"> ' + esc(String(p.시각 || p.날짜).substring(0, 10)) + '</span></figcaption></figure>';
        });
        html += '</div></div>';
      });
      if (!any) html += '<div class="muted">아직 등록된 인증샷이 없습니다.</div>';
      html += '</div>';
      note.insertAdjacentHTML('beforeend', html);
    }, 0);
  };
})();

/* ===== v1.6.1 END ===== */

/* =====================================================================
 * v1.6.11 — 주간·월간 일괄 근무배치 (경영지원 전용 · 지시 #19540)
 *   한 화면에서 주간(7일)/월간(1일~말일)을 오가며 직원 × 날짜 매트릭스에
 *   근무코드·6역할을 배치하고, 전 주 복사 · 셀 다중선택 · 일괄 저장한다.
 * ===================================================================== */
var SCH = { mode: 'week', anchor: todayStr(), data: null, draft: {}, sel: {}, multi: false, busy: false, land: false };
var SCH_ROLES = [
  { 역할: '오픈', 아이콘: '🔑' }, { 역할: '오픈픽업', 아이콘: '🚐' },
  { 역할: '전체근무', 아이콘: '👥' }, { 역할: '마감', 아이콘: '🔒' },
  { 역할: '마감픽업', 아이콘: '🌙' }, { 역할: '병원', 아이콘: '🏥' }
];
/** 배치 팔레트에 보이는 이름 — 저장 키는 그대로. */
function schRoleLabel(r) { return chalkName(r) + (r === '전체근무' ? ' · 오후합류' : ''); }
var SCH_OFF = ['휴', '연차', '병가', '공가', '동원', '교육'];

function schWeekStart(d) {
  var p = String(d).split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  return addDays(d, -((dt.getDay() + 6) % 7));
}
function schRange() {
  if (SCH.mode === 'month') {
    var m = monthOf(SCH.anchor);
    return { from: m + '-01', to: m + '-' + pad2(daysInMonth(m)) };
  }
  var from = schWeekStart(SCH.anchor);
  return { from: from, to: addDays(from, 6) };
}
function schKeyDay(r, n) { return addDays(r.from, n); }

/** v1.7.10 — 폰 폭에서는 기간 표시를 짧게(12/07~12/13) 적어 버튼 줄이 한 줄에 들어가게 한다. */
function schRangeLabel(r) {
  if (window.innerWidth >= 560) return r.from + ' ~ ' + r.to;
  function s(d) { return d.substring(5, 7) + '/' + d.substring(8, 10); }
  return s(r.from) + '~' + s(r.to);
}

function viewSchedule() {
  var u = state.user || {};
  var v = $('#view');
  if (!u.canBatch) {
    v.innerHTML = pageHead('주간·월간 근무배치', '경영지원 전용') +
      '<div class="empty">한 화면에서 일주일·한 달치를 배치하는 화면은 <b>경영지원 · 센터장 · 대표 · 대표원장</b>만 쓸 수 있습니다.<br>' +
      '근무표는 <a href="#/shift">근무표</a>에서 볼 수 있습니다.</div>';
    return;
  }
  var r = schRange();
  v.innerHTML = pageHead('주간·월간 근무배치', '셀을 눌러 근무·역할을 배치하고 한 번에 저장') +
    '<div class="card" id="schHead"><div class="row" id="schHeadRow" style="gap:6px">' +
      '<div class="seg" id="schMode">' +
        '<button class="seg-b' + (SCH.mode === 'week' ? ' on' : '') + '" data-sm="week">주간 7일</button>' +
        '<button class="seg-b' + (SCH.mode === 'month' ? ' on' : '') + '" data-sm="month">월간</button>' +
      '</div>' +
      '<button class="btn sm" id="schPrev">◀</button>' +
      '<span class="chip pink" id="schLabel">' + esc(schRangeLabel(r)) + '</span>' +
      '<button class="btn sm" id="schNext">▶</button>' +
      '<button class="btn sm ghost" id="schToday">이번 주</button>' +
      /* v1.7.10 — 세로폰에서도 바로 넓게 보는 가로보기(90° 회전 전체화면). 지시 #22046 "폰 가로로보기버전을없나" */
      (SCH.land
        ? '<button class="btn sm primary" id="schPort">✕ 세로로</button>'
        : '<button class="btn sm sch-land-btn" id="schLand">📱 가로보기</button>') +
      '<span style="flex:1"></span>' +
      '<button class="btn sm" id="schMulti">다중선택</button>' +
      '<button class="btn sm" id="schCopy">전 주 복사</button>' +
      '<button class="btn sm" id="schCycle">순환 자동 채우기</button>' +
      '<button class="btn sm primary" id="schSave">일괄 저장 <b id="schDirty">0</b></button>' +
    '</div>' +
    '<div class="muted small" style="margin-top:8px">화·수·목은 <b>AB→BC→CA 밀어내기</b>(앞조 08:00 / 뒷조 12:00), 금·토·일·월은 <b>고정파트</b>. ' +
    '임원·경영지원 6명은 현장 배치에서 빠집니다. 셀을 길게 끌면 여러 칸을 한 번에 칠할 수 있습니다.</div></div>' +
    '<div id="schBody" class="empty">불러오는 중…</div>';
  /* v1.7.10 — 가로(844×390)에서 제목 줄을 접어 표에 높이를 준다(이 화면에서만). */
  var phEl = v.querySelector('.page-h');
  if (phEl) phEl.classList.add('sch-page-h');
  var go = function (delta) {
    if (SCH.mode === 'month') SCH.anchor = shiftMonth(monthOf(SCH.anchor), delta) + '-01';
    else SCH.anchor = addDays(schWeekStart(SCH.anchor), delta * 7);
    viewSchedule();
  };
  $('#schMode').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sm]');
    if (!b) return;
    SCH.mode = b.getAttribute('data-sm');
    SCH.sel = {};
    viewSchedule();
  });
  $('#schPrev').onclick = function () { go(-1); };
  $('#schNext').onclick = function () { go(1); };
  $('#schToday').onclick = function () { SCH.anchor = todayStr(); SCH.sel = {}; viewSchedule(); };
  $('#schMulti').onclick = function () {
    SCH.multi = !SCH.multi; SCH.sel = {};
    this.classList.toggle('primary', SCH.multi);
    schPaint();
  };
  $('#schCopy').onclick = schCopyPrevWeek;
  $('#schCycle').onclick = schFillCycle;
  $('#schSave').onclick = schSaveBatch;
  if ($('#schLand')) $('#schLand').onclick = function () { schLandSet(true); };
  if ($('#schPort')) $('#schPort').onclick = function () { schLandSet(false); };
  schLoad();
}

/** v1.7.10 — 가로보기: 세로폰 화면을 90° 돌려 근무표를 넓게 본다(회전 잠금이 켜져 있어도 동작).
 *  body.sch-land 클래스가 #view·#modalRoot 를 회전 전체화면으로 만든다(styles.css). */
function schLandSet(on) {
  SCH.land = !!on;
  if (on) document.body.classList.add('sch-land');
  else document.body.classList.remove('sch-land');
  viewSchedule();
  if (on) toast('가로보기 · 폰을 왼쪽으로 눕혀 보세요');
}

function schLoad() {
  var r = schRange();
  api('shift_board', { from: r.from, to: r.to, month: monthOf(r.from) }).then(function (d) {
    if (!d) return;
    SCH.data = d;
    schPaint();
  }).catch(function () { });
}

function schPeople() {
  var d = SCH.data || {};
  return (d.people || []).filter(function (p) { return p.현장; });
}
function schCodeOf(sid, day) {
  var k = sid + '|' + day;
  if (SCH.draft[k] !== undefined) return SCH.draft[k];
  var g = (SCH.data.grid || {})[k];
  return g ? g.code : '';
}
function schColorOf(code) {
  var d = SCH.data || {};
  var list = d.codes || [];
  for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i].색상 || '#EEE';
  return '#EEE';
}
function schSelKey(sid, day) { return sid + '|' + day; }

function schPaint() {
  var d = SCH.data;
  if (!d) return;
  var r = schRange();
  var days = d.days || [];
  var people = schPeople();
  var html = '';
  /* 날짜별 근무표 역할 요약 */
  html += '<div class="sch-chalk" id="schChalk">';
  days.forEach(function (day) {
    var items = (d.칠판 || {})[day] || [];
    var byRole = {};
    items.forEach(function (x) {
      var nm = x.이름 || x.staff_id;
      if (x.역할 === '병원') nm = (x.구분 === '마감' ? '마감 ' : '오픈 ') + nm;
      (byRole[x.역할] = byRole[x.역할] || []).push(nm);
    });
    var label = (+day.substring(8, 10)) + '(' + weekdayKo(day) + ')';
    var body = Object.keys(byRole).map(function (k) {
      return '<span class="chk"><b>' + esc(chalkName(k)) + '</b> ' + esc(byRole[k].join('·')) + '</span>';
    }).join('');
    html += '<div class="sch-chalk-day' + (day === todayStr() ? ' today' : '') + '"><div class="d">' + esc(label) + '</div>' +
      v170SchThemeHtml(day) +
      (body || '<span class="muted small">근무표 미배정</span>') + '</div>';
  });
  html += '</div>';
  /* 직원 × 날짜 매트릭스 */
  html += '<div class="shift-wrap sch-wrap"><table class="shift sch' + (SCH.mode === 'month' ? ' month' : '') + '"><thead><tr><th class="name">직원</th>';
  days.forEach(function (day) {
    html += '<th class="' + (day === todayStr() ? 'today' : '') + '">' + (+day.substring(8, 10)) +
      '<div>' + weekdayKo(day) + '</div></th>';
  });
  html += '</tr></thead><tbody>';
  people.forEach(function (p) {
    html += '<tr><td class="name"><b>' + esc(p.이름) + '</b><div class="muted">' + esc(p.팀 || p.파트 || '') +
      (p.등급 ? ' · ' + esc(p.등급) : '') + '</div></td>';
    days.forEach(function (day) {
      var code = schCodeOf(p.staff_id, day);
      var k = schSelKey(p.staff_id, day);
      var cls = 'cell' + (SCH.sel[k] ? ' sel' : '') + (!code ? ' empty' : (SCH_OFF.indexOf(code) >= 0 ? ' off' : ''));
      var bg = code && SCH_OFF.indexOf(code) < 0 ? 'background:' + schColorOf(code) : '';
      var dirty = SCH.draft[k] !== undefined ? ' dirty' : '';
      html += '<td class="' + (day === todayStr() ? 'today' : '') + '"><span class="' + cls + dirty + '" data-cell="' + esc(k) + '"' +
        ' style="' + bg + '">' + (code ? esc(code) : '·') + '</span></td>';
    });
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  html += '<div class="legend" style="margin-top:10px">' + (d.codes || []).slice(0, 12).map(function (c) {
    return '<span><i style="background:' + c.색상 + '"></i>' + esc(c.code) + ' ' + esc(c.명칭) + '</span>';
  }).join('') + '</div>';
  if (SCH.multi) {
    var n = Object.keys(SCH.sel).length;
    html += '<div class="sch-bar"><b>' + n + '칸 선택</b>' +
      '<button class="btn sm primary" id="schApplySel">코드·역할 배정</button>' +
      '<button class="btn sm ghost" id="schClearSel">선택 해제</button></div>';
  }
  $('#schBody').outerHTML = '<div id="schBody">' + html + '</div>';
  schBind();
  v170SchThemeBind();
  schDirtyCount();
}

function schBind() {
  var box = $('#schBody');
  if (!box) return;
  var down = false;
  box.addEventListener('pointerdown', function (e) {
    var c = e.target.closest('[data-cell]');
    if (!c) return;
    if (!SCH.multi) return;
    down = true;
    var k = c.getAttribute('data-cell');
    if (SCH.sel[k]) delete SCH.sel[k]; else SCH.sel[k] = 1;
    schPaint();
  });
  box.addEventListener('pointerover', function (e) {
    if (!down || !SCH.multi) return;
    var c = e.target.closest('[data-cell]');
    if (!c) return;
    var k = c.getAttribute('data-cell');
    if (SCH.sel[k]) return;
    SCH.sel[k] = 1;
    schPaint();
  });
  box.addEventListener('pointerup', function () { down = false; });
  box.addEventListener('click', function (e) {
    var c = e.target.closest('[data-cell]');
    if (c && !SCH.multi) {
      var k = c.getAttribute('data-cell');
      schPalette([k]);
      return;
    }
    var a = e.target.closest('#schApplySel');
    if (a) { schPalette(Object.keys(SCH.sel)); return; }
    var cl = e.target.closest('#schClearSel');
    if (cl) { SCH.sel = {}; schPaint(); }
  });
}

function schDirtyCount() {
  var n = Object.keys(SCH.draft).length;
  var el = $('#schDirty');
  if (el) el.textContent = n;
}

function schPalette(keys) {
  if (!keys || !keys.length) { toast('배치할 칸을 먼저 선택해 주세요.'); return; }
  var d = SCH.data || {};
  var dates = {};
  keys.forEach(function (k) { dates[k.split('|')[1]] = 1; });
  var dayList = Object.keys(dates).sort();
  var head = keys.length === 1
    ? esc(keys[0].split('|')[1]) + ' · ' + esc((schPeople().filter(function (p) { return p.staff_id === keys[0].split('|')[0]; })[0] || {}).이름 || '')
    : keys.length + '칸 (' + dayList.length + '일)';
  var m = modal('<h3>근무 배치</h3><div class="muted" style="margin-bottom:8px">' + head + '</div>' +
    '<div class="muted small" style="margin:8px 0 4px">근무코드</div>' +
    '<div class="grid g4" id="schCode">' + (d.codes || []).map(function (c) {
      return '<button class="chip" data-code="' + esc(c.code) + '" style="justify-content:center;background:' + c.색상 + ';color:#fff">' + esc(c.code) + '</button>';
    }).join('') + '</div>' +
    '<div class="muted small" style="margin:12px 0 4px">근무표 역할 빠른 배정 (선택한 날짜에 역할만 넣기 · 오픈=오전 출근조 / 전체근무=오후 출근조)</div>' +
    '<div class="grid g3" id="schRole">' + SCH_ROLES.map(function (x) {
      return '<button class="chip" data-role="' + esc(x.역할) + '" style="justify-content:center">' + x.아이콘 + ' ' + esc(schRoleLabel(x.역할)) + '</button>';
    }).join('') + '</div>' +
    '<div class="row" style="margin-top:12px"><button class="btn ghost" id="schX">닫기</button>' +
    '<button class="btn" id="schBlank">비우기</button></div>');
  m.querySelector('#schCode').addEventListener('click', function (e) {
    var b = e.target.closest('[data-code]');
    if (!b) return;
    var code = b.getAttribute('data-code');
    keys.forEach(function (k) { SCH.draft[k] = code; });
    closeModal(); schPaint(); toast(keys.length + '칸 · ' + code + ' 배치(저장 전)');
  });
  m.querySelector('#schRole').addEventListener('click', function (e) {
    var b = e.target.closest('[data-role]');
    if (!b) return;
    var role = b.getAttribute('data-role');
    schApplyRole(role, keys);
  });
  m.querySelector('#schX').onclick = closeModal;
  m.querySelector('#schBlank').onclick = function () {
    keys.forEach(function (k) { SCH.draft[k] = ''; });
    closeModal(); schPaint();
  };
}

/** 근무표 역할 배정 — 날짜마다 1회 호출(선택한 직원). */
function schApplyRole(role, keys) {
  var byDate = {};
  keys.forEach(function (k) {
    var p = k.split('|');
    (byDate[p[1]] = byDate[p[1]] || []).push(p[0]);
  });
  var dates = Object.keys(byDate);
  var i = 0;
  function next() {
    if (i >= dates.length) {
      closeModal();
      toast('근무표 ' + chalkName(role) + ' · ' + dates.length + '일 배정');
      schLoad();
      return;
    }
    var day = dates[i];
    var ids = byDate[day];
    var j = 0;
    function one() {
      if (j >= ids.length) { i++; next(); return; }
      api('board_role', { date: day, 역할: role, staff_id: ids[j], op: 'add' })
        .then(function () { j++; one(); })
        .catch(function () { j++; one(); });
    }
    one();
  }
  next();
}

function schCopyPrevWeek() {
  var r = schRange();
  if (SCH.mode !== 'week') { toast('전 주 복사는 주간 보기에서 쓸 수 있어요.'); return; }
  var pf = addDays(r.from, -7), pt = addDays(r.to, -7);
  api('shift_board', { from: pf, to: pt, month: monthOf(pf) }).then(function (d) {
    if (!d) return;
    var n = 0;
    schPeople().forEach(function (p) {
      for (var i = 0; i < 7; i++) {
        var src = (d.grid || {})[p.staff_id + '|' + addDays(pf, i)];
        if (!src || !src.code) continue;
        SCH.draft[p.staff_id + '|' + addDays(r.from, i)] = src.code;
        n++;
      }
    });
    schPaint();
    toast(n + '칸을 지난 주에서 복사했습니다(저장 전)');
  }).catch(function () { });
}

function schFillCycle() {
  var r = schRange();
  api('shift_defaults', { month: monthOf(r.from) }).then(function (d) {
    if (!d) return;
    var n = 0;
    (d.rows || []).forEach(function (x) {
      if (x.구분 !== '순환') return;
      if (x.날짜 < r.from || x.날짜 > r.to) return;
      SCH.draft[x.staff_id + '|' + x.날짜] = x.코드;
      n++;
    });
    schPaint();
    toast('화·수·목 순환 ' + n + '칸 채움 · ' + ((d.설정 || {}).현재순환 || 'AB') + ' 기준(저장 전)');
  }).catch(function () { });
}

function schSaveBatch() {
  var keys = Object.keys(SCH.draft);
  if (!keys.length) { toast('저장할 변경이 없습니다.'); return; }
  if (SCH.busy) return;
  SCH.busy = true;
  var rows = keys.map(function (k) {
    var p = k.split('|');
    return { date: p[1], staff_id: p[0], code: SCH.draft[k] };
  }).filter(function (x) { return x.code; });
  var blanks = keys.filter(function (k) { return !SCH.draft[k]; }).length;
  api('shift_batch', { rows: rows }).then(function (d) {
    SCH.busy = false;
    if (!d) return;
    SCH.draft = {}; SCH.sel = {};
    var msg = d.적용 + '칸 저장';
    if (d.차단건수) msg += ' · 차단 ' + d.차단건수;
    if (d.경고건수) msg += ' · 경고 ' + d.경고건수;
    toast(msg, 3200);
    SCH.data = null;
    schLoad();
    if (d.차단건수) {
      var m = modal('<h3>저장 결과</h3><div class="muted" style="margin-bottom:8px">' + esc(msg) + (blanks ? ' · 빈칸 ' + blanks : '') + '</div>' +
        (d.차단 || []).map(function (x) {
          return '<div class="list-item"><b>' + esc(x.이름 || x.staff_id) + '</b><span class="muted small">' + esc(x.날짜 || '') + ' ' +
            esc(x.코드 || '') + '</span><span class="chip bad" style="margin-left:auto">' + esc(x.사유) + '</span></div>';
        }).join('') +
        (d.경고 || []).map(function (x) {
          return '<div class="list-item"><b>' + esc(x.이름 || '') + '</b><span class="muted small">' + esc(x.날짜 || '') + ' ' +
            esc(x.코드 || '') + '</span><span class="chip warn" style="margin-left:auto">' + esc(x.사유) + '</span></div>';
        }).join('') +
        '<button class="btn primary block" style="margin-top:10px" onclick="closeModal()">확인</button>');
    }
  }).catch(function (e) { SCH.busy = false; toast(e.message || '저장 실패'); });
}

/* ============================================================
 * v1.6.12 — 픽드랍 서비스를 페이지로 분리
 *   #/pickdrop            배차 · 라이브맵(지도 + 회차/스톱 + 자동배차)
 *   #/pickdrop/timetable  운행 타임테이블
 *   #/pickdrop/driver     현장 운행 모드(큰 버튼 · 완료 사진 · 다음 목적지 · 전화)
 *   #/pickdrop/spacepet   우주펫 위탁 관리(1.5km 초과 위탁 목록/운임)
 * 지도(Leaflet)는 이 화면에 들어올 때만 내려받는다.
 * ============================================================ */

var PDL = { p: null };

/** 거리 표기 — 1.2000000000000002km 같은 부동소수 오차를 1자리로 정리. */
function pdKm(v) {
  if (v === null || v === undefined || v === '') return '';
  var n = Number(v);
  if (isNaN(n)) return String(v);
  return (Math.round(n * 10) / 10) + 'km';
}

function pdLeafletLoad() {
  if (typeof L !== 'undefined' && L.map) return null;
  if (PDL.p) return PDL.p;
  if (typeof Promise !== 'function') return null;   /* 테스트 DOM 등 Promise 가 없는 환경 */
  PDL.p = new Promise(function (resolve) {
    try {
      var css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'vendor/leaflet.css?v=1.9.4';
      document.head.appendChild(css);
      var s = document.createElement('script');
      s.src = 'vendor/leaflet.js?v=1.9.4';
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    } catch (e) { resolve(false); }
  });
  return PDL.p;
}

function pdSubNav(active) {
  var items = [['#/pickdrop', 'map', '지도·목록'], ['#/pickdrop/timetable', 'tt', '타임테이블'],
               ['#/pickdrop/driver', 'drv', '운행 모드'], ['#/pickdrop/spacepet', 'sp', '우주펫 위탁']];
  return '<div class="seg pd-subnav">' + items.map(function (it) {
    return '<a class="seg-b' + (it[1] === active ? ' on' : '') + '" href="' + it[0] + '" data-nav="pickdrop-' + it[1] + '">' + it[2] + '</a>';
  }).join('') + '</div>';
}

/** 네 픽드랍 페이지가 함께 쓰는 날짜 바인딩. */
function pdBindDateBar() {
  var prev = document.querySelector('#pdPrev'), next = document.querySelector('#pdNext');
  if (prev) prev.onclick = function () { PD.date = addDays(PD.date, -1); pdLoad(false); };
  if (next) next.onclick = function () { PD.date = addDays(PD.date, 1); pdLoad(false); };
  var rf = document.querySelector('#pdRefresh');
  if (rf) rf.onclick = function () { pdLoad(false, true); };
  var dd = document.querySelector('#pdDate');
  if (dd) dd.onchange = function () { PD.date = this.value || todayStr(); pdLoad(false); };
  $$('[data-pd-date]').forEach(function (b) {
    b.onclick = function () { PD.date = b.getAttribute('data-pd-date'); pdLoad(false); };
  });
}

/* ---------------- 1. 배차 · 라이브맵 ---------------- */

function viewPickdrop() {
  pdMapReset();
  PD.page = 'map'; PD.sideSig = '';
  var v = $('#view');
  v.innerHTML = pageHead('픽드랍 배차 · 라이브맵', '회차·호차 배정 · 자동배차 · 완료/지연 · 팀장 알림',
    '<a class="btn sm" href="#/cart">미결제 장바구니</a>') +
    pdDateRow(state.pdData || PD.data) +
    pdSubNav('map') +
    '<div class="grid g5" id="pdKpi" style="margin:10px 0"></div>' +
    '<div id="pdNotices"></div>' +
    '<div class="pd-wrap" id="pdMain">' +
      '<div class="card pd-mapcard"><div id="pdMap" class="pd-map"><div class="pd-mapfallback">지도를 불러오는 중…</div></div>' +
        '<div class="pd-legend"><span class="pd-dot" style="background:#C80808"></span>1호차' +
        '<span class="pd-dot" style="background:#1F4FBF"></span>2호차' +
        '<span class="pd-dot" style="background:#9B9B9B"></span>미배정' +
        '<span class="spacer"></span><span class="muted" id="pdGeoNote"></span></div></div>' +
      '<div class="pd-side" id="pdSide"><div class="empty">불러오는 중…</div></div>' +
    '</div>';
  pdBindDateBar();
  pdLoad(true);
  pdLoadMap();
  pdPollStart();
}

/* Leaflet 은 필요할 때만 — 지도가 준비되면 그려 둔 데이터로 바로 그린다. */
function pdLoadMap() {
  var p = pdLeafletLoad();
  if (!p || !p.then) return;
  p.then(function (ok) {
    if (!ok) return;
    if (PD.data) { pdMapInit(PD.data); pdMapDraw(PD.data); }
  });
}

/* ---------------- 2. 운행 타임테이블 ---------------- */

function viewPickdropTT() {
  pdMapReset();
  PD.page = 'tt'; PD.sideSig = '';
  var v = $('#view');
  v.innerHTML = pageHead('픽드랍 타임테이블', '8시픽업~2차하원 · 1호차/2호차/우주펫 시간축 · 예정→완료',
    '<a class="btn sm" href="#/pickdrop">배차 화면</a>') +
    pdDateRow(state.pdData || PD.data) +
    pdSubNav('tt') +
    '<div class="grid g5" id="pdKpi" style="margin:10px 0"></div>' +
    '<div class="card" id="pdTTCard">' +
      '<div class="card-t"><span class="dot"></span>픽드랍 타임테이블 <span class="chip mini">1호차 · 2호차 · 우주펫</span>' +
      '<span class="spacer"></span><span class="muted small" id="pdTTNote"></span></div>' +
      '<div id="pdTT"><div class="empty">불러오는 중…</div></div></div>';
  pdBindDateBar();
  pdLoad(true);
  pdPollStart();
}

/* ---------------- 3. 현장 운행 모드 ---------------- */

function viewPickdropDriver() {
  pdMapReset();
  PD.page = 'drv'; PD.sideSig = '';
  var v = $('#view');
  v.innerHTML = pageHead('현장 운행 모드', '큰 버튼으로 완료 · 인증 사진 · 다음 목적지 · 바로 전화',
    '<a class="btn sm" href="#/pickdrop">배차 화면</a>') +
    pdDateRow(state.pdData || PD.data) +
    pdSubNav('drv') +
    '<div id="pdDriver"><div class="empty">불러오는 중…</div></div>';
  pdBindDateBar();
  pdLoad(true);
  pdPollStart();
}

function pdDriverPaint(d) {
  var box = document.querySelector('#pdDriver');
  if (!box) return;
  var rounds = (d && d.rounds) || [];
  if (!rounds.length) { box.innerHTML = '<div class="empty">이 날짜에 픽드랍 대상이 없습니다.</div>'; return; }
  var cur = pdRound(d, PD.round) || rounds[0];
  var head = '<div class="drv-rounds">' + rounds.map(function (r) {
    return '<button class="btn sm' + (r.회차 === cur.회차 ? ' primary' : '') + '" data-pd-round="' + esc(r.회차) + '">' +
      esc(r.회차) + ' <span class="muted">' + esc(r.호차 || '') + ' ' + (r.완료 || 0) + '/' + (r.전체 || 0) + '</span></button>';
  }).join('') + '</div>';

  var stops = [];
  (cur.차량 || []).forEach(function (x) { (x.스톱 || []).forEach(function (s) { s._호차 = x.호차; stops.push(s); }); });
  (cur.스톱 || []).forEach(function (s) {
    if (s.호차) return;
    for (var i = 0; i < stops.length; i++) if (stops[i].stop_id === s.stop_id) return;
    s._호차 = ''; stops.push(s);
  });
  stops.sort(function (a, b) { return (Number(a.순번) || 99) - (Number(b.순번) || 99); });

  var next = null;
  for (var i = 0; i < stops.length; i++) if (stops[i].상태 !== '완료') { next = stops[i]; break; }

  var html = head;
  if (!stops.length) {
    html += '<div class="empty">' + esc(cur.회차) + '에 배정된 집이 없습니다.<br><span class="muted">배차 화면에서 경로를 설정하거나 자동배차를 실행하세요.</span></div>';
    box.innerHTML = html;
    return;
  }
  if (next) {
    var telN = String(next.연락처 || '').replace(/[^0-9+]/g, '');
    html += '<div class="card drv-next">' +
      '<div class="drv-next-k">다음 목적지</div>' +
      '<div class="drv-next-n">' + esc(next.개체) + ' <span class="muted">' + esc(next.견종 || '') + '</span></div>' +
      '<div class="drv-next-m">예상 <b>' + esc(pdTime(next.도착예상) || pdTime(next.예정시각) || '-') + '</b> · ' + esc(next.회차) + ' ' + esc(next.구분) +
        (next._호차 ? ' · ' + esc(next._호차) : '') + '</div>' +
      '<div class="drv-next-a">' + esc(next.주소 || '주소 없음') + '</div>' +
      '<div class="drv-next-b">' +
        (telN ? '<a class="btn drv-call" href="tel:' + esc(telN) + '">📞 ' + esc(next.연락처 || '전화') + '</a>' : '') +
        '<a class="btn" href="' + esc(v161DriveLink('kakao', next.개체, next.lat, next.lng)) + '">🧭 내비</a>' +
      '</div></div>';
  } else {
    html += '<div class="card drv-done-all"><b>이 회차 완료</b><div class="muted">남은 목적지가 없습니다. 수고하셨습니다.</div></div>';
  }
  html += '<div class="drv-list">' + stops.map(function (s) {
    var done = s.상태 === '완료';
    var tel = String(s.연락처 || '').replace(/[^0-9+]/g, '');
    var label = s.구분 === '드랍' ? '드랍 완료' : '픽업 완료';
    return '<div class="card drv-stop' + (done ? ' done' : '') + '" data-stop-card="' + esc(s.stop_id) + '">' +
      '<div class="drv-stop-h"><span class="drv-seq">' + esc(String(s.순번 || '·')) + '</span>' +
        '<b>' + esc(s.개체) + '</b><span class="muted">' + esc(s.견종 || '') + '</span>' +
        '<span class="spacer"></span>' + pdStatusChip(s) + '</div>' +
      '<div class="drv-stop-m">보호자 <b>' + esc(s.보호자 || '-') + '</b> · 예상 ' + esc(pdTime(s.도착예상) || '-') +
        (s.센터거리km !== null && s.센터거리km !== undefined ? ' · ' + pdKm(s.센터거리km) : '') + '</div>' +
      '<div class="drv-stop-a">' + esc(s.주소 || '주소 없음') + '</div>' +
      (s.특이사항 ? '<div class="pd-note">⚠ ' + esc(s.특이사항) + '</div>' : '') +
      '<div class="drv-stop-b">' +
        (done ? '<button class="btn sm" data-pd-reopen="' + esc(s.stop_id) + '">되돌리기</button>'
              : '<button class="btn sm drv-mini" data-pd-note="' + esc(s.stop_id) + '">특이사항</button>' +
                '<button class="btn primary drv-go" data-pd-shot="' + esc(s.stop_id) + '">📸 ' + label + '</button>') +
        (tel ? '<a class="btn drv-mini" href="tel:' + esc(tel) + '">📞</a>' : '') +
        '<a class="btn drv-mini" href="' + esc(v161DriveLink('kakao', s.개체, s.lat, s.lng)) + '">🧭</a>' +
      '</div></div>';
  }).join('') + '</div>';
  box.innerHTML = html;

  $$('[data-pd-round]', box).forEach(function (b) {
    b.onclick = function () { PD.round = b.getAttribute('data-pd-round'); pdDriverPaint(PD.data); };
  });
  $$('[data-pd-shot]', box).forEach(function (b) {
    b.onclick = function () { v161ShotOpen(b.getAttribute('data-pd-shot')); };
  });
  $$('[data-pd-note]', box).forEach(function (b) {
    b.onclick = function () { pdNoteModal(b.getAttribute('data-pd-note')); };
  });
  $$('[data-pd-reopen]', box).forEach(function (b) {
    b.onclick = function () { pdReopen(b.getAttribute('data-pd-reopen')); };
  });
}

/* ---------------- 4. 우주펫 위탁 관리 ---------------- */

function viewPickdropSpacepet() {
  pdMapReset();
  PD.page = 'sp'; PD.sideSig = '';
  var v = $('#view');
  v.innerHTML = pageHead('우주펫 위탁 관리', '1.5km 초과 위탁 운송 · 편도 10,900원 · 청구/정산 상태',
    '<a class="btn sm" href="#/pickdrop">배차 화면</a>') +
    pdDateRow(state.pdData || PD.data) +
    pdSubNav('sp') +
    '<div id="pdSpace"><div class="empty">불러오는 중…</div></div>';
  pdBindDateBar();
  pdLoad(true);
  pdPollStart();
}

function pdSpacepetPaint(d) {
  var box = document.querySelector('#pdSpace');
  if (!box) return;
  var FARE = 10900;
  var list = ((d && d.stops) || []).filter(function (s) { return s.호차 === '우주펫'; });
  var done = 0, total = 0, charged = 0;
  list.forEach(function (s) {
    if (s.상태 === '완료') done++;
    var sv = s.서비스 || {};
    var amt = sv.금액 ? Number(sv.금액) : FARE;
    total += amt;
    if (sv.연결) charged += amt;
  });
  var html = '<div class="grid g4" style="margin-bottom:12px">' +
    stat('위탁 건수', list.length) + stat('완료', done + '/' + list.length) +
    stat('예상 운임', money(total) + '원') + stat('청구 반영', money(charged) + '원', charged < total) + '</div>';
  html += '<div class="muted small" style="margin-bottom:8px">편도 기본 10,900원(1.5km 초과 · 위탁운송). 청구 반영은 장바구니·통합결제의 이용 청구와 이어집니다.</div>';
  if (!list.length) {
    html += '<div class="card"><div class="empty">이 날짜에 우주펫 위탁 건이 없습니다.<br>' +
      '<span class="muted">배차 화면에서 ⚡ 자동배차를 실행하면 1.5km 초과 건이 위탁으로 넘어갑니다.</span>' +
      (PD.canAuto ? '<div class="row" style="justify-content:center;margin-top:10px"><button class="btn sm primary" id="spAuto">⚡ 자동배차 실행</button></div>' : '') +
      '</div></div>';
    box.innerHTML = html;
    var b = document.querySelector('#spAuto');
    if (b) b.onclick = pdAutoModal;
    return;
  }
  html += '<div class="card"><div class="card-t"><span class="dot"></span>위탁 목록</div>' +
    '<table class="tt-tbl"><thead><tr><th>회차</th><th>견명</th><th>보호자</th><th>주소</th><th>거리</th><th>운임</th><th>청구</th><th>상태</th></tr></thead><tbody>' +
    list.map(function (s) {
      var sv = s.서비스 || {};
      var amt = sv.금액 ? Number(sv.금액) : FARE;
      return '<tr><td>' + esc(s.회차 || '-') + '</td><td><b>' + esc(s.개체) + '</b></td>' +
        '<td>' + esc(s.보호자 || '-') + '</td><td class="sp-addr">' + esc(s.주소 || '-') + '</td>' +
        '<td>' + (s.센터거리km !== null && s.센터거리km !== undefined ? pdKm(s.센터거리km) : '-') + '</td>' +
        '<td>' + money(amt) + '원</td>' +
        '<td>' + (sv.연결 ? '<span class="chip ok mini">반영</span>' : '<span class="chip mini">미청구</span>') + '</td>' +
        '<td>' + pdStatusChip(s) + '</td></tr>';
    }).join('') + '</tbody></table>' +
    (PD.canAuto ? '<div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn sm primary" id="spAuto">⚡ 자동배차 실행</button></div>' : '') +
    '</div>';
  box.innerHTML = html;
  var b2 = document.querySelector('#spAuto');
  if (b2) b2.onclick = pdAutoModal;
}

/* ---------------- 페이지 배선 ---------------- */

(function () {
  var wrapRender = pdRender;
  pdRender = function (d, meta) {
    wrapRender(d, meta);
    if (!d) return;
    if (PD.page === 'drv') pdDriverPaint(d);
    else if (PD.page === 'sp') pdSpacepetPaint(d);
  };
})();

routes.push([/^#\/pickdrop\/timetable\/?$/, viewPickdropTT, 'pickdrop-tt']);
routes.push([/^#\/pickdrop\/driver\/?$/, viewPickdropDriver, 'pickdrop-drv']);
routes.push([/^#\/pickdrop\/spacepet\/?$/, viewPickdropSpacepet, 'pickdrop-sp']);
/* 옛 링크(#/pickdrop?tab=timetable 등)는 새 페이지로 넘긴다. */
routes.push([/^#\/pickdrop\?/, function () {
  var q = {};
  String(location.hash.split('?')[1] || '').split('&').forEach(function (kv) {
    var p = kv.split('=');
    q[decodeURIComponent(p[0] || '')] = decodeURIComponent(p[1] || '');
  });
  var t = q.tab || '';
  location.replace(t === 'timetable' || t === 'tt' ? '#/pickdrop/timetable'
    : t === 'driver' || t === 'live' ? '#/pickdrop/driver'
    : t === 'spacepet' || t === 'wooro' ? '#/pickdrop/spacepet' : '#/pickdrop');
}, 'pickdrop']);

/* ===== v1.7.0 BEGIN ===== */
/* ============================================================================
 * v1.7.0 — 오늘의 훈련 지정 · 등원견 소지품 인수인계 (공용 저장소)
 * 저장 위치: 케어일지(kind=handover) 를 날짜·탭으로 나눠 쓰는 인수인계 기록.
 *   탭 '훈련'   : PK17|{"kind":"train_theme"|"train", ...}
 *   탭 '소지품' : PK17B|{"kind":"belong","stage":"픽업"|"드랍", ...}
 * 팀장·경영지원이 쓰고 크루·메디컬이 같은 날짜를 읽는다(서버 변경 없이 동작).
 * ========================================================================== */

var V170_PRE = 'PK17|';
var V170_PRE_B = 'PK17B|';
/* 서버 apiHandover 는 병원/케어/이월 3탭만 배열을 만든다 — 그 안에 접두어로 구분해 담는다.
 * (훈련·테마·가이드 → '이월', 소지품 → '케어') 인수인계 화면은 접두어 행을 숨긴다. */
var V170_TRAIN_TAB = '이월';
var V170_BELONG_TAB = '케어';

var V170_TRAIN_ITEMS = ['하우스 적응', '리드줄 산책', '사회화·인사', '앉아/기다려', '매너/짖음 완화', '노즈워크', '집중력·기다려', '놀이·터그'];
var V170_TRAIN_THEMES = ['기초예절', '리드줄 산책', '하우스 적응', '사회화·인사', '집중력/기다려', '놀이·터그'];

var V170_HANDOVER = {};

function v170Num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

/** 날짜 1일치 인수인계 묶음(훈련·소지품 포함) — 한 번 받아 두고 재사용. */
function v170Handover(date, cb) {
  var key = date || state.date;
  if (V170_HANDOVER[key]) { if (cb) cb(V170_HANDOVER[key]); return Promise.resolve(V170_HANDOVER[key]); }
  return apiOnce('handover', { date: key }).then(function (d) {
    if (!d) return null;
    V170_HANDOVER[key] = d;
    if (cb) cb(d);
    return d;
  }).catch(function () { return null; });
}
function v170BustHandover(date) {
  try { delete V170_HANDOVER[date || state.date]; } catch (e) { }
  try { cacheBustAction('handover'); } catch (e2) { }
}
function v170RowsOf(d, tab) { return (d && d.tabs && d.tabs[tab]) || []; }

function v170ParseMemo(memo, pre) {
  var s = String(memo || '');
  if (s.indexOf(pre) !== 0) return null;
  try { return JSON.parse(s.substring(pre.length)); } catch (e) { return null; }
}

/** 오늘의 훈련 — 경영지원 주간 테마(theme) + 팀장 지정(plan). */
function v170TrainOf(d) {
  var rows = v170RowsOf(d, V170_TRAIN_TAB), plan = null, theme = null;
  var planAt = '', themeAt = '';
  rows.forEach(function (r) {
    var o = v170ParseMemo(r.메모, V170_PRE);
    if (!o) return;
    var at = String(r.시각 || o.at || '');
    if (o.kind === 'train_theme') { if (!theme || at >= themeAt) { theme = o; themeAt = at; } }
    if (o.kind === 'train') { if (!plan || at >= planAt) { plan = o; planAt = at; } }
  });
  return { plan: plan, theme: theme };
}

/** 아이 1마리의 오늘 훈련 항목 — 개별 지정이 있으면 그것, 없으면 공통. */
function v170TrainFor(plan, dogId, dogName) {
  if (!plan) return [];
  var per = plan.perDog || {};
  var hit = per[dogId] || (dogName ? per[dogName] : null);
  if (hit && hit.length) return hit;
  return (plan.items || []).slice();
}
function v170TrainNames(plan, theme) {
  if (!plan) return theme ? [theme.theme] : [];
  var out = (plan.items || []).slice();
  if ((plan.theme || '') && out.indexOf(plan.theme) < 0) out.unshift(plan.theme);
  return out;
}

/** 오늘의 훈련 저장 — 팀장·경영지원. */
function v170TrainSave(plan, date) {
  var day = date || state.date;
  var payload = {
    kind: 'train', at: new Date().toISOString(),
    items: plan.items || [], theme: plan.theme || '',
    trainer: plan.trainer || '', memo: plan.memo || '', perDog: plan.perDog || {},
    작성: (state.user && state.user.이름) || ''
  };
  return api('handover_save', { date: day, tab: V170_TRAIN_TAB, memo: V170_PRE + JSON.stringify(payload) })
    .then(function (r) { v170BustHandover(day); return payload; });
}

/** 경영지원 주간 훈련 테마 저장(#/schedule 날짜별). */
function v170ThemeSave(date, theme) {
  var payload = { kind: 'train_theme', theme: theme || '', at: new Date().toISOString(), 작성: (state.user && state.user.이름) || '' };
  return api('handover_save', { date: date, tab: V170_TRAIN_TAB, memo: V170_PRE + JSON.stringify(payload) })
    .then(function (r) { v170BustHandover(date); return payload; });
}

/** 아이 목록 — 오늘 등원견(admit) 우선, 없으면 보드 블록에서 만든다. */
function v170TodayDogs(admit, board) {
  var out = [], seen = {};
  ((admit && admit.dogs) || []).forEach(function (x) {
    if (x.등원 !== 'Y') return;
    if (seen[x.dog_id]) return;
    seen[x.dog_id] = 1;
    out.push({ dog_id: x.dog_id, 이름: x.이름, 견종: x.견종, 사진URL: x.사진URL, 사업부: x.사업부,
      담당: x.담당, 담당staff_id: x.담당staff_id, 담당팀: x.담당팀, 예정등원: x.예정등원, 투약: !!x.투약,
      등하원방법: x.등하원방법 || x.등원방법 || '', 상태: x.상태값 || '' });
  });
  ((board && board.blocks) || []).forEach(function (b) {
    if (!b.dog_id || seen[b.dog_id]) return;
    seen[b.dog_id] = 1;
    out.push({ dog_id: b.dog_id, 이름: b.dog || b.dog_id, 견종: b.견종, 사진URL: b.사진URL,
      사업부: '', 담당: '', staff_id: b.staff_id, 투약: !!b.투약, 예정등원: b.start || '' });
  });
  return out;
}

/* ---------------- 훈련 지정 UI (팀장 홈 · 일일업무계획 카드 공용) ---------------- */

function v170TrainState(date) {
  if (!V170_TRAIN_ST || V170_TRAIN_ST.date !== date) {
    V170_TRAIN_ST = { date: date, plan: null, theme: null, data: null, dogs: [] };
  }
  return V170_TRAIN_ST;
}
var V170_TRAIN_ST = null;

function v170TrainLoad(date) {
  var st = v170TrainState(date);
  return v170Handover(date).then(function (d) {
    var t = v170TrainOf(d);
    st.data = d;
    st.theme = t.theme;
    st.plan = t.plan || { kind: 'train', items: [], theme: (t.theme && t.theme.theme) || '', trainer: '', perDog: {}, memo: '' };
    if (!st.plan.theme && t.theme) st.plan.theme = t.theme.theme;
    return st;
  });
}

function v170TrainCardHtml(st, opts) {
  opts = opts || {};
  var plan = st.plan || {};
  var theme = (st.theme && st.theme.theme) || '';
  var items = plan.items || [];
  var h = '<div class="card v170-train" data-train="' + esc(opts.key || 'main') + '">' +
    '<div class="card-t"><span class="dot" style="background:#E51B54"></span>오늘의 훈련 지정' +
    '<span class="chip ' + (items.length || theme ? 'ok' : 'warn') + '" style="margin-left:auto">' +
    (items.length ? items.length + '개 항목' : (theme ? '테마만' : '미지정')) + '</span></div>' +
    (theme ? '<div class="v170-theme">🎯 주간 테마 <b>' + esc(theme) + '</b>' +
      (plan.theme && plan.theme !== theme ? ' · 오늘 <b>' + esc(plan.theme) + '</b>' : '') + '</div>'
           : '<div class="muted small">경영지원이 주간 훈련 테마를 지정하면 기본값으로 자동 로드됩니다.</div>') +
    '<div class="v170-chips" data-train-items="1">' +
    V170_TRAIN_ITEMS.map(function (x) {
      var on = items.indexOf(x) >= 0;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-ti="' + esc(x) + '">' + esc(x) + '</button>';
    }).join('') + '</div>' +
    '<div class="row v170-train-row">' +
    '<label class="f" style="flex:1;margin:0"><span class="l">담당 훈련사</span>' +
    '<input type="text" data-train-trainer="1" value="' + esc(plan.trainer || '') + '" placeholder="예: 진인후 · 미지정이면 비워 두세요"></label>' +
    '<label class="f" style="flex:1;margin:0"><span class="l">오늘 테마</span>' +
    '<input type="text" data-train-theme="1" value="' + esc(plan.theme || '') + '" placeholder="주간 테마 그대로"></label></div>' +
    '<label class="f"><span class="l">일일업무계획 메모(선택)</span>' +
    '<input type="text" data-train-memo="1" value="' + esc(plan.memo || '') + '" placeholder="예: 1시 이후 실내 훈련, 간식 사용"></label>';

  var dogs = st.dogs || [];
  if (opts.dogs !== false && dogs.length) {
    h += '<div class="v170-train-dogs"><div class="v170-sub">아이별 지정 <span class="muted small">(비우면 공통 항목 적용)</span></div>' +
      dogs.map(function (d) {
        var mine = v170TrainFor(plan, d.dog_id, d.이름);
        var custom = (plan.perDog || {})[d.dog_id];
        return '<div class="v170-train-dog"><b>' + esc(d.이름) + '</b>' +
          '<div class="v170-chips sm">' + (custom && custom.length
            ? custom.map(function (x) { return '<span class="chip mini pink">' + esc(x) + '</span>'; }).join('')
            : '<span class="muted small">공통 ' + esc(mine.join('·') || '없음') + '</span>') + '</div>' +
          '<button type="button" class="btn sm" data-train-dog="' + esc(d.dog_id) + '">지정</button></div>';
      }).join('') + '</div>';
  }
  h += '<div class="row" style="justify-content:flex-end;margin-top:8px">' +
    '<button class="btn sm primary" data-train-save="1">오늘의 훈련 저장</button></div></div>';
  return h;
}

function v170TrainBind(root, st, rerender) {
  if (!root || !st) return;
  var plan = st.plan || (st.plan = { items: [], perDog: {} });
  plan.perDog = plan.perDog || {};
  function repaint() {
    if (typeof rerender === 'function') rerender();
    else {
      var box = root;
      if (box) box.innerHTML = v170TrainCardHtml(st, { key: box.getAttribute('data-train') || 'main' }) +
        v170GuideHtml((st.plan.items || []).concat(st.plan.theme ? [st.plan.theme] : []), 'repaint');
      v170TrainBind(box, st, rerender);
      v170GuideBind(box);
    }
  }
  $$('[data-ti]', root).forEach(function (b) {
    b.onclick = function () {
      var v = b.getAttribute('data-ti');
      var i = plan.items.indexOf(v);
      if (i >= 0) plan.items.splice(i, 1); else plan.items.push(v);
      b.classList.toggle('on', i < 0);
      b.classList.add('dirty');
    };
  });
  var tr = $('[data-train-trainer]', root); if (tr) tr.onchange = function () { plan.trainer = this.value.trim(); };
  var th = $('[data-train-theme]', root); if (th) th.onchange = function () { plan.theme = this.value.trim(); };
  var mm = $('[data-train-memo]', root); if (mm) mm.onchange = function () { plan.memo = this.value.trim(); };
  $$('[data-train-dog]', root).forEach(function (b) {
    b.onclick = function () { v170TrainDogModal(st, b.getAttribute('data-train-dog'), repaint); };
  });
  var sv = $('[data-train-save]', root);
  if (sv) sv.onclick = function () {
    sv.disabled = true; sv.textContent = '저장 중…';
    v170TrainSave(plan, st.date).then(function () {
      toast('오늘의 훈련을 저장했습니다 · 크루 홈·촬영 가이드에 바로 반영');
      if (typeof rerender === 'function') rerender();
      else { sv.disabled = false; sv.textContent = '오늘의 훈련 저장'; }
    }).catch(function (e) {
      sv.disabled = false; sv.textContent = '오늘의 훈련 저장';
      toast((e && e.message) || '저장 실패');
    });
  };
}

function v170TrainDogModal(st, dogId, done) {
  var plan = st.plan || {};
  plan.perDog = plan.perDog || {};
  var dog = null;
  (st.dogs || []).forEach(function (x) { if (x.dog_id === dogId) dog = x; });
  var cur = (plan.perDog[dogId] || []).slice();
  var h = '<h3>' + esc((dog && dog.이름) || dogId) + ' · 오늘의 훈련</h3>' +
    '<div class="muted small">아이에게 맞는 항목만 고르세요. 비우면 공통 항목이 적용됩니다.</div>' +
    '<div class="v170-chips" id="tdChips">' +
    V170_TRAIN_ITEMS.concat(cur.filter(function (x) { return V170_TRAIN_ITEMS.indexOf(x) < 0; })).map(function (x) {
      return '<button type="button" class="chip' + (cur.indexOf(x) >= 0 ? ' on' : '') + '" data-td="' + esc(x) + '">' + esc(x) + '</button>';
    }).join('') + '</div>' +
    '<label class="f"><span class="l">직접 입력</span><input type="text" id="tdFree" placeholder="예: 계단 오르내리기"></label>' +
    '<div class="foot"><button class="btn" id="tdClear">공통으로</button><button class="btn primary" id="tdOk">저장</button></div>';
  modal(h);
  var sel = cur.slice();
  $$('#tdChips [data-td]').forEach(function (b) {
    b.onclick = function () {
      var v = b.getAttribute('data-td'), i = sel.indexOf(v);
      if (i >= 0) sel.splice(i, 1); else sel.push(v);
      b.classList.toggle('on', i < 0);
    };
  });
  $('#tdClear').onclick = function () { delete plan.perDog[dogId]; closeModal(); if (done) done(); };
  $('#tdOk').onclick = function () {
    var free = ($('#tdFree').value || '').trim();
    if (free) sel.push(free);
    if (sel.length) plan.perDog[dogId] = sel; else delete plan.perDog[dogId];
    closeModal(); if (done) done();
  };
}

/** 일일업무계획 본문에 붙일 훈련 한 줄. */
function v170TrainBriefLine(st) {
  var plan = st && st.plan;
  if (!plan) return '';
  var nm = v170TrainNames(plan, st.theme);
  if (!nm.length && !plan.trainer) return '';
  var out = '■ 오늘의 훈련';
  if (nm.length) out += ': ' + nm.join(' · ');
  if (plan.trainer) out += ' (담당 ' + plan.trainer + ')';
  var per = plan.perDog || {}, extra = [];
  for (var k in per) {
    if (!per.hasOwnProperty(k) || !per[k].length) continue;
    var dog = null;
    (st.dogs || []).forEach(function (x) { if (x.dog_id === k || x.이름 === k) dog = x; });
    extra.push((dog ? dog.이름 : k) + ' ' + per[k].join('·'));
  }
  if (extra.length) out += '\n  ' + extra.join(', ');
  if (plan.memo) out += '\n  ' + plan.memo;
  return out;
}

/* ---------------- 등원견 소지품 ---------------- */

var V170_BELONG_ITEMS = [
  { k: '약', icon: '💊' },
  { k: '용품/사료', icon: '🎒' },
  { k: '멍바디노트', icon: '📒' }
];

/** 날짜·아이별 소지품 기록(픽업/드랍). */
function v170BelongOf(d, dogId, dogName) {
  var rows = v170RowsOf(d, V170_BELONG_TAB), out = { 픽업: null, 드랍: null };
  rows.forEach(function (r) {
    var o = v170ParseMemo(r.메모, V170_PRE_B);
    if (!o || o.kind !== 'belong') return;
    if (o.dog_id !== dogId && (!dogName || o.dog !== dogName)) return;
    if (!out[o.stage]) out[o.stage] = o;
  });
  return out;
}

function v170BelongSave(date, stage, dog, rec) {
  var payload = {
    kind: 'belong', stage: stage, at: new Date().toISOString(),
    dog_id: dog.dog_id || '', dog: dog.이름 || dog.dog || '', items: rec.items || [],
    memo: rec.memo || '', stop: rec.stop || '', 작성: (state.user && state.user.이름) || ''
  };
  return api('handover_save', { date: date, tab: V170_BELONG_TAB, memo: V170_PRE_B + JSON.stringify(payload) })
    .then(function () { v170BustHandover(date); return payload; });
}

/** 소지품 칩 묶음(읽기 전용 표시용). */
function v170BelongChips(rec, cls) {
  if (!rec || !(rec.items || []).length) return '';
  return (rec.items || []).map(function (x) {
    var it = null;
    V170_BELONG_ITEMS.forEach(function (b) { if (b.k === x) it = b; });
    return '<span class="chip mini ' + (cls || '') + '">' + (it ? it.icon + ' ' : '') + esc(x) + '</span>';
  }).join('');
}

/* 소지품 체크 상자 — 픽업/드랍 모달에서 쓴다. */
var V170_BEL = { stage: '', dog: null, items: [], memo: '', pick: null };

function v170BelongBox(stage, dog, opt) {
  opt = opt || {};
  V170_BEL.stage = stage;
  V170_BEL.dog = dog;
  V170_BEL.memo = '';
  V170_BEL.pick = opt.pick || null;
  var base = [];
  /* 드랍은 '픽업 때 받은 목록'을 보여 주되, 인계 확인은 직접 체크하게 비워 둔다.
   * 픽업은 투약 대상이면 약을 기본 선택. */
  if (stage === '픽업' && dog && dog.투약) base = ['약'];
  V170_BEL.items = base.slice();
  var title = stage === '드랍' ? '🎒 소지품 인계 확인' : '🎒 소지품 수령';
  var hint = stage === '드랍'
    ? (base.length ? '픽업 때 받은 소지품입니다. 보호자에게 하나도 빠짐없이 인계하고 체크하세요.' : '픽업 기록이 없습니다. 실제로 인계한 소지품을 빠짐없이 체크하세요.')
    : '아이에게서 받은 소지품을 빠짐없이 체크하세요. (약·용품·멍바디노트)';
  var h = '<div class="v170-bel" id="pdBelong">' +
    '<div class="v170-bel-h">' + title + '<span class="muted small" data-bel-count="1"></span></div>' +
    '<div class="muted small" style="margin-bottom:6px">' + esc(hint) + '</div>' +
    '<div class="v170-chips" data-bel-chips="1">' +
    V170_BELONG_ITEMS.map(function (b) {
      return '<button type="button" class="chip' + (base.indexOf(b.k) >= 0 ? ' on' : '') + '" data-bel="' + esc(b.k) + '">' +
        b.icon + ' ' + esc(b.k) + '</button>';
    }).join('') + '</div>' +
    '<div class="row" style="gap:6px;margin-top:6px">' +
    '<input type="text" data-bel-memo="1" placeholder="기타 (하네스, 여벌패드 등)" style="flex:1">' +
    '<button type="button" class="btn sm" data-bel-add="1">추가</button></div>' +
    '<div class="v170-bel-warn" data-bel-warn="1" hidden>인계 체크가 빠졌습니다 — 픽업 때 받은 소지품을 모두 체크해야 완료할 수 있습니다.</div>' +
    '</div>';
  return h;
}

function v170BelongBind(root, stage, dog, opt) {
  if (!root) return;
  opt = opt || {};
  var items = V170_BEL.items;
  var base = (stage === '드랍' ? ((opt.pick && opt.pick.items) || []) : []).slice();
  function refresh() {
    var cnt = $('[data-bel-count]', root);
    if (cnt) cnt.textContent = items.length ? ' · ' + items.length + '개' : ' · 없음';
    var warn = $('[data-bel-warn]', root);
    var missing = stage === '드랍' ? base.filter(function (x) { return items.indexOf(x) < 0; }) : [];
    if (warn) warn.hidden = !missing.length;
    var hint = $('[data-bel-hint]', root);
    if (hint) hint.textContent = missing.length ? '미확인: ' + missing.join(', ') : '';
    if (typeof opt.onChange === 'function') opt.onChange(v170BelongOk(stage, base));
  }
  $$('[data-bel]', root).forEach(function (b) {
    b.onclick = function () {
      var v = b.getAttribute('data-bel'), i = items.indexOf(v);
      if (i >= 0) items.splice(i, 1); else items.push(v);
      b.classList.toggle('on', i < 0);
      refresh();
    };
  });
  var add = $('[data-bel-add]', root);
  if (add) add.onclick = function () {
    var inp = $('[data-bel-memo]', root), v = (inp && inp.value || '').trim();
    if (!v) return;
    if (items.indexOf(v) < 0) items.push(v);
    V170_BEL.memo = (V170_BEL.memo ? V170_BEL.memo + ', ' : '') + v;
    var chips = $('[data-bel-chips]', root);
    if (chips) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip on'; b.setAttribute('data-bel', v);
      b.textContent = v;
      b.onclick = function () {
        var i = items.indexOf(v); if (i >= 0) items.splice(i, 1);
        b.classList.toggle('on', i >= 0); refresh();
      };
      chips.appendChild(b);
    }
    if (inp) inp.value = '';
    refresh();
  };
  refresh();
}

function v170BelongOk(stage, base) {
  if (!V170_BEL || !V170_BEL.items) return true;
  if (stage !== '드랍') return true;
  if (!base || !base.length) return true;
  for (var i = 0; i < base.length; i++) if (V170_BEL.items.indexOf(base[i]) < 0) return false;
  return true;
}

/* ---------------- 훈련 시뮬레이션 학습 카드 ----------------
 * 항목마다 ① 준비 → ② 유도/보상 → ③ 주의(스트레스 신호) → ④ 15초 촬영 팁 + 확인 퀴즈.
 * 눌러서 단계를 체크하며 익히고, 크루는 촬영 전에 한 번 훑는다. */
var V170_TRAIN_GUIDE = {
  '하우스 적응': {
    emoji: '🏠', goal: '켄넬·하우스를 스스로 들어가 편안히 쉬는 습관',
    steps: ['하우스 문을 열고 간식을 안쪽에 던져 넣어 스스로 들어오게 한다', '들어가면 3초 뒤 칭찬 + 간식, 나오면 조용히 무반응', '문을 5초만 닫고 바로 열어 준다 — 울면 시간을 줄인다', '마지막엔 하우스 안에서 껌·노즈워크로 5분 조용히 쉬게 한다'],
    tip: '문 닫힌 화면보다 들어가서 기다리는 모습을 찍어 주세요',
    watch: '침 흘림·하품·핥기 반복은 긴장 신호입니다. 시간을 줄이세요.',
    quiz: { q: '하우스 문을 닫았더니 5초 만에 낑낑거립니다. 어떻게 할까요?', a: ['바로 문을 열고 3초로 시간을 줄인다', '울음을 멈출 때까지 기다린다', '문을 더 오래 닫아 적응시킨다'], ok: 0,
      why: '낑낑거림은 불편 신호입니다. 성공 경험을 짧게 만들어 다시 늘립니다.' }
  },
  '리드줄 산책': {
    emoji: '🦮', goal: '당기지 않고 사람 옆에서 걷기',
    steps: ['하네스·리드줄을 긍정적으로 채워 준다(입에 대면 간식)', '한 걸음 걷고 멈춤 — 줄이 팽팽해지면 멈추고 느슨해지면 칭찬', '5걸음·10걸음 성공마다 간식, 방향을 자주 바꿔 나를 본다', '마지막 1분은 노즈워크로 냄새 맡게 해 마무리'],
    tip: '줄이 느슨하게 처진 순간의 옆모습과 걷는 앞모습 3초',
    watch: '목줄을 당겨 기침하거나 뒷걸음치면 코스·속도를 줄이세요.',
    quiz: { q: '산책 중 줄을 세게 당기며 앞으로 달립니다.', a: ['줄이 느슨해질 때까지 제자리에서 멈춘다', '같이 빨리 걸어 준다', '줄을 짧게 당겨 통제한다'], ok: 0,
      why: '당기면 멈춤이 가장 일관된 학습입니다. 당김=정지, 느슨함=진행.' }
  },
  '사회화·인사': {
    emoji: '🤝', goal: '사람·소리·환경에 과하게 놀라지 않기',
    steps: ['조용한 공간에서 시작 — 새 소리(문·청소기)를 아주 작게 들려준다', '소리와 간식을 페어링, 반응이 없으면 조금씩 키운다', '낯선 사람은 눈을 피하고 옆으로 접근, 간식을 바닥에 던져 준다', '성공하면 1~2분 쉬고 끝낸다 — 몰아서 하지 않는다'],
    tip: '새 환경을 살짝 경계하지만 간식을 먹는 장면이 좋은 증거입니다',
    watch: '움찔·몸 낮춤·짖음이 나오면 거리와 소리를 절반으로.',
    quiz: { q: '낯선 사람이 다가오자 몸을 낮추고 짖습니다.', a: ['거리를 넓히고 간식을 바닥에 던져 준다', '안아서 달랜다', '인사를 마저 시킨다'], ok: 0,
      why: '거리 확보가 먼저입니다. 간식을 바닥에 던지면 시선이 내려가 진정됩니다.' }
  },
  '앉아/기다려': {
    emoji: '🖐️', goal: '한 번의 신호로 앉고 5초 기다리기',
    steps: ['간식을 코끝에 대고 위로 올려 엉덩이가 내려가면 즉시 칭찬', '손바닥 신호를 붙이고 간격을 1초 → 3초 → 5초로 늘린다', '한 발 물러나 같은 신호, 성공하면 시야에서 살짝 벗어난다', '놀이 중간에도 한 번씩 — 앉아 · 기다려 · 풀려'],
    tip: '기다려 유지 3초와 풀려 신호에 달려오는 장면',
    watch: '3초를 못 버티면 1초로 되돌리세요. 실패가 반복되면 학습이 흐려집니다.',
    quiz: { q: '기다려 5초 중 3초에 일어납니다.', a: ['4초 성공으로 기준을 낮춰 다시 성공시킨다', '다시 처음부터 5초를 요구한다', '일어나도 그냥 넘어간다'], ok: 0,
      why: '성공률 80%를 유지하며 시간을 늘리는 것이 핵심입니다.' }
  },
  '매너/짖음 완화': {
    emoji: '🤫', goal: '자극에 짖지 않고 다른 행동으로 돌리기',
    steps: ['짖음이 시작되기 전 거리에서 간식 찾기(노즈터치)를 시킨다', '자극이 지나가는 동안 눈 마주치기에 간식 — 조용함을 보상', '짖으면 무반응으로 시선을 거두고 3초 뒤 다시 시도', '성공을 3번 채우면 그 자리를 떠나 쉬게 한다'],
    tip: '자극이 지나가도 사람에게 시선을 두는 5초가 핵심 장면',
    watch: '몸이 굳고 시선이 고정되면 이미 한계 근처입니다. 더 멀리 이동하세요.',
    quiz: { q: '복도 소리에 짖기 시작했습니다.', a: ['말없이 자리에서 멀어져 진정시킨 뒤 다시 연습', '크게 안돼! 라고 제지한다', '간식을 줘서 달랜다'], ok: 0,
      why: '짖는 순간의 간식은 짖음을 보상합니다. 거리 조절이 먼저입니다.' }
  },
  '노즈워크': {
    emoji: '👃', goal: '냄새 찾기로 두뇌 에너지 풀기',
    steps: ['간식 3개를 발밑에 흩뿌려 찾게 한다(코 사용 확인)', '여러 개를 상자·수건에 숨겨 난이도를 올린다', '찾으면 칭찬만, 도와주지 않는다 — 스스로 성공하게', '마지막은 쉬운 한 개로 끝내 성공감을 남긴다'],
    tip: '코를 땅에 대고 집중하는 모습, 찾은 순간의 표정',
    watch: '포기하고 쳐다보면 난이도를 한 단계 낮춰 성공시켜 주세요.',
    quiz: { q: '수건에 숨긴 간식을 못 찾고 사람을 봅니다.', a: ['조금 보이게 다시 숨겨 성공 경험을 준다', '대신 꺼내 준다', '더 어렵게 숨긴다'], ok: 0,
      why: '스스로 찾은 경험이 노즈워크의 핵심입니다. 난이도를 낮춰 성공을 만드세요.' }
  },
  '집중력·기다려': {
    emoji: '🎯', goal: '산만한 환경에서도 5초 집중 유지',
    steps: ['조용한 방에서 이름 부르기 → 눈 마주치면 간식', '간식을 손에 쥐고 기다려 — 3초 뒤 손을 열어 준다', '옆에서 소리·장난감 자극을 주고도 시선 유지에 보상', '마지막엔 놀이로 마무리 — 집중 후 보상이 놀이라는 걸 알려 준다'],
    tip: '간식을 손에 쥐고도 아이가 손이 아니라 눈을 보는 3초',
    watch: '자극에 계속 반응하면 환경을 단순하게(방 하나, 장난감 치우기) 먼저.',
    quiz: { q: '간식을 쥔 손만 계속 봅니다.', a: ['간식을 손등에 숨기고 눈을 볼 때만 손을 연다', '바로 간식을 준다', '소리를 크게 낸다'], ok: 0,
      why: '손을 여는 것이 보상이 되면 눈 마주치기가 학습됩니다.' }
  },
  '놀이·터그': {
    emoji: '🪢', goal: '놀이 규칙(시작·중단) 지키기',
    steps: ['터그를 살짝 흔들어 흥미를 확인하고 시작 신호를 정한다', '30초 놀고 풀려 — 손을 멈추고 간식으로 교환', '교환이 되면 다시 시작 — 물고 버티기 대신 내려놓기 학습', '마지막은 조용한 놀이(노즈워크)로 진정시킨다'],
    tip: '놀이 중 환한 표정과 풀려에 물건을 내려놓는 장면',
    watch: '이빨이 살짝 스치면 바로 중단 — 흥분이 과하면 쉬는 시간을 먼저.',
    quiz: { q: '풀려 신호에도 터그를 놓지 않습니다.', a: ['다른 간식을 코앞에 제시해 교환하고 칭찬', '힘으로 빼앗는다', '그냥 놓아둔다'], ok: 0,
      why: '교환 학습이 우선입니다. 빼앗으면 물고 버티는 습관이 강해집니다.' }
  }
};

function v170GuideOf(item) {
  if (!item) return null;
  if (V170_TRAIN_GUIDE[item]) return V170_TRAIN_GUIDE[item];
  var keys = Object.keys(V170_TRAIN_GUIDE);
  for (var i = 0; i < keys.length; i++) {
    if (item.indexOf(keys[i]) >= 0 || keys[i].indexOf(item) >= 0) return V170_TRAIN_GUIDE[keys[i]];
  }
  return null;
}

/** 시뮬레이션 학습 카드 — 접었다 펴고, 단계를 눌러 체크하며 익힌다. */
function v170GuideHtml(items, key) {
  var list = [], seen = {};
  (items || []).forEach(function (x) {
    var g = v170GuideOf(x);
    if (!g || seen[x]) return;
    seen[x] = 1;
    list.push({ name: x, g: g });
  });
  if (!list.length) return '';
  var h = '<div class="v170-guide" data-guide="' + esc(key || 'g') + '">' +
    '<details><summary>🎓 오늘 훈련 시뮬레이션 <span class="muted small">' + esc(list.map(function (x) { return x.name; }).join(' · ')) + '</span></summary>';
  list.forEach(function (x, gi) {
    var g = x.g;
    h += '<div class="v170-g-card" data-gi="' + gi + '">' +
      '<div class="v170-g-h">' + g.emoji + ' <b>' + esc(x.name) + '</b><span class="muted small">' + esc(g.goal) + '</span></div>' +
      '<div class="v170-g-steps">' + g.steps.map(function (s, si) {
        return '<button type="button" class="v170-g-step" data-gs="' + gi + '|' + si + '"><i>' + (si + 1) + '</i>' + esc(s) + '</button>';
      }).join('') + '</div>' +
      '<div class="v170-g-watch">⚠ ' + esc(g.watch) + '</div>' +
      '<div class="v170-g-tip">🎬 15초 촬영 팁 · ' + esc(g.tip) + '</div>' +
      '<div class="v170-g-quiz" data-gq="' + gi + '" data-gok="' + (gi % g.quiz.a.length) + '"><div class="v170-g-q">❓ ' + esc(g.quiz.q) + '</div>' +
      g.quiz.a.map(function (a, ai) { return ai; }).sort(function (a, b) {
        return ((a + gi) % g.quiz.a.length) - ((b + gi) % g.quiz.a.length);
      }).map(function (ai) {
        return '<button type="button" class="v170-g-a" data-ga="' + gi + '|' + ai + '">' + esc(g.quiz.a[ai]) + '</button>';
      }).join('') + '<div class="v170-g-why" hidden>💡 ' + esc(g.quiz.why) + '</div></div></div>';
  });
  h += '</details></div>';
  return h;
}

function v170GuideBind(root) {
  if (!root) return;
  var guide = root.getAttribute && root.getAttribute('data-guide') ? root : $('[data-guide]', root);
  if (!guide) return;
  $$('[data-gs]', guide).forEach(function (b) {
    b.onclick = function () { b.classList.toggle('on'); };
  });
  $$('[data-ga]', guide).forEach(function (b) {
    b.onclick = function () {
      var p = b.getAttribute('data-ga').split('|'), gi = +p[0], ai = +p[1];
      var card = $('[data-gi="' + gi + '"]', guide);
      if (!card) return;
      var q = $('[data-gq]', card);
      var okIdx = q ? Number(q.getAttribute('data-gok')) : 0;
      $$('[data-ga]', card).forEach(function (x) { x.classList.remove('on', 'bad'); });
      var right = ai === okIdx;
      b.classList.add(right ? 'on' : 'bad');
      var why = $('.v170-g-why', card);
      if (why) { why.hidden = false; why.classList.toggle('bad', !right); }
    };
  });
}

/* ============================================================================
 * v1.7.0 — 직군·역할별 첫 화면 (크루 / 팀장 / 수의테크니션)
 *  · 로그인 직후 기본 진입: 경영지원 #/exec · 메디컬 #/medical-home · 팀장 #/lead · 크루 #/home
 *  · 오늘 근무표 임무 → 자동 섹터 내비게이터(최상단)
 * ========================================================================== */

function v170Role(u) {
  u = u || state.user || {};
  if (u.canExec) return 'exec';
  var sig = [u.파트, u.팀, u.직위, u.역할, u.호칭].join('|');
  if (/메디컬|수의/.test(sig)) return 'medical';
  if (u.canLead) return 'lead';
  return 'crew';
}
function v170RoleLabel(k) {
  return ({ exec: '경영지원', medical: '메디컬', lead: '팀장', crew: '크루' })[k] || '크루';
}
function v170HomeHash(u) {
  var k = v170Role(u);
  return k === 'exec' ? '#/exec' : k === 'medical' ? '#/medical-home' : k === 'lead' ? '#/lead' : '#/home';
}

/** 오늘 내 근무표 역할 — staff_id 로 찾는다(이름 중복 방지). */
function v170MyChalk(board) {
  var me = state.user || {}, out = [];
  var roles = (board && board.칠판 && board.칠판.roles) || [];
  roles.forEach(function (r) {
    (r.items || []).forEach(function (i) {
      if (i.staff_id && i.staff_id === me.staff_id) out.push({ 역할: r.역할, 구분: i.구분 || '' });
    });
  });
  return out;
}

var V170_ROLE_NAV = {
  '오픈': { icon: '🌅', label: '오픈 체크리스트', href: '#/report-form/close', tone: 'primary' },
  '오픈픽업': { icon: '🚐', label: '등원운행 · 현장 운행', href: '#/pickdrop/driver', tone: 'primary' },
  '전체근무': { icon: '◧', label: '전체근무 · 오후합류', href: '#/board', tone: '' },
  '마감': { icon: '🌙', label: '마감 체크리스트', href: '#/report-form/close', tone: 'primary' },
  '마감픽업': { icon: '🚐', label: '하원운행 · 현장 운행', href: '#/pickdrop/driver', tone: 'primary' },
  '병원': { icon: '🏥', label: '병원 · 메디컬 인수인계', href: '#/medical-home', tone: 'primary' }
};

/** 자동 섹터 내비게이터 — 당일 근무표 임무 + 촬영·내 업무. */
function v170NavHtml(board) {
  var roles = v170MyChalk(board);
  var h = '<div class="v170-nav card">' +
    '<div class="v170-nav-h"><span class="v170-nav-k">오늘 내 임무</span>' +
    (roles.length ? roles.map(function (r) {
      return '<span class="v170-badge">' + esc((V170_ROLE_NAV[r.역할] || {}).icon || '•') + ' ' + esc(chalkName(r.역할)) +
        (r.구분 ? ' <i>' + esc(r.구분) + '</i>' : '') + '</span>';
    }).join('') : '<span class="v170-badge none">오늘 근무표 임무 없음</span>') +
    '<span class="spacer"></span><a class="muted small" href="#/board">근무표 전체</a></div>' +
    '<div class="v170-nav-b">';
  var seen = {};
  roles.forEach(function (r) {
    var m = V170_ROLE_NAV[r.역할];
    if (!m || seen[r.역할]) return;
    seen[r.역할] = 1;
    h += '<a class="btn sm ' + m.tone + ' v170-nav-btn" href="' + m.href + '">' + m.icon + ' ' + esc(m.label) + '</a>';
  });
  h += '<a class="btn sm v170-nav-btn" href="#/capture">📹 인앱 촬영</a>' +
    '<a class="btn sm v170-nav-btn" href="#/me">✅ 내 업무</a>' +
    '<a class="btn sm v170-nav-btn" href="#/media/board">▤ 영상피드</a>';
  h += '</div></div>';
  return h;
}

/* ---------------- 일반 크루 홈 ---------------- */

function viewHome() {
  var u = state.user || {};
  var v = $('#view');
  v.innerHTML = pageHead('오늘의 홈', (u.호칭 || u.이름 || '') + ' · ' + dateKo(state.date) + ' · 내 하루를 한 화면에',
    dateNav('hmDate', state.date) +
    '<button class="btn sm v1719-ebtn" id="hmEdit" data-hl-edit="home">⚙️ 홈 편집</button>') +
    v1719Body('home');          /* v1.7.19 — 내가 켜고 끈 블록만, 내가 정한 순서로 */
  bindDateNav('hmDate', viewHome);
  v1719Mount('home');
  dutyPaint('#hmDuty');
  v170LoadHome();
}

function v170LoadHome() {
  var day = state.date;
  swr('board', { date: day }, function (d) {
    if (!d) return;
    V170_BOARD = d;
    var nb = $('#hmNav'); if (nb) nb.innerHTML = v170NavHtml(d);
    v170HomeBrief(d);
    v170HomeMine(d);
    v170HomeAll(d);
    v170HomeNoti();
  });
  swr('admit', { date: day }, function (d) {
    if (!d) return;
    V170_ADMIT = d;
    v170HomeDogs();
    v170HomeNoti();
  });
  swr('dogs', { q: '' }, function (d) {
    if (!d) return;
    V170_DOGS = {};
    (d.dogs || []).forEach(function (x) { V170_DOGS[x.dog_id] = x; });
    v170HomeNoti();
  });
  v170Handover(day, function () { if (V170_BOARD) v170HomeBrief(V170_BOARD); v170HomeNoti(); v170HomeDogs(); });
}
var V170_BOARD = null, V170_ADMIT = null, V170_DOGS = null;

function v170HomeBrief(d) {
  var box = $('#hmBrief');
  if (!box) return;
  var br = d.briefing || {}, a = br.auto || {}, b = br.briefing || null;
  var done = !!br.완료;
  var chips = [];
  if (a.등원) {
    chips.push('<span class="chip">등원 ' + (a.등원.입실 + a.등원.예정) + ' · 유치원 ' + a.등원.유치원 + ' / 호텔 ' + a.등원.호텔 + '</span>');
    if (a.등원.예정) chips.push('<span class="chip warn">미입실 ' + a.등원.예정 + '</span>');
  }
  (a.투약 || []).forEach(function (m) { chips.push('<span class="chip bad">💊 ' + esc(m.이름) + ' ' + esc(m.시간 || '') + '</span>'); });
  if (a.휴무 && a.휴무.length) chips.push('<span class="chip">휴무 ' + a.휴무.length + '</span>');
  if (a.미배정 && a.미배정.length) chips.push('<span class="chip warn">미배정 ' + a.미배정.length + '</span>');
  var mine = v170MyChalk(d);
  var h = '<div class="card v170-brief" style="border-color:' + (done ? '#BFE3C8' : '#F3D9A4') + '">' +
    '<div class="card-t"><span class="dot" style="background:' + (done ? '#2E7D32' : '#B26A00') + '"></span>일일업무계획' +
    '<span class="chip ' + (done ? 'ok' : 'warn') + '" style="margin-left:auto">' +
    (done ? '확정 · ' + esc(tsLabel(b && b.완료시각)) : '미확정 — 근무 시작 전 확정하세요') + '</span></div>' +
    (mine.length ? '<div class="v170-myr">내 임무 ' + mine.map(function (r) {
      return '<span class="chip mini pink">' + esc(chalkName(r.역할)) + '</span>';
    }).join('') + '</div>' : '') +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + chips.join('') + '</div>' +
    '<div class="v170-brief-body">' + (b && b.본문 ? esc(b.본문) : '<b style="color:#C80808">일일업무계획 미확정 — 근무 시작 전 반드시 확정하세요.</b><br><span class="muted">확정 전에는 내 시간표·담당 아이부터 확인하세요.</span>') + '</div>';
  var tr = v170TrainOf(V170_HANDOVER[state.date] || {});
  var trItems = v170TrainNames(tr.plan, tr.theme);
  try {
    var mineDogs = v170MyDogs();
    mineDogs.forEach(function (dd) {
      v170TrainFor(tr.plan, dd.dog_id, dd.이름).forEach(function (x) { if (trItems.indexOf(x) < 0) trItems.push(x); });
    });
  } catch (e) { }
  var tline = (tr.plan || tr.theme) ? v170TrainBriefLine({ plan: tr.plan || { theme: tr.theme ? tr.theme.theme : '', items: [], perDog: {} }, theme: tr.theme, dogs: v170TodayDogs(V170_ADMIT, d) }) : '';
  if (tline) h += '<div class="v170-brief-train">' + esc(tline).replace(/\n/g, '<br>') + '</div>';
  h += v170GuideHtml(trItems, 'crew');
  h += '</div>';
  box.innerHTML = h;
  v170GuideBind($('#hmBrief'));
}

function v170MyDogs() {
  var me = state.user || {};
  var dogs = v170TodayDogs(V170_ADMIT, V170_BOARD);
  return dogs.filter(function (d) { return d.담당staff_id && d.담당staff_id === me.staff_id; });
}

function v170HomeDogs() {
  var box = $('#hmDogs');
  if (!box) return;
  var all = v170TodayDogs(V170_ADMIT, V170_BOARD);
  var mine = v170MyDogs();
  var team = (state.user && state.user.팀) ? all.filter(function (d) { return d.담당팀 && d.담당팀 === state.user.팀; }) : [];
  var tr = v170TrainOf(V170_HANDOVER[state.date] || {});
  var hs = V170_HANDOVER[state.date] || {};
  function card(d, owner) {
    var info = (V170_DOGS && V170_DOGS[d.dog_id]) || {};
    var bl = v170BelongOf(hs, d.dog_id, d.이름);
    var tn = v170TrainFor(tr.plan, d.dog_id, d.이름);
    if (!tn.length && tr.theme) tn = [tr.theme.theme];
    var med = d.투약 || info.투약여부 === '있음';
    return '<a class="v170-dog" href="#/dogs/' + esc(d.dog_id) + '">' +
      dogAva({ 사진URL: d.사진URL, 이름: d.이름 }) +
      '<div class="v170-dog-b"><b>' + esc(d.이름) + '</b>' +
      '<span class="muted small">' + esc(d.견종 || info.견종 || '') + ' · ' + esc(d.사업부 || info.사업부 || '') + '</span>' +
      '<div class="v170-chips sm">' +
      (d.예정등원 ? '<span class="chip mini">🕒 ' + esc(d.예정등원) + '</span>' : '') +
      (d.등하원방법 ? '<span class="chip mini">' + esc(d.등하원방법) + '</span>' : '') +
      (med ? '<span class="chip bad mini">💊 ' + esc(info.약물명 || '투약') + '</span>' : '') +
      (info.이슈 ? '<span class="chip warn mini">⚠ 이슈 ' + info.이슈 + '</span>' : '') +
      (tn.length ? '<span class="chip pink mini" data-guide-jump="1">🎯 ' + esc(tn.join('·')) + '</span>' : '') +
      v170BelongChips(bl.픽업, 'ok') + v170BelongChips(bl.드랍, '') +
      '</div></div></a>';
  }
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>나한테 할당된 아이들' +
    '<span class="chip ' + (mine.length ? 'ok' : '') + '" style="margin-left:auto">' + mine.length + '마리</span></div>';
  if (!all.length) {
    h += '<div class="empty">오늘 등원 예정 아이가 아직 없습니다. <a href="#/admit">등원견 배치</a>에서 확인하세요.</div>';
  } else if (!mine.length) {
    h += '<div class="empty">오늘 내 담당으로 지정된 아이가 없습니다. <a href="#/admit">등원견 배치</a>에서 담당을 확인하세요.' +
      (team.length ? '<div class="v170-muted-line">' + esc(state.user.팀) + ' 아이 ' + team.length + '마리</div>' : '') + '</div>';
    h += team.length ? '<div class="v170-dogs">' + team.map(function (d) { return card(d); }).join('') + '</div>' : '';
  } else {
    h += '<div class="v170-dogs">' + mine.map(function (d) { return card(d); }).join('') + '</div>';
    if (team.length > mine.length) {
      var rest = team.filter(function (d) { return mine.indexOf(d) < 0; });
      h += '<details style="margin-top:8px"><summary class="muted small">' + esc(state.user.팀) + ' 다른 아이 ' + rest.length + '마리</summary>' +
        '<div class="v170-dogs" style="margin-top:8px">' + rest.map(function (d) { return card(d); }).join('') + '</div></details>';
    }
  }
  h += '</div>';
  box.innerHTML = h;
  $$('[data-guide-jump]', box).forEach(function (el) {
    el.onclick = function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      location.hash = '#/training/guide';
    };
  });
}

/** 내 업무 타임테이블 — 내가 담당인 시간 블록만. */
function v170HomeMine(d) {
  var box = $('#hmMine');
  if (!box) return;
  var me = state.user || {};
  var blocks = (d.blocks || []).filter(function (b) { return b.staff_id && b.staff_id === me.staff_id; })
    .sort(function (a, b) { return v170Num(String(a.start || '').replace(':', '')) - v170Num(String(b.start || '').replace(':', '')); });
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>내 업무 타임테이블' +
    '<span class="chip" style="margin-left:auto">' + blocks.length + '블록</span></div>';
  if (!blocks.length) {
    h += '<div class="empty">오늘 내게 배정된 시간 블록이 없습니다.<br><span class="muted">담당 아이가 정해지면 훈련·케어 블록이 여기 모입니다.</span></div>';
  } else {
    h += '<div class="v170-tt">' + blocks.map(function (b) {
      return '<div class="v170-tt-row mine"><span class="v170-tt-t">' + esc(b.start || '') + '<i>' + esc(b.end || '') + '</i></span>' +
        '<span class="v170-tt-d">' + esc(b.dog || b.유형 || '') + '</span>' +
        '<span class="chip mini">' + esc(b.유형 || '') + '</span>' +
        '<span class="chip mini ' + (b.상태 === '미배정' ? 'warn' : '') + '">' + esc(b.상태 || '') + '</span></div>';
    }).join('') + '</div>';
  }
  h += '</div>';
  box.innerHTML = h;
}

/** 전체 타임테이블 — 오늘 현장 흐름 전체(내 것 강조). */
function v170HomeAll(d) {
  var box = $('#hmAll');
  if (!box) return;
  var me = state.user || {};
  var blocks = (d.blocks || []).slice().sort(function (a, b) { return (v170Num(String(a.start).replace(':', '')) - v170Num(String(b.start).replace(':', ''))); });
  var staff = {};
  (d.staff || []).forEach(function (s) { staff[s.staff_id] = s; });
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>전체 타임테이블' +
    '<span class="chip" style="margin-left:auto">' + blocks.length + '블록 · ' + ((d.summary || {}).등원예정 || 0) + '마리</span></div>';
  if (!blocks.length) {
    h += '<div class="empty">오늘 시간 블록이 아직 없습니다. <a href="#/training-plan">훈련·휴게 배정</a>에서 만들 수 있습니다.</div>';
  } else {
    h += '<div class="v170-tt">' + blocks.slice(0, 200).map(function (b) {
      var mine = b.staff_id && b.staff_id === me.staff_id;
      var st = staff[b.staff_id];
      return '<div class="v170-tt-row' + (mine ? ' mine' : '') + '">' +
        '<span class="v170-tt-t">' + esc(b.start || '') + '<i>' + esc(b.end || '') + '</i></span>' +
        '<span class="v170-tt-d">' + esc(b.dog || b.유형 || '') + '</span>' +
        '<span class="v170-tt-s">' + esc(st ? (st.이름 || st.호칭) : (b.staff_id ? b.staff_id : '미배정')) + '</span>' +
        '<span class="chip mini">' + esc(b.유형 || '') + '</span></div>';
    }).join('') + '</div>';
  }
  h += '</div>';
  box.innerHTML = h;
}

/** 특이사항 노티 — 투약·이슈·소지품·알러지(담당견 상세). */
function v170HomeNoti() {
  var box = $('#hmNoti');
  if (!box) return;
  var d = V170_BOARD || {};
  var hs = V170_HANDOVER[state.date] || {};
  var dogs = v170TodayDogs(V170_ADMIT, d);
  var mine = v170MyDogs();
  var myIds = {};
  mine.forEach(function (x) { myIds[x.dog_id] = 1; });
  var info = V170_DOGS || {};
  var alerts = [], seen = {};
  function push(dogId, name, tone, label, sub) {
    var k = dogId + '|' + label;
    if (seen[k]) return;
    seen[k] = 1;
    alerts.push({ dog_id: dogId, name: name, tone: tone, label: label, sub: sub || '', mine: !!myIds[dogId] });
  }
  (d.투약 || []).forEach(function (m) {
    push(m.dog_id, m.이름, 'bad', '💊 ' + (m.약물명 || '투약') + (m.투약시간 ? ' ' + m.투약시간 : ''),
      (m.투약방법 || '') + (m.투약주의 ? ' · ' + m.투약주의 : ''));
  });
  dogs.forEach(function (x) {
    var i = info[x.dog_id];
    if (i && i.이슈) push(x.dog_id, x.이름, 'warn', '⚠ 이슈 ' + i.이슈, i.이슈최근 || '');
    var bl = v170BelongOf(hs, x.dog_id, x.이름);
    if (bl.픽업 && (bl.픽업.items || []).length) push(x.dog_id, x.이름, 'info', '🎒 지참 ' + bl.픽업.items.join('·'), bl.픽업.memo || '');
    if (bl.픽업 && bl.픽업.memo) push(x.dog_id, x.이름, 'info', '🎒 ' + bl.픽업.memo, '');
  });
  /* 알러지·질병은 담당견만 상세 조회(최대 6마리, 순차). */
  var want = mine.filter(function (x) { return !V170_DOGDETAIL[x.dog_id]; }).slice(0, 6);
  if (want.length) {
    var i = 0;
    (function next() {
      if (i >= want.length) return;
      var w = want[i++];
      api('dog', { id: w.dog_id }).then(function (r) {
        if (r && r.dog) {
          V170_DOGDETAIL[w.dog_id] = r.dog;
          if (r.dog.알러지) push(w.dog_id, w.이름, 'bad', '🚫 알러지 ' + r.dog.알러지, r.dog.주요질병 || '');
          else if (r.dog.주요질병) push(w.dog_id, w.이름, 'warn', '🏥 ' + r.dog.주요질병, '');
          if (r.dog.급수주의) push(w.dog_id, w.이름, 'warn', '💧 ' + r.dog.급수주의, '');
          if (r.dog.금기음식) push(w.dog_id, w.이름, 'warn', '🍖 금기 ' + r.dog.금기음식, '');
          v170HomeNoti();
        }
      }).catch(function () { }).then(function () { setTimeout(next, 120); });
    })();
  }
  var myAlerts = alerts.filter(function (a) { return a.mine; });
  var otherAlerts = alerts.filter(function (a) { return !a.mine; });
  var h = '<div class="card v170-noti"><div class="card-t"><span class="dot" style="background:#C80808"></span>특이사항 노티' +
    '<span class="chip ' + (myAlerts.length ? 'bad' : 'ok') + '" style="margin-left:auto">내 담당 ' + myAlerts.length + '건</span></div>';
  function list(arr) {
    return arr.map(function (a) {
      return '<a class="v170-noti-row ' + a.tone + '" href="#/dogs/' + esc(a.dog_id) + '">' +
        '<b>' + esc(a.name) + '</b><span>' + esc(a.label) + '</span>' +
        (a.sub ? '<i>' + esc(a.sub) + '</i>' : '') + '</a>';
    }).join('');
  }
  if (!alerts.length) h += '<div class="muted small">투약·이슈·지참 소지품 특이사항 없음 — 오늘 처리할 노티는 없습니다.</div>';
  else {
    if (myAlerts.length) h += '<div class="v170-noti-g">내 담당</div>' + list(myAlerts);
    if (otherAlerts.length) h += '<div class="v170-noti-g">오늘 전체</div>' + list(otherAlerts.slice(0, 24));
  }
  h += '</div>';
  box.innerHTML = h;
}
var V170_DOGDETAIL = {};

/* ---------------- 일일업무계획 모달 · 리포트 · 촬영 화면 연결 ---------------- */

/** 일일업무계획 모달 안의 '오늘의 훈련 지정' */
function v170BriefTrainBind() {
  var box = document.querySelector('#brTrain');
  if (!box) return;
  var st = v170TrainState(state.date);
  var finish = function () {
    st.dogs = v170TodayDogs(V170_ADMIT, V170_BOARD || window._board);
    box.innerHTML = v170TrainCardHtml(st, { key: 'brief' }) +
      v170GuideHtml((st.plan.items || []).concat(st.plan.theme ? [st.plan.theme] : []), 'brief');
    v170TrainBind(box, st, finish);
    v170GuideBind(box);
  };
  if (st.plan && st.plan.items) { finish(); return; }
  v170TrainLoad(state.date).then(function () {
    if (!(st.plan.items || []).length && st.theme && st.theme.theme) {
      st.plan.items = [st.theme.theme];
      st.plan.theme = st.theme.theme;
    }
    finish();
  });
}

/** 보호자 리포트 초안에 "오늘의 훈련" 카드 + 본문 삽입 */
function v170ReportTrain(r) {
  var ph = document.querySelector('#view .page-h');
  if (!ph || !r) return;
  v170Handover(state.date).then(function (d) {
    var tr = v170TrainOf(d);
    var tn = v170TrainFor(tr.plan, r.dog_id, r.dog);
    if (!tn.length && tr.theme) tn = [tr.theme.theme];
    if (!tn.length) return;
    var trainer = tr.plan && tr.plan.trainer ? tr.plan.trainer : '';
    var html = '<div class="card v170-brief-train" style="margin-bottom:12px">🎯 오늘의 훈련 · <b>' + esc(tn.join(' · ')) + '</b>' +
      (trainer ? ' <span class="muted small">담당 ' + esc(trainer) + '</span>' : '') +
      '<div class="row" style="margin-top:6px;gap:6px">' +
      '<button class="btn sm" id="rpTrainAdd">본문에 추가</button>' +
      '<a class="btn sm ghost" href="#/training/guide">가이드 보기</a></div></div>';
    ph.insertAdjacentHTML('afterend', html);
    var b = document.querySelector('#rpTrainAdd');
    if (b) b.onclick = function () {
      var ta = document.querySelector('#rpBody');
      if (!ta) return;
      var line = '오늘의 훈련: ' + tn.join(', ') + (trainer ? ' (' + trainer + ')' : '');
      if (ta.value.indexOf('오늘의 훈련') < 0) ta.value = (ta.value ? ta.value.replace(/\s+$/, '') + '\n\n' : '') + line;
      toast('본문에 오늘의 훈련을 넣었습니다 · 저장을 눌러 주세요');
    };
  });
}

/** 인앱 촬영 화면의 오늘의 훈련 · 훈련 슬롯 가이드 */
function v170CapTrainBind() {
  var box = document.querySelector('#capTrainTip');
  if (!box) return;
  function paint() {
    var d = V170_HANDOVER[state.date] || {};
    var tr = v170TrainOf(d);
    var dogId = (typeof CAP !== 'undefined' && CAP.dog) || '';
    var dogName = '';
    try {
      var sel = document.querySelector('#capDog');
      if (sel && sel.selectedIndex >= 0) dogName = sel.options[sel.selectedIndex].text;
    } catch (e) { }
    var tn = v170TrainFor(tr.plan, dogId, dogName);
    if (!tn.length && tr.theme) tn = [tr.theme.theme];
    var slot = (typeof CAP !== 'undefined' && CAP.slot) || 'V1';
    var isTR = slot === 'TR';
    var g = tn.length ? v170GuideOf(tn[0]) : null;
    var html = '<div class="card v170-brief-train" style="margin-top:10px">' +
      (tn.length ? '🎯 오늘의 훈련 · <b>' + esc(tn.join(' · ')) + '</b>' + (tr.plan && tr.plan.trainer ? ' <span class="muted small">담당 ' + esc(tr.plan.trainer) + '</span>' : '')
                 : '🎯 오늘의 훈련이 아직 지정되지 않았습니다.') +
      (isTR && g ? '<div class="small" style="margin-top:4px">🎬 ' + esc(g.tip) + '</div>' : '') +
      (tn.length ? '<div class="row" style="margin-top:6px"><a class="btn sm ghost" href="#/training/guide">' + (isTR ? '훈련 가이드 · 시범 영상' : '가이드 보기') + '</a></div>' : '') +
      '</div>';
    if (box.getAttribute('data-sig') === html) return;
    box.setAttribute('data-sig', html);
    box.innerHTML = html;
  }
  v170Handover(state.date, paint);
  paint();
  try {
    $$('#capSlots [data-slot]').forEach(function (b) { b.addEventListener('click', function () { setTimeout(paint, 0); }); });
    var sel2 = document.querySelector('#capDog');
    if (sel2) sel2.addEventListener('change', function () { setTimeout(paint, 0); });
  } catch (e) { }
}

/* ---------------- 팀장 홈 ---------------- */

function viewLead() {
  var u = state.user || {};
  var v = $('#view');
  v.innerHTML = pageHead('팀장 홈', (u.호칭 || u.이름 || '') + ' · 미처리 업무부터 처리하세요 · ' + dateKo(state.date),
    dateNav('ldDate', state.date) +
    '<button class="btn sm v1719-ebtn" id="ldEdit" data-hl-edit="lead">⚙️ 홈 편집</button>' +
    '<a class="btn sm" href="#/board">타임라인 보드</a>') +
    v1719Body('lead');          /* v1.7.19 — 내가 켜고 끈 블록만, 내가 정한 순서로 */
  bindDateNav('ldDate', viewLead);
  v1719Mount('lead');
  v170LoadLead();
}

function v170LoadLead() {
  var day = state.date;
  swr('board', { date: day }, function (d) {
    if (!d) return;
    V170_BOARD = d;
    var nb = $('#ldNav'); if (nb) nb.innerHTML = v170NavHtml(d);
    v170LeadQueue();
    var bb = $('#ldBrief');
    if (bb) { bb.innerHTML = briefCardHtml(d); bindBrief(d); }
    v170LeadTeam(d);
    var cb = $('#ldChalk');
    if (cb) { cb.innerHTML = chalkStripHtml(d); bindChalk(d); }
  });
  swr('admit', { date: day }, function (d) { if (d) { V170_ADMIT = d; v170LeadQueue(); v170TrainPanel(); } });
  swr('pickdrop_map', { date: day }, function (d) { if (d) { V170_PDSUM = d.stats || {}; v170LeadQueue(); } });
  swr('form_status', { date: day }, function (d) { if (d) { V170_FS = d; v170LeadQueue(); v170LeadReport(d); } });
  /* v1.7.5 — 마감 Checklist 진행률(2·4층 팀장 업무)을 일과 항목에 바로 보여 준다. */
  swr('close_checklist', { date: day }, function (d) { if (d) { V170_CLOSE = v170CloseStat(d); v170LeadQueue(); } });
  v170Handover(day, function () { v170TrainPanel(); });
  v170TrainPanel();
}
var V170_PDSUM = null, V170_FS = null, V170_CLOSE = null;   /* V170_CLOSE = 마감 Checklist 진행(층별) */

/* ---------------------------- 마감 Checklist 층별 담당 정본 (v1.7.5 · 2026-12-10 지시) ----------------------------
 * GF(1층)      = 염지원 팀장(S015)        → 로그인하면 일과에 1층 마감이 뜬다
 * 2층·4층       = 케어 팀장                 → 팀장 홈(#/lead) 일과
 * 3층          = 수의테크니션(메디컬)   → 메디컬 홈(#/medical-home) 일과
 * 6층          = 지은석 센터장               → 경영총괄 홈(#/exec) 큐
 * 5층은 마감 대상에서 제외(지시 #20866) — 서버가 내려도 화면에서는 감지고 집계에서 뺀다. */
var CLOSE_LEAD_FLOORS = ['2F', '4F'];      // 케어 팀장
var CLOSE_MED_FLOORS = ['3F'];             // 수의테크니션
var CLOSE_EXEC_FLOORS = ['6F'];            // 지은석 센터장
var CLOSE_GF_FLOORS = ['GF'];              // 염지원 팀장
var CLOSE_OFF_FLOORS = ['5F'];             // 제외
var CLOSE_FLOOR_ORDER = ['GF', '2F', '4F', '3F', '6F'];
var CHIEF_STAFF_ID = 'S015';               // 염지원 팀장 — 1층(GF)
var DIRECTOR_STAFF_ID = 'S001';            // 지은석 센터장 — 6층

function closeIsLeadFloor(f) { return CLOSE_LEAD_FLOORS.indexOf(String(f)) >= 0; }
function closeIsMedFloor(f) { return CLOSE_MED_FLOORS.indexOf(String(f)) >= 0; }
function closeIsExecFloor(f) { return CLOSE_EXEC_FLOORS.indexOf(String(f)) >= 0; }
function closeIsGfFloor(f) { return CLOSE_GF_FLOORS.indexOf(String(f)) >= 0; }
function closeIsOffFloor(f) { return CLOSE_OFF_FLOORS.indexOf(String(f)) >= 0; }
/** '2F' → '2층', 'GF' → '1층' */
function closeFloorName(f) {
  f = String(f || '');
  if (f === 'GF' || f === '1F') return '1층';
  if (f === 'B1') return '지하 1층';
  var m = f.match(/^(\d+)F$/i);
  return m ? m[1] + '층' : f;
}
/** 층별 담당자 라벨 — 체크리스트 카드·일과 배지에 쓴다. */
function closeOwner(f) {
  if (closeIsLeadFloor(f)) return '케어 팀장';
  if (closeIsMedFloor(f)) return '수의테크니션';
  if (closeIsExecFloor(f)) return '지은석 센터장';
  if (closeIsGfFloor(f)) return '염지원 팀장';
  return '책임근무자';
}
/** 마감 체크리스트 구역 4개(표시·강조 순서). */
function closeZones() {
  return [
    { key: 'gf', label: '1층 (GF)', floors: CLOSE_GF_FLOORS, owner: '염지원 팀장' },
    { key: 'lead', label: '2층 · 4층', floors: CLOSE_LEAD_FLOORS, owner: '케어 팀장' },
    { key: 'med', label: '3층', floors: CLOSE_MED_FLOORS, owner: '수의테크니션' },
    { key: 'exec', label: '6층', floors: CLOSE_EXEC_FLOORS, owner: '지은석 센터장' }
  ];
}
/** 로그인한 본인이 맡은 층 — 1층(염지원) · 6층(센터장) · 3층(수의) · 2·4층(케어 팀장) 순으로 판단. */
function closeMyFloors() {
  var u = state.user || {};
  var sid = String(u.staff_id || '');
  if (sid === CHIEF_STAFF_ID) return CLOSE_GF_FLOORS.slice();
  if (sid === DIRECTOR_STAFF_ID) return CLOSE_EXEC_FLOORS.slice();
  if (String(u.파트 || '') === '메디컬' || String(u.팀 || '') === '메디컬' ||
      String(u.역할 || '').indexOf('수의') >= 0) return CLOSE_MED_FLOORS.slice();
  if (u.canLead) return CLOSE_LEAD_FLOORS.slice();
  if (u.canExec) return CLOSE_EXEC_FLOORS.slice();      // 그 밖의 경영진은 6층 현황만 본다
  return [];
}
/** close_checklist 응답 → 층별·구역별 진행률(5층 제외). */
function v170CloseStat(d) {
  if (!d || !d.floors) return null;
  var saved = d.saved || {}, per = {}, all = { done: 0, total: 0 };
  d.floors.forEach(function (f) {
    if (closeIsOffFloor(f.floor)) return;                 // 5층은 마감 대상 아님
    var box = { done: 0, total: 0 };
    (f.items || []).forEach(function (it, i) {
      var on = !!saved[f.floor + '|' + i];
      box.total++; all.total++;
      if (on) { box.done++; all.done++; }
    });
    box.left = box.total - box.done;
    per[f.floor] = box;
  });
  all.left = all.total - all.done;
  return { date: d.date || '', per: per, all: all };
}
/** 층 목록 합계(여러 층 → 하나의 진행률). */
function closeZoneStat(stat, floors) {
  var out = { done: 0, total: 0, left: 0 };
  (floors || []).forEach(function (f) {
    var b = stat && stat.per && stat.per[f];
    if (!b) return;
    out.done += b.done; out.total += b.total;
  });
  out.left = out.total - out.done;
  return out;
}
/** 본인 담당 진행률 — 일과·큐 행에 N/M 표시. */
function v170CloseMine() {
  var fs = closeMyFloors();
  if (!fs.length || !V170_CLOSE) return null;
  var s = closeZoneStat(V170_CLOSE, fs);
  if (!s.total) return null;
  s.floors = fs;
  s.label = fs.map(closeFloorName).join('·');
  s.owner = closeOwner(fs[0]);
  return s;
}

function v170LeadQueue() {
  var box = $('#ldQueue');
  if (!box) return;
  var d = V170_BOARD || {}, sum = d.summary || {}, ch = d.칠판 || {};
  var c = (V170_ADMIT && V170_ADMIT.count) || {};
  var empty = chalkEmptyRoles(d);
  var unconfirmed = ch.확정 !== '확정';
  var fs = V170_FS ? v170FsCount(v170FsRows(V170_FS)) : null;
  var items = [
    { k: 'chalk', label: '① 근무표 역할 배정·확정', sub: (unconfirmed ? '미확정 — 근무 시작 전 확정하세요' : '확정') + (empty ? ' · 빈 역할 ' + empty + '개' : ''), n: empty + (unconfirmed ? 1 : 0), href: '#/board' },
    { k: 'admit', label: '② 등원견 정리 · 픽드랍 배차', sub: '등원 ' + (c.등원 || 0) + '마리 · 담당 미지정 ' + (c.미배정 || 0) + ' · 픽드랍 미배차 ' + ((V170_PDSUM && V170_PDSUM.미배정) || 0), n: (c.미배정 || 0) + ((V170_PDSUM && V170_PDSUM.미배정) || 0), href: '#/admit' },
    { k: 'train', label: '③ 오늘의 훈련 지정', sub: v170TrainState(state.date).plan && (v170TrainState(state.date).plan.items || []).length ? '지정 완료' : '아직 지정 전', n: (v170TrainState(state.date).plan && (v170TrainState(state.date).plan.items || []).length) ? 0 : 1, href: '#/lead' },
    { k: 'video', label: '④ 영상 승인 · 리포트 검수', sub: '영상 미승인 ' + (sum.승인대기 || 0) + ' · 보고 미제출 ' + (sum.보고미제출 || 0) + '/' + (sum.보고대상 || 0), n: (sum.승인대기 || 0) + (fs ? fs.미제출 + fs.반려 : 0), href: '#/media/review' },
    { k: 'body', label: '⑤ 멍바디 체크', sub: bodyToday(sum) ? ('미체크 ' + (sum.멍바디미체크 || 0) + '/' + (sum.멍바디대상 || 0)) : '매주 금요일 진행', n: bodyToday(sum) ? (sum.멍바디미체크 || 0) : 0, href: '#/bodycheck' },
    { k: 'slot', label: '⑥ 영상피드 촬영 누락', sub: '미촬영 ' + (sum.미촬영 || 0) + '칸', n: sum.미촬영 || 0, href: '#/media/board' }
  ];
  /* ⑦ 마감 Checklist — 본인 담당 층(케어 팀장 2·4층 / 염지원 팀장 1층)만 일과에 올린다(지시 #20811·#20822·#20853).
   *    마감 준비 시간대(17시 이후)에 남아 있을 때만 '오늘 안 끝낸 일'로 센다 — 아침부터 재촉하지 않는다. */
  var clm = v170CloseMine();
  if (clm) {
    var lateClose = nowHM() >= '17:00';
    items.push({
      k: 'close', label: '⑦ 마감 Checklist · ' + clm.label, prog: clm.done + '/' + clm.total,
      sub: clm.owner + ' 업무 · ' + (clm.left ? '남은 ' + clm.left + '개 · 서명 대기' : '체크 완료'),
      n: (lateClose && clm.left) ? clm.left : 0, tone: clm.left ? (lateClose ? 'bad' : '') : 'ok',
      hot: clm.left > 0, href: '#/report-form/close'
    });
  }
  var open = items.filter(function (x) { return x.n > 0; });
  var h = '<div class="card v170-queue' + (open.length ? ' alert' : '') + '">' +
    '<div class="card-t"><span class="dot" style="background:' + (open.length ? '#C80808' : '#0E7C66') + '"></span>오늘 안 끝낸 일' +
    '<span class="chip ' + (open.length ? 'bad' : 'ok') + '" style="margin-left:auto">' + (open.length ? open.length + '건 남음' : '모두 완료') + '</span></div>';
  h += items.map(function (x) {
    var chip = x.prog
      ? '<span class="chip ' + (x.tone || '') + '">' + esc(x.prog) + '</span>'
      : '<span class="chip ' + (x.n > 0 ? 'bad' : 'ok') + '">' + (x.n > 0 ? x.n + '건' : '완료') + '</span>';
    return '<a class="v170-q-row' + ((x.n > 0 || x.hot) ? ' on' : ' done') + '" href="' + x.href + '">' +
      '<span class="v170-q-l">' + esc(x.label) + '<i>' + esc(x.sub) + '</i></span>' + chip + '</a>';
  }).join('');
  h += '</div>';
  box.innerHTML = h;
}

function v170TrainPanel() {
  var box = $('#ldTrain');
  if (!box) return;
  v170TrainLoad(state.date).then(function (st) {
    st.dogs = v170TodayDogs(V170_ADMIT, V170_BOARD);
    if (!(st.plan.items || []).length && st.theme && st.theme.theme) {
      st.plan.items = [st.theme.theme];
      st.plan.theme = st.theme.theme;
    }
    box.innerHTML = v170TrainCardHtml(st, { key: 'lead' }) + v170GuideHtml((st.plan.items || []).concat(st.plan.theme ? [st.plan.theme] : []), 'lead');
    v170TrainBind(box, st);
    v170GuideBind(box);
    v170LeadQueue();
  });
}

function v170LeadTeam(d) {
  var box = $('#ldTeam');
  if (!box) return;
  var u = state.user || {};
  var team = u.팀 || '';
  var on = (d.staff || []).filter(function (s) { return !team || s.팀 === team || s.기본팀 === team; });
  var off = (d.offDuty || []).filter(function (s) { return !team || s.팀 === team || s.기본팀 === team; });
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>' + esc(team || '내 팀') + ' 오늘 근무' +
    '<span class="chip" style="margin-left:auto">출근 ' + on.length + ' · 휴무 ' + off.length + '</span></div>' +
    '<div class="v170-team">' + on.map(function (s) {
      var late = s.출근상태 === '지각' || (s.기준 && s.출근 && s.출근 > s.기준);
      return '<span class="chip ' + (s.출근 ? (late ? 'warn' : 'ok') : '') + '"><b>' + esc(s.이름 || s.호칭) + '</b>' +
        (s.호칭 ? ' <span class="muted" style="font-weight:400">' + esc(s.호칭) + '</span>' : '') +
        ' ' + esc(s.코드 || '') + ' ' + esc((s.시작 || '') + '~' + (s.종료 || '')) +
        (s.출근 ? ' · ' + esc(s.출근) : '') + '</span>';
    }).join('') + off.map(function (s) {
      return '<span class="chip mini"><b>' + esc(s.이름 || s.호칭) + '</b> ' + esc(s.코드 || '') + '</span>';
    }).join('') + '</div></div>';
  box.innerHTML = h;
}

function v170LeadReport(d) {
  var box = $('#ldReport');
  if (!box) return;
  var rows = v170FsRows(d);
  var c = v170FsCount(rows);
  var missing = rows.filter(function (r) { return r.상태 === '미제출' || r.상태 === '초안'; });
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>업무 보고서' +
    '<span class="chip ' + (c.미제출 ? 'warn' : 'ok') + '" style="margin-left:auto">제출 ' + c.제출 + '/' + rows.length + '</span></div>' +
    '<div class="muted small" style="margin-bottom:6px">미제출 ' + (c.미제출 || 0) + ' · 초안 ' + (c.초안 || 0) + ' · 반려 ' + (c.반려 || 0) + '</div>' +
    (missing.length ? '<div class="v170-team">' + missing.map(function (r) {
      return '<span class="chip warn">' + esc(r.이름) + ' ' + esc(r.파트 || '') + '</span>';
    }).join('') + '</div>' : '<div class="muted small">모두 제출했습니다.</div>') +
    '<div class="row" style="justify-content:flex-end;margin-top:8px">' +
    '<a class="btn sm" href="#/report-form">내 보고 작성</a>' +
    '<a class="btn sm primary" href="#/report-form/status">제출 현황 · 검토</a></div></div>';
  box.innerHTML = h;
}

/* ---------------- 수의 테크니션 홈 ---------------- */

function viewMedicalHome() {
  var u = state.user || {};
  var v = $('#view');
  v.innerHTML = pageHead('메디컬 홈', (u.호칭 || u.이름 || '') + ' · 일일업무계획 · 교대 인수인계 · ' + dateKo(state.date),
    dateNav('mdDate', state.date) +
    '<button class="btn sm v1719-ebtn" id="mdEdit" data-hl-edit="medical">⚙️ 홈 편집</button>' +
    '<a class="btn sm" href="#/handover">인수인계 전체</a>') +
    v1719Body('medical');       /* v1.7.19 — 내가 켜고 끈 블록만, 내가 정한 순서로 */
  bindDateNav('mdDate', viewMedicalHome);
  v1719Mount('medical');
  v170LoadMedical();
}

function v170LoadMedical() {
  var day = state.date;
  swr('board', { date: day }, function (d) {
    if (!d) return;
    V170_BOARD = d;
    var nb = $('#mdNav'); if (nb) nb.innerHTML = v170NavHtml(d);
    v170MedShift(d);
    v170MedBrief(d);
    v170MedMeds(d);
  });
  v170Handover(day, function (d) { v170MedHand(d); });
  /* v1.7.5 — 3층 마감 Checklist(수의테크니션 업무)를 메디컬 홈 일과에 바로 보여 준다. */
  swr('close_checklist', { date: day }, function (d) { if (d) { V170_CLOSE = v170CloseStat(d); v170MedClose(); } });
  swr('dogs', { q: '' }, function (d) {
    if (!d) return;
    V170_DOGS = {};
    (d.dogs || []).forEach(function (x) { V170_DOGS[x.dog_id] = x; });
  });
}

/* v1.7.5 — 3층 마감 Checklist (수의테크니션 업무, 지시 #20831·#20866). 17시 이후 미완료만 붉게 재촉한다. */
function v170MedClose() {
  var box = $('#mdClose');
  if (!box) return;
  var s = V170_CLOSE ? closeZoneStat(V170_CLOSE, CLOSE_MED_FLOORS) : null;
  if (!s || !s.total) { box.innerHTML = ''; return; }
  var late = nowHM() >= '17:00';
  var h = '<div class="card"><div class="card-t"><span class="dot" style="background:' + (late && s.left ? '#C80808' : '#0E7C66') + '"></span>' +
    '마감 Checklist · 3층 <span class="muted small">수의테크니션 업무</span>' +
    '<span class="chip ' + (s.left ? (late ? 'bad' : 'warn') : 'ok') + '" style="margin-left:auto">' + s.done + '/' + s.total + ' 체크</span></div>' +
    '<div class="muted small" style="margin-bottom:8px">' + (s.left ? '남은 ' + s.left + '개 — 메디컬 장비 전원·약품 냉장고 온도·진료실 정리' : '3층 마감 체크 완료') + '</div>' +
    '<a class="btn sm primary block" href="#/report-form/close">3층 마감 체크 · 서명하기</a></div>';
  box.innerHTML = h;
}

function v170MedShift(d) {
  var box = $('#mdShift');
  if (!box) return;
  var med = (d.staff || []).filter(function (s) { return s.파트 === '메디컬' || s.팀 === '메디컬'; });
  var off = (d.offDuty || []).filter(function (s) { return s.파트 === '메디컬' || s.팀 === '메디컬'; });
  var now = nowHM();
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>메디컬 근무 · 교대' +
    '<span class="chip" style="margin-left:auto">' + esc(now) + ' 기준</span></div>' +
    '<div class="v170-team">' + med.map(function (s) {
      var cur = s.시작 && s.종료 && now >= s.시작 && now <= s.종료;
      return '<span class="chip ' + (cur ? 'ok' : '') + '"><b>' + esc(s.이름 || s.호칭) + '</b>' +
        (s.호칭 ? ' <span class="muted" style="font-weight:400">' + esc(s.호칭) + '</span>' : '') +
        ' ' + esc(s.코드 || '') +
        ' ' + esc((s.시작 || '') + '~' + (s.종료 || '')) + (s.출근 ? ' · 출근 ' + esc(s.출근) : ' · 미출근') + '</span>';
    }).join('') + off.map(function (s) {
      return '<span class="chip mini"><b>' + esc(s.이름 || s.호칭) + '</b> ' + esc(s.코드 || '') + '</span>';
    }).join('') + '</div></div>';
  box.innerHTML = h;
}

function v170MedBrief(d) {
  var box = $('#mdBrief');
  if (!box) return;
  var br = d.briefing || {}, a = br.auto || {}, b = br.briefing || null;
  var sum = d.summary || {};
  var h = '<div class="card"><div class="card-t"><span class="dot"></span>일일업무계획 · 메디컬' +
    '<span class="chip ' + (br.완료 ? 'ok' : 'warn') + '" style="margin-left:auto">' + (br.완료 ? '확정' : '미확정 — 근무 시작 전 확정') + '</span></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
    '<span class="chip">등원 ' + ((a.등원 && (a.등원.입실 + a.등원.예정)) || 0) + '</span>' +
    '<span class="chip ' + (bodyToday(sum) && sum.멍바디미체크 ? 'warn' : 'ok') + '">' + esc(bodyChipText(sum)) + '</span>' +
    '<span class="chip ' + ((d.투약 || []).length ? 'bad' : 'ok') + '">투약 대상 ' + (d.투약 || []).length + '</span>' +
    (a.휴무 && a.휴무.length ? '<span class="chip">휴무 ' + a.휴무.length + '</span>' : '') + '</div>' +
    '<div class="v170-brief-body">' + (b && b.본문 ? esc(b.본문) : '<b style="color:#C80808">일일업무계획 미확정 — 근무 시작 전 반드시 확정하세요.</b><br><span class="muted">아래 투약·인수인계로 오늘 업무를 먼저 확인하세요.</span>') + '</div></div>';
  box.innerHTML = h;
}

function v170MedMeds(d) {
  var box = $('#mdMeds');
  if (!box) return;
  var meds = (d.투약 || []).slice().sort(function (a, b) { return String(a.투약시간 || '').localeCompare(String(b.투약시간 || '')); });
  var h = '<div class="card"><div class="card-t"><span class="dot" style="background:#C80808"></span>오늘 투약 · 관찰 대상' +
    '<span class="chip ' + (meds.length ? 'bad' : 'ok') + '" style="margin-left:auto">' + meds.length + '마리</span></div>';
  if (!meds.length) h += '<div class="empty">재원 중 투약 개체가 없습니다.</div>';
  else {
    h += '<div class="v170-meds">' + meds.map(function (m) {
      return '<a class="v170-med" href="#/dogs/' + esc(m.dog_id) + '">' + dogAva({ 사진URL: m.사진URL, 이름: m.이름 }) +
        '<div><b>' + esc(m.이름) + '</b> <span class="muted small">' + esc(m.사업부 || '') + '</span>' +
        '<div class="small">💊 ' + esc(m.약물명 || '약물') + (m.투약용량 ? ' ' + esc(m.투약용량) : '') +
        (m.투약시간 ? ' · ' + esc(m.투약시간) : '') + '</div>' +
        (m.투약주의 ? '<div class="small" style="color:#C80808">주의: ' + esc(m.투약주의) + '</div>' : '') + '</div></a>';
    }).join('') + '</div>';
  }
  h += '</div>';
  box.innerHTML = h;
}

function v170MedHand(d) {
  var box = $('#mdHand');
  if (!box) return;
  var tabs = (d && d.tabs) || {};
  var rows = (tabs['병원'] || []).concat(tabs['이월'] || []);
  var h = '<div class="card v170-hand"><div class="card-t"><span class="dot" style="background:#2B4C7E"></span>수의 테크니션 인수인계서' +
    '<span class="chip" style="margin-left:auto">' + rows.length + '건 · ' + dateKo(state.date) + '</span></div>';
  if (!rows.length) h += '<div class="empty">오늘 작성된 인수인계가 없습니다. 교대 전 아래에서 남겨 주세요.</div>';
  else h += rows.map(function (r) {
    return '<div class="v170-hand-row"><span class="chip mini">' + esc((r.시각 || '').substring(11, 16)) + '</span>' +
      '<div><b>' + esc(r.dog || '공통') + '</b> ' + esc(r.메모) + '<div class="muted small">' + esc(r.작성 || '') + '</div></div></div>';
  }).join('');
  h += '<div class="v170-hand-w">' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">' +
    ['오픈 점검', '입원견 상태', '투약 인계', '다음 근무 전달'].map(function (t) {
      return '<button type="button" class="chip" data-mh-tpl="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('') + '</div>' +
    '<label class="f"><span class="l">구분</span><select id="mhTab"><option>병원</option><option>이월</option><option>케어</option></select></label>' +
    '<label class="f"><span class="l">아이 (선택)</span><input type="text" id="mhDog" placeholder="예: 말론"></label>' +
    '<label class="f"><span class="l">인수인계 내용</span><textarea id="mhMemo" rows="3" placeholder="예: 15시 이후 귀 상태 재확인, 야간 보조에게 전달"></textarea></label>' +
    '<button class="btn primary block" id="mhGo">인수인계서 저장</button></div></div>';
  box.innerHTML = h;
  $$('[data-mh-tpl]').forEach(function (b) {
    b.onclick = function () {
      var ta = $('#mhMemo');
      if (!ta) return;
      ta.value = (ta.value ? ta.value + '\n' : '') + '[' + b.getAttribute('data-mh-tpl') + '] ';
      ta.focus();
    };
  });
  var go = $('#mhGo');
  if (go) go.onclick = function () {
    var memo = ($('#mhMemo').value || '').trim();
    var dogNm = ($('#mhDog').value || '').trim();
    if (!memo) { toast('인수인계 내용을 입력해 주세요.'); return; }
    if (dogNm) memo = '[' + dogNm + '] ' + memo;
    go.disabled = true; go.textContent = '저장 중…';
    api('handover_save', { date: state.date, tab: $('#mhTab').value, memo: memo, dog_id: '' })
      .then(function () {
        toast('인수인계서를 저장했습니다');
        v170BustHandover(state.date);
        v170Handover(state.date, function (dd) { v170MedHand(dd); });
      }).catch(function (e) {
        go.disabled = false; go.textContent = '인수인계서 저장';
        toast((e && e.message) || '저장 실패');
      });
  };
}

/* ============================================================================
 * v1.7.0 — 경영지원·경영총괄 #/exec 첫 화면 개편
 *  ① 팀장 미처리 항목 점검 ② 당일 크루 출퇴근 현황
 *  ③ 업무 보고서 제출 여부(+내용 열람) ④ 대표님 보고용 일일보고 자동 생성
 * exec_home 응답은 그대로 먼저 그리고, 아래 패널은 보드·등원·보고현황을 SWR 로 붙인다.
 * ========================================================================== */

function viewExecV170() { }

function v170ExecLoad() {
  var day = state.date;
  swr('board', { date: day }, function (d) { if (d) { V170_BOARD = d; v170ExecQueue(); v170ExecAtt(d); v170ExecBrief(); } });
  swr('admit', { date: day }, function (d) { if (d) { V170_ADMIT = d; v170ExecQueue(); v170ExecBrief(); } });
  swr('form_status', { date: day }, function (d) { if (d) { V170_FS = d; v170ExecQueue(); v170ExecReport(d); v170ExecBrief(); } });
  swr('close_checklist', { date: day }, function (d) { if (d) { V170_CLOSE = v170CloseStat(d); v170ExecQueue(); } });
  v170Handover(day, function () { v170ExecBrief(); });
}

/* ① 팀장 미처리 — 팀장 홈과 같은 기준(근무표·등원·픽드랍·영상·보고). */
function v170ExecQueue() {
  var box = $('#exQueue');
  if (!box) return;
  var d = V170_BOARD || {}, sum = d.summary || {}, ch = d.칠판 || {};
  var c = (V170_ADMIT && V170_ADMIT.count) || {};
  var empty = chalkEmptyRoles(d);
  var unconfirmed = ch.확정 !== '확정';
  var fs = V170_FS ? v170FsCount(v170FsRows(V170_FS)) : null;
  var rows = [
    { label: '근무표 역할 배정·확정', sub: (unconfirmed ? '미확정 — 근무 시작 전 확정' : '확정') + (empty ? ' · 빈 역할 ' + empty : ''), n: empty + (unconfirmed ? 1 : 0), href: '#/board', who: '팀장' },
    { label: '등원견 담당 배정', sub: '등원 ' + (c.등원 || 0) + '마리 · 미지정 ' + (c.미배정 || 0), n: c.미배정 || 0, href: '#/admit', who: '팀장' },
    { label: '영상 승인 대기', sub: '미승인 ' + ((d.summary || {}).승인대기 || 0), n: sum.승인대기 || 0, href: '#/media/review', who: '팀장' },
    { label: '업무보고 미제출·반려', sub: fs ? '미제출 ' + fs.미제출 + ' · 반려 ' + fs.반려 : '현황 불러오는 중', n: fs ? fs.미제출 + fs.반려 : 0, href: '#/report-form/status', who: '팀장' },
    { label: '멍바디 미체크', sub: bodyToday(sum) ? ('미체크 ' + (sum.멍바디미체크 || 0) + '/' + (sum.멍바디대상 || 0)) : '매주 금요일 진행', n: bodyToday(sum) ? (sum.멍바디미체크 || 0) : 0, href: '#/bodycheck', who: '팀장' },
    { label: '영상피드 촬영 누락', sub: '미촬영 ' + (sum.미촬영 || 0) + '칸', n: sum.미촬영 || 0, href: '#/media/board', who: '크루' }
  ];
  /* 마감 Checklist 6층 — 지은석 센터장 업무(지시 #20831·#20853·#20866). 17시 이후 미완료만 미처리로 센다. */
  var exClose = V170_CLOSE ? closeZoneStat(V170_CLOSE, CLOSE_EXEC_FLOORS) : null;
  if (exClose && exClose.total) {
    var lateEx = nowHM() >= '17:00';
    rows.push({
      label: '마감 Checklist · 6층', prog: exClose.done + '/' + exClose.total,
      sub: '지은석 센터장 업무 · ' + (exClose.left ? '남은 ' + exClose.left + '개 · 서명 대기' : '체크 완료'),
      n: (lateEx && exClose.left) ? exClose.left : 0, tone: exClose.left ? (lateEx ? 'bad' : '') : 'ok',
      hot: exClose.left > 0, href: '#/report-form/close', who: '센터장'
    });
  }
  var warn = rows.filter(function (x) { return x.n > 0; });
  var h = '<div class="card v170-queue' + (warn.length ? ' alert' : '') + '">' +
    '<div class="card-t"><span class="dot" style="background:' + (warn.length ? '#C80808' : '#0E7C66') + '"></span>① 팀장 미처리 항목 점검' +
    '<span class="chip ' + (warn.length ? 'bad' : 'ok') + '" style="margin-left:auto">' + (warn.length ? warn.length + '건 미처리' : '이상 없음') + '</span></div>' +
    rows.map(function (x) {
      var chip = x.prog
        ? '<span class="chip ' + (x.tone || '') + '">' + esc(x.prog) + '</span>'
        : '<span class="chip ' + (x.n > 0 ? 'bad' : 'ok') + '">' + (x.n > 0 ? x.n + '건' : '완료') + '</span>';
      return '<a class="v170-q-row' + ((x.n > 0 || x.hot) ? ' on' : ' done') + '" href="' + x.href + '">' +
        '<span class="v170-q-l">' + esc(x.label) + '<i>' + esc(x.sub) + ' · ' + esc(x.who) + '</i></span>' + chip + '</a>';
    }).join('') + '</div>';
  box.innerHTML = h;
}

/* ② 당일 출퇴근 현황 */
/* v1.8.4 — 직원을 직무명(호칭)이 아니라 실명으로 보여 준다.
 * 사용자 지시 "이름으로하던지 조직도로하던지": 명단이 '부문총괄 2팀 케F'처럼 직무만 남아
 * 누가 미출근인지 알 수 없었다. → 이름을 앞에 굵게, 보조 라벨은 조직도 기준 '케어2팀 · 부문총괄'. */
function v170OrgLabel(s) {
  if (!s) return '';
  var part = String(s.파트 || '').trim(), team = String(s.팀 || '').trim(), nick = String(s.호칭 || '').trim();
  var org = part;
  if (team) org = (!part || part === team) ? team : (/^[0-9]/.test(team) ? part + team : part + ' · ' + team);
  var bits = [];
  if (org) bits.push(org);
  if (nick && nick !== org && nick !== team && nick !== part) bits.push(nick);
  return bits.join(' · ');
}

function v170AttStats(d) {
  var now = nowHM();
  /* v1.7.11 — 출퇴근 체크 제외 대상은 당일 출퇴근 현황·미출근 집계에서 뺀다. */
  var staff = ((d && d.staff) || []).filter(function (x) { return !attExemptStaff(x); });
  var out = { 전체: staff.length, 출근: 0, 지각: 0, 미출근: 0, 퇴근: 0, rows: [] };
  staff.forEach(function (s) {
    var inT = s.출근 || '';
    var late = s.출근상태 === '지각' || (!!inT && s.기준 && inT > s.기준);
    var state0 = inT ? (late ? '지각' : '정상') : (s.기준 && now > s.기준 ? '미출근' : '출근 전');
    if (inT) { out.출근++; if (late) out.지각++; } else if (state0 === '미출근') out.미출근++;
    if (s.퇴근) out.퇴근++;
    out.rows.push({ 이름: s.이름 || s.호칭 || '', 호칭: s.호칭 || '', 소속: v170OrgLabel(s),
      팀: s.팀 || s.파트 || '', 코드: s.코드 || '', 기준: s.기준 || '',
      출근: inT, 퇴근: s.퇴근 || '', 상태: state0, 지각분: (late && inT && s.기준) ? Math.max(0, v170Min(inT) - v170Min(s.기준)) : 0 });
  });
  out.rows.sort(function (a, b) {
    var rank = { '지각': 0, '미출근': 1, '출근 전': 2, '정상': 3 };
    return (rank[a.상태] === undefined ? 9 : rank[a.상태]) - (rank[b.상태] === undefined ? 9 : rank[b.상태]);
  });
  return out;
}
function v170Min(t) { var p = String(t || '').split(':'); return p.length < 2 ? -1 : (+p[0]) * 60 + (+p[1] || 0); }

/** 업무보고 제출 현황 — 서버(form_status)가 이미 '업무보고서 대상'만 내려준다(2026-12-10 확정).
 *  프론트에서 임원·경영지원을 또 걸러내면 박종관·김영상·편나영(대상)까지 사라지므로 그대로 쓴다. */
function v170FsRows(d) {
  var out = [], rows = (d && d.rows) || [];
  rows.forEach(function (r) { if (r && r.이름) out.push(r); });
  return out;
}
function v170FsCount(rows) {
  var c = { 제출: 0, 미제출: 0, 반려: 0, 초안: 0 };
  (rows || []).forEach(function (r) {
    var s = r.상태 || '미제출';
    if (['제출', '검토중', '승인'].indexOf(s) >= 0) c.제출++;
    else if (s === '반려') c.반려++;
    else if (s === '초안') c.초안++;
    else c.미제출++;
  });
  return c;
}

function v170ExecAtt(d) {
  var box = $('#exAtt');
  if (!box) return;
  var a = v170AttStats(d);
  var h = '<div class="card"><div class="card-t"><span class="dot" style="background:#2B4C7E"></span>② 당일 크루 출퇴근 현황' +
    '<span class="chip ' + (a.지각 || a.미출근 ? 'warn' : 'ok') + '" style="margin-left:auto">출근 ' + a.출근 + '/' + a.전체 + '</span></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
    '<span class="chip ok">출근 ' + a.출근 + '</span>' +
    '<span class="chip ' + (a.지각 ? 'warn' : '') + '">지각 ' + a.지각 + '</span>' +
    '<span class="chip ' + (a.미출근 ? 'bad' : '') + '">미출근 ' + a.미출근 + '</span>' +
    '<span class="chip">퇴근 ' + a.퇴근 + '</span></div>' +
    '<div class="v170-att">' + a.rows.filter(function (r) { return r.상태 !== '정상'; }).slice(0, 30).map(function (r) {
      return '<div class="v170-att-row"><b>' + esc(r.이름) + '</b><span class="muted small">' + esc(r.소속 ? ' ' + r.소속 : (r.팀 ? ' ' + r.팀 : '')) + '</span>' +
        '<span class="spacer"></span>' +
        (r.출근 ? '<span class="muted small">' + esc(r.출근) + '</span>' : '<span class="muted small">기준 ' + esc(r.기준) + '</span>') +
        '<span class="chip mini ' + (r.상태 === '지각' ? 'warn' : (r.상태 === '미출근' ? 'bad' : '')) + '">' + esc(r.상태) + (r.지각분 ? ' ' + r.지각분 + '분' : '') + '</span></div>';
    }).join('') + '</div>' +
    '<details style="margin-top:6px"><summary class="muted small">전체 ' + a.전체 + '명 보기</summary><div class="v170-att">' +
    a.rows.map(function (r) {
      return '<div class="v170-att-row"><b>' + esc(r.이름) + '</b><span class="muted small">' + esc(r.소속 ? ' ' + r.소속 : (r.팀 ? ' ' + r.팀 : '')) + '</span>' +
        '<span class="spacer"></span><span class="muted small">' + esc(r.출근 || '-') + ' ~ ' + esc(r.퇴근 || '-') + '</span>' +
        '<span class="chip mini">' + esc(r.상태) + '</span></div>';
    }).join('') + '</div></details></div>';
  box.innerHTML = h;
}

/* ③ 업무 보고서 제출 + 내용 열람 */
function v170ExecReport(d) {
  var box = $('#exReport');
  if (!box) return;
  var rows = v170FsRows(d);
  var c = v170FsCount(rows);
  var h = '<div class="card"><div class="card-t"><span class="dot" style="background:#B26A00"></span>③ 업무 보고서 제출' +
    '<span class="chip ' + (c.미제출 || c.반려 ? 'warn' : 'ok') + '" style="margin-left:auto">제출 ' + (c.제출 || 0) + '/' + rows.length + '</span>' +
    '<button class="btn sm ghost" id="exMkt" style="margin-left:6px">마케팅 ' + (d.마케팅 && d.마케팅.on === 'Y' ? '포함' : '제외') + '</button></div>' +
    '<div class="v170-tbl">' + rows.map(function (r) {
      var st = r.상태 || '미제출';
      var tone = (st === '제출' || st === '승인' || st === '검토중') ? 'ok' : st === '반려' ? 'bad' : st === '초안' ? 'warn' : '';
      var nmParen = String(r.호칭 || '').match(/\(([^)]+)\)/);
      return '<div class="v170-tbl-row"><b>' + esc(r.이름) + (nmParen ? ' <span class="muted small">(' + esc(nmParen[1]) + ')</span>' : '') + '</b>' +
        '<span class="muted small">' + esc(r.파트 || '') + '</span><span class="spacer"></span>' +
        '<span class="chip mini ' + tone + '">' + esc(st) + '</span>' +
        (r.report_id ? '<button class="btn sm ghost" data-fv="' + esc(r.report_id) + '" data-fs="' + esc(r.staff_id) + '">열람</button>' : '') +
        '</div>';
    }).join('') + '</div>' +
    '<div class="muted small" style="margin-top:6px">검토 4원칙 — ' + esc((d.principles || []).join(' · ')) + '</div>' +
    '<div class="row" style="justify-content:flex-end;margin-top:8px"><a class="btn sm primary" href="#/report-form/status">제출 현황 · 검토</a></div></div>';
  box.innerHTML = h;
  $$('[data-fv]', box).forEach(function (b) {
    b.onclick = function () { v170ReportView(b.getAttribute('data-fv'), b.getAttribute('data-fs')); };
  });
  /* v1.7.4 — 대표님 요청 시 마케팅(편나영) 포함 토글 */
  var mk = $('#exMkt');
  if (mk) mk.onclick = function () {
    var on = (d.마케팅 && d.마케팅.on === 'Y') ? 'N' : 'Y';
    mk.disabled = true;
    api('report_target_save', { date: state.date, on: on }).then(function (r) {
      if (!r) return;
      toast('마케팅(편나영) ' + (on === 'Y' ? '포함' : '제외') + ' — 대상 ' + r.대상 + '명');
      try { cacheBust('form_status'); cacheBust('board'); cacheBust('exec_home'); } catch (e) { }
      apiOnce('form_status', { date: state.date }).then(function (dd) {
        if (!dd) return;
        V170_FS = dd; v170ExecReport(dd); v170ExecQueue(); v170ExecBrief();
      });
    }).catch(function (e2) { mk.disabled = false; toast((e2 && e2.message) || '바꾸지 못했습니다.'); });
  };
}

/** 업무보고 내용 열람 — v1.7.0 서버(form_view) 배포 전이면 안내만. */
function v170ReportView(reportId, staffId) {
  modal('<h3>업무 보고서</h3><div class="empty">불러오는 중…</div>');
  api('form_view', { report_id: reportId, staff_id: staffId || '', date: state.date }).then(function (d) {
    if (!d) return;
    var f = d.form || {};
    var h = '<h3>' + esc(f.작성자 || '업무 보고서') + ' · ' + esc(dateKo(f.날짜 || state.date)) + '</h3>' +
      '<div class="row" style="margin-bottom:8px"><span class="chip">' + esc(f.상태 || '') + '</span>' +
      (f.제출시각 ? '<span class="chip mini">' + esc(f.제출시각) + '</span>' : '') + '</div>' +
      (f.sections || []).map(function (s) {
        return '<div class="v170-fsec"><div class="v170-fsec-t">' + esc(s.title) + '</div>' +
          '<div class="v170-fsec-b">' + (s.value ? esc(s.value).replace(/\n/g, '<br>') : '<span class="muted">(작성 없음)</span>') + '</div></div>';
      }).join('') +
      (f.반려사유 ? '<div class="v170-bel-warn">반려 사유: ' + esc(f.반려사유) + '</div>' : '') +
      '<div class="foot"><button class="btn" id="fvClose2">닫기</button></div>';
    modal(h);
    var c = $('#fvClose2'); if (c) c.onclick = closeModal;
  }).catch(function (e) {
    modal('<h3>업무 보고서</h3><div class="empty">' + esc((e && e.message) || '내용을 불러오지 못했습니다.') +
      '<br><span class="muted">서버 v1.7.0 배포 후 열람할 수 있습니다.</span></div>' +
      '<div class="foot"><button class="btn" id="fvClose2">닫기</button></div>');
    var c2 = $('#fvClose2'); if (c2) c2.onclick = closeModal;
  });
}

/* ④ 대표님 보고용 일일보고 — 자동 종합 + 복사/전달 */
function v170BriefText() {
  var d = window._exec || {}, o = d.운영 || {}, s = d.매출 || {}, u = d.미결제 || {};
  var de = o.등원 || {}, is = o.이슈 || {}, md = o.영상 || {}, rp = o.보고 || {};
  var br = d.브래핑 || d.브리핑 || {};
  var lines = [];
  lines.push('[펫코도니아 일일 보고] ' + (d.date || state.date) + ' (' + (d.weekday || weekdayKo(state.date)) + ')');
  lines.push('');
  lines.push('■ 운영');
  lines.push('- 등원 ' + (de.입실 || 0) + '/' + (de.예정 || 0) + ' (유치원 ' + (de.유치원 || 0) + ' · 호텔 ' + (de.호텔 || 0) + ')' +
    (de.미등원 ? ' · 미등원 ' + de.미등원 : '') + (de.지연 ? ' · 지연 ' + de.지연 : ''));
  lines.push('- 영상피드 영상 미승인 ' + (md.미승인 || 0) + ' · 미촬영 ' + (md.미촬영 || 0));
  lines.push('- 멍바디 ' + ((o.멍바디 && o.멍바디.미체크) || 0) + '건 미체크 · 이슈 열림/확인 ' + ((is.열림 || 0) + (is.확인 || 0)) + ' (높음 ' + (is.높음 || 0) + ')');
  lines.push('- 펫살롱 ' + ((o.펫살롱 && o.펫살롱.완료) || 0) + '/' + ((o.펫살롱 && o.펫살롱.건수) || 0) + '건');
  lines.push('');
  lines.push('■ 매출 · 미수');
  lines.push('- 실결제 ' + money(s.실결제 || 0) + '원 (정가 ' + money(s.정가 || 0) + ' · 할인 ' + money(s.할인 || 0) + ') · ' + (s.건수 || 0) + '건');
  lines.push('- 미결제 ' + money(u.합계 || 0) + '원 · ' + (u.건수 || 0) + '건' + (u.가장오래된 ? ' (최고 오래 ' + u.가장오래된 + ')' : ''));
  lines.push('');
  lines.push('■ 팀장 미처리');
  var board = V170_BOARD || {}, sum = board.summary || {}, ch = board.칠판 || {};
  var empty = chalkEmptyRoles(board);
  var fs = V170_FS ? v170FsCount(v170FsRows(V170_FS)) : null;
  lines.push('- 근무표 ' + (ch.확정 === '확정' ? '확정' : '미확정') + (empty ? ' · 빈 역할 ' + empty : '') +
    ' · 영상 미승인 ' + (sum.승인대기 || 0) + ' · 보고 미제출 ' + ((fs && fs.미제출) || sum.보고미제출 || 0) + '/' + ((fs ? v170FsRows(V170_FS).length : sum.보고대상) || 0));
  lines.push('');
  lines.push('■ 출퇴근');
  var a = v170AttStats(board);
  lines.push('- 출근 ' + a.출근 + '/' + a.전체 + ' · 지각 ' + a.지각 + ' · 미출근 ' + a.미출근);
  var lateNames = a.rows.filter(function (r) { return r.상태 === '지각' || r.상태 === '미출근'; })
    .map(function (r) { return r.이름 + '(' + r.상태 + ')'; });
  if (lateNames.length) lines.push('  ' + lateNames.join(', '));
  lines.push('');
  lines.push('■ 픽드랍');
  var pd = d.픽드랍 || {};
  lines.push('- 대상 ' + (pd.전체 || 0) + '건 · 완료 ' + (pd.완료 || 0) + ' · 지연 ' + (pd.지연 || 0) + ' · 특이 ' + (pd.특이 || 0) + ' · 미배차 ' + (pd.미배정 || 0));
  var tr = v170TrainOf(V170_HANDOVER[state.date] || {});
  if ((tr.plan && (tr.plan.items || []).length) || tr.theme) {
    lines.push('');
    lines.push('■ 오늘의 훈련');
    lines.push('- ' + v170TrainNames(tr.plan, tr.theme).join(' · ') + (tr.plan && tr.plan.trainer ? ' (담당 ' + tr.plan.trainer + ')' : ''));
  }
  if (br && br.본문) {
    lines.push('');
    lines.push('■ 일일업무계획');
    lines.push(br.본문);
  }
  return lines.join('\n');
}

function v170ExecBrief() {
  var box = $('#exBrief');
  if (!box) return;
  var txt = v170BriefText();
  var h = '<div class="card v170-exec-brief"><div class="card-t"><span class="dot" style="background:#0E7C66"></span>④ 대표님 보고용 일일보고' +
    '<span class="chip ok" style="margin-left:auto">자동 종합</span></div>' +
    '<div class="muted small" style="margin-bottom:6px">①~③과 당일 등원·이슈·매출·픽드랍을 한 번에 정리했습니다. 복사해서 그대로 보내세요.</div>' +
    '<textarea id="exBriefTx" rows="14" class="v170-exec-tx">' + esc(txt) + '</textarea>' +
    '<div class="row" style="justify-content:flex-end;gap:6px;margin-top:8px">' +
    '<button class="btn sm" id="exBriefRe">다시 생성</button>' +
    '<button class="btn sm primary" id="exBriefCopy">📋 복사</button>' +
    '<a class="btn sm" href="https://sharer.kakao.com/talk/friends/picker/link" target="_blank" rel="noopener">카톡으로 보내기</a>' +
    '</div></div>';
  box.innerHTML = h;
  var cp = $('#exBriefCopy');
  if (cp) cp.onclick = function () {
    var tx = $('#exBriefTx');
    copyText(tx ? tx.value : txt).then(function () { toast('대표님 보고용 일일보고를 복사했습니다'); })
      .catch(function () { toast('복사 권한이 없습니다. 본문을 길게 눌러 복사하세요.'); });
  };
  var re = $('#exBriefRe');
  if (re) re.onclick = function () { v170ExecBrief(); toast('다시 생성했습니다'); };
}

/* ---------------- #/schedule 주간 훈련 테마 ---------------- */
var V170_THEMES = {};

function v170SchThemeHtml(day) {
  var v = V170_THEMES[day];
  return '<div class="sch-theme" data-theme-day="' + esc(day) + '">🎯 훈련 <input type="text" data-theme-in="' + esc(day) + '" value="' + esc(v || '') +
    '" placeholder="' + (v === undefined ? '테마 지정' : '테마 없음') + '" list="v170ThemeList"></div>';
}

function v170SchThemeBind() {
  var box = $('#schBody');
  if (!box) return;
  $$('[data-theme-in]', box).forEach(function (inp) {
    var day = inp.getAttribute('data-theme-in');
    inp.onfocus = function () {
      if (V170_THEMES[day] !== undefined) return;
      v170Handover(day).then(function (d) {
        var t = v170TrainOf(d);
        V170_THEMES[day] = (t.theme && t.theme.theme) || '';
        if (!inp.value) inp.value = V170_THEMES[day];
        inp.placeholder = V170_THEMES[day] ? '' : '테마 없음';
      });
    };
    inp.onchange = function () {
      var val = inp.value.trim();
      V170_THEMES[day] = val;
      v170ThemeSave(day, val).then(function () { toast(dateKo(day) + ' 훈련 테마 · ' + (val || '없음')); })
        .catch(function (e) { toast((e && e.message) || '테마 저장 실패'); });
    };
  });
  if (!$('#v170ThemeList')) {
    var dl = document.createElement('datalist');
    dl.id = 'v170ThemeList';
    dl.innerHTML = V170_TRAIN_THEMES.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    (box.parentNode || document.body).appendChild(dl);
  }
}

/* ============================================================================
 * v1.7.0 — 🎓 훈련 가이드 (#/training/guide)
 *  테마별 카드: ① 시범 영상(URL 등록 · AI 시범 영상) ② 단계 설명·주의·15초 팁
 *  ③ 미니 시뮬레이션 체크. 영상 URL 은 인수인계 저장소(탭 '훈련가이드')에 보관.
 * ========================================================================== */

var V170_GUIDE_TAB = '이월';
var V170_GUIDE_VID = {};   // item -> {url, kind, by, at}
var V170_GUIDE_LOADED = false;

function v170GuideItems() {
  return Object.keys(V170_TRAIN_GUIDE);
}

function v170GuideVideoLoad() {
  return v170Handover(state.date).then(function () {
    /* 날짜와 무관한 자료라 오늘 것만으로는 부족 — 최근 날짜 키를 훑는다. */
    return null;
  });
}

/** 영상 등록값은 날짜와 무관하게 쓰도록 '훈련가이드' 탭의 오늘 기록 + 로컬 캐시를 함께 본다. */
function v170GuideLoad(done) {
  var cacheKey = 'pk_v170_guide_v1';
  try {
    var raw = localStorage.getItem(cacheKey);
    if (raw) V170_GUIDE_VID = JSON.parse(raw) || {};
  } catch (e) { }
  v170Handover(state.date, function (d) {
    var rows = v170RowsOf(d, V170_GUIDE_TAB);
    rows.forEach(function (r) {
      var o = v170ParseMemo(r.메모, V170_PRE);
      if (!o || o.kind !== 'guide' || !o.item) return;
      if (!V170_GUIDE_VID[o.item]) V170_GUIDE_VID[o.item] = { url: o.url || '', by: o.작성 || '', at: r.시각 || '' };
    });
    V170_GUIDE_LOADED = true;
    try { localStorage.setItem(cacheKey, JSON.stringify(V170_GUIDE_VID)); } catch (e2) { }
    if (done) done();
  });
}

function v170GuideVideoSave(item, url) {
  V170_GUIDE_VID[item] = { url: url, by: (state.user && state.user.이름) || '', at: nowHM() };
  try { localStorage.setItem('pk_v170_guide_v1', JSON.stringify(V170_GUIDE_VID)); } catch (e) { }
  return api('handover_save', { date: state.date, tab: V170_GUIDE_TAB,
    memo: V170_PRE + JSON.stringify({ kind: 'guide', item: item, url: url, 작성: (state.user && state.user.이름) || '', at: new Date().toISOString() }) })
    .then(function () { v170BustHandover(state.date); return true; });
}

function v170VideoEmbed(url) {
  var u = String(url || '').trim();
  if (!u) return '';
  var yt = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{6,})/);
  if (yt) return '<iframe class="v170-vid" src="https://www.youtube.com/embed/' + esc(yt[1]) + '" title="훈련 시범 영상" allowfullscreen loading="lazy"></iframe>';
  var drv = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/);
  if (drv) return '<iframe class="v170-vid" src="https://drive.google.com/file/d/' + esc(drv[1]) + '/preview" title="훈련 시범 영상" allowfullscreen loading="lazy"></iframe>';
  if (/\.(mp4|webm|mov)(\?|$)/i.test(u)) return '<video class="v170-vid" src="' + esc(u) + '" controls playsinline preload="metadata"></video>';
  return '<a class="btn sm" href="' + esc(u) + '" target="_blank" rel="noopener">영상 열기 ↗</a>';
}

function viewTrainingGuide() {
  var v = $('#view');
  var todayItems = v170TrainNames((v170TrainOf(V170_HANDOVER[state.date] || {}).plan), v170TrainOf(V170_HANDOVER[state.date] || {}).theme);
  v.innerHTML = pageHead('🎓 훈련 가이드', '테마별 시범 영상 · 단계 설명 · 15초 촬영 팁 · 미니 시뮬레이션',
    '<a class="btn sm" href="#/lead">팀장 홈</a><a class="btn sm" href="#/capture">📹 촬영</a>') +
    (todayItems.length ? '<div class="card v170-g-today"><span class="chip pink">오늘의 훈련</span> ' +
      todayItems.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>' : '') +
    '<div id="tgList" class="v170-g-list"><div class="empty">불러오는 중…</div></div>';
  v170Handover(state.date, function () { v170GuideLoad(v170GuidePaint); });
  if (V170_GUIDE_LOADED) v170GuidePaint();
}

function v170GuidePaint() {
  var box = $('#tgList');
  if (!box) return;
  var canEdit = !!(state.user && (state.user.canLead || state.user.canExec));
  var items = v170GuideItems();
  var h = '';
  items.forEach(function (item, i) {
    var g = V170_TRAIN_GUIDE[item];
    var vid = V170_GUIDE_VID[item] || {};
    h += '<div class="v170-g-full" data-item="' + esc(item) + '">' +
      '<div class="v170-g-fh"><span class="v170-g-emoji">' + g.emoji + '</span>' +
      '<div><b>' + esc(item) + '</b><div class="muted small">' + esc(g.goal) + '</div></div>' +
      '<span class="spacer"></span><span class="chip ' + (vid.url ? 'ok' : '') + '">' + (vid.url ? '영상 등록' : '영상 없음') + '</span></div>' +
      '<div class="v170-g-vwrap">' + (vid.url ? v170VideoEmbed(vid.url)
        : '<div class="v170-g-vempty">' + (canEdit ? '시범 영상을 등록하면 크루가 촬영 전에 바로 봅니다.' : '아직 시범 영상이 없습니다.') + '</div>') + '</div>' +
      (canEdit ? '<div class="row v170-g-vform" style="gap:6px">' +
        '<select data-gkind="' + esc(item) + '" class="v170-g-kind"><option value="촬영">촬영 영상</option><option value="AI">AI 시범 영상</option></select>' +
        '<input type="text" data-gurl="' + esc(item) + '" placeholder="YouTube · Drive · mp4 주소" value="' + esc(vid.url || '') + '" style="flex:1">' +
        '<button class="btn sm primary" data-gsave="' + esc(item) + '">등록</button>' +
        '<a class="btn sm ghost" href="https://labs.google/flow" target="_blank" rel="noopener" title="Google Flow 에서 AI 시범 영상을 만듭니다">AI 영상 만들기 ↗</a>' +
        '</div>' : '') +
      '<div class="v170-g-steps full">' + g.steps.map(function (s, si) {
        return '<div class="v170-g-step" data-gs2="' + i + '|' + si + '"><i>' + (si + 1) + '</i>' + esc(s) + '</div>';
      }).join('') + '</div>' +
      '<div class="v170-g-watch">⚠ ' + esc(g.watch) + '</div>' +
      '<div class="v170-g-tip">🎬 15초 촬영 팁 · ' + esc(g.tip) + '</div>' +
      '<div class="v170-g-quiz" data-gok2="' + (i % g.quiz.a.length) + '"><div class="v170-g-q">❓ ' + esc(g.quiz.q) + '</div>' +
      g.quiz.a.map(function (a, ai) { return ai; }).sort(function (a, b) { return ((a + i) % g.quiz.a.length) - ((b + i) % g.quiz.a.length); })
        .map(function (ai) { return '<button type="button" class="v170-g-a" data-ga2="' + i + '|' + ai + '">' + esc(g.quiz.a[ai]) + '</button>'; }).join('') +
      '<div class="v170-g-why" hidden>💡 ' + esc(g.quiz.why) + '</div></div>' +
      '</div>';
  });
  box.innerHTML = h;
  $$('.v170-g-step[data-gs2]', box).forEach(function (b) {
    b.onclick = function () { b.classList.toggle('on'); v170GuideProgress(); };
  });
  $$('[data-ga2]', box).forEach(function (b) {
    b.onclick = function () {
      var p = b.getAttribute('data-ga2').split('|');
      var card = b.closest('.v170-g-full');
      $$('.v170-g-a', card).forEach(function (x) { x.classList.remove('on', 'bad'); });
      var q = $('.v170-g-quiz', card);
      var ok = Number(q.getAttribute('data-gok2')) === Number(p[1]);
      b.classList.add(ok ? 'on' : 'bad');
      var why = $('.v170-g-why', card);
      if (why) { why.hidden = false; why.classList.toggle('bad', !ok); }
    };
  });
  $$('[data-gsave]', box).forEach(function (b) {
    b.onclick = function () {
      var item = b.getAttribute('data-gsave');
      var url = ($('[data-gurl="' + item + '"]', box) || {}).value || '';
      b.disabled = true; b.textContent = '등록 중…';
      v170GuideVideoSave(item, url.trim()).then(function () {
        toast(url.trim() ? '시범 영상을 등록했습니다' : '시범 영상을 지웠습니다');
        v170GuidePaint();
      }).catch(function (e) {
        b.disabled = false; b.textContent = '등록';
        toast((e && e.message) || '등록 실패');
      });
    };
  });
  v170GuideProgress();
}

function v170GuideProgress() {
  var box = $('#tgList');
  if (!box) return;
  var top = $('.v170-g-today');
  if (!top) return;
  var done = $$('.v170-g-step.on', box).length;
  var all = $$('.v170-g-step[data-gs2]', box).length;
  var chip = $('#tgProg');
  if (!chip) {
    chip = document.createElement('span');
    chip.id = 'tgProg'; chip.className = 'chip';
    top.appendChild(chip);
  }
  chip.textContent = '학습 체크 ' + done + '/' + all;
}

/* ============================================================================
 * v1.7.0 — 등원견 소지품 체크 (픽드랍 현장 모드 · 등원·퇴원 체크)
 *  픽업 완료 시 받은 소지품을 남기고, 드랍 완료 시 그 목록이 자동으로 떠서
 *  모두 인계 체크해야 완료된다. 기록은 인수인계 저장소(탭 '소지품')에 쌓인다.
 * ========================================================================== */

function v170DateRecords() { return V170_HANDOVER[state.date] || null; }

/** 픽드랍 스톱 → 소지품 기록(오늘). */
function v170StopBelong(s) {
  var d = v170DateRecords();
  return v170BelongOf(d, s.dog_id, s.개체);
}

/** 현장 모드 스톱 카드에 붙는 소지품 줄. */
function v170StopBelongLine(s) {
  var b = v170StopBelong(s);
  var bits = [];
  if (b.픽업) bits.push(v170BelongChips(b.픽업, 'ok'));
  if (b.드랍) bits.push(v170BelongChips(b.드랍, 'pink'));
  if (!b.픽업 && !b.드랍) return '';
  return '<div class="v170-stop-bel">🎒 ' + bits.join(' ') + '</div>';
}

/* ---------------- 픽드랍 인증샷 모달 (소지품 포함) ---------------- */
function v161ShotOpen(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  PDSHOT = { stop: s, stream: null, blob: null, url: '' };
  var stage = s.구분 === '드랍' ? '드랍' : '픽업';
  var bel = v170StopBelong(s);
  var dogInfo = null;
  try { dogInfo = (V170_DOGS || {})[s.dog_id] || null; } catch (e) { }
  var dogForBel = { dog_id: s.dog_id, 이름: s.개체, 투약: !!(dogInfo && dogInfo.투약여부 === '있음') };
  modal('<h3>' + esc(v161StopLabel(s)) + ' · ' + esc(s.개체) + '</h3>' +
    '<div class="muted">' + esc(s.회차) + ' ' + esc(s.구분) + ' · ' + esc(s.주소 || '') + '</div>' +
    '<div class="muted" style="margin-bottom:6px">' + (s.구분 === '드랍' ? '전달·대문 인증' : '차량 켄넬 탑승 인증') + ' 사진을 남겨 주세요.</div>' +
    '<div class="cap-stage pd-shot-stage"><video id="pdShotV" autoplay muted playsinline></video>' +
    '<img id="pdShotImg" alt="" hidden><div class="cap-hint" id="pdShotHint">[카메라 열기] 또는 [파일 선택]</div></div>' +
    '<div class="row" style="margin-top:8px">' +
    '<button class="btn" id="pdShotCam">📷 카메라 열기</button>' +
    '<button class="btn" id="pdShotTake" disabled>📸 촬영</button>' +
    '<label class="btn" style="display:inline-block">파일 선택<input type="file" id="pdShotFile" accept="image/*" hidden></label></div>' +
    v170BelongBox(stage, dogForBel, { pick: bel.픽업 }) +
    '<label class="f"><span class="l">특이사항(선택)</span><input type="text" id="pdShotNote" placeholder="예: 대문 앞 전달, 보호자 확인"></label>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button>' +
    '<button class="btn primary" id="pdShotGo" disabled>' + esc(v161StopLabel(s)) + ' 저장</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = v161ShotClose; });
  var cam = document.querySelector('#pdShotCam'); if (cam) cam.onclick = v161ShotCamera;
  var take = document.querySelector('#pdShotTake'); if (take) take.onclick = v161ShotCapture;
  var file = document.querySelector('#pdShotFile'); if (file) file.onchange = v161ShotFile;
  var go = document.querySelector('#pdShotGo'); if (go) go.onclick = v161ShotSubmit;
  var warn = document.createElement('div');
  v170BelongBind($('#pdBelong'), stage, dogForBel, {
    pick: bel.픽업,
    onChange: function (ok) {
      var btn = document.querySelector('#pdShotGo');
      if (!btn) return;
      if (!PDSHOT.blob) return;
      btn.disabled = !ok;
    }
  });
}

function v161ShotSubmit() {
  var s = PDSHOT.stop;
  if (!s) return;
  if (!PDSHOT.blob) { toast('인증 사진을 먼저 촬영해 주세요'); return; }
  var stage = s.구분 === '드랍' ? '드랍' : '픽업';
  var bel = v170StopBelong(s);
  var base = (stage === '드랍' && bel.픽업) ? (bel.픽업.items || []) : [];
  if (!v170BelongOk(stage, base)) { toast('인계 미완료 — 픽업 때 받은 소지품을 모두 인계 체크해야 저장됩니다.'); return; }
  var go = document.querySelector('#pdShotGo');
  if (go) { go.disabled = true; go.textContent = '업로드 중…'; }
  var note = (document.querySelector('#pdShotNote') || {}).value || '';
  capUpload(PDSHOT.blob, { dog_id: s.dog_id, slot: s.구분 === '드랍' ? 'DR' : 'PU', kind: 'photo' })
    .then(function (r) {
      return api('pickdrop_complete', { stop_id: s.stop_id, note: note, photo_url: r.url, 호차: s.호차 });
    }).then(function (r) {
      return v170BelongSave(state.date, stage, { dog_id: s.dog_id, 이름: s.개체 },
        { items: (V170_BEL.items || []).slice(), memo: V170_BEL.memo || '', stop: s.stop_id }).then(function () { return r; });
    }).then(function (r) {
      v161ShotClose();
      toast(v161StopLabel(s) + ' · 인증 저장' + ((V170_BEL.items || []).length ? ' · 소지품 ' + V170_BEL.items.length + '개' : ''));
      var roundKey = s.회차, veh = s.호차;
      pdLoad(false, true);
      setTimeout(function () { v161NextStopModal(roundKey, veh, s.stop_id); }, 600);
    }).catch(function (e) {
      if (go) { go.disabled = false; go.textContent = v161StopLabel(s) + ' 저장'; }
      toast(e.message || '완료 저장에 실패했습니다');
    });
}

/* ---------------- 지도 목록의 완료 체크 모달(소지품 포함) ---------------- */
function pdCompleteModal(stopId) {
  var d = PD.data, s = pdStopById(d, stopId);
  if (!s) return;
  var stage = s.구분 === '드랍' ? '드랍' : '픽업';
  var bel = v170StopBelong(s);
  var dogInfo = (V170_DOGS || {})[s.dog_id] || null;
  var dogForBel = { dog_id: s.dog_id, 이름: s.개체, 투약: !!(dogInfo && dogInfo.투약여부 === '있음') };
  modal('<h3>' + esc(s.개체) + ' · ' + esc(s.회차) + ' ' + esc(s.구분) + ' 완료 체크</h3>' +
    '<div class="kv"><div class="k">보호자</div><div>' + esc(s.보호자 || '') + ' ' + esc(s.연락처 || '') + '</div>' +
    '<div class="k">주소</div><div>' + esc(s.주소 || '') + '</div>' +
    '<div class="k">예정 / 예상</div><div>' + esc(pdTime(s.예정시각) || '-') + ' / ' + esc(pdTime(s.도착예상) || '-') + '</div></div>' +
    '<label class="f"><span class="l">실제 완료 시각</span><input type="time" id="pdDoneTime" value="' + esc(nowHM()) + '"></label>' +
    v170BelongBox(stage, dogForBel, { pick: bel.픽업 }) +
    '<label class="f"><span class="l">특이사항 (기재하면 팀장에게 즉시 알림)</span><textarea id="pdDoneNote" rows="3" placeholder="예: 집 앞 공사로 진입 지연, 보호자에게 안내함"></textarea></label>' +
    '<div class="muted">완료하면 다음 목적지 예상 도착시간을 다시 계산해 알려 드립니다.</div>' +
    '<div class="foot"><button class="btn" data-pd-close="1">닫기</button><button class="btn primary" id="pdDoneGo">완료 기록</button></div>');
  $$('[data-pd-close]').forEach(function (b) { b.onclick = closeModal; });
  v170BelongBind($('#pdBelong'), stage, dogForBel, { pick: bel.픽업 });
  $('#pdDoneGo').onclick = function () {
    var base = (stage === '드랍' && bel.픽업) ? (bel.픽업.items || []) : [];
    if (!v170BelongOk(stage, base)) { toast('인계 미완료 — 픽업 때 받은 소지품을 모두 인계 체크해야 저장됩니다.'); return; }
    var t = $('#pdDoneTime').value || nowHM();
    var note = ($('#pdDoneNote').value || '').trim();
    var btn = $('#pdDoneGo');
    btn.disabled = true; btn.textContent = '기록 중…';
    api('pickdrop_complete', { stop_id: stopId, time: t, note: note }).then(function (r) {
      return v170BelongSave(state.date, stage, { dog_id: s.dog_id, 이름: s.개체 },
        { items: (V170_BEL.items || []).slice(), memo: V170_BEL.memo || '', stop: stopId }).then(function () { return r; });
    }).then(function (r) {
      closeModal();
      pdResultToast(r);
      pdLoad(false, true);
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = '완료 기록';
      if (e) toast(e.message || '완료 기록 실패');
    });
  };
}

/* ---------------- 등원·퇴원 체크 (소지품 포함) ---------------- */
function v170SessionBelong(s) {
  var d = v170DateRecords();
  return v170BelongOf(d, s.dog_id, s.이름);
}

function viewCheckin() {
  var v = $('#view');
  v.innerHTML = pageHead('등원·퇴원 체크', '입실·퇴원 기록 · 🎒 소지품 수령/인계까지 한 번에',
    '<a class="btn sm" href="#/admit" style="margin-right:6px">🐶 등원견 배치</a>' + dateNav('ckDate', state.date)) +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
    '<span class="chip">오늘 예정 <b id="ckN">-</b>마리</span>' +
    '<a class="chip" href="#/admit">등원 견을 아직 안 정했으면 → 등원견 배치</a></div>' +
    '<div id="ckBody" class="empty">불러오는 중…</div>';
  bindDateNav('ckDate', viewCheckin);
  v170Handover(state.date, function () {
    api('sessions', { date: state.date }).then(function (d) {
      if (!d) return;
      if ($('#ckN')) $('#ckN').textContent = d.sessions.filter(function (x) { return x.상태 !== '취소'; }).length;
      var html = '<div class="card"><div class="card-t"><span class="dot"></span>오늘 세션 ' + d.sessions.length + '건</div>';
      d.sessions.forEach(function (s) {
        var badge = s.상태 === '입실' ? 'ok' : s.상태 === '퇴원' ? '' : s.상태 === '미등원' ? 'bad' : 'warn';
        var bl = v170SessionBelong(s);
        var dogInfo = (V170_DOGS || {})[s.dog_id] || {};
        var chips = [];
        if (dogInfo.투약여부 === '있음') chips.push('<span class="chip bad mini">💊 ' + esc(dogInfo.약물명 || '투약') + '</span>');
        if (bl.픽업) chips.push(v170BelongChips(bl.픽업, 'ok'));
        else chips.push('<span class="chip mini">🎒 미수령</span>');
        if (bl.드랍) chips.push(v170BelongChips(bl.드랍, 'pink'));
        html += '<div class="list-item">' + dogAva(s) +
          '<div style="flex:1"><div><b>' + esc(s.이름) + '</b> <span class="muted">' + esc(s.견종) + ' · ' + esc(s.사업부) + '</span></div>' +
          '<div class="muted">예정 ' + esc(s.예정등원 || '-') + ' / 입실 ' + esc(s.실제입실 || '-') +
          ' · 하원 ' + esc(s.예정하원 || '-') + ' / 퇴원 ' + esc(s.실제퇴원 || '-') + '</div>' +
          (s.지연사유 ? '<div class="small" style="color:#C80808">지연: ' + esc(s.지연사유) + '</div>' : '') +
          '<div class="v170-chips sm" style="margin-top:4px">' + chips.join('') + '</div></div>' +
          '<div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">' +
          '<span class="chip ' + badge + '">' + esc(s.상태) + '</span>' +
          '<div class="row" style="gap:4px">' +
          '<button class="btn sm" data-in="' + esc(s.session_id) + '">입실</button>' +
          '<button class="btn sm" data-out="' + esc(s.session_id) + '">퇴원</button></div></div></div>';
      });
      html += '</div>';
      $('#ckBody').outerHTML = html;
      $('#view').addEventListener('click', function (e) {
        var i = e.target.closest('[data-in]'), o = e.target.closest('[data-out]');
        if (!i && !o) return;
        var id = (i || o).getAttribute(i ? 'data-in' : 'data-out');
        var kind = i ? 'in' : 'out';
        var se = null;
        d.sessions.forEach(function (x) { if (x.session_id === id) se = x; });
        if (!se) return;
        var dogInfo = (V170_DOGS || {})[se.dog_id] || {};
        var dogForBel = { dog_id: se.dog_id, 이름: se.이름, 투약: dogInfo.투약여부 === '있음' };
        var bl = v170SessionBelong(se);
        if (kind === 'in') {
          var m = modal('<h3>' + esc(se.이름) + ' · 입실 체크</h3>' +
            '<label class="f"><span class="l">지연 사유 (선택)</span>' +
            '<select id="dly"><option value="">없음</option><option>보호자 사정</option><option>교통</option><option>픽업 지연</option><option>기타</option></select></label>' +
            v170BelongBox('픽업', dogForBel, {}) +
            '<button class="btn primary block" id="dlyGo">입실 기록</button>');
          v170BelongBind($('#pdBelong'), '픽업', dogForBel, {});
          m.querySelector('#dlyGo').onclick = function () {
            api('session_check', { session_id: id, kind: 'in', delay_reason: m.querySelector('#dly').value })
              .then(function (r) {
                if (!r) return;
                return v170BelongSave(state.date, '픽업', dogForBel,
                  { items: (V170_BEL.items || []).slice(), memo: V170_BEL.memo || '' })
                  .then(function () { return r; });
              }).then(function (r) {
                if (!r) return;
                toast('입실 ' + r.patch['실제입실'] + ((V170_BEL.items || []).length ? ' · 소지품 ' + V170_BEL.items.length + '개' : ''));
                closeModal(); viewCheckin();
              }).catch(function (e2) { if (e2) toast(e2.message || '실패'); });
          };
        } else {
          var m2 = modal('<h3>' + esc(se.이름) + ' · 퇴원 체크</h3>' +
            '<div class="muted small">보호자에게 돌려줄 소지품을 모두 인계 체크해야 완료됩니다.</div>' +
            v170BelongBox('드랍', dogForBel, { pick: bl.픽업 }) +
            '<button class="btn primary block" id="outGo">퇴원 기록</button>');
          v170BelongBind($('#pdBelong'), '드랍', dogForBel, { pick: bl.픽업 });
          m2.querySelector('#outGo').onclick = function () {
            var base = bl.픽업 ? (bl.픽업.items || []) : [];
            if (!v170BelongOk('드랍', base)) { toast('인계 미완료 — 픽업 때 받은 소지품을 모두 인계 체크해야 저장됩니다.'); return; }
            api('session_check', { session_id: id, kind: 'out' })
              .then(function (r) {
                if (!r) return;
                return v170BelongSave(state.date, '드랍', dogForBel,
                  { items: (V170_BEL.items || []).slice(), memo: V170_BEL.memo || '' }).then(function () { return r; });
              }).then(function (r) {
                if (!r) return;
                toast('퇴원 ' + r.patch['실제퇴원']);
                closeModal(); viewCheckin();
              }).catch(function (e2) { if (e2) toast(e2.message || '실패'); });
          };
        }
      }, { once: true });
    });
  });
}

/* ============================================================================
 * v1.7.0 — 펫코 공식 BGM 4가지 (외부 파일 없이 Web Audio 합성)
 *  · 편집 모달의 '🎵 펫코 공식 BGM 포함' → 4곡 선택 · 미리듣기
 *  · capExport 에서 영상 트랙 + (원본 소리) + BGM 을 한 스트림으로 믹싱
 * ========================================================================== */

var CAP_BGM = [
  { id: 'sunny', name: '☀️ 햇살 산책', desc: '밝고 경쾌한', bpm: 112, key: 0, wave: 'triangle', perc: true,
    prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
    mel: [12, 16, 19, 16, 12, 14, 16, 19, 16, 14, 12, 11, 12, 16, 19, 24] },
  { id: 'nap', name: '☁️ 포근한 낮잠', desc: '잔잔한 피아노', bpm: 68, key: 5, wave: 'sine', perc: false,
    prog: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
    mel: [12, null, 16, null, 19, null, 16, null, 14, null, 12, null, 9, null, 11, null] },
  { id: 'play', name: '🐾 신나는 놀이터', desc: '통통 튀는', bpm: 132, key: 2, wave: 'square', perc: true,
    prog: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]],
    mel: [12, 12, 16, 12, 19, 16, 12, 16, 14, 14, 17, 14, 19, 17, 14, 12] },
  { id: 'home', name: '🌙 따뜻한 귀가', desc: '어쿠스틱', bpm: 84, key: -5, wave: 'triangle', perc: false,
    prog: [[0, 4, 7], [4, 7, 11], [5, 9, 12], [7, 11, 14]],
    mel: [12, 16, 19, 16, 14, 12, 11, 12, 9, 12, 14, 16, 14, 12, 11, null] }
];

function capBgmOf(id) {
  for (var i = 0; i < CAP_BGM.length; i++) if (CAP_BGM[i].id === id) return CAP_BGM[i];
  return null;
}

function capBgmFreq(root, semi) { return root * Math.pow(2, semi / 12); }

/** 한 음 — 짧은 어택/릴리즈 엔벨로프로 부드럽게. */
function capBgmNote(ac, dest, freq, at, dur, type, gain) {
  if (!freq || dur <= 0) return;
  try {
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, at);
    var peak = Math.max(0.0001, gain || 0.08);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.06, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(dest);
    o.start(at); o.stop(at + dur + 0.02);
  } catch (e) { }
}

/** 곡 하나를 dur 초만큼 예약 재생한다(미리듣기·내보내기 공용). */
function capBgmSchedule(ac, dest, id, startAt, dur) {
  var t = capBgmOf(id);
  if (!t) return;
  var beat = 60 / t.bpm, bar = beat * 4;
  var root = 261.63 * Math.pow(2, (t.key || 0) / 12);
  var end = startAt + Math.max(1, dur);
  for (var b = 0; startAt + b * bar < end; b++) {
    var bt = startAt + b * bar;
    var ch = t.prog[b % t.prog.length];
    /* 패드(화음) — 마디 전체, 낮은 음량 */
    for (var c = 0; c < ch.length; c++) {
      capBgmNote(ac, dest, capBgmFreq(root, ch[c]), bt, bar * 0.96, 'sine', 0.035);
    }
    /* 베이스 — 1·3박 */
    capBgmNote(ac, dest, capBgmFreq(root, ch[0] - 12), bt, beat * 1.6, 'sine', 0.075);
    capBgmNote(ac, dest, capBgmFreq(root, ch[0] - 12), bt + beat * 2, beat * 1.6, 'sine', 0.06);
    /* 멜로디 — 8분음표 8개 */
    for (var i = 0; i < 8; i++) {
      var semi = t.mel[(b * 8 + i) % t.mel.length];
      if (semi === null || semi === undefined) continue;
      var at = bt + i * (beat / 2);
      if (at >= end) break;
      capBgmNote(ac, dest, capBgmFreq(root, semi), at, beat * 0.42, t.wave, i % 2 === 0 ? 0.085 : 0.06);
      if (t.perc && i % 2 === 0) capBgmNote(ac, dest, capBgmFreq(root, semi + 12), at, beat * 0.12, 'sine', 0.03);
    }
  }
}

/* ---------------- 미리듣기 ---------------- */
var CAP_BGM_PV = { ac: null, id: '', timer: null };

function capBgmPreview(id) {
  capBgmPreviewStop();
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { toast('이 브라우저에서는 미리듣기를 지원하지 않습니다.'); return; }
  var ac = new AC();
  CAP_BGM_PV.ac = ac; CAP_BGM_PV.id = id;
  var master = ac.createGain();
  master.gain.value = 0.9;
  master.connect(ac.destination);
  capBgmSchedule(ac, master, id, ac.currentTime + 0.08, 6.4);
  var btn = $('[data-bgm-pv="' + id + '"]');
  if (btn) { btn.classList.add('on'); btn.textContent = '■'; }
  CAP_BGM_PV.timer = setTimeout(function () { capBgmPreviewStop(); }, 6600);
}

function capBgmPreviewStop() {
  if (CAP_BGM_PV.timer) { clearTimeout(CAP_BGM_PV.timer); CAP_BGM_PV.timer = null; }
  var ac = CAP_BGM_PV.ac;
  CAP_BGM_PV.ac = null;
  if (ac) { try { ac.close(); } catch (e) { } }
  $$('[data-bgm-pv]').forEach(function (b) { b.classList.remove('on'); b.textContent = '▶'; });
}

/* ---------------- 편집 모달 UI ---------------- */
function capBgmHtml(ed) {
  var on = !!ed.bgmOn;
  var pick = ed.bgm || 'sunny';
  var h = '<div class="ce-sec" style="display:flex;align-items:center;gap:8px">공식 BGM' +
    '<span class="muted small">(저작권 걱정 없는 펫코 자체 음원)</span></div>' +
    '<label class="ce-sw"><input type="checkbox" id="ceBgm"' + (on ? ' checked' : '') + '><i></i>' +
    '<span>🎵 펫코 공식 BGM 포함</span></label>' +
    '<div class="v170-bgm" id="ceBgmList"' + (on ? '' : ' hidden') + '>' +
    CAP_BGM.map(function (t) {
      return '<div class="v170-bgm-row' + (t.id === pick ? ' on' : '') + '" data-bgm="' + t.id + '">' +
        '<button type="button" class="v170-bgm-pv" data-bgm-pv="' + t.id + '" aria-label="미리듣기">▶</button>' +
        '<span class="v170-bgm-n"><b>' + esc(t.name) + '</b><i>' + esc(t.desc) + '</i></span>' +
        '<span class="v170-bgm-c">' + (t.id === pick ? '선택됨' : '선택') + '</span></div>';
    }).join('') +
    '<div class="muted small" style="margin-top:4px">원본 소리(음소거 끔)와 함께 깔립니다. 음소거를 켜면 BGM만 남습니다.</div></div>';
  return h;
}

function capBgmBind(isVid) {
  if (!isVid) return;
  var on = $('#ceBgm'), list = $('#ceBgmList');
  if (on) on.onchange = function () {
    if (list) list.hidden = !this.checked;
    if (!this.checked) capBgmPreviewStop();
  };
  $$('[data-bgm-pv]').forEach(function (b) {
    b.onclick = function (e) {
      e.preventDefault(); e.stopPropagation();
      var id = b.getAttribute('data-bgm-pv');
      if (b.classList.contains('on')) capBgmPreviewStop();
      else capBgmPreview(id);
    };
  });
  $$('[data-bgm]').forEach(function (row) {
    row.onclick = function () {
      $$('[data-bgm]').forEach(function (x) { x.classList.remove('on'); });
      row.classList.add('on');
      $$('[data-bgm] .v170-bgm-c').forEach(function (c) { c.textContent = '선택'; });
      var c = $('.v170-bgm-c', row); if (c) c.textContent = '선택됨';
      V170_BGM_PICK = row.getAttribute('data-bgm');
    };
  });
}
var V170_BGM_PICK = 'sunny';

function capBgmPick(id) { V170_BGM_PICK = id || V170_BGM_PICK || 'sunny'; return V170_BGM_PICK; }

/** 내보내기용 오디오 그래프 — BGM (＋원본 소리) 를 한 스트림으로. */
function capBgmExportGraph(vid, edit) {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return { stream: null, close: function () { } };
  var ac; try { ac = new AC(); } catch (e) { return { stream: null, close: function () { } }; }
  var dest = ac.createMediaStreamDestination();
  var master = ac.createGain(); master.gain.value = 0.9; master.connect(dest);
  var used = false;
  if (edit && edit.bgmOn) {
    capBgmSchedule(ac, master, capBgmPick(edit.bgm), ac.currentTime + 0.05, 16);
    used = true;
  }
  if (edit && !edit.mute && vid) {
    try {
      var src = ac.createMediaElementSource(vid);
      var g = ac.createGain(); g.gain.value = 1.0;
      src.connect(g); g.connect(dest);
      used = true;
    } catch (e2) { }
  }
  if (!used) { try { ac.close(); } catch (e3) { } return { stream: null, close: function () { } }; }
  return {
    stream: dest.stream,
    close: function () { try { ac.close(); } catch (e) { } }
  };
}

/* ===== v1.7.0 END ===== */

/* ===== v1.7.3 BEGIN — 사이드바 대분류 · 중분류 · 소분류 3단 메뉴 ===== */
var V173_LS = 'petko_nav_tree_v173';

var V173_MENU = [
  { k: 'today', icon: '🏢', label: '오늘 · 운영', mids: [
    { k: 'today/ops', label: '오늘의 운영', leaves: [
      { nav: 'home', href: '#/home', label: '🏠 내 홈', id: 'sideHome' },
      { nav: 'board', href: '#/board', label: '타임라인 보드' },
      { nav: 'checkin', href: '#/today/checkin', label: '등원 · 퇴원 체크' },
      { nav: 'admit', href: '#/admit', label: '🐶 등원견 배치' },
      { nav: 'tasks', href: '#/tasks', label: '✅ 내 업무' }
    ] },
    { k: 'today/work', label: '근무 · 연차', leaves: [
      { nav: 'shift', href: '#/shift', label: '근무표' },
      { nav: 'shiftme', href: '#/shift/me', label: '내 근무' },
      { nav: 'leave', href: '#/leave/new', label: '연차 신청' },
      { nav: 'sub', href: '#/leave/substitute', label: '대체자 수락' },
      { nav: 'lcheck', href: '#/leave/check', label: '연차 확인', perm: 'lead' },
      { nav: 'att', href: '#/attendance', label: '근태' },
      { nav: 'break', href: '#/break', label: '☕ 직원 휴게' },
      { nav: 'resign', href: '#/resign', label: '퇴직원' },
      { nav: 'supplies', href: '#/supplies', label: '소모품 구매' }
    ] },
    { k: 'today/report', label: '소통 · 보고', leaves: [
      { nav: 'ai', href: '#/ai', label: '코비 AI 비서' },
      { nav: 'chat', href: '#/chat', label: '💬 채팅 · 알림' },
      { nav: 'handover', href: '#/handover', label: '인수인계' },
      { nav: 'form', href: '#/report-form', label: '업무보고 작성', perm: 'report' },
      { nav: 'carenote', href: '#/carenote', label: '🐾 훈련사 케어노트', perm: 'carenote' },
      { nav: 'fstatus', href: '#/report-form/status', label: '제출 현황', perm: 'lead' },
      { nav: 'close', href: '#/report-form/close', label: '마감 Checklist' }
    ] },
    { k: 'today/help', label: '앱 안내', leaves: [
      { nav: 'manual', href: '#/manual', label: '📘 기능 설명서' }
    ] }
  ] },
  { k: 'care', icon: '🐶', label: '등원견 · 케어', mids: [
    { k: 'care/dog', label: '등원견 · 보호자', leaves: [
      { nav: 'dogs', href: '#/dogs', label: '🐶 등원견 · 아이들' },
      { nav: 'owners', href: '#/owners', label: '보호자 연락·출입' },
      { nav: 'bodycheck', href: '#/bodycheck', label: '멍바디' },
      { nav: 'voucher', href: '#/voucher', label: '🎟 바우처 · 회차권' },
      { nav: 'coupon', href: '#/coupon', label: '🏷 인앱 쿠폰' }
    ] },
    { k: 'care/train', label: '훈련 · 배정', leaves: [
      { nav: 'tguide', href: '#/training/guide', label: '🎓 훈련 가이드' },
      { nav: 'training', href: '#/training-plan', label: '🎯 집중 · 재활훈련' },
      { nav: 'assign', href: '#/assign', label: '훈련 배정', perm: 'lead' },
      { nav: 'assignme', href: '#/assign/me', label: '내 배정' }
    ] },
    { k: 'care/store', label: '살롱 · 스토어', leaves: [
      { nav: 'salon', href: '#/salon', label: '✂️ 펫살롱' },
      { nav: 'cart', href: '#/cart', label: '장바구니 · 통합결제' },
      { nav: 'inventory', href: '#/inventory', label: '용품 재고' },
      { nav: 'billing', href: '#/billing', label: '가격 · 견적' }
    ] }
  ] },
  { k: 'media', icon: '🎬', label: '영상 · 미디어', mids: [
    { k: 'media/make', label: '촬영 · 제작', leaves: [
      { nav: 'capture', href: '#/capture', label: '📹 인앱 촬영' },
      { nav: 'capture-drafts', href: '#/capture/drafts', label: '🗂 드래프트 · 편집함' },
      { nav: 'media', href: '#/media/board', label: '▤ 영상피드' }
    ] },
    { k: 'media/ok', label: '승인 · 아카이브', leaves: [
      { nav: 'review', href: '#/media/review', label: '영상 승인함', perm: 'lead' },
      { nav: 'photogenic', href: '#/photogenic', label: '⭐ 포토제닉', perm: 'photo' }
    ] }
  ] },
  { k: 'pickdrop', icon: '🚐', label: '픽드랍 · 위탁', mids: [
    { k: 'pd/run', label: '배차 · 운행', leaves: [
      { nav: 'pickdrop', href: '#/pickdrop', label: '배차 · 라이브맵' },
      { nav: 'pickdrop-tt', href: '#/pickdrop/timetable', label: '운행 타임테이블' },
      { nav: 'pickdrop-drv', href: '#/pickdrop/driver', label: '현장 운행 모드' }
    ] },
    { k: 'pd/space', label: '위탁 관리', leaves: [
      { nav: 'pickdrop-sp', href: '#/pickdrop/spacepet', label: '우주펫 위탁 관리' }
    ] }
  ] },
  { k: 'manage', icon: '⚙️', label: '인사 · 경영', mids: [
    { k: 'mg/hr', label: '인사 · 조직', leaves: [
      { nav: 'org', href: '#/org', label: '조직도' },
      { nav: 'eval', href: '#/eval', label: '인사평가' },
      { nav: 'onboarding', href: '#/onboarding', label: '온보딩 · OJT', perm: 'ojtview' },
      { nav: 'hrcase', href: '#/hrcase', label: '사안평가', perm: 'admin' }
    ] },
    { k: 'mg/shift', label: '근무 운영', leaves: [
      { nav: 'schedule', href: '#/schedule', label: '주간 · 월간 근무배치', perm: 'batch' },
      { nav: 'shiftedit', href: '#/shift/edit', label: '근무표 설정', perm: 'lead' }
    ] },
    { k: 'mg/sys', label: '시스템 · 권한', leaves: [
      { nav: 'approvals', href: '#/approvals', label: '✅ 결재 · 확인', perm: 'exec' },
      { nav: 'exec', href: '#/exec', label: '경영총괄', perm: 'exec' },
      { nav: 'admin', href: '#/admin', label: '경영지원 홈', perm: 'admin' },
      { nav: 'master', href: '#/master', label: '마스터 설계', perm: 'master' }
    ] }
  ] }
];

/* 펼침 상태 — 사용자가 직접 누른 것만 저장한다(자동 펼침은 저장하지 않는다). */
var V173_OPEN = null;
var V173_RENDERED = null;

function v173LoadOpen() {
  if (V173_OPEN) return V173_OPEN;
  V173_OPEN = {};
  try {
    var s = JSON.parse(localStorage.getItem(V173_LS) || '{}');
    if (s && typeof s === 'object') V173_OPEN = s;
  } catch (e) { V173_OPEN = {}; }
  return V173_OPEN;
}
function v173SaveOpen() {
  try { localStorage.setItem(V173_LS, JSON.stringify(V173_OPEN || {})); } catch (e) { }
}
function v173Perm(k) {
  if (!k) return true;
  var u = state.user || {};
  var w = u.write || {};
  var map = { lead: u.canLead, admin: u.canAdmin, master: u.canMaster, exec: u.canExec,
              photo: u.canPhoto, batch: u.canBatch,
              /* ojtview — 신입 본인(내 OJT) 또는 팀장·관리자(신입 OJT 현황)만 */
              report: !!w['보고'], carenote: !!w['케어노트'], ojt: !!w['ojt'],
              ojtview: !!(w['ojt'] || u.canLead || u.canAdmin) };
  return !!map[k];
}
function v173LeafOk(a) {
  var need = a.getAttribute('data-perm') || '';
  if (!need) return true;
  var ks = need.split(' ');
  for (var i = 0; i < ks.length; i++) if (!v173Perm(ks[i])) return false;
  return true;
}
function v173El(k) {
  if (!k) return null;
  var side = document.querySelector('#side');
  if (!side) return null;
  return k.charAt(0) === 't'
    ? side.querySelector('.nv-top[data-t="' + k.slice(2) + '"]')
    : side.querySelector('.nv-mid[data-m="' + k.slice(2) + '"]');
}
/* 클래스만 바꾼다(0ms) — 저장은 하지 않는다. */
function v173Apply(k, on) {
  var el = v173El(k);
  if (!el) return;
  if (on) el.classList.add('open'); else el.classList.remove('open');
  var b = el.querySelector('button[data-nv]');
  if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false');
}
/* 사용자가 직접 누른 펼침/접힘 — 기억한다. */
function v173Toggle(k, on) {
  v173Apply(k, on);
  var o = v173LoadOpen();
  if (on) o[k] = 1; else delete o[k];
  v173SaveOpen();
}
function v173ApplySaved() {
  var o = v173LoadOpen();
  V173_MENU.forEach(function (t) {
    if (o['t:' + t.k]) v173Apply('t:' + t.k, true);
    t.mids.forEach(function (m) { if (o['m:' + m.k]) v173Apply('m:' + m.k, true); });
  });
}

function v173Bind() {
  var side = document.querySelector('#side');
  if (!side) return;
  var bs = side.querySelectorAll('button[data-nv]');
  for (var i = 0; i < bs.length; i++) {
    bs[i].onclick = function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      var k = this.getAttribute('data-nv');
      var el = this.parentNode;
      v173Toggle(k, !(el && el.classList.contains('open')));
    };
  }
}

function v173NavRender(user) {
  var side = document.querySelector('#side');
  if (!side || !user) return;
  if (V173_RENDERED === user && side.querySelector('.nv-top')) { v173NavPrune(); return; }
  V173_RENDERED = user;
  var h = '';
  V173_MENU.forEach(function (t) {
    h += '<div class="nv-top" data-t="' + esc(t.k) + '">' +
      '<button type="button" class="nv-top-h" data-nv="t:' + esc(t.k) + '" aria-expanded="false">' +
        '<span class="nv-ico">' + t.icon + '</span>' +
        '<span class="nv-tx">' + esc(t.label) + '</span>' +
        '<span class="nv-caret">▸</span></button>' +
      '<div class="nv-body">';
    t.mids.forEach(function (m) {
      h += '<div class="nv-mid side-group" data-m="' + esc(m.k) + '">' +
        '<button type="button" class="nv-mid-h" data-nv="m:' + esc(m.k) + '" aria-expanded="false">' +
          '<span class="nv-caret">▸</span><span class="nv-tx">' + esc(m.label) + '</span></button>' +
        '<div class="nv-leaves">';
      m.leaves.forEach(function (l) {
        var at = ' class="nv-leaf" href="' + esc(l.href) + '" data-nav="' + esc(l.nav) + '"' +
                 ' title="' + esc(l.label) + '"';
        if (l.id) at += ' id="' + esc(l.id) + '"';
        if (l.perm) at += ' data-perm="' + esc(l.perm) + '"';
        /* paintShell 이 읽는 기존 속성을 그대로 둔다(권한 로직 이중 안전장치). */
        if (l.perm === 'lead') at += ' data-lead="1"';
        if (l.perm === 'admin') at += ' data-admin="1"';
        if (l.perm === 'master') at += ' data-master="1"';
        if (l.perm === 'photo') at += ' data-photo="1"';
        if (l.perm === 'exec' || l.perm === 'batch') at += ' data-exec="1"';
        h += '<a' + at + '>' + (l.nav === 'ai' ? '<i class="nv-coby" aria-hidden="true"></i>' : '') +
             l.label + '</a>';
      });
      h += '</div></div>';
    });
    h += '</div></div>';
  });
  side.innerHTML = '<div class="nv-tree">' + h + '</div>';
  v173Bind();
  v173ApplySaved();
  v173NavPrune();
}

/* 권한 없는 잎과, 잎이 하나도 남지 않은 중분류·대분류를 숨긴다. */
function v173NavPrune() {
  var side = document.querySelector('#side');
  if (!side) return;
  var leaves = side.querySelectorAll('.nv-leaf'), i;
  for (i = 0; i < leaves.length; i++) leaves[i].hidden = !v173LeafOk(leaves[i]);
  var mids = side.querySelectorAll('.nv-mid');
  for (i = 0; i < mids.length; i++) {
    var ls = mids[i].querySelectorAll('.nv-leaf'), vis = false;
    for (var j = 0; j < ls.length; j++) if (!ls[j].hidden) { vis = true; break; }
    mids[i].hidden = !vis;
  }
  var tops = side.querySelectorAll('.nv-top');
  for (i = 0; i < tops.length; i++) {
    var ms = tops[i].querySelectorAll('.nv-mid'), v2 = false;
    for (var x = 0; x < ms.length; x++) if (!ms[x].hidden) { v2 = true; break; }
    tops[i].hidden = !v2;
  }
  /* 온보딩 메뉴 이름 — 신입 본인에게는 '내 OJT', 팀장·관리자에게는 '신입 OJT 현황' */
  var ob = side.querySelector('.nv-leaf[data-nav="onboarding"]');
  if (ob) {
    var lab = ojtMenuLabel();
    if (ob.textContent !== lab) { ob.textContent = lab; ob.title = lab; }
  }
}

/* 지금 라우트의 잎 하나만 빨간 하이라이트하고, 속한 대분류·중분류만 펼친다.
 * 사용자가 직접 펼쳐 둔 그룹(localStorage)은 건드리지 않는다. */
function v173NavActive(key) {
  var side = document.querySelector('#side');
  if (!side) return;
  var hash = (location.hash || '').split('?')[0];
  var leaves = side.querySelectorAll('.nv-leaf'), i, a, href;
  var pick = null, best = -1;
  var pin = v173LoadOpen();
  var tops = side.querySelectorAll('.nv-top'), mids = side.querySelectorAll('.nv-mid');
  for (i = 0; i < tops.length; i++) {
    var tk = 't:' + tops[i].getAttribute('data-t');
    if (!pin[tk]) v173Apply(tk, false);
  }
  for (i = 0; i < mids.length; i++) {
    var mk = 'm:' + mids[i].getAttribute('data-m');
    if (!pin[mk]) v173Apply(mk, false);
  }
  for (i = 0; i < leaves.length; i++) {
    a = leaves[i]; href = a.getAttribute('href') || '';
    if (!href || a.hidden) continue;
    if (href === hash && href.length > best) { pick = a; best = href.length; }
  }
  if (!pick) {
    for (i = 0; i < leaves.length; i++) {
      a = leaves[i]; href = a.getAttribute('href') || '';
      if (!href || a.hidden) continue;
      if (hash.indexOf(href + '/') === 0 && href.length > best) { pick = a; best = href.length; }
    }
  }
  if (!pick && key) {
    for (i = 0; i < leaves.length; i++) {
      if (!leaves[i].hidden && leaves[i].getAttribute('data-nav') === key) { pick = leaves[i]; break; }
    }
  }
  for (i = 0; i < leaves.length; i++) leaves[i].classList.remove('on');
  if (!pick) return;
  pick.classList.add('on');
  var mid = pick.parentNode && pick.parentNode.parentNode;
  var top = mid && mid.parentNode ? mid.parentNode.parentNode : null;
  if (mid && mid.classList && mid.classList.contains('nv-mid')) v173Apply('m:' + mid.getAttribute('data-m'), true);
  if (top && top.classList && top.classList.contains('nv-top')) v173Apply('t:' + top.getAttribute('data-t'), true);
}

/* 모바일 드로어를 열 때 현재 위치가 보이게 */
function v173NavReveal() {
  var a = document.querySelector('#side .nv-leaf.on');
  if (!a) return;
  try { a.scrollIntoView({ block: 'center' }); } catch (e) { }
}
/* ===== v1.7.3 END ===== */

/* ============================================================
 * v1.7.15 — 🤖 인앱 AI 비서 (하이브리드)
 *  · 엔진: 내장 데이터 비서(키 없이 동작) / Gemini(키 등록 시 자동)
 *  · 화면: #/ai — 엔진 배지 · 직군별 추천 질문 · 대화 · #/… 바로가기 버튼
 *  · 진입: 사이드바 [오늘 · 운영 > 소통 · 보고] + 상단 🤖 버튼(모든 화면)
 * ============================================================ */

var AI = { msgs: null, busy: false, cfg: null, mode: 'auto' };

/* v1.8.2 — 한 번이라도 GEMINI 답변을 받았으면 이 기기에서 '연결됨'으로 본다.
 *  크루 계정은 ai_config_get 이 403 이라 서버 설정을 볼 수 없지만, 실제로는 센터 키로 생성형 답변이 온다. */
function v1715AiEngineSeen() {
  try { return localStorage.getItem('petko_ai_engine_v1') === 'gemini'; } catch (e) { return false; }
}
function v1715AiEngineMark(on) {
  try { localStorage.setItem('petko_ai_engine_v1', on ? 'gemini' : ''); } catch (e) { }
}

/* v1.7.17 — 코비(3D) 아바타. 흰 원형 프레임이 들어 있는 정사각 PNG 를 원형으로 그린다. */
var COBY_SRC = 'icons/coby-assistant.png';
function cobyImg(cls, alt) {
  return '<img class="' + (cls || 'coby-av') + '" src="' + COBY_SRC + '" alt="' +
    (alt || '코비') + '" draggable="false">';
}

function v1715AiLsKey() {
  var uid = (state.user && state.user.staff_id) || 'me';
  return 'petko_ai_log_v1:' + uid;
}
function v1715AiLoad() {
  if (AI.msgs) return AI.msgs;
  AI.msgs = [];
  try {
    var s = JSON.parse(localStorage.getItem(v1715AiLsKey()) || '[]');
    if (s && s.length) AI.msgs = s.slice(-40);
  } catch (e) { AI.msgs = []; }
  return AI.msgs;
}
function v1715AiSave() {
  try { localStorage.setItem(v1715AiLsKey(), JSON.stringify((AI.msgs || []).slice(-40))); } catch (e) { }
}

function v1715AiHashLabel(href) {
  var k = String(href || '').replace(/^#\//, '').replace(/\/+$/, '');
  var map = {
    'admit': '등원견 배치', 'board': '타임라인 보드', 'dogs': '아이들 목록', 'cart': '장바구니·결제',
    'shift': '근무표', 'shift/me': '내 근무', 'leave/new': '연차 신청', 'attendance': '근태',
    'media/review': '영상 승인함', 'media/board': '영상피드', 'report-form': '업무보고',
    'report-form/status': '제출 현황', 'tasks': '내 업무', 'home': '내 홈', 'exec': '경영총괄',
    'org': '조직도', 'pickdrop': '배차·라이브맵', 'pickdrop/timetable': '운행 타임테이블',
    'carenote': '훈련사 케어노트', 'manual': '기능 설명서', 'chat': '채팅·알림', 'eval': '인사평가',
    'today/checkin': '등원·퇴원 체크', 'bodycheck': '멍바디', 'salon': '펫살롱', 'handover': '인수인계'
  };
  return map[k] || k;
}
/* 답변에 적힌 #/… 경로도 버튼으로 만든다(서버 links + 본문 추출). */
function v1715AiExtractLinks(text) {
  var out = [], seen = {}, m;
  var re = /#\/[A-Za-z0-9_\/\-\?=&%.]*/g;
  var s = String(text || '');
  while ((m = re.exec(s))) {
    var h = m[0].replace(/[.,)·]+$/, '');
    if (h.length < 3 || seen[h]) continue;
    seen[h] = 1;
    out.push({ href: h, label: v1715AiHashLabel(h) });
    if (out.length >= 3) break;
  }
  return out;
}
function v1715AiMergeLinks(a, b) {
  var out = [], seen = {};
  (a || []).concat(b || []).forEach(function (l) {
    var h = String((l && l.href) || '');
    if (h.indexOf('#/') !== 0 || seen[h]) return;
    seen[h] = 1;
    out.push({ href: h, label: (l && l.label) || v1715AiHashLabel(h) });
  });
  return out.slice(0, 4);
}

function v1715AiBubble(m) {
  if (m.who === 'me') {
    return '<div class="ai-row me"><div class="ai-b me">' + esc(m.text) + '</div></div>';
  }
  if (m.pending) {
    return '<div class="ai-row"><div class="ai-ava">' + cobyImg() + '</div><div class="ai-b">' +
      '<div class="ai-meta">' + (m.engine === 'gemini' ? 'GEMINI' : '내장 데이터') + '</div>' +
      '<div class="ai-tx ai-wait">답을 만들고 있어요<span class="ai-dots"><i></i><i></i><i></i></span></div></div></div>';
  }
  var links = v1715AiMergeLinks(m.links, v1715AiExtractLinks(m.text));
  return '<div class="ai-row"><div class="ai-ava">' + cobyImg() + '</div>' +
    '<div class="ai-b"><div class="ai-meta">' + (m.engine === 'gemini' ? 'GEMINI' : '내장 데이터') +
    (m.at ? ' · ' + esc(m.at) : '') + '</div>' +
    '<div class="ai-tx">' + esc(m.text) + '</div>' +
    (m.warn ? '<div class="ai-warn">' + esc(m.warn) + '</div>' : '') +
    (links.length ? '<div class="ai-links">' + links.map(function (l) {
      return '<a class="ai-link" href="' + esc(l.href) + '">' + esc(l.label) + ' →</a>';
    }).join('') + '</div>' : '') +
    '</div></div>';
}

function v1715AiPaint() {
  var log = $('#aiLog');
  if (!log) return;
  var msgs = v1715AiLoad();
  var h = '<div class="ai-row"><div class="ai-ava">' + cobyImg() + '</div><div class="ai-b">' +
    '<div class="ai-meta">코비 AI 비서</div><div class="ai-tx">안녕하세요, ' +
    esc((state.user && (state.user.이름 || state.user.호칭)) || '') + '님. 코비입니다. 오늘 센터 데이터부터 화면 사용법·Gemini 키 설정까지 무엇이든 물어보세요.\n' +
    '아래 추천 질문을 눌러도 되고, 궁금한 것을 그대로 적어 주세요.</div></div></div>';
  for (var i = 0; i < msgs.length; i++) h += v1715AiBubble(msgs[i]);
  log.innerHTML = h;
  log.scrollTop = log.scrollHeight;
}

function v1715ProbeKind(p) {
  return (p && p.kind) ? String(p.kind) : '';
}
/** 일시 장애(503·429·네트워크)는 '권한 필요'가 아니다. */
function v1718ProbeTransient(p) {
  if (!p || p.ok) return false;
  var k = v1715ProbeKind(p);
  return k === 'busy' || k === 'quota' || k === 'error';
}
function v1718ProbeClass(p) {
  if (!p) return '';
  if (p.ok) return 'ok';
  return v1718ProbeTransient(p) ? 'warn' : 'bad';
}
function v1718ProbeText(p) {
  if (!p) return '';
  if (p.ok) return p.text || 'Gemini 연결 정상';
  if (v1718ProbeTransient(p)) {
    return '일시적 응답 지연 (' + (p.kind === 'quota' ? '사용량 한도' : '과부하') +
      ') — 자동으로 다시 시도합니다. 키·권한은 정상입니다.';
  }
  return p.text || 'Gemini 호출이 아직 안 됩니다.';
}

function v1715AiBadgePaint(cfg) {
  var el = $('#aiEngine');
  if (!el) return;
  var on = cfg ? !!cfg.connected : v1715AiEngineSeen();
  if (cfg && cfg.connected === false) v1715AiEngineMark(false);
  var probe = (cfg && cfg.probe) || null;
  var broken = !!(on && probe && probe.ok === false);
  /* v1.7.18 — 503·429 같은 일시 장애를 '키 등록·호출 권한 필요'로 보여 주지 않는다.
   *  (2026-12-10 사용자 제보 "인증오류": 503 한 번에 배지가 권한 오류로 바뀌었다) */
  var kind = (probe && probe.kind) || '';
  var transient = broken && (kind === 'busy' || kind === 'quota' || kind === 'error');
  var label;
  if (broken && !transient) label = 'Gemini 키 등록 · 호출 권한 필요';
  else if (transient) label = 'Gemini 연결됨 · 일시적 응답 지연';
  else if (on) label = 'Gemini AI 연결됨';
  else label = '내장 데이터 비서';
  el.className = 'ai-badge' + (on && !broken ? ' on' : (broken ? ' warn' : ''));
  el.innerHTML = '<i></i>' + label;
  var sub = $('#aiTopSub');
  if (sub) sub.textContent = transient
    ? '일시적 응답 지연 — 자동으로 다시 시도합니다(키·권한 정상)'
    : (broken ? ((probe && probe.text) || 'Gemini 호출이 아직 안 됩니다')
              : (on ? 'Gemini ' + (cfg.model || '') + ' · 시트 실데이터를 함께 보냅니다'
                    : '센터 시트 실데이터로 답합니다 · 키 없이 동작'));
  var btn = $('#aiCfg');
  if (btn) btn.hidden = !(cfg && cfg.canManage);
  v1715AiFootPaint(cfg, on);
}

/* v1.8.2 — 하단 안내문구는 연결 상태를 그대로 보여 준다.
 *  (2026-12-11 실사례: Gemini 연결됨인데도 "키를 저장하면 다음 질문부터..." 가 고정 표시) */
function v1715AiFootText(cfg, on) {
  if (typeof on !== 'boolean') on = cfg ? !!cfg.connected : v1715AiEngineSeen();
  var head = '답은 오늘 시트 데이터를 그때그때 읽어 만듭니다';
  if (on) return head + ' · Gemini 연결됨 (생성형 답변)';
  if (cfg && cfg.connected === false) return head + '(응답 캐시 없음). Gemini 키를 저장하면 다음 질문부터 생성형 답변으로 바뀝니다.';
  return head + '(응답 캐시 없음).';
}
function v1715AiFootPaint(cfg, on) {
  var foot = $('#aiFoot');
  if (foot) foot.textContent = v1715AiFootText(cfg, on);
  var sub = $('#aiHSub');
  if (sub) sub.textContent = on
    ? '센터 데이터·화면 안내·문구 초안을 Gemini가 생성형으로 답합니다'
    : '센터 데이터로 바로 답합니다 · 키 없이도 동작합니다';
}

function v1715AiChipsHtml(u) {
  var chips = [
    { q: '오늘 등원견 특이사항 알려줘', mode: 'auto' },
    { q: '오늘 내 근무 알려줘', mode: 'auto' },
    { q: '연차·지각 규정 알려줘', mode: 'auto' }
  ];
  var w = (u && u.write) || {};
  if (w['케어노트']) chips.push({ q: '케어노트 문구 다듬기', mode: 'draft' });
  if (u && (u.canLead || u.canAdmin || u.canExec)) {
    chips.push({ q: '미처리 항목 확인', mode: 'auto' });
    chips.push({ q: '오늘 운영 현황 요약', mode: 'auto' });
  }
  if (u && (u.canAdmin || u.canExec)) chips.push({ q: '보호자 응대 초안 써줘', mode: 'reply' });
  return chips.map(function (c) {
    return '<button type="button" class="ai-chip" data-q="' + esc(c.q) + '" data-mode="' + esc(c.mode) + '">' + esc(c.q) + '</button>';
  }).join('');
}

function v1715AiSend(text, mode) {
  text = String(text || '').trim();
  if (!text) return;
  if (AI.busy) { toast('답변을 준비하고 있어요.'); return; }
  AI.busy = true;
  AI.mode = mode || 'auto';
  var msgs = v1715AiLoad();
  msgs.push({ who: 'me', text: text, at: nowHM() });
  var idx = msgs.push({ who: 'ai', pending: true, engine: 'builtin' }) - 1;
  v1715AiSave();
  v1715AiPaint();
  var sendBtn = $('#aiSend');
  if (sendBtn) sendBtn.disabled = true;
  api('ai_ask', { prompt: text, mode: AI.mode }).then(function (d) {
    msgs[idx] = { who: 'ai', text: d.answer || '(빈 답변)', engine: d.engine || 'builtin',
                  links: d.links || [], warn: d.warn || '', at: nowHM() };
    if (d.engine === 'gemini') {
      v1715AiEngineMark(true);
      AI.cfg = AI.cfg || {};
      AI.cfg.connected = true; AI.cfg.engine = 'gemini';
      if (d.model) AI.cfg.model = d.model;
      v1715AiBadgePaint(AI.cfg);
    }
  }).catch(function (e) {
    msgs[idx] = { who: 'ai', text: '답을 가져오지 못했습니다. ' + (e && e.message ? e.message : '') +
      '\n잠시 뒤 다시 시도해 주세요.', engine: 'builtin', links: [], at: nowHM() };
  }).then(function () {
    AI.busy = false;
    v1715AiSave();
    v1715AiPaint();
    var b = $('#aiSend');
    if (b) b.disabled = false;
    var inp = $('#aiIn');
    if (inp) { try { inp.focus(); } catch (e2) { } }
  });
}

function v1715AiCfgOpen() {
  api('ai_config_get').then(function (d) {
    AI.cfg = d;
    v1715AiBadgePaint(d);
    var models = (d.models || ['gemini-2.5-flash']);
    var m = modal(
      '<div class="card-t"><span class="dot"></span>Gemini API 키</div>' +
      '<div class="ai-cfg-st">' + (d.connected
        ? '<span class="ai-on">연결됨</span> · <code>' + esc(d.masked) + '</code> · ' + esc(d.model) +
          (d.savedAt ? ' · ' + esc(d.savedAt) : '')
        : '<span class="ai-off">미등록</span> — 지금은 내장 데이터 비서로 동작합니다.') + '</div>' +
      '<div class="muted small" style="margin:8px 0 10px;line-height:1.55">' +
      'Google AI Studio(aistudio.google.com/apikey)에서 발급한 키를 붙여 넣으세요.<br>' +
      '저장하면 <b>재배포나 캐시 대기 없이 다음 질문부터 바로</b> Gemini가 답합니다. 키는 서버(Apps Script 속성)에만 저장되고 화면에는 마스킹해서 보입니다.</div>' +
      '<label class="f"><input class="inp" id="aiKeyIn" type="password" placeholder="AIza…" autocomplete="off" spellcheck="false"></label>' +
      '<label class="f" style="margin-top:8px"><select class="inp" id="aiModelSel">' +
      models.map(function (x) { return '<option value="' + esc(x) + '"' + (x === d.model ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') +
      '</select></label>' +
      '<div class="row" style="margin-top:12px;gap:6px;flex-wrap:wrap">' +
      '<button class="btn primary" id="aiKeySave">저장</button>' +
      '<button class="btn ghost" id="aiKeyModel">모델만 변경</button>' +
      '<button class="btn ghost" id="aiKeyDel">키 삭제</button>' +
      '<button class="btn ghost" id="aiKeyClose">닫기</button></div>' +
      '<div class="ai-probe' + v1718ProbeClass(d.probe) + '" id="aiCfgProbe"' +
      (d.probe ? '' : ' hidden') + '>' + esc(v1718ProbeText(d.probe)) + '</div>', 'ai-modal');
    function done(dd, msg) {
      AI.cfg = dd; v1715AiBadgePaint(dd);
      toast(msg);
      var p = dd && dd.probe;
      if (p && !p.ok) {
        var line = document.querySelector('#aiCfgProbe');
        if (line) {
          line.hidden = false;
          line.textContent = v1718ProbeText(p);
          line.className = 'ai-probe ' + v1718ProbeClass(p);
        }
      } else if (p && p.ok) {
        var okLine = document.querySelector('#aiCfgProbe');
        if (okLine) { okLine.hidden = false; okLine.textContent = 'Gemini 연결 확인됨 — 다음 질문부터 생성형으로 답합니다.'; okLine.className = 'ai-probe ok'; }
      }
    }
    $('#aiKeySave').onclick = function () {
      var key = ($('#aiKeyIn').value || '').trim();
      if (!key) { toast('API 키를 입력해 주세요.'); return; }
      var model = $('#aiModelSel').value;
      api('ai_config_set', { op: 'save', key: key, model: model }).then(function (dd) {
        done(dd, '저장되었습니다 — 다음 질문부터 Gemini가 답합니다.');
        closeModal();
      }).catch(function () { });
    };
    $('#aiKeyModel').onclick = function () {
      api('ai_config_set', { op: 'model', model: $('#aiModelSel').value }).then(function (dd) {
        done(dd, '모델을 ' + dd.model + ' 로 바꿨습니다.');
      }).catch(function () { });
    };
    $('#aiKeyDel').onclick = function () {
      if (!window.confirm('저장된 Gemini API 키를 삭제할까요? 삭제하면 내장 데이터 비서로 돌아갑니다.')) return;
      api('ai_config_set', { op: 'delete' }).then(function (dd) {
        done(dd, '키를 삭제했습니다 — 내장 데이터 비서로 동작합니다.');
        closeModal();
      }).catch(function () { });
    };
    $('#aiKeyClose').onclick = function () { closeModal(); };
  }).catch(function () { });
}

function viewAi() {
  var u = state.user || {};
  var v = $('#view');
  v.innerHTML =
    '<div class="page-h ai-h">' +
      '<div class="ai-h-l">' + cobyImg('ai-h-av', '코비 AI 비서') +
        '<div class="ai-h-tx"><h1>코비 AI 비서</h1>' +
        '<div class="sub" id="aiHSub">센터 데이터·화면 안내·문구 초안을 코비가 답합니다</div></div>' +
      '</div>' +
      '<div class="right"><button class="btn sm ghost" id="aiNew" title="대화 지우기">↺ 새 대화</button></div>' +
    '</div>' +
    '<div class="card ai-top">' +
      '<div class="ai-top-l"><span id="aiEngine" class="ai-badge"><i></i>확인 중</span>' +
      '<span class="ai-top-s" id="aiTopSub">엔진 상태를 확인하고 있어요</span></div>' +
      '<div class="ai-top-r"><button class="btn sm ghost" id="aiCfg" hidden>⚙ API 키 설정</button></div>' +
    '</div>' +
    '<div class="card ai-card">' +
      '<div class="ai-log" id="aiLog"></div>' +
      '<div class="ai-chips" id="aiChips">' + v1715AiChipsHtml(u) + '</div>' +
      '<div class="ai-in-row">' +
        '<input class="inp ai-in" id="aiIn" placeholder="예) 오늘 등원견 특이사항 알려줘" autocomplete="off" enterkeyhint="send">' +
        '<button class="btn primary ai-send" id="aiSend">전송</button>' +
      '</div>' +
    '</div>' +
    '<div class="muted small ai-foot" id="aiFoot">답은 오늘 시트 데이터를 그때그때 읽어 만듭니다(응답 캐시 없음).</div>';

  v1715AiPaint();
  v1715AiBadgePaint(AI.cfg);
  var inp = $('#aiIn'), send = $('#aiSend');
  if (send) send.onclick = function () {
    var t = inp ? inp.value : '';
    if (inp) inp.value = '';
    v1715AiSend(t, 'auto');
  };
  if (inp) {
    inp.onkeydown = function (e) {
      if (e && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        var t = inp.value; inp.value = '';
        v1715AiSend(t, 'auto');
      }
    };
    try { if (window.innerWidth >= 820) inp.focus(); } catch (e3) { }
  }
  $$('#aiChips .ai-chip').forEach(function (b) {
    b.onclick = function () { v1715AiSend(b.getAttribute('data-q'), b.getAttribute('data-mode') || 'auto'); };
  });
  var nb = $('#aiNew');
  if (nb) nb.onclick = function () {
    if (!window.confirm('이 기기에 저장된 대화를 지울까요?')) return;
    AI.msgs = []; v1715AiSave(); v1715AiPaint(); toast('새 대화를 시작합니다.');
  };
  var cb = $('#aiCfg');
  if (cb) cb.onclick = v1715AiCfgOpen;
  /* 엔진 상태는 화면을 열 때마다 서버(스크립트 속성)에서 새로 읽는다 — 키 등록 즉시 반영. */
  api('ai_config_get').then(function (d) {
    AI.cfg = d;
    if (d && d.connected) v1715AiEngineMark(true);
    v1715AiBadgePaint(d);
  }).catch(function () {
    /* 크루 계정은 키 설정을 볼 수 없다 — 내장 엔진으로 표시 */
    if (!v1715AiEngineSeen()) {
      var el = $('#aiEngine');
      if (el) { el.className = 'ai-badge'; el.innerHTML = '<i></i>내장 데이터 비서'; }
      var sub = $('#aiTopSub');
      if (sub) sub.textContent = '센터 시트 실데이터로 답합니다 · 키 없이 동작';
    }
    v1715AiFootPaint(null, v1715AiEngineSeen());
  });
}

/* 상단 🤖 버튼 — 로그인한 모든 화면에서 바로 진입 */
function v1715AiInit() {
  var right = document.querySelector('.hdr-right');
  if (right && !document.querySelector('#btnAi')) {
    var b = document.createElement('button');
    b.id = 'btnAi'; b.type = 'button'; b.className = 'hdr-ai';
    b.title = '코비 AI 비서'; b.setAttribute('aria-label', '코비 AI 비서');
    b.innerHTML = cobyImg('coby-av-hdr', '코비 AI 비서');
    b.onclick = function () { location.hash = '#/ai'; };
    var bell = document.querySelector('#btnBell');
    if (bell && bell.parentNode === right) right.insertBefore(b, bell);
    else right.insertAdjacentHTML('afterbegin', '<button id="btnAi" type="button" class="hdr-ai" ' +
      'title="코비 AI 비서" aria-label="코비 AI 비서">' + cobyImg('coby-av-hdr', '코비 AI 비서') + '</button>');
    var nb = document.querySelector('#btnAi');
    if (nb) nb.onclick = function () { location.hash = '#/ai'; };
  }
  v1715AiSync();
}
function v1715AiSync() {
  var b = document.querySelector('#btnAi');
  if (!b) return;
  var h = location.hash || '';
  var hide = !state.token || h.indexOf('#/login') === 0 || h.indexOf('#/setup') === 0 ||
    /^#\/(quote|guardian|consent|pay)\//.test(h);
  b.hidden = !!hide;
}

/* 스스로 초기화한다(기존 초기화 블록을 건드리지 않아 다른 작업과 병렬로 안전). */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('DOMContentLoaded', function () {
    try { v1715AiInit(); } catch (e) { }
  });
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('hashchange', function () {
    try { v1715AiSync(); } catch (e) { }
  });
}
