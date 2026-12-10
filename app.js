/* تقرير الصفحات — يعرض البيانات من data.js */
(function () {
  var DATA = window.REPORT_DATA || { meta: {}, pages: [], channels: [] };
  var TZ = (DATA.meta && DATA.meta.timezone) || 'Africa/Cairo';
  var THRESHOLD = (DATA.meta && DATA.meta.threshold_seconds) || 90;

  var TYPE_AR = { video: 'فيديو', photo: 'صورة', text: 'نص', mixed: 'مختلط', short: 'شورت', live: 'بث' };

  function localDay(iso) {
    if (!iso) return null;
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date(iso));
  }
  function localTime(iso) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(iso));
  }
  function dayNum(d) { var p = d.split('-'); return (+p[2]) + '/' + (+p[1]); }
  function weekdayShort(d) {
    return new Intl.DateTimeFormat('ar-EG', { weekday: 'short', timeZone: TZ })
      .format(new Date(d + 'T12:00:00'));
  }
  function addDays(d, n) {
    var x = new Date(d + 'T12:00:00Z');
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  }
  function mmss(s) {
    if (s == null) return '';
    var m = Math.floor(s / 60), r = Math.round(s % 60);
    if (r === 60) { m += 1; r = 0; }
    return m + ':' + (r < 10 ? '0' + r : r);
  }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  /* كل البوستات مع اليوم المحلي */
  function itemsOf(page) { return (page.posts || []).map(function (p) { return Object.assign({}, p, { day: localDay(p.iso) }); }); }

  var allDays = (function () {
    var s = {};
    (DATA.pages || []).forEach(function (p) { itemsOf(p).forEach(function (i) { if (i.day) s[i.day] = 1; }); });
    (DATA.channels || []).forEach(function (c) { itemsOf(c).forEach(function (i) { if (i.day) s[i.day] = 1; }); });
    return Object.keys(s).sort().reverse();
  })();

  var state = { day: allDays[0] || null, threshold: THRESHOLD };

  function postsOn(page, day) { return itemsOf(page).filter(function (p) { return p.day === day; }); }

  /* قراءة جزئية: أقدم بوست اتقرأ بيحدد آخر نقطة نقدر نعد منها. أي يوم قبله أو هو نفسه مش مؤكد. */
  function oldestDay(page) {
    var d = null;
    itemsOf(page).forEach(function (i) { if (i.day && (!d || i.day < d)) d = i.day; });
    return d;
  }
  function dayKnown(page, day) {
    if ((page.coverage || 'full') === 'full') return true;
    var o = oldestDay(page);
    return !!o && day > o;
  }
  /* بوستات اليوم لو العدد مؤكد، غير كده فاضي */
  function knownPosts(page, day) { return dayKnown(page, day) ? postsOn(page, day) : []; }

  /* حالة فحص الكابشن: مقطوع أو ناقص = مش متفحص، مش سليم */
  function policyState(p) {
    var hasCaption = !!(p.caption || p.title);
    if (p.truncated || !hasCaption) return 'unassessed';
    var st = (p.policy && p.policy.status) || 'unknown';
    if (st === 'clean') return 'clean';
    if (st === 'review') return 'review';
    return 'unassessed';
  }

  function stats(posts) {
    var o = { total: posts.length, video: 0, photo: 0, text: 0, mixed: 0, long: 0, short: 0, noDur: 0,
              review: 0, clean: 0, unassessed: 0 };
    posts.forEach(function (p) {
      var t = p.type || 'text';
      if (t === 'video' || t === 'short' || t === 'live') o.video++;
      else if (o[t] != null) o[t]++;
      if (t === 'video' || t === 'mixed' || t === 'short') {
        if (p.duration_s == null) o.noDur++;
        else if (p.duration_s > state.threshold) o.long++;
        else o.short++;
      }
      var ps = policyState(p);
      o[ps]++;
    });
    return o;
  }

  /* أي صفحة بقراءة جزئية معناها إن الأرقام مرصودة، مش نهائية */
  function dayIsPartial(day) {
    var partial = false;
    (DATA.pages || []).forEach(function (p) {
      if ((p.coverage || 'full') !== 'full') partial = true;
    });
    (DATA.channels || []).forEach(function (c) {
      if ((c.coverage || 'full') !== 'full') partial = true;
    });
    return partial;
  }

  /* ---------- المسؤولين ---------- */
  var OWNERS = (DATA.owners || (DATA.meta && DATA.meta.owners) || []).filter(function (o) { return o && o.id; });

  function ownerEntry(id) {
    for (var i = 0; i < OWNERS.length; i++) if (OWNERS[i].id === id) return OWNERS[i];
    return null;
  }
  function ownerLabel(id) {
    if (!id) return 'من غير مسؤول';
    var o = ownerEntry(id);
    return (o && o.name) || id;
  }
  function entitiesOf(ownerId) {
    var out = [];
    (DATA.pages || []).forEach(function (p) { if ((p.owner || null) === ownerId) out.push({ kind: 'fb', e: p }); });
    (DATA.channels || []).forEach(function (c) { if ((c.owner || null) === ownerId) out.push({ kind: 'yt', e: c }); });
    return out;
  }

  /* ---------- render ---------- */
  function renderChips() {
    var box = document.getElementById('days');
    box.innerHTML = '';
    allDays.forEach(function (d) {
      var n = 0;
      (DATA.pages || []).forEach(function (p) { n += knownPosts(p, d).length; });
      (DATA.channels || []).forEach(function (c) { n += postsOn(c, d).length; });
      var b = el('button', 'day' + (d === state.day ? ' on' : ''));
      b.appendChild(document.createTextNode(dayNum(d) + ' · ' + weekdayShort(d)));
      var c = el('span', 'cnt', String(n));
      b.appendChild(c);
      b.onclick = function () { state.day = d; render(); };
      box.appendChild(b);
    });
  }

  function renderKpis() {
    var fp = [], cp = [];
    (DATA.pages || []).forEach(function (p) { fp = fp.concat(knownPosts(p, state.day)); });
    (DATA.channels || []).forEach(function (c) { cp = cp.concat(postsOn(c, state.day)); });
    var s = stats(fp.concat(cp));
    var partial = dayIsPartial(state.day);
    var wrap = el('div');
    var row = el('div', 'kpis');
    [['n', s.total, (partial ? 'بوست وفيديو مرصود النهاردة' : 'بوست وفيديو النهاردة')],
     ['long', s.long, 'فيديو طويل (أكثر من ' + mmss(state.threshold) + ')'],
     ['short', s.short, 'فيديو قصير'],
     ['review', s.review, 'كابشن محتاج مراجعة'],
     ['unassessed', s.unassessed, 'كابشن مش متفحص']].forEach(function (k) {
      var kp = el('div', 'kpi ' + k[0]);
      kp.appendChild(el('div', 'n', String(k[1])));
      kp.appendChild(el('div', 'l', k[2]));
      row.appendChild(kp);
    });
    wrap.appendChild(row);
    if (partial) {
      wrap.appendChild(el('p', 'covnote',
        'الأرقام دي اللي اتقرأ فعلاً من الصفحات، مش نهائية: في صفحات بقراءة جزئية ممكن يكون ناقصها بوستات. ' +
        '«مش متفحص» معناها إن الكابشن ناقص أو مقطوع، مش إنه سليم.'));
    } else if (s.unassessed) {
      wrap.appendChild(el('p', 'covnote',
        '«مش متفحص» معناها إن الكابشن ناقص أو مقطوع، مش إنه سليم.'));
    }
    return wrap;
  }

  function weekBars(page) {
    var wrap = el('div', 'week');
    var days = [];
    for (var i = 6; i >= 0; i--) days.push(addDays(state.day, -i));
    var counts = days.map(function (d) { return knownPosts(page, d).length; });
    var known = days.map(function (d) { return dayKnown(page, d); });
    var max = Math.max.apply(null, counts.concat([1]));
    days.forEach(function (d, idx) {
      var b = el('button', 'wbar' + (d === state.day ? ' on' : ''));
      b.appendChild(el('span', 'v', !known[idx] ? '؟' : (counts[idx] ? String(counts[idx]) : '')));
      var bar = el('span', 'bar');
      bar.style.height = Math.max(3, Math.round((counts[idx] / max) * 34)) + 'px';
      b.appendChild(bar);
      b.appendChild(el('span', 'd', dayNum(d).split('/')[0]));
      b.title = dayNum(d) + (known[idx] ? ' — ' + counts[idx] + ' بوست' : ' — العدد غير مؤكد');
      b.onclick = function () { state.day = d; render(); };
      wrap.appendChild(b);
    });
    return wrap;
  }

  function postRow(p) {
    var li = el('li', 'post');
    li.appendChild(el('div', 'time', p.iso ? (p.approx ? '~' : '') + localTime(p.iso) : '—'));
    var body = el('div', 'body');
    var r1 = el('div', 'row1');

    var t = p.type || 'text';
    r1.appendChild(el('span', 'pill ' + t, TYPE_AR[t] || t));
    if (p.duration_s != null) r1.appendChild(el('span', 'pill dur', mmss(p.duration_s)));
    if (t === 'video' || t === 'mixed' || t === 'short') {
      if (p.duration_s == null) r1.appendChild(el('span', 'pill unknown', 'المدة غير معروفة'));
      else r1.appendChild(el('span', 'pill ' + (p.duration_s > state.threshold ? 'long' : 'short'),
        p.duration_s > state.threshold ? 'طويل' : 'قصير'));
    }
    if (p.truncated) r1.appendChild(el('span', 'pill unknown', 'كابشن مقطوع'));
    var ps = policyState(p);
    r1.appendChild(el('span', 'pill ' + (ps === 'clean' ? 'ok' : ps === 'review' ? 'review' : 'unknown'),
      ps === 'clean' ? 'الكابشن سليم' : ps === 'review' ? 'يحتاج مراجعة' : 'مش متفحص'));
    body.appendChild(r1);

    var capText = p.caption || p.title || '';
    if (capText && p.truncated) capText += ' …';
    var cap = el('div', 'cap' + (capText ? '' : ' none'), capText || 'بدون كابشن');
    cap.onclick = function () { cap.classList.toggle('open'); };
    body.appendChild(cap);

    if (p.policy && p.policy.note) body.appendChild(el('div', 'note', p.policy.note));
    li.appendChild(body);
    return li;
  }

  function pageCard(page) {
    var card = el('div', 'card');
    var head = el('div', 'card-head');
    var name = el('div', 'name');
    name.appendChild(el('h3', null, page.name));
    if (page.url) {
      var a = el('a', null, 'الصفحة');
      a.href = page.url; a.target = '_blank'; a.rel = 'noopener';
      name.appendChild(a);
    }
    if (page.followers) name.appendChild(el('span', 'badge none', page.followers + ' متابع'));
    if (page.owner) name.appendChild(el('span', 'badge owner', ownerLabel(page.owner)));
    var cov = page.coverage || 'full';
    name.appendChild(el('span', 'badge ' + cov,
      cov === 'full' ? 'قراءة كاملة' : cov === 'partial' ? 'قراءة جزئية' : 'مفيش قراءة'));
    head.appendChild(name);
    card.appendChild(head);

    if (!dayKnown(page, state.day)) {
      card.appendChild(weekBars(page));
      var u = el('div', 'empty');
      u.appendChild(el('b', null, 'العدد غير مؤكد لليوم ده'));
      u.appendChild(document.createTextNode('فيسبوك من غير تسجيل دخول بيعرض آخر كام بوست بس، واليوم ده خارج اللي اتقرأ، فمش بنعرض رقم.'));
      card.appendChild(u);
      return card;
    }
    var posts = postsOn(page, state.day);
    var s = stats(posts);
    var tally = el('div', 'tally');
    [['بوستات' + (cov !== 'full' ? ' مرصودة' : ''), s.total], ['فيديو', s.video], ['صور', s.photo], ['نص', s.text],
     ['طويل', s.long], ['قصير', s.short]].forEach(function (x) {
      if (x[0] === 'نص' && !x[1]) return;
      var t = el('span', 't', x[0]);
      t.appendChild(el('b', null, String(x[1])));
      tally.appendChild(t);
    });
    if (s.noDur) {
      var t2 = el('span', 't', 'فيديو بدون مدة');
      t2.appendChild(el('b', null, String(s.noDur)));
      tally.appendChild(t2);
    }
    card.appendChild(tally);
    if (cov === 'partial') {
      card.appendChild(el('p', 'covnote', 'الأرقام دي من قراءة جزئية — ممكن يكون فيه بوستات مش ظاهرة.'));
    } else if (cov !== 'full') {
      card.appendChild(el('p', 'covnote', 'الصفحة دي متقرتش، فالأرقام مش نهائية.'));
    }
    card.appendChild(weekBars(page));

    if (!posts.length) {
      var e = el('div', 'empty');
      e.appendChild(el('b', null, 'مفيش بوستات في اليوم ده'));
      e.appendChild(document.createTextNode('يا إما الصفحة مكتبتش، يا إما القراءة من غير تسجيل وقفت عند آخر بوست.'));
      card.appendChild(e);
      return card;
    }
    var ul = el('ul', 'posts');
    posts.sort(function (a, b) { return new Date(b.iso) - new Date(a.iso); })
      .forEach(function (p) { ul.appendChild(postRow(p)); });
    card.appendChild(ul);
    return card;
  }

  function channelCard(ch) {
    var card = el('div', 'card');
    var head = el('div', 'card-head');
    var name = el('div', 'name');
    name.appendChild(el('h3', null, ch.name));
    if (ch.url) {
      var a = el('a', null, 'القناة');
      a.href = ch.url; a.target = '_blank'; a.rel = 'noopener';
      name.appendChild(a);
    }
    if (ch.owner) name.appendChild(el('span', 'badge owner', ownerLabel(ch.owner)));
    head.appendChild(name);
    card.appendChild(head);

    var vids = postsOn(ch, state.day);
    var s = stats(vids);
    var tally = el('div', 'tally');
    [['فيديوهات', s.total], ['شورت', vids.filter(function (v) { return v.type === 'short'; }).length],
     ['عادي', vids.filter(function (v) { return v.type !== 'short'; }).length]].forEach(function (x) {
      var t = el('span', 't', x[0]);
      t.appendChild(el('b', null, String(x[1])));
      tally.appendChild(t);
    });
    card.appendChild(tally);
    card.appendChild(weekBars(ch));

    if (!vids.length) {
      var e = el('div', 'empty');
      e.appendChild(el('b', null, 'مفيش فيديوهات في اليوم ده'));
      card.appendChild(e);
      return card;
    }
    var ul = el('ul', 'posts');
    vids.sort(function (a, b) { return new Date(b.iso) - new Date(a.iso); })
      .forEach(function (v) {
        var row = postRow(Object.assign({ caption: v.caption || v.title, type: v.type || 'video' }, v));
        ul.appendChild(row);
      });
    card.appendChild(ul);
    return card;
  }

  function section(title, cls, count, nodes, emptyText) {
    var sec = el('section', 'section');
    var head = el('div', 'section-head');
    head.appendChild(el('span', 'dot ' + cls));
    head.appendChild(el('h2', null, title));
    head.appendChild(el('span', 'count', String(count)));
    sec.appendChild(head);
    if (!nodes.length) {
      var e = el('div', 'empty');
      e.appendChild(el('b', null, 'لسه مفيش حاجة هنا'));
      e.appendChild(document.createTextNode(emptyText || ''));
      sec.appendChild(e);
    } else nodes.forEach(function (n) { sec.appendChild(n); });
    return sec;
  }

  function personCard(ownerId) {
    var list = entitiesOf(ownerId);
    var posts = [];
    list.forEach(function (x) { posts = posts.concat(x.kind === 'fb' ? knownPosts(x.e, state.day) : postsOn(x.e, state.day)); });
    var s = stats(posts);
    var card = el('div', 'card person');
    var head = el('div', 'card-head');
    var name = el('div', 'name');
    name.appendChild(el('h3', null, ownerLabel(ownerId)));
    name.appendChild(el('span', 'badge none', list.length + ' صفحة وقناة'));
    head.appendChild(name);
    card.appendChild(head);

    var tally = el('div', 'tally');
    [['بوستات', s.total], ['طويل', s.long], ['قصير', s.short],
     ['مراجعة', s.review], ['مش متفحص', s.unassessed]].forEach(function (x) {
      var t = el('span', 't', x[0]);
      t.appendChild(el('b', null, String(x[1])));
      tally.appendChild(t);
    });
    card.appendChild(tally);

    var ul = el('ul', 'plist');
    list.forEach(function (x) {
      var li = el('li');
      li.appendChild(el('span', 'pk ' + x.kind, x.kind === 'fb' ? 'فيسبوك' : 'يوتيوب'));
      li.appendChild(el('span', 'pn', x.e.name));
      var okd = x.kind === 'fb' ? dayKnown(x.e, state.day) : true;
      var n = postsOn(x.e, state.day).length;
      li.appendChild(el('span', 'pc', okd ? n + ' بوست' : 'غير مؤكد'));
      ul.appendChild(li);
    });
    card.appendChild(ul);

    if (s.review) card.appendChild(el('p', 'note', 'فيه ' + s.review + ' كابشن محتاج مراجعة في شغل ' + ownerLabel(ownerId) + '.'));
    else if (s.unassessed) card.appendChild(el('p', 'covnote', 'فيه ' + s.unassessed + ' كابشن مش متفحص، يعني محتاج قراءة كاملة قبل الحكم.'));
    return card;
  }

  function peopleSection() {
    var ids = [];
    OWNERS.forEach(function (o) { ids.push(o.id); });
    var anyOwner = false;
    (DATA.pages || []).concat(DATA.channels || []).forEach(function (x) {
      if (x.owner) { anyOwner = true; if (ids.indexOf(x.owner) < 0) ids.push(x.owner); }
    });
    var cards = [];
    if (anyOwner) {
      ids.forEach(function (id) { if (entitiesOf(id).length) cards.push(personCard(id)); });
      if (entitiesOf(null).length) cards.push(personCard(null));
    }
    var sec = el('section', 'section');
    var head = el('div', 'section-head');
    head.appendChild(el('span', 'dot people'));
    head.appendChild(el('h2', null, 'نتايج الأشخاص'));
    head.appendChild(el('span', 'count', String(cards.length)));
    sec.appendChild(head);
    if (!anyOwner) {
      var e = el('div', 'empty');
      e.appendChild(el('b', null, 'لسه مفيش مسؤولين متحددين'));
      e.appendChild(document.createTextNode('لما تبعت الأسماء ومين مسؤول عن أنهي صفحة أو قناة، كل واحد هيبقى ليه كارت بنتايج شغله هنا.'));
      sec.appendChild(e);
    } else cards.forEach(function (c) { sec.appendChild(c); });
    return sec;
  }

  function render() {
    var chip = document.getElementById('threshold-chip');
    chip.innerHTML = '';
    chip.appendChild(document.createTextNode('الطويل: أكثر من '));
    var sel = document.createElement('select');
    sel.className = 'thrsel';
    [30, 60, 90, 120, 180, 300].forEach(function (v) {
      var o = document.createElement('option');
      o.value = String(v);
      o.textContent = mmss(v);
      if (v === state.threshold) o.selected = true;
      sel.appendChild(o);
    });
    sel.onchange = function () { state.threshold = +sel.value; render(); };
    chip.appendChild(sel);
    var up = DATA.meta && DATA.meta.generated_at;
    document.getElementById('updated-chip').textContent =
      up ? 'آخر تحديث: ' + dayNum(localDay(up)) + ' ' + localTime(up) : '';

    renderChips();

    var app = document.getElementById('app');
    app.innerHTML = '';
    app.appendChild(renderKpis());
    app.appendChild(peopleSection());

    var fbCards = (DATA.pages || []).map(pageCard);
    app.appendChild(section('فيسبوك', 'fb', (DATA.pages || []).length, fbCards,
      'ضيف الصفحات في data.js وبوستم تظهر هنا.'));

    var ytCards = (DATA.channels || []).map(channelCard);
    app.appendChild(section('يوتيوب', 'yt', (DATA.channels || []).length, ytCards,
      'مستنيين أسماء القنوات، وبعدها العدد والنوع والكابشن تظهر هنا.'));

    document.getElementById('foot-method').textContent =
      (DATA.meta && DATA.meta.method_note) || '';
  }

  render();
})();
