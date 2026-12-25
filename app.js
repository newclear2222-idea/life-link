(() => {
  const C = self.LIFELINK || {}, $ = (id) => document.getElementById(id);
  const live = !!(C.url && C.key), open = live || C.preview, PAGE = 30;
  const DONG = window.SEOUL_DONG, OTHER = ['경기','인천','강원','충북','충남','대전','세종','전북','전남','광주','경북','경남','대구','울산','부산','제주','해외'];
  const AGES = ['14~19세','20대','30대','40대','50대','60대','70대 이상'];
  const mem = {
    get(k) { try { return localStorage.getItem('ll-' + k); } catch { return null; } },
    set(k, v) { try { v ? localStorage.setItem('ll-' + k, v) : localStorage.removeItem('ll-' + k); } catch {} },
  };
  const say = (id, t) => { $(id).textContent = t; $(id).hidden = !t; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  async function call(path, body) {
    let r, data = null;
    try {
      r = await fetch(C.url.replace(/\/$/, '') + '/rest/v1/' + path, {
        method: body ? 'POST' : 'GET', headers: { apikey: C.key, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
      });
      const t = await r.text(); data = t ? JSON.parse(t) : null;
    } catch { throw new Error('지금은 연결이 안 됩니다. 잠시 뒤 다시 해 주세요.'); }
    // P0001은 schema.sql이 사람에게 보이려고 쓴 안내 문장입니다.
    if (!r.ok) throw new Error(data && data.code === 'P0001' ? data.message : '지금은 연결이 안 됩니다. 잠시 뒤 다시 해 주세요.');
    if (data && data.error) throw new Error(data.error);
    return data;
  }
  let token = live ? mem.get('token') : null, me = '', maker = false, mine = new Set(), liked = new Set();
  const COLS = 'select=id,parent,nick,body,likes,maker,created_at', rpc = (f, b) => call('rpc/' + f, b);
  const server = {
    async list(kind, before) {
      const posts = await call(`posts?${COLS}&kind=eq.${kind}&parent=is.null&order=id.desc&limit=${PAGE}${before ? '&id=lt.' + before : ''}`);
      const replies = posts.length ? await call(`posts?${COLS}&parent=in.(${posts.map((p) => p.id)})&order=id.asc`) : [];
      return posts.map((p) => ({ ...p, replies: replies.filter((r) => r.parent === p.id) }));
    },
    count: () => rpc('join_count', {}),
    join: (f) => rpc('join_us', { p_nick: f.nick, p_pw: f.pw, p_area: f.area, p_dong: f.dong, p_age: f.age, p_help: f.help }),
    login: (nick, pw) => rpc('log_in', { p_nick: nick, p_pw: pw }),
    logout: () => rpc('log_out', { p_token: token }),
    leave: () => rpc('leave_us', { p_token: token }),
    state: () => rpc('my_state', { p_token: token }),
    hide: (id) => rpc('hide_post', { p_token: token, p_id: id }),
    ban: (id) => rpc('ban_writer', { p_token: token, p_post: id }),
    unban: (id) => rpc('unban', { p_token: token, p_member: id }),
    admin: () => rpc('admin_state', { p_token: token }),
    pushKey: () => rpc('push_public', {}),
    pushOn: (e) => rpc('push_on', { p_token: token, p_endpoint: e }),
    pushOff: (e) => rpc('push_off', { p_endpoint: e }),
    pushNew: (body, danger) => rpc('push_new', { p_token: token, p_body: body, p_danger: danger }),
    async relay(body) {
      let r, d;
      try { r = await fetch(C.url.replace(/\/$/, '') + '/functions/v1/push', { method: 'POST', headers: { apikey: C.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...body }) }); d = await r.json(); }
      catch { throw new Error('알림 보내는 기능에 연결하지 못했습니다.'); }
      if (!r.ok || d.error) throw new Error(d.error || '알림 보내는 기능에 연결하지 못했습니다.');
      return d;
    },
    seen: () => rpc('mark_seen', { p_token: token }),
    write: (kind, body, parent) => rpc('write_post', { p_token: token, p_kind: kind, p_body: body, p_parent: parent }),
    del: (id) => rpc('delete_post', { p_token: token, p_id: id }),
    like: (id, on) => rpc('like_post', { p_token: token, p_id: id, p_on: on }),
  };
  // 미리보기: 아무것도 저장하지 않습니다. 새로고침하면 사라집니다.
  let seq = 10, n0 = 0; const likes = {};
  const demo = {
    list: async (kind, before) => before || kind !== 'talk' ? [] : [{ id: 1, nick: '만든 사람', maker: true, likes: 0, body: 'AI 공격도 무섭지만, 말 나온 김에 일자리와 경제 이야기도 해 볼까요? 여러분은 뭐가 제일 걱정되세요?', replies: [] }],
    count: async () => n0, join: async (f) => { n0++; return { token: 'demo', nick: f.nick }; },
    login: async (nick) => ({ token: 'demo', nick }), logout: async () => null, leave: async () => { n0 = Math.max(0, n0 - 1); },
    state: async () => ({ nick: me, maker: true, news: [], mine: [...mine], liked: [...liked] }), seen: async () => null, pushKey: async () => null, hide: async () => null, ban: async () => null, unban: async () => null, admin: async () => ({ today: n0, areas: [], members: [], banned: [] }),
    write: async (kind, body, parent) => ({ id: ++seq, parent, nick: me, body, likes: 0 }), del: async () => null,
    like: async (id, on) => (likes[id] = (likes[id] || 0) + (on ? 1 : -1)),
  };
  const api = live ? server : demo;
  const needMe = (box) => { box.replaceChildren('글을 쓰거나 공감하려면 별명이 있어야 합니다. ', Object.assign(el('a', '', '함께하기'), { href: '#join' })); box.hidden = false; };

  // 게시판
  const redraw = new Set();
  // 두 번 눌러야 실행되는 작은 버튼
  function act(name, ask, can, run, box) {
    const b = el('button', 'del', name); b.type = 'button';
    const draw = () => { b.hidden = !can(); }; draw(); redraw.add(draw);
    b.onclick = async () => {
      if (b.textContent === name) { b.textContent = ask; setTimeout(() => { b.textContent = name; }, 4000); return; }
      try { await run(); } catch (e) { box.textContent = e.message; box.hidden = false; }
    };
    return b;
  }
  const tools = (p, row, box) => [
    act('지우기', '정말 지울까요?', () => mine.has(p.id), async () => { await api.del(p.id); row.remove(); }, box),
    act('내리기', '이 글을 내릴까요?', () => maker && !mine.has(p.id), async () => { await api.hide(p.id); row.remove(); }, box),
    act('강퇴', '강퇴하고 글을 모두 내릴까요?', () => maker && !p.maker && !mine.has(p.id), async () => { await api.ban(p.id); if (live) location.reload(); else row.remove(); }, box),
  ];
  function replyLine(r, err) { const p = el('p'); p.append(el('b', '', r.nick), ' ' + r.body); p.append(...tools(r, p, err)); return p; }
  function card(p) {
    const li = el('li'), top = el('div', 'top'), box = el('div'), who = el('p', 'who', p.nick), like = el('button', 'like'), err = el('p', 'err');
    let n = p.likes; err.setAttribute('role', 'alert'); err.hidden = true;
    const draw = () => { like.textContent = '공감 ' + n.toLocaleString('ko-KR'); like.setAttribute('aria-pressed', liked.has(p.id)); };
    like.type = 'button'; draw(); redraw.add(draw);
    like.onclick = async () => {
      if (!token) return needMe(err);
      const on = !liked.has(p.id); like.disabled = true;
      try { n = await api.like(p.id, on); on ? liked.add(p.id) : liked.delete(p.id); draw(); } catch (e) { err.textContent = e.message; err.hidden = false; }
      like.disabled = false;
    };
    const d = p.created_at ? new Date(p.created_at) : new Date(); who.append(el('span', 'when', d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })), ...tools(p, li, err)); box.append(who, el('p', 'text', p.body)); top.append(box, like);
    const talk = el('div', 'talk'), f = el('form'), input = el('input'), send = el('button', '', '등록');
    p.replies.forEach((r) => talk.append(replyLine(r, err)));
    input.maxLength = 200; input.placeholder = '댓글 쓰기'; input.setAttribute('aria-label', p.nick + ' 글에 댓글');
    f.append(input, send);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const t = input.value.trim(); if (!t || send.disabled) return;
      if (!token) return needMe(err);
      send.disabled = true; err.hidden = true;
      try { const r = await api.write(p.kind, t, p.id); mine.add(r.id); f.before(replyLine(r, err)); input.value = ''; }
      catch (x) { err.textContent = x.message; err.hidden = false; }
      send.disabled = false;
    };
    talk.append(f, err); li.append(top, talk);
    return li;
  }
  // 공지: 소식이 있거나 만든 사람이 들어왔을 때만 보입니다. 아직 안 본 소식은 위쪽에 숫자로 알려 줍니다.
  const badge = (x, n) => { n ? x.dataset.n = n : delete x.dataset.n; };
  function shownotice() { const any = $('notice-posts').children.length > 0; $('notice').hidden = !any && !maker; $('top-news').hidden = !any; $('notice-form').hidden = !maker; }
  function notice(list) {
    shownotice();
    if (badge.done) return; badge.done = true;
    const old = Number(mem.get('notice') || 0), top = list[0].id;
    badge($('top-news'), list.filter((p) => p.id > old).length);
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { mem.set('notice', String(top)); setTimeout(() => badge($('top-news'), 0), 1500); o.disconnect(); } }).observe($('notice-posts'));
  }
  function news(list) {
    badge($('top-me'), list.length); $('news').hidden = !list.length; if (!list.length) return;
    $('news-title').textContent = `내 글에 새 댓글이 ${list.length}${list.length > 19 ? '개 넘게' : '개'} 있습니다`;
    $('news-list').replaceChildren(...list.map((r) => { const li = el('li'); li.append(el('b', '', r.nick), ' ' + r.body); return li; }));
  }
  $('news-ok').onclick = async () => { try { await api.seen(); news([]); } catch (e) { say('me-err', e.message); } };
  async function admin() {
    $('admin').hidden = !maker; if (!maker) return;
    try {
      const a = await api.admin(), row = (id, list, fill) => $(id).replaceChildren(...(list.length ? list.map((x) => { const li = el('li'); fill(li, x); return li; }) : [el('li', '', '아직 없습니다')]));
      $('ad-sum').textContent = `오늘 ${a.today.toLocaleString('ko-KR')}명이 함께했습니다.` + (a.phones ? ` 알림을 켠 기기는 ${a.phones.toLocaleString('ko-KR')}대입니다.` : '');
      // 처음 한 번, 알림 보내는 열쇠를 만듭니다.
      if (live && !(await api.pushKey())) api.relay({ setup: true }).then(push).catch(() => {});
      row('ad-areas', a.areas, (li, x) => li.append(el('b', '', x.place), el('span', '', x.n.toLocaleString('ko-KR') + '명')));
      row('ad-members', a.members, (li, x) => { li.append(el('b', '', x.nick), el('span', '', x.place + ', ' + x.age)); if (x.help) li.append(el('span', 'help', x.help)); });
      row('ad-banned', a.banned, (li, x) => { const b = el('button', 'del', '되돌리기'); b.type = 'button'; b.onclick = async () => { try { await api.unban(x.id); if (live) location.reload(); } catch (e) { say('me-err', e.message); } }; li.append(el('b', '', x.nick), b); });
    } catch (e) { say('me-err', e.message); }
  }
  // 폰 알림
  let pushKey = null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // state: off 꺼짐, wait 허용 기다림, on 켜짐, no 막힘
  function pushShow(state, title, text, button) {
    $('push').dataset.state = state; $('push-title').textContent = title; $('push-text').textContent = text;
    $('push-button').textContent = button; $('push-button').hidden = !button; $('push').hidden = false;
  }
  const BLOCKED = '주소창 왼쪽의 자물쇠나 설정 모양을 누르고, 알림을 "허용"으로 바꾼 뒤 새로고침해 주세요.';
  async function push() {
    $('push').hidden = true;
    if (!live || !token || !self.isSecureContext || !location.protocol.startsWith('http')) return;
    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
      if (ios) pushShow('off', '위험 알림을 폰으로 받으세요', '아이폰은 한 번만 준비하면 됩니다. 사파리 아래쪽의 공유 버튼을 누르고 "홈 화면에 추가"를 고른 뒤, 홈 화면에 생긴 LIFE LINK를 열어 주세요.', '');
      return;
    }
    try { pushKey = pushKey || await api.pushKey(); } catch {}
    if (!pushKey) return;
    const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') {
      try { await api.pushOn(sub.endpoint); } catch {}
      pushShow('on', '알림이 켜졌습니다', '이 기기로 위험 알림과 중요한 소식을 보내 드립니다. 인터넷이 될 때만 갑니다. 정부 재난문자를 대신하지 않습니다.', '알림 끄기');
    } else if (Notification.permission === 'denied') pushShow('no', '알림이 막혀 있습니다', BLOCKED, '');
    else pushShow('off', '위험 알림을 폰으로 받으세요', '전화번호 없이 받습니다. 위험할 때와 중요한 소식이 있을 때만 보내 드립니다.', '알림 받기');
  }
  $('push-button').onclick = async () => {
    const b = $('push-button'), off = $('push').dataset.state === 'on'; if (b.disabled) return; b.disabled = true;
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      if (off) { const s = await reg.pushManager.getSubscription(); if (s) { await api.pushOff(s.endpoint); await s.unsubscribe(); } await push(); }
      else {
        pushShow('wait', '"허용"을 눌러 주세요', '화면에 허용 창이 안 보이면, 주소창 오른쪽의 작은 종 모양을 누르고 "허용"을 골라 주세요.', '기다리는 중입니다');
        const ok = await Notification.requestPermission();
        if (ok !== 'granted') { if (ok === 'denied') pushShow('no', '알림이 막혀 있습니다', BLOCKED, ''); else pushShow('off', '아직 켜지지 않았습니다', '"허용"을 눌러야 알림이 갑니다. 다시 한번 눌러 주세요.', '알림 받기'); }
        else {
          pushShow('wait', '켜는 중입니다', '잠시만 기다려 주세요.', '켜는 중입니다');
          await navigator.serviceWorker.ready;
          const raw = Uint8Array.from(atob(pushKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
          const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
          await api.pushOn(s.endpoint); await push();
          reg.showNotification('LIFE LINK', { body: '알림이 켜졌습니다. 앞으로 이렇게 알려 드립니다.', icon: 'icons/icon-192.png', tag: 'll-on' }).catch(() => {});
        }
      }
    } catch (e) { pushShow('off', '알림을 켜지 못했습니다', '잠시 뒤 다시 눌러 주세요. 계속 안 되면 다른 브라우저로 열어 주세요. (' + (e.name || '오류') + ')', '다시 켜기'); }
    b.disabled = false;
  };
  async function sendPhones(body, danger) {
    const id = await api.pushNew(body, danger); let after = 0, sent = 0;
    do { const r = await api.relay({ alert: id, after }); sent += r.sent; after = r.next; say('notice-note', `폰 ${sent.toLocaleString('ko-KR')}대에 알림을 보냈습니다.` + (after ? ' 계속 보내는 중입니다. 창을 닫지 마세요.' : '')); } while (after);
  }
  const take = (s) => { maker = s.maker; mine = new Set(s.mine); liked = new Set(s.liked); news(s.news); shownotice(); admin(); push(); };
  function board(kind, empty) {
    const id = (x) => kind + '-' + x, form = $(id('form')), text = $(id('text')), more = $(id('more'));
    let last = null;
    async function load() {
      more.disabled = true;
      try {
        const list = await api.list(kind, last);
        list.forEach((p) => $(id('posts')).append(card({ ...p, kind })));
        if (list.length) last = list[list.length - 1].id;
        more.hidden = list.length < PAGE;
        say(id('note'), $(id('posts')).children.length ? '' : empty);
        if (kind === 'notice' && list.length) notice(list);
      } catch (e) { say(id('note'), e.message); }
      more.disabled = false;
    }
    more.onclick = load;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const b = form.querySelector('button'), body = text.value.trim();
      if (b.disabled) return;
      if (!body) { say(id('err'), '내용을 적어 주세요.'); text.focus(); return; }
      if (!token) return needMe($(id('err')));
      const phone = kind === 'notice' && live ? $('notice-phone').value : '';
      if (phone && b.dataset.sure !== phone) { b.dataset.sure = phone; b.textContent = phone === 'danger' ? '위험 알림을 정말 보낼까요?' : '폰으로도 보낼까요?'; setTimeout(() => { b.textContent = '공지 올리기'; b.dataset.sure = ''; }, 5000); return; }
      b.disabled = true; say(id('err'), '');
      try { const p = await api.write(kind, body, null); if (kind === 'notice') mem.set('notice', String(p.id)); mine.add(p.id); $(id('posts')).prepend(card({ ...p, kind, replies: [] })); form.reset(); say(id('note'), ''); shownotice(); if (phone) try { await sendPhones(body, phone === 'danger'); } catch (x) { say(id('note'), '공지는 올라갔지만 폰 알림은 다 보내지 못했습니다. ' + x.message); } }
      catch (x) { say(id('err'), x.message); }
      b.disabled = false;
    };
    if (open) load(); else say(id('note'), '게시판을 준비하고 있습니다. 곧 열겠습니다.');
  }

  // 함께하기, 로그인
  [['서울', Object.keys(DONG)], ['다른 지역', OTHER]].forEach(([name, list]) => {
    const g = document.createElement('optgroup'); g.label = name;
    g.append(...list.map((a) => new Option(a, a))); $('area').append(g);
  });
  AGES.forEach((a) => $('age').append(new Option(a, a)));
  $('area').onchange = () => {
    const list = (DONG[$('area').value] || '').split(' ').filter(Boolean);
    $('dong').replaceChildren(new Option('동을 골라 주세요', ''), ...list.map((a) => new Option(a, a)));
    $('dong').hidden = !list.length;
  };
  const show = (which) => { for (const x of ['join-form', 'login-form', 'me']) $(x).hidden = x !== which; };
  // 함께한 사람 수. 첫 화면에는 100명부터 보입니다.
  const GOALS = [[1000, '첫 시험까지'], [10000, '더 큰 시험까지'], [100000, '서울 추진까지']];
  const count = () => api.count().then((v) => {
    const n = Number(v), ko = (x) => x.toLocaleString('ko-KR'), goal = GOALS.find((g) => n < g[0]), now = $('now');
    $('count').textContent = `지금까지 ${ko(n)}명`;
    now.replaceChildren(n ? `지금 ${ko(n)}명이 함께하고 있습니다.` : '첫 번째로 함께해 주세요.');
    if (goal) now.append(el('span', '', `${goal[1]} ${ko(goal[0] - n)}명 남았습니다.`));
    now.hidden = false;
    say('hero-count', n >= 100 ? `지금 ${ko(n)}명이 함께하고 있습니다.` : '');
  }).catch(() => {});
  async function enter(r, hello) {
    token = r.token; me = r.nick; if (live) mem.set('token', token);
    try { take(await api.state()); } catch {}
    here(hello); $('hello').focus({ preventScroll: true });
    document.querySelectorAll('.err').forEach((x) => { x.hidden = true; });
  }
  function here(hello) { $('hello').textContent = hello; $('top-me').textContent = me + '님'; show('me'); redraw.forEach((d) => d()); count(); }
  function out() { token = null; me = ''; $('push').hidden = true; maker = false; news([]); $('admin').hidden = true; shownotice(); mine = new Set(); liked = new Set(); mem.set('token', null); $('top-me').textContent = '함께하기(로그인)'; $('leave').textContent = '탈퇴하기'; redraw.forEach((d) => d()); }
  $('to-login').onclick = () => { show('login-form'); $('nick2').focus(); };
  $('to-join').onclick = () => { show('join-form'); $('nick').focus(); };
  $('join-form').onsubmit = async (e) => {
    e.preventDefault();
    const b = e.currentTarget.querySelector('.join'), v = (x) => $(x).value.trim();
    const miss = [['nick', !v('nick'), '별명을 적어 주세요.'], ['pw', $('pw').value.length < 8, '비밀번호를 8자 이상 적어 주세요.'], ['area', !v('area'), '사는 곳을 골라 주세요.'],
      ['dong', !$('dong').hidden && !v('dong'), '동을 골라 주세요.'], ['age', !v('age'), '나이대를 골라 주세요.']].find((x) => x[1]);
    if (miss) { say('join-err', miss[2]); $(miss[0]).focus(); return; }
    if (b.disabled) return; b.disabled = true; say('join-err', '');
    try {
      const r = await api.join({ nick: v('nick'), pw: $('pw').value, area: v('area'), dong: $('dong').hidden ? '' : v('dong'), age: v('age'), help: v('help') });
      e.target.reset(); $('dong').hidden = true; await enter(r, r.nick + '님, 함께해 주셔서 고맙습니다');
    } catch (x) { say('join-err', x.message); }
    b.disabled = false;
  };
  $('login-form').onsubmit = async (e) => {
    e.preventDefault();
    const b = e.currentTarget.querySelector('.join'), nick = $('nick2').value.trim(), pw = $('pw2').value;
    if (!nick || !pw) { say('login-err', '별명과 비밀번호를 적어 주세요.'); return; }
    if (b.disabled) return; b.disabled = true; say('login-err', '');
    try { const r = await api.login(nick, pw); e.target.reset(); await enter(r, r.nick + '님, 반갑습니다'); } catch (x) { say('login-err', x.message); }
    b.disabled = false;
  };
  $('logout').onclick = async () => { try { await api.logout(); } catch {} out(); show('login-form'); };
  $('leave').onclick = async () => {
    const b = $('leave');
    if (b.textContent === '탈퇴하기') { b.textContent = '정말 탈퇴할까요? 쓴 글도 지워집니다'; return; }
    try { await api.leave(); out(); if (live) location.reload(); else { show('join-form'); count(); } } catch (x) { say('me-err', x.message); }
  };

  (async () => {
    if (!open) {
      document.querySelectorAll('main form :is(input,textarea,select,button)').forEach((x) => { x.disabled = true; });
      $('count').textContent = '곧 함께하실 수 있습니다.';
    } else {
      count();
      if (token) try { const s = await api.state(); me = s.nick; take(s); here(me + '님, 반갑습니다'); }
      catch (e) { if (e.message.startsWith('다시 로그인')) out(); }
    }
    shownotice(); board('notice', '');
    board('idea', '첫 아이디어를 기다리고 있습니다.');
    board('talk', '첫 글을 기다리고 있습니다.');
  })();

  // 지금 보고 있는 곳을 바로가기에 표시
  const menu = [...document.querySelectorAll('.menu a')], spy = new IntersectionObserver((es) => es.forEach((e) => {
    const a = menu.find((x) => x.hash === '#' + e.target.id); if (a) a.classList.toggle('on', e.isIntersecting);
  }), { rootMargin: '-40% 0px -59% 0px' });
  menu.forEach((a) => spy.observe(document.querySelector(a.hash)));

  // 초대
  $('invite-button').onclick = async () => {
    const text = '전력과 통신이 끊겨도, 우리는 연결되어야 합니다. 재난용 무선 통신망 LIFE LINK가 계획을 공개하고 시민의 의견을 모으고 있어요. 같이 의견을 보태요.';
    const url = C.preview || !location.protocol.startsWith('http') ? '' : location.origin + location.pathname;
    if (url && navigator.share) {
      try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const all = (text + ' ' + url).trim();
    try { await navigator.clipboard.writeText(all); say('invite-note', '초대 글을 복사했습니다. 가족 대화방에 붙여 넣으세요.'); }
    catch { say('invite-note', '초대 글: ' + all); }
  };
})();
