(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TYPE_NAMES = { single: '单项选择题', multiple: '多项选择题', judge: '判断题' };
  const TARGET_COUNTS = { single: 70, multiple: 20, judge: 10 };
  const EXAM_SECONDS = 90 * 60;
  const bank = Array.isArray(window.TUOYU_QUESTION_BANK) ? window.TUOYU_QUESTION_BANK : [];

  let questions = [];
  let index = 0;
  let answers = new Map();
  let graded = new Map();
  let remaining = EXAM_SECONDS;
  let timerId = null;
  let examFinished = false;

  function show(view) {
    ['loading', 'home', 'exam', 'result', 'loadError'].forEach(id => $(id).classList.toggle('hidden', id !== view));
  }

  function randomInt(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      const n = new Uint32Array(1);
      window.crypto.getRandomValues(n);
      return n[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function validateBank() {
    if (bank.length !== 3000) throw new Error(`题库数量不正确：应为 3000 题，当前读取到 ${bank.length} 题。`);
    for (const [type, count] of Object.entries(TARGET_COUNTS)) {
      const available = bank.filter(q => q && q.type === type).length;
      if (available < count) throw new Error(`${TYPE_NAMES[type]}数量不足：需要 ${count} 题，当前只有 ${available} 题。`);
    }
    for (const q of bank) {
      if (!q || typeof q.stem !== 'string' || !q.type || q.answer == null) throw new Error('题库中存在缺少题干、题型或答案的记录。');
    }
  }

  function makeExamUrl() {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = 'start';
    return url.toString();
  }

  function drawQr() {
    const canvas = $('qrCanvas');
    const unavailable = $('qrUnavailable');
    const link = makeExamUrl();
    $('examLink').href = link;
    $('examLink').textContent = '打开考试入口';

    // 本地 file:// 地址不能被其他手机访问；部署到 GitHub Pages 后会自动生成可扫码二维码。
    if (window.location.protocol === 'file:') {
      canvas.classList.add('hidden');
      unavailable.classList.remove('hidden');
      unavailable.textContent = '请先将本项目发布到 GitHub Pages。发布后重新打开网页，这里就会自动显示考场二维码，无需手动生成。';
      return;
    }

    try {
      if (typeof window.QRCode !== 'function') throw new Error('二维码模块未加载');
      const qr = new window.QRCode(0, window.QRErrorCorrectLevel.M);
      qr.addData(link);
      qr.make();
      const count = qr.getModuleCount();
      const ctx = canvas.getContext('2d');
      const size = canvas.width;
      const quiet = 4;
      const unit = Math.floor(size / (count + quiet * 2));
      const drawn = unit * (count + quiet * 2);
      const offset = Math.floor((size - drawn) / 2) + quiet * unit;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#173b35';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) ctx.fillRect(offset + c * unit, offset + r * unit, unit, unit);
        }
      }
      canvas.classList.remove('hidden');
      unavailable.classList.add('hidden');
    } catch (err) {
      canvas.classList.add('hidden');
      unavailable.classList.remove('hidden');
      unavailable.textContent = '二维码生成失败：' + (err.message || '未知错误') + '。请确认网站地址正常后刷新页面。';
    }
  }

  function buildRandomPaper() {
    const paper = [];
    for (const [type, count] of Object.entries(TARGET_COUNTS)) {
      const pool = bank.filter(q => q.type === type);
      paper.push(...shuffle(pool).slice(0, count));
    }
    return shuffle(paper);
  }

  function startExam() {
    questions = buildRandomPaper();
    index = 0;
    answers = new Map();
    graded = new Map();
    remaining = EXAM_SECONDS;
    examFinished = false;
    $('candidateName').value = '';
    show('exam');
    renderQuestion();
    updateTimer();
    clearInterval(timerId);
    timerId = window.setInterval(() => {
      remaining--;
      updateTimer();
      if (remaining <= 0) finishExam(true);
    }, 1000);
  }

  function updateTimer() {
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    $('timer').textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function answerText(q, value) {
    if (value == null || (Array.isArray(value) && !value.length)) return '未作答';
    if (q.type === 'judge') return String(value);
    const keys = Array.isArray(value) ? value.slice().sort() : String(value).split('');
    return keys.map(k => q.options && q.options[k] ? `${k}. ${q.options[k]}` : k).join('；');
  }

  function isCorrect(q, given) {
    if (q.type === 'multiple') {
      const userKeys = Array.isArray(given) ? given.slice().sort().join('') : '';
      const rightKeys = String(q.answer).split('').sort().join('');
      return userKeys === rightKeys;
    }
    return String(given ?? '') === String(q.answer);
  }

  function gradeCurrent(given) {
    const q = questions[index];
    answers.set(q.id, given);
    graded.set(q.id, isCorrect(q, given));
    renderQuestion();
  }

  function renderQuestion() {
    const q = questions[index];
    const done = graded.has(q.id);
    const answer = answers.get(q.id);
    $('typeLabel').textContent = TYPE_NAMES[q.type];
    $('multiHint').classList.toggle('hidden', q.type !== 'multiple' || done);
    $('questionCounter').textContent = `第 ${index + 1} / ${questions.length} 题`;
    $('progressText').textContent = `已完成 ${graded.size} / ${questions.length} 题`;
    $('progressBar').style.width = `${graded.size}%`;
    $('questionStem').textContent = q.stem;
    $('options').replaceChildren();

    const entries = q.type === 'judge' ? [['对', '对'], ['错', '错']] : Object.entries(q.options || {});
    entries.forEach(([key, value]) => {
      const label = document.createElement('label');
      label.className = 'option' + ((Array.isArray(answer) ? answer.includes(key) : answer === key) ? ' selected' : '') + (done ? ' locked' : '');
      const input = document.createElement('input');
      input.type = q.type === 'multiple' ? 'checkbox' : 'radio';
      input.name = 'question-answer';
      input.value = key;
      input.disabled = done;
      input.checked = Array.isArray(answer) ? answer.includes(key) : answer === key;
      const keySpan = document.createElement('span');
      keySpan.className = 'option-key';
      keySpan.textContent = key;
      const textSpan = document.createElement('span');
      textSpan.className = 'option-text';
      textSpan.textContent = value;
      input.addEventListener('change', () => {
        if (q.type === 'multiple') {
          const selected = [...$('options').querySelectorAll('input:checked')].map(el => el.value).sort();
          answers.set(q.id, selected);
          $('confirmAnswer').disabled = selected.length === 0;
        } else {
          gradeCurrent(key);
        }
        label.classList.toggle('selected', input.checked);
      });
      label.append(input, keySpan, textSpan);
      $('options').append(label);
    });

    $('confirmAnswer').classList.toggle('hidden', q.type !== 'multiple' || done);
    $('confirmAnswer').disabled = !(Array.isArray(answer) && answer.length > 0);
    $('feedback').classList.toggle('hidden', !done);
    if (done) {
      const correct = graded.get(q.id);
      $('feedback').classList.toggle('wrong', !correct);
      $('feedbackTitle').textContent = correct ? '回答正确！' : '回答错误';
      $('feedbackYour').textContent = '你的答案：' + answerText(q, answer);
      $('feedbackCorrect').textContent = '正确答案：' + answerText(q, q.answer);
      $('feedbackExplanation').textContent = q.explanation || '本题暂无解析。';
      $('answerState').textContent = correct ? '本题回答正确' : '本题回答错误';
    } else {
      $('answerState').textContent = q.type === 'multiple' ? '请选择全部正确选项，再确认答案' : '请选择一个答案，系统将立即判定';
    }
    $('nextQuestion').disabled = !done;
    $('nextQuestion').textContent = index === questions.length - 1 ? '查看考试成绩' : '下一题';
  }

  function finishExam(timeUp = false) {
    if (examFinished) return;
    examFinished = true;
    clearInterval(timerId);
    const totalCorrect = questions.reduce((n, q) => n + (graded.get(q.id) === true ? 1 : 0), 0);
    const doneCount = graded.size;
    $('score').textContent = String(totalCorrect);
    const name = $('candidateName').value.trim();
    $('resultName').textContent = `${name ? `考生：${name} · ` : ''}${timeUp ? '考试时间结束，已自动交卷' : '已完成 100 道题'}`;
    const perType = Object.entries(TARGET_COUNTS).map(([type]) => {
      const rows = questions.filter(q => q.type === type);
      const right = rows.filter(q => graded.get(q.id) === true).length;
      return `<div><b>${right} / ${rows.length}</b><span>${TYPE_NAMES[type]}</span></div>`;
    }).join('');
    $('resultStats').innerHTML = perType + `<div><b>${doneCount} / 100</b><span>已作答</span></div>`;
    const wrong = questions.map((q, i) => ({ q, i, answer: answers.get(q.id), correct: graded.get(q.id) === true })).filter(x => !x.correct);
    $('wrongList').replaceChildren();
    if (!wrong.length) {
      const msg = document.createElement('p');
      msg.textContent = '全部答对，做得很好！';
      $('wrongList').append(msg);
    } else {
      wrong.forEach(({q, i, answer}) => {
        const item = document.createElement('article');
        item.className = 'wrong-item';
        const h = document.createElement('h3'); h.textContent = `${i + 1}. ${q.stem}`;
        const a = document.createElement('p'); a.textContent = '你的答案：' + answerText(q, answer);
        const r = document.createElement('p'); r.className = 'right-answer'; r.textContent = '正确答案：' + answerText(q, q.answer);
        const e = document.createElement('p'); e.textContent = '解析：' + (q.explanation || '本题暂无解析。');
        item.append(h, a, r, e); $('wrongList').append(item);
      });
    }
    show('result');
  }

  function init() {
    try {
      validateBank();
      drawQr();
      if (window.location.hash === '#start') startExam();
      else show('home');
    } catch (err) {
      $('loadErrorText').textContent = err.message || String(err);
      show('loadError');
    }
  }

  $('copyLink').addEventListener('click', async () => {
    const url = makeExamUrl();
    try {
      await navigator.clipboard.writeText(url);
      $('copyLink').textContent = '已复制';
    } catch (_) {
      const temp = document.createElement('textarea');
      temp.value = url; document.body.append(temp); temp.select();
      document.execCommand('copy'); temp.remove(); $('copyLink').textContent = '已复制';
    }
  });
  $('startHere').addEventListener('click', startExam);
  $('confirmAnswer').addEventListener('click', () => {
    const q = questions[index];
    const chosen = answers.get(q.id);
    if (q.type === 'multiple' && Array.isArray(chosen) && chosen.length) gradeCurrent(chosen);
  });
  $('nextQuestion').addEventListener('click', () => {
    if (!graded.has(questions[index].id)) return;
    if (index === questions.length - 1) finishExam(false);
    else { index++; renderQuestion(); window.scrollTo({top: 0, behavior: 'smooth'}); }
  });
  $('retry').addEventListener('click', startExam);
  $('returnHome').addEventListener('click', () => { clearInterval(timerId); window.location.hash = ''; show('home'); });

  init();
})();
