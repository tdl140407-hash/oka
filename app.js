/* Ôn tập Triết học Mác - Lênin — ứng dụng quiz tĩnh, lưu bằng localStorage */
(function () {
  'use strict';

  const DATA = window.QUIZ_DATA || { chapters: {}, questions: [] };
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const EXAM_SIZE = 50;
  const KEY = 'tq_attempts_v1';

  const Q = {};
  DATA.questions.forEach(q => { Q[q.id] = q; });
  const chapterIds = Object.keys(DATA.chapters).map(Number).sort((a, b) => a - b);
  const byChapter = {};
  chapterIds.forEach(c => { byChapter[c] = DATA.questions.filter(q => q.chapter === c); });

  const app = document.getElementById('app');
  let timerHandle = null;

  /* ---------- tiện ích ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fmtTime = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0'); };
  const fmtDate = t => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  const score10 = (c, n) => n ? Math.round(c / n * 1000) / 100 : 0;
  function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }

  /* ---------- lưu trữ ---------- */
  function loadAll() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function saveAll(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { toast('Không lưu được (bộ nhớ trình duyệt đầy hoặc bị chặn)'); } }
  function getAttempt(id) { return loadAll().find(a => a.id === id); }
  function putAttempt(at) { const all = loadAll(); const i = all.findIndex(a => a.id === at.id); at.updatedAt = Date.now(); if (i >= 0) all[i] = at; else all.unshift(at); saveAll(all); }
  function deleteAttempt(id) { saveAll(loadAll().filter(a => a.id !== id)); }
  function pruneEmpty() { const all = loadAll(); const kept = all.filter(a => Object.keys(a.answers).length > 0 || (a.type === 'exam' && a.status !== 'submitted' && a.endsAt && a.endsAt > Date.now())); if (kept.length !== all.length) saveAll(kept); }

  function stats(at) {
    let correct = 0, wrong = 0;
    const wrongIds = [];
    at.qids.forEach(id => {
      if (!(id in at.answers)) return;
      if (at.answers[id] === Q[id].ans) correct++; else { wrong++; wrongIds.push(id); }
    });
    return { correct, wrong, wrongIds, answered: correct + wrong, total: at.qids.length };
  }
  const isExamOpen = at => at.type === 'exam' && at.status !== 'submitted';

  /* ---------- theme ---------- */
  document.getElementById('themeBtn').addEventListener('click', () => {
    const root = document.documentElement;
    const t = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = t;
    try { localStorage.setItem('tq_theme', t); } catch (e) { }
    document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#011f1e' : '#013230';
  });

  /* ---------- router ---------- */
  function route() {
    clearInterval(timerHandle); timerHandle = null;
    document.onkeydown = null;
    const parts = (location.hash.replace(/^#\/?/, '') || '').split('/');
    const [page, arg] = parts;
    let nav = 'home';
    if (page === 'chapter') renderChapterSetup(+arg);
    else if (page === 'play') { renderPlay(arg); nav = (getAttempt(arg) || {}).type === 'exam' ? 'exam' : 'home'; }
    else if (page === 'exam') { renderExamSetup(); nav = 'exam'; }
    else if (page === 'result') { renderResult(arg); nav = 'history'; }
    else if (page === 'history') { renderHistory(arg); nav = 'history'; }
    else if (page === 'attempt') { renderAttempt(arg); nav = 'history'; }
    else { pruneEmpty(); renderHome(); }
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  /* ---------- trang chủ ---------- */
  function chapterProgress(c) {
    const seen = new Set(), right = new Set();
    loadAll().forEach(at => {
      if (isExamOpen(at)) return;
      Object.keys(at.answers).forEach(id => {
        if (Q[id] && Q[id].chapter === c) { seen.add(id); if (at.answers[id] === Q[id].ans) right.add(id); }
      });
    });
    return { seen: seen.size, right: right.size };
  }

  function renderHome() {
    const total = DATA.questions.length;
    const all = loadAll();
    const recent = all.slice(0, 3);
    app.innerHTML = `
      <section class="hero">
        <h1>Ôn tập Triết học Mác - Lênin</h1>
        <p>Luyện từng chương, biết đáp án ngay sau mỗi câu. Hoặc thi thử ${EXAM_SIZE} câu trộn ${chapterIds.length} chương, nộp bài mới xem điểm.</p>
        <div class="stats">
          <div class="stat"><b>${total}</b><span>câu hỏi</span></div>
          <div class="stat"><b>${chapterIds.length}</b><span>chương</span></div>
          <div class="stat"><b>${all.length}</b><span>lần làm đã lưu</span></div>
        </div>
      </section>

      <div class="section-title"><h2>Luyện theo chương</h2></div>
      <div class="grid">
        ${chapterIds.map(c => {
          const n = byChapter[c].length, p = chapterProgress(c);
          return `<a class="card chapter-card" href="#/chapter/${c}">
            <span class="chip">Chương ${c}</span>
            <h3>${esc(DATA.chapters[c] || '')}</h3>
            <div class="bar"><i style="width:${n ? p.seen / n * 100 : 0}%"></i></div>
            <div class="meta">${n} câu · đã làm ${p.seen} · đúng ${p.right}</div>
          </a>`;
        }).join('')}
      </div>

      <div class="section-title"><h2>Thi thử</h2></div>
      <div class="card exam-card">
        <div class="grow">
          <h3>Đề thi ${EXAM_SIZE} câu</h3>
          <p>Câu hỏi lấy ngẫu nhiên từ cả ${chapterIds.length} chương, có tính giờ. Kết quả và điểm chỉ hiện khi nộp bài.</p>
        </div>
        <a class="btn btn-primary" href="#/exam">Vào thi</a>
      </div>

      <div class="section-title"><h2>Lần làm gần đây</h2>${all.length ? '<a href="#/history">Xem tất cả →</a>' : ''}</div>
      ${recent.length ? `<div class="hist">${recent.map(histItem).join('')}</div>` : '<div class="card empty">Chưa có lần làm nào. Chọn một chương để bắt đầu.</div>'}
      <footer class="foot">Dữ liệu lưu ngay trên trình duyệt của bạn, không cần tài khoản.</footer>
    `;
  }

  /* ---------- luyện chương: cài đặt ---------- */
  function renderChapterSetup(c) {
    const list = byChapter[c];
    if (!list) { location.hash = '#/'; return; }
    const open = loadAll().filter(a => a.type === 'chapter' && a.chapter === c && a.status === 'doing' && Object.keys(a.answers).length < a.qids.length);
    const last = open[0];
    app.innerHTML = `
      <a class="back" href="#/">← Trang chủ</a>
      <div class="card">
        <span class="chip">Chương ${c}</span>
        <h2>${esc(DATA.chapters[c] || '')}</h2>
        <p class="muted">${list.length} câu. Chọn đáp án là biết ngay đúng hay sai. Bạn có thể dừng bất cứ lúc nào: các câu đã làm và câu sai được lưu thành <b>một lần làm riêng</b> trong Lịch sử.</p>
        <div class="setup">
          <label><input type="checkbox" id="optShuffle"> Trộn thứ tự câu hỏi</label>
          <label>Bắt đầu từ câu
            <select id="optFrom">${list.map((q, i) => `<option value="${i}">${q.num}</option>`).join('')}</select>
          </label>
        </div>
        <div class="row" style="margin-top:16px">
          <button class="btn btn-primary" id="startBtn">Bắt đầu lần mới</button>
          ${last ? `<a class="btn btn-ghost" href="#/play/${last.id}">Tiếp tục lần dở (${Object.keys(last.answers).length}/${last.qids.length})</a>` : ''}
        </div>
      </div>`;
    const sh = document.getElementById('optShuffle'), from = document.getElementById('optFrom');
    sh.onchange = () => { from.disabled = sh.checked; };
    document.getElementById('startBtn').onclick = () => {
      let ids = list.map(q => q.id);
      if (sh.checked) ids = shuffle(ids); else ids = ids.slice(+from.value);
      const at = { id: uid(), type: 'chapter', chapter: c, title: 'Chương ' + c, createdAt: Date.now(), qids: ids, answers: {}, current: 0, status: 'doing' };
      putAttempt(at);
      location.hash = '#/play/' + at.id;
    };
  }

  /* ---------- thi thử: cài đặt ---------- */
  function pickExam() {
    const total = DATA.questions.length;
    const n = Math.min(EXAM_SIZE, total);
    // chia số câu theo tỉ lệ số câu mỗi chương
    let quotas = chapterIds.map(c => ({ c, k: Math.floor(byChapter[c].length / total * n), rem: (byChapter[c].length / total * n) % 1 }));
    let left = n - quotas.reduce((s, x) => s + x.k, 0);
    quotas.sort((a, b) => b.rem - a.rem).forEach(x => { if (left > 0) { x.k++; left--; } });
    let ids = [];
    quotas.forEach(x => { ids = ids.concat(shuffle(byChapter[x.c]).slice(0, x.k).map(q => q.id)); });
    return shuffle(ids);
  }

  function renderExamSetup() {
    const open = loadAll().filter(isExamOpen);
    app.innerHTML = `
      <div class="card">
        <span class="chip">Thi thử</span>
        <h2>Đề thi ${EXAM_SIZE} câu – trộn ${chapterIds.length} chương</h2>
        <p class="muted">Không hiện đáp án trong lúc làm. Bấm <b>Nộp bài</b> để xem số câu đúng và điểm (thang 10). Nếu thoát giữa chừng, bài được lưu lại để làm tiếp.</p>
        <div class="setup">
          <label>Thời gian
            <select id="optTime">
              <option value="45">45 phút</option>
              <option value="60" selected>60 phút</option>
              <option value="90">90 phút</option>
              <option value="0">Không giới hạn</option>
            </select>
          </label>
        </div>
        <div class="row" style="margin-top:16px">
          <button class="btn btn-primary" id="startBtn">Tạo đề & bắt đầu</button>
        </div>
      </div>
      ${open.length ? `<div class="section-title"><h2>Bài thi chưa nộp</h2></div><div class="hist">${open.map(histItem).join('')}</div>` : ''}
    `;
    document.getElementById('startBtn').onclick = () => {
      const mins = +document.getElementById('optTime').value;
      const at = { id: uid(), type: 'exam', title: 'Thi thử ' + EXAM_SIZE + ' câu', createdAt: Date.now(), qids: pickExam(), answers: {}, current: 0, status: 'doing', minutes: mins, endsAt: mins ? Date.now() + mins * 60000 : 0 };
      putAttempt(at);
      location.hash = '#/play/' + at.id;
    };
  }

  /* ---------- làm bài ---------- */
  function renderPlay(id) {
    const at = getAttempt(id);
    if (!at) { location.hash = '#/'; return; }
    if (at.type === 'exam' && at.status === 'submitted') { location.hash = '#/result/' + id; return; }
    const exam = at.type === 'exam';
    let reveal = false;

    function persist() { putAttempt(at); }

    function draw() {
      const idx = at.current;
      const qid = at.qids[idx];
      const q = Q[qid];
      const chosen = at.answers[qid];
      const answered = chosen !== undefined;
      const st = stats(at);
      reveal = !exam && answered;

      app.innerHTML = `
        <div class="quiz-head">
          <button class="btn btn-ghost btn-sm" id="exitBtn" aria-label="Thoát">✕</button>
          <div class="grow">
            <div class="title">${esc(at.title)}</div>
            <div class="sub">Câu ${idx + 1}/${at.qids.length} · đã làm ${st.answered}</div>
          </div>
          ${exam ? (at.endsAt ? `<div class="timer" id="timer">--:--</div>` : '') : `<div class="score-pill"><span class="g">✓ ${st.correct}</span> · <span class="r">✗ ${st.wrong}</span></div>`}
        </div>
        <div class="bar" style="margin-bottom:14px"><i style="width:${st.answered / at.qids.length * 100}%"></i></div>
        <article class="qcard">
          <div class="qnum">Chương ${q.chapter} · Câu ${q.num}</div>
          <p class="qtext">${esc(q.q)}</p>
          <div class="opts">
            ${q.options.map((o, i) => {
              let cls = '';
              if (reveal) { if (i === q.ans) cls = 'correct'; else if (i === chosen) cls = 'wrong'; }
              else if (i === chosen) cls = 'selected';
              return `<button class="opt ${cls}" data-i="${i}" ${reveal ? 'disabled' : ''}><span class="letter">${LETTERS[i]}</span><span>${esc(o)}</span></button>`;
            }).join('')}
          </div>
          ${reveal ? `<div class="feedback show ${chosen === q.ans ? 'ok' : 'bad'}">${chosen === q.ans ? 'Chính xác!' : 'Sai rồi. Đáp án đúng: ' + LETTERS[q.ans] + '. ' + esc(q.options[q.ans])}</div>` : ''}
        </article>
        <div class="quiz-foot">
          <button class="btn btn-ghost" id="prevBtn" ${idx === 0 ? 'disabled' : ''}>← Trước</button>
          <span class="spacer"></span>
          ${idx < at.qids.length - 1
            ? `<button class="btn btn-primary" id="nextBtn">Câu tiếp →</button>`
            : (exam ? '' : `<button class="btn btn-primary" id="finishBtn">Hoàn thành</button>`)}
          ${exam ? `<button class="btn btn-dark" id="submitBtn">Nộp bài</button>` : ''}
        </div>
        ${exam ? `<div class="palette">${at.qids.map((x, i) => `<button data-go="${i}" class="${x in at.answers ? 'done' : ''} ${i === idx ? 'cur' : ''}">${i + 1}</button>`).join('')}</div>` : ''}
      `;

      app.querySelectorAll('.opt').forEach(b => b.onclick = () => choose(+b.dataset.i));
      app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { at.current = +b.dataset.go; persist(); draw(); });
      const nb = document.getElementById('nextBtn'); if (nb) nb.onclick = next;
      document.getElementById('prevBtn').onclick = () => { if (at.current > 0) { at.current--; persist(); draw(); } };
      const fb = document.getElementById('finishBtn'); if (fb) fb.onclick = finish;
      const sb = document.getElementById('submitBtn'); if (sb) sb.onclick = () => submit(false);
      document.getElementById('exitBtn').onclick = exit;
      if (exam && at.endsAt) tick();
    }

    function choose(i) {
      const qid = at.qids[at.current];
      if (!exam && at.answers[qid] !== undefined) return;
      at.answers[qid] = i;
      persist();
      draw();
      if (exam && at.current < at.qids.length - 1) setTimeout(() => { if (location.hash === '#/play/' + at.id) { at.current++; persist(); draw(); } }, 250);
    }
    function next() { if (at.current < at.qids.length - 1) { at.current++; persist(); draw(); } }
    function finish() {
      at.status = 'done'; persist();
      location.hash = '#/attempt/' + at.id;
    }
    function exit() {
      const st = stats(at);
      if (st.answered === 0 && !exam) { deleteAttempt(at.id); location.hash = at.type === 'chapter' ? '#/chapter/' + at.chapter : '#/'; return; }
      if (!exam) {
        if (st.answered === at.qids.length) at.status = 'done';
        persist();
        toast(`Đã lưu: ${st.answered} câu, ${st.wrong} câu sai`);
        location.hash = '#/attempt/' + at.id;
      } else {
        persist();
        toast('Bài thi đã được lưu, bạn có thể làm tiếp sau');
        location.hash = '#/exam';
      }
    }
    function submit(auto) {
      const st = stats(at);
      if (!auto) {
        const missing = at.qids.length - st.answered;
        if (!confirm(missing ? `Còn ${missing} câu chưa làm. Vẫn nộp bài?` : 'Nộp bài ngay?')) return;
      }
      at.status = 'submitted'; at.submittedAt = Date.now(); persist();
      if (auto) toast('Hết giờ! Bài đã được nộp tự động');
      location.hash = '#/result/' + at.id;
    }
    function tick() {
      const el = document.getElementById('timer');
      const upd = () => {
        const left = (at.endsAt - Date.now()) / 1000;
        if (left <= 0) { clearInterval(timerHandle); submit(true); return; }
        if (el) { el.textContent = fmtTime(left); el.classList.toggle('warn', left < 300); }
      };
      clearInterval(timerHandle); upd(); timerHandle = setInterval(upd, 1000);
    }

    document.onkeydown = e => {
      if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
      const k = e.key.toUpperCase(), i = LETTERS.indexOf(k);
      if (i >= 0 && i < Q[at.qids[at.current]].options.length) choose(i);
      else if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      else if (e.key === 'ArrowLeft' && at.current > 0) { at.current--; persist(); draw(); }
    };

    if (exam && at.endsAt && at.endsAt <= Date.now()) { submit(true); return; }
    draw();
  }

  /* ---------- kết quả thi ---------- */
  function renderResult(id) {
    const at = getAttempt(id);
    if (!at) { location.hash = '#/history'; return; }
    const st = stats(at);
    const sc = score10(st.correct, st.total);
    const pct = st.total ? st.correct / st.total * 100 : 0;
    app.innerHTML = `
      <a class="back" href="#/history">← Lịch sử</a>
      <div class="card result-hero">
        <div class="ring" style="--p:${pct}"><div><div><b>${sc.toString().replace('.', ',')}</b><br><span>điểm / 10</span></div></div></div>
        <h2>${sc >= 8 ? 'Xuất sắc!' : sc >= 6.5 ? 'Khá tốt!' : sc >= 5 ? 'Đạt yêu cầu' : 'Cần ôn thêm'}</h2>
        <p class="muted">${esc(at.title)} · ${fmtDate(at.createdAt)}</p>
        <div class="kpis">
          <div class="kpi"><b style="color:var(--ok)">${st.correct}</b><span>Đúng</span></div>
          <div class="kpi"><b style="color:var(--bad)">${st.wrong}</b><span>Sai</span></div>
          <div class="kpi"><b>${st.total - st.answered}</b><span>Bỏ trống</span></div>
        </div>
        <p><b>${st.correct}/${st.total}</b> câu đúng</p>
        <div class="row" style="justify-content:center">
          <a class="btn btn-primary" href="#/attempt/${at.id}">Xem lại bài làm</a>
          ${st.wrongIds.length ? `<button class="btn btn-dark" id="retryBtn">Làm lại ${st.wrongIds.length} câu sai</button>` : ''}
          <a class="btn btn-ghost" href="#/exam">Thi đề khác</a>
        </div>
      </div>`;
    const rb = document.getElementById('retryBtn'); if (rb) rb.onclick = () => startRetry(at);
  }

  function startRetry(src) {
    const ids = stats(src).wrongIds;
    if (!ids.length) return;
    const at = { id: uid(), type: 'retry', title: 'Làm lại câu sai · ' + src.title, createdAt: Date.now(), qids: shuffle(ids), answers: {}, current: 0, status: 'doing', from: src.id };
    putAttempt(at);
    location.hash = '#/play/' + at.id;
  }

  /* ---------- lịch sử ---------- */
  function histItem(at) {
    const st = stats(at);
    const exam = at.type === 'exam';
    const open = isExamOpen(at);
    const badge = exam ? 'Thi' : at.type === 'retry' ? '↻' : 'C' + at.chapter;
    let right;
    if (exam && !open) right = `<span class="wrongs" style="color:var(--accent)">${score10(st.correct, st.total)} đ</span>`;
    else if (open) right = `<span class="tag live">Chưa nộp</span>`;
    else right = `<span class="wrongs">${st.wrong} sai</span>`;
    const href = open ? '#/play/' + at.id : (exam ? '#/result/' + at.id : '#/attempt/' + at.id);
    const sub = open
      ? `Đã làm ${st.answered}/${st.total} câu`
      : `Làm ${st.answered}/${st.total} câu · ✓ ${st.correct} · ✗ ${st.wrong}`;
    return `<a class="card hitem" href="${href}">
      <span class="hbadge ${exam ? 'exam' : ''}">${badge}</span>
      <span class="grow"><span class="t">${esc(at.title)}${!exam && at.status === 'doing' && st.answered < st.total ? '<span class="tag">Dừng giữa chừng</span>' : ''}</span><br>
      <span class="s">${fmtDate(at.createdAt)} · ${sub}</span></span>
      ${right}
    </a>`;
  }

  function renderHistory(filter) {
    pruneEmpty();
    filter = filter || 'all';
    let list = loadAll();
    if (filter === 'exam') list = list.filter(a => a.type === 'exam');
    else if (filter === 'retry') list = list.filter(a => a.type === 'retry');
    else if (filter !== 'all') list = list.filter(a => a.type === 'chapter' && a.chapter === +filter);
    const tabs = [['all', 'Tất cả']].concat(chapterIds.map(c => [String(c), 'Chương ' + c]), [['exam', 'Thi thử'], ['retry', 'Làm lại']]);
    app.innerHTML = `
      <div class="section-title" style="margin-top:0"><h2>Lịch sử làm bài</h2>
        ${loadAll().length ? '<button class="btn btn-danger btn-sm" id="clearBtn">Xóa tất cả</button>' : ''}</div>
      <p class="muted" style="margin-top:-4px">Mỗi lần làm được lưu riêng, kể cả khi bạn dừng giữa chừng. Bấm vào một lần làm để xem các câu sai của riêng lần đó.</p>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-f="${k}" class="${k === filter ? 'active' : ''}">${l}</button>`).join('')}</div>
      ${list.length ? `<div class="hist">${list.map(histItem).join('')}</div>` : '<div class="card empty">Chưa có lần làm nào ở mục này.</div>'}
    `;
    app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { location.hash = '#/history/' + b.dataset.f; });
    const cb = document.getElementById('clearBtn');
    if (cb) cb.onclick = () => { if (confirm('Xóa toàn bộ lịch sử làm bài? Không thể hoàn tác.')) { saveAll([]); renderHistory(filter); toast('Đã xóa lịch sử'); } };
  }

  /* ---------- chi tiết một lần làm ---------- */
  function reviewCard(id, chosen, i) {
    const q = Q[id];
    return `<article class="qcard review-item">
      <div class="qnum">${i !== undefined ? 'Câu ' + (i + 1) + ' · ' : ''}Chương ${q.chapter} · Câu ${q.num}</div>
      <p class="qtext">${esc(q.q)}</p>
      <div class="opts">${q.options.map((o, k) => `<div class="opt ${k === q.ans ? 'correct' : k === chosen ? 'wrong' : ''}"><span class="letter">${LETTERS[k]}</span><span>${esc(o)}</span></div>`).join('')}</div>
      <div class="ans-line">${chosen === undefined ? 'Bạn bỏ trống câu này' : 'Bạn chọn ' + LETTERS[chosen]} · Đáp án đúng: <b>${LETTERS[q.ans]}</b></div>
    </article>`;
  }

  function renderAttempt(id, mode) {
    const at = getAttempt(id);
    if (!at) { location.hash = '#/history'; return; }
    if (isExamOpen(at)) { location.hash = '#/play/' + id; return; }
    mode = mode || 'wrong';
    const st = stats(at);
    const exam = at.type === 'exam';
    let ids;
    if (mode === 'wrong') ids = st.wrongIds;
    else if (mode === 'all') ids = at.qids.filter(x => x in at.answers || exam);
    else ids = exam ? at.qids.filter(x => !(x in at.answers)) : [];
    const canContinue = !exam && st.answered < st.total;
    app.innerHTML = `
      <a class="back" href="#/history">← Lịch sử</a>
      <div class="card">
        <span class="chip">${exam ? 'Thi thử' : at.type === 'retry' ? 'Làm lại câu sai' : 'Chương ' + at.chapter}</span>
        <h2>${esc(at.title)}</h2>
        <p class="muted" style="margin:0">${fmtDate(at.createdAt)} · làm ${st.answered}/${st.total} câu${exam ? ' · ' + score10(st.correct, st.total) + ' điểm' : ''}</p>
        <div class="kpis">
          <div class="kpi"><b>${st.answered}</b><span>Đã làm</span></div>
          <div class="kpi"><b style="color:var(--ok)">${st.correct}</b><span>Đúng</span></div>
          <div class="kpi"><b style="color:var(--bad)">${st.wrong}</b><span>Sai</span></div>
        </div>
        <div class="row">
          ${st.wrongIds.length ? `<button class="btn btn-primary" id="retryBtn">Làm lại ${st.wrongIds.length} câu sai</button>` : ''}
          ${canContinue ? `<a class="btn btn-dark" href="#/play/${at.id}" id="contBtn">Làm tiếp lần này</a>` : ''}
          <button class="btn btn-danger btn-sm" id="delBtn">Xóa lần này</button>
        </div>
      </div>
      <div class="tabs" style="margin-top:18px">
        <button data-m="wrong" class="${mode === 'wrong' ? 'active' : ''}">Câu sai (${st.wrong})</button>
        <button data-m="all" class="${mode === 'all' ? 'active' : ''}">${exam ? 'Toàn bộ đề' : 'Câu đã làm'} (${exam ? st.total : st.answered})</button>
        ${exam ? `<button data-m="skip" class="${mode === 'skip' ? 'active' : ''}">Bỏ trống (${st.total - st.answered})</button>` : ''}
      </div>
      ${ids.length ? ids.map(x => reviewCard(x, at.answers[x], exam ? at.qids.indexOf(x) : undefined)).join('') : `<div class="card empty">${mode === 'wrong' ? 'Không có câu sai nào trong lần này. 🎉' : 'Không có câu nào.'}</div>`}
    `;
    app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => renderAttempt(id, b.dataset.m));
    const rb = document.getElementById('retryBtn'); if (rb) rb.onclick = () => startRetry(at);
    const cb = document.getElementById('contBtn'); if (cb) cb.onclick = () => { at.status = 'doing'; const i = at.qids.findIndex(x => !(x in at.answers)); at.current = i < 0 ? 0 : i; putAttempt(at); };
    document.getElementById('delBtn').onclick = () => { if (confirm('Xóa lần làm này khỏi lịch sử?')) { deleteAttempt(id); location.hash = '#/history'; } };
  }

  if (!DATA.questions.length) {
    app.innerHTML = '<div class="card empty">Chưa tải được ngân hàng câu hỏi (questions.js).</div>';
  } else route();
})();
