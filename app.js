/* AI 비서실 대시보드 — 비밀값 없음. 로그인 세션은 sessionStorage 에만. */
(function () {
  'use strict';

  var cfg = window.AI_OFFICE_CONFIG || {};
  var BASE = String(cfg.RELAY_BASE_URL || '').replace(/\/+$/, '');
  var CLIENT_ID = String(cfg.GOOGLE_CLIENT_ID || '');
  var placeholder = function (v) { return !v || /YOUR-|your-|example\.com|xxx/i.test(v); };
  var CONFIG_READY = !placeholder(BASE) && !placeholder(CLIENT_ID);

  var SS = window.sessionStorage;
  var MEMBERS = {
    pickle: { key: 'pickle', name: '레이지', avatar: '레', cls: 'pickle' },
    claude: { key: 'claude', name: '클로드', avatar: '클', cls: 'claude' },
    muse: { key: 'muse', name: '뮤즈', avatar: '뮤', cls: 'muse' }
  };
  var TARGET_MEMBER = { '레이지': 'pickle', '클로드': 'claude', '뮤즈': 'muse' };
  var SOURCE_MEMBER = { pickle: 'pickle', claude: 'claude', 'agent-room': 'muse', web: 'muse', muse: 'muse' };

  var state = {
    token: SS.getItem('ai_office_token') || '',
    user: readJSON('ai_office_user') || null,
    tab: 'orders',
    target: SS.getItem('ai_office_target') || '레이지',
    mode: SS.getItem('ai_office_mode') || 'one',
    turns: Number(SS.getItem('ai_office_turns') || 4),
    items: [],
    acked: new Set(readJSON('ai_office_acked') || []),
    compact: false,
    ordersTimer: null,
    roomTimer: null,
    busy: false
  };

  function readJSON(key) {
    try { return JSON.parse(SS.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  /* ------------------------------------------------------------- API */
  function api(path, options) {
    options = options || {};
    var headers = { Accept: 'application/json' };
    if (options.body) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    return fetch(BASE + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    }).then(function (res) {
      if (res.status === 401) {
        signOut('로그인이 만료됐어요. 다시 로그인해 주세요.');
        throw new Error('unauthorized');
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var detail = data && data.detail;
          if (res.status === 429) detail = '요청이 너무 잦아요. 잠시 뒤 다시 시도합니다.';
          throw new Error(detail || ('요청 실패 (' + res.status + ')'));
        }
        return data;
      });
    }, function () {
      throw new Error('릴레이에 연결하지 못했어요. Render가 잠들었다면 첫 요청이 30초쯤 걸립니다.');
    });
  }

  /* ------------------------------------------------------------ 토스트 */
  var toastTimer = null;
  function toast(message) {
    var node = $('toast');
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.classList.remove('show'); }, 2600);
  }

  /* ------------------------------------------------------------ 로그인 */
  function showLogin(message) {
    $('login-screen').classList.remove('hidden');
    $('app').classList.add('hidden');
    $('login-message').textContent = message || '';
  }

  function signOut(message) {
    state.token = '';
    state.user = null;
    SS.removeItem('ai_office_token');
    SS.removeItem('ai_office_user');
    stopPolling();
    showLogin(message || '');
  }

  function enterApp() {
    $('login-screen').classList.add('hidden');
    $('app').classList.remove('hidden');
    if (state.user && state.user.email) {
      $('header-sub').textContent = '재인 대표의 비서실 · ' + state.user.email;
    }
    applyTarget(state.target);
    applyMode(state.mode, true);
    selectTab(state.tab);
    startPolling();
    refreshFeed().catch(function (e) { toast(e.message); });
  }

  function onCredential(response) {
    $('login-message').textContent = '확인 중…';
    api('/api/auth/google', { method: 'POST', body: { credential: response.credential } })
      .then(function (data) {
        state.token = data.session_token;
        state.user = { email: data.email, name: data.name };
        SS.setItem('ai_office_token', data.session_token);
        SS.setItem('ai_office_user', JSON.stringify(state.user));
        $('login-message').textContent = '';
        enterApp();
      })
      .catch(function (e) { $('login-message').textContent = e.message; });
  }

  function initGoogle() {
    if (!CONFIG_READY) {
      $('setup-hint').classList.remove('hidden');
      $('google-btn').classList.add('hidden');
      return;
    }
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      setTimeout(initGoogle, 300);
      return;
    }
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: onCredential,
      auto_select: false,
      cancel_on_tap_outside: true
    });
    window.google.accounts.id.renderButton($('google-btn'), {
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text: 'signin_with',
      locale: 'ko',
      logo_alignment: 'left',
      width: 280
    });
  }

  /* -------------------------------------------------------------- 탭 */
  function selectTab(name) {
    state.tab = name;
    $('tab-orders').classList.toggle('active', name === 'orders');
    $('tab-room').classList.toggle('active', name === 'room');
    $('tab-orders').setAttribute('aria-selected', name === 'orders' ? 'true' : 'false');
    $('tab-room').setAttribute('aria-selected', name === 'room' ? 'true' : 'false');
    $('panel-orders').classList.toggle('hidden', name !== 'orders');
    $('panel-room').classList.toggle('hidden', name !== 'room');
    if (name === 'room') scrollFeedToEnd();
  }

  /* ------------------------------------------------------- 지시 대상 */
  function applyTarget(target) {
    state.target = target;
    SS.setItem('ai_office_target', target);
    var buttons = document.querySelectorAll('.target');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-target') === target;
      buttons[i].classList.toggle('active', on);
      buttons[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
    $('order-input').placeholder = target + '에게 한 번 물어볼 일을 적어 주세요';
  }

  /* ------------------------------------------------- 보내기 방식/턴 */
  function applyMode(mode, initial) {
    state.mode = mode;
    SS.setItem('ai_office_mode', mode);
    var buttons = document.querySelectorAll('.mode-btn');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('active', buttons[i].getAttribute('data-mode') === mode);
    }
    $('turns-pills').classList.toggle('hidden', mode !== 'meeting');
    applyTurns(state.turns);
    if (initial || mode === 'one') {
      $('chat-input').placeholder = '레이지에게 한 번 물어볼 일을 적어 주세요';
      $('mode-hint').textContent = '한 번 묻고 한 번 답합니다.';
    }
  }

  function applyTurns(turns) {
    state.turns = turns;
    SS.setItem('ai_office_turns', String(turns));
    var pills = document.querySelectorAll('.pill');
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.toggle('active', Number(pills[i].getAttribute('data-turns')) === turns);
    }
    if (state.mode === 'meeting') {
      $('chat-input').placeholder = '회의로 돌릴 안건을 적어 주세요';
      $('mode-hint').textContent = '자동 회의 ' + turns + '턴 · 뮤즈 → 레이지 → 클로드 순서로 이어집니다.';
    }
  }

  /* ----------------------------------------------------------- 렌더 */
  function timeLabel(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours();
    var m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function rootOf(item) {
    if (item.root_message) return item.root_message;
    return String(item.message || '')
      .replace(/^\[자동 회의 \d+\/\d+\][^\n]*\n?/, '')
      .replace(/^· (뮤즈|레이지|클로드|상대) 직전 답변:[\s\S]*$/m, '')
      .replace(/^· 처음 요청: /m, '')
      .trim();
  }

  function userBubble(text, pill) {
    var row = el('div', 'msg-row right');
    var wrap = el('div', 'bubble-wrap');
    var bubble = el('div', 'bubble user');
    if (pill) bubble.appendChild(el('span', 'bubble-pill', pill));
    bubble.appendChild(document.createTextNode(text));
    wrap.appendChild(bubble);
    row.appendChild(wrap);
    return row;
  }

  function agentBubble(member, text, pill) {
    var row = el('div', 'msg-row left');
    row.appendChild(el('span', 'bubble-avatar av-' + member.key, member.avatar));
    var wrap = el('div', 'bubble-wrap');
    wrap.appendChild(el('span', 'bubble-name', member.name));
    var bubble = el('div', 'bubble ' + member.cls);
    if (pill) bubble.appendChild(el('span', 'bubble-pill', pill));
    bubble.appendChild(document.createTextNode(text));
    wrap.appendChild(bubble);
    row.appendChild(wrap);
    return row;
  }

  function meetingBadge(item, member, done) {
    var badge = el('div', 'meeting-badge' + (done ? ' done' : ''));
    badge.textContent = '🤝 회의 ' + item.turn_index + '/' + item.max_turns + ' · ' +
      member.name + (done ? ' 답변' : '에게 전달 중');
    return badge;
  }

  function statusLine(member) {
    var line = el('div', 'status-line');
    line.appendChild(el('span', 'dot'));
    line.appendChild(document.createTextNode('다음 답변을 기다려요' + (member ? ' · ' + member.name : '')));
    return line;
  }

  function renderFeed() {
    var feed = $('chat-feed');
    if (!state.items.length) {
      feed.innerHTML = '';
      var empty = el('div', 'empty-room');
      empty.appendChild(el('strong', null, '아직 대화가 없습니다'));
      empty.appendChild(document.createTextNode('아래에서 1회 질문을 보내거나, 🤝 자동 회의를 켜서 안건을 던져 보세요.'));
      feed.appendChild(empty);
      return;
    }

    feed.innerHTML = '';
    feed.classList.toggle('compact', state.compact);

    if (state.compact) {
      state.items.forEach(function (item) {
        var member = MEMBERS[SOURCE_MEMBER[item.source] || 'pickle'];
        var row = el('div', 'compact-row');
        row.appendChild(el('span', 'turn', item.max_turns > 1 ? '회의 ' + item.turn_index + '/' + item.max_turns : '1회'));
        row.appendChild(el('span', 'who', item.origin === 'meeting' && item.turn_index === 1 ? '재인' : member.name));
        var text = item.reply ? item.reply : (item.origin === 'meeting' ? '…' : item.message);
        row.appendChild(el('span', 'txt', String(text || '').replace(/\s+/g, ' ')));
        feed.appendChild(row);
      });
      return;
    }

    state.items.forEach(function (item) {
      var member = MEMBERS[SOURCE_MEMBER[item.source] || 'pickle'];
      var isMeeting = Number(item.max_turns) > 1;

      if (!isMeeting) {
        feed.appendChild(userBubble(item.message, null));
        if (item.reply) feed.appendChild(agentBubble(member, item.reply, '답변'));
        return;
      }

      if (item.turn_index === 1) {
        feed.appendChild(userBubble(rootOf(item), '회의 1/' + item.max_turns));
        if (item.reply) feed.appendChild(agentBubble(member, item.reply, null));
        return;
      }

      feed.appendChild(meetingBadge(item, member, item.status === 'done'));
      if (item.reply) feed.appendChild(agentBubble(member, item.reply, null));
    });

    var pending = state.items.filter(function (i) { return i.status === 'pending'; });
    if (pending.length) {
      var last = pending[pending.length - 1];
      feed.appendChild(statusLine(MEMBERS[SOURCE_MEMBER[last.source] || 'pickle']));
    }
    scrollFeedToEnd();
  }

  function scrollFeedToEnd() {
    var feed = $('chat-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;
  }

  function renderOrders() {
    var list = $('orders-list');
    var orders = state.items.filter(function (i) { return Number(i.max_turns) === 1; }).slice().reverse();
    $('orders-count').textContent = String(orders.length);
    list.innerHTML = '';
    if (!orders.length) {
      list.appendChild(el('p', 'order-pending', '아직 보낸 지시가 없습니다. 위에서 대상을 고르고 한 줄 적어 보세요.'));
      return;
    }
    orders.forEach(function (item) {
      var member = MEMBERS[SOURCE_MEMBER[item.source] || 'pickle'];
      var card = el('div', 'order-card');

      var top = el('div', 'order-top');
      var who = el('div', 'order-who');
      who.appendChild(el('span', 'mini-avatar av-' + member.key, member.avatar));
      who.appendChild(document.createTextNode(member.name));
      top.appendChild(who);
      var chip = el('span', 'chip ' + (item.status === 'done' ? 'done' : 'wait'),
        item.status === 'done' ? '도착' : '대기 중');
      top.appendChild(chip);
      card.appendChild(top);

      card.appendChild(el('p', 'order-msg', item.message));
      if (item.reply) card.appendChild(el('p', 'order-reply', item.reply));
      else card.appendChild(el('p', 'order-pending', '답변을 기다리는 중입니다…'));
      card.appendChild(el('div', 'order-time', timeLabel(item.created_at)));

      list.appendChild(card);
    });
  }

  function ackVisibleReplies() {
    var ids = state.items
      .filter(function (i) { return i.status === 'done' && i.reply && !state.acked.has(i.id); })
      .map(function (i) { return i.id; });
    if (!ids.length) return;
    ids.forEach(function (id) { state.acked.add(id); });
    SS.setItem('ai_office_acked', JSON.stringify(Array.from(state.acked).slice(-300)));
    api('/api/muse-chat/ack', { method: 'POST', body: { ids: ids } }).catch(function () {});
  }

  /* ----------------------------------------------------------- 동기화 */
  function refreshFeed() {
    return api('/api/agent-chat/feed?limit=100').then(function (data) {
      state.items = data.items || [];
      renderFeed();
      renderOrders();
      if (state.tab === 'orders') ackVisibleReplies();
      $('room-sync').textContent = '마지막 동기화 ' + timeLabel(new Date().toISOString());
    });
  }

  function startPolling() {
    stopPolling();
    state.ordersTimer = setInterval(function () {
      if (document.hidden || state.tab !== 'orders') return;
      refreshFeed().catch(function () {});
    }, 25000);
    state.roomTimer = setInterval(function () {
      if (document.hidden || state.tab !== 'room') return;
      refreshFeed().catch(function () {});
    }, 28000);
  }

  function stopPolling() {
    clearInterval(state.ordersTimer);
    clearInterval(state.roomTimer);
    state.ordersTimer = null;
    state.roomTimer = null;
  }

  /* ----------------------------------------------------------- 보내기 */
  function sendOrder() {
    var input = $('order-input');
    var message = input.value.trim();
    if (!message || state.busy) return;
    state.busy = true;
    $('order-send').disabled = true;
    api('/api/muse-chat/send', {
      method: 'POST',
      body: { message: message, target: state.target, meeting_turns: 1 }
    }).then(function () {
      input.value = '';
      toast(state.target + '에게 보냈어요');
      return refreshFeed();
    }).catch(function (e) {
      toast(e.message);
    }).then(function () {
      state.busy = false;
      $('order-send').disabled = false;
    });
  }

  function sendChat() {
    var input = $('chat-input');
    var message = input.value.trim();
    if (!message || state.busy) return;
    var meeting = state.mode === 'meeting';
    state.busy = true;
    $('chat-send').disabled = true;
    api('/api/muse-chat/send', {
      method: 'POST',
      body: meeting
        ? { message: message, meeting_turns: state.turns }
        : { message: message, meeting_turns: 1 }
    }).then(function () {
      input.value = '';
      toast(meeting ? state.turns + '턴 회의를 시작했어요' : '질문을 보냈어요');
      return refreshFeed();
    }).catch(function (e) {
      toast(e.message);
    }).then(function () {
      state.busy = false;
      $('chat-send').disabled = false;
    });
  }

  /* ------------------------------------------------------------- 정리 */
  function toggleTidy() {
    state.compact = !state.compact;
    $('tidy-btn').textContent = state.compact ? '되돌리기' : '정리';
    renderFeed();
  }

  /* ------------------------------------------------------------- 이벤트 */
  function bind() {
    $('tab-orders').addEventListener('click', function () { selectTab('orders'); refreshFeed().catch(function () {}); });
    $('tab-room').addEventListener('click', function () { selectTab('room'); refreshFeed().catch(function () {}); });

    var targets = document.querySelectorAll('.target');
    for (var i = 0; i < targets.length; i++) {
      targets[i].addEventListener('click', function () { applyTarget(this.getAttribute('data-target')); });
    }

    var modes = document.querySelectorAll('.mode-btn');
    for (var j = 0; j < modes.length; j++) {
      modes[j].addEventListener('click', function () { applyMode(this.getAttribute('data-mode')); });
    }

    var pills = document.querySelectorAll('.pill');
    for (var k = 0; k < pills.length; k++) {
      pills[k].addEventListener('click', function () { applyTurns(Number(this.getAttribute('data-turns'))); });
    }

    $('order-send').addEventListener('click', sendOrder);
    $('chat-send').addEventListener('click', sendChat);
    $('tidy-btn').addEventListener('click', toggleTidy);
    $('logout-btn').addEventListener('click', function () { signOut(''); });

    $('order-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendOrder(); }
    });
    $('chat-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.token) refreshFeed().catch(function () {});
    });
  }

  /* --------------------------------------------------------------- 시작 */
  function boot() {
    bind();
    initGoogle();
    if (!state.token) { showLogin(''); return; }
    api('/api/auth/me').then(function (data) {
      state.user = { email: data.email, name: data.name };
      enterApp();
    }).catch(function () {
      if (state.token) showLogin('다시 로그인해 주세요.');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
