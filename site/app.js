/* ==========================================================================
   2027 期末复习冲刺站 · 主应用控制器（100% 离线，支持 file:// 双击运行）
   ========================================================================== */

(function () {
  const DATA = window.REVIEW_DATA;
  if (!DATA) {
    document.getElementById('viewContainer').innerHTML =
      '<div class="empty-state">未加载到 <code>data.js</code>，请确认 <code>site/data.js</code> 存在且语法正确。</div>';
    return;
  }

  const STORAGE_KEY_FC = 'final_review_2027_flashcards_v1';
  const STORAGE_KEY_STARS = 'final_review_2027_stars_v1';
  const STORAGE_KEY_QUIZ = 'final_review_2027_quiz_v1';
  const STORAGE_KEY_THEME = 'final_review_2027_theme_v1';

  const appState = {
    currentView: 'overview', // 'overview' | exam.id
    dsSubTab: 'algo',        // 'algo' | 'cheatsheet'
    // 闪卡状态
    fcChapter: 'ALL',
    fcStatus: 'ALL',         // ALL | unseen | review | mastered
    fcMode: 'card',          // card | list
    fcOrder: [],
    fcCursor: 0,
    fcFlipped: false,
    fcShuffled: false,
    // 速查表状态
    csSearch: '',
    csOnlyStarred: false,
    csOpenChapters: {},
    mmOpen: {},
    openQuizCards: {}
  };

  /* -------------------- 本地存储安全封装 -------------------- */
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // 忽略无痕模式写入受限
    }
  }

  let fcProgress = loadJson(STORAGE_KEY_FC, {});   // { [cardId]: 'mastered' | 'review' }
  let starredItems = loadJson(STORAGE_KEY_STARS, {}); // { [itemId]: true }
  let quizAnswers = loadJson(STORAGE_KEY_QUIZ, {});   // { [quizId]: chosenIndex }

  /* -------------------- 工具函数 -------------------- */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2000);
  }

  function renderMath(el) {
    if (typeof window.renderMathInElement === 'function') {
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true }
          ],
          throwOnError: false,
          strict: false
        });
      } catch (e) {
        console.warn('KaTeX render warning:', e);
      }
    }
  }

  function formatDateCn(iso) {
    const d = new Date(iso);
    const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day} (${week})`;
  }

  function daysLeft(iso) {
    const diff = new Date(iso).getTime() - Date.now();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  function highlightText(raw, kw) {
    const safe = esc(raw);
    if (!kw) return safe;
    // 不破坏 $...$ 内部公式：仅对非公式文本高亮
    const parts = safe.split(/(\$\$[\s\S]*?\$\$|\$[^$]+?\$)/g);
    const re = new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return parts
      .map((p) => (p.startsWith('$') ? p : p.replace(re, (m) => `<mark class="hl">${m}</mark>`)))
      .join('');
  }

  /* -------------------- 主题切换 -------------------- */
  function initTheme() {
    const saved = loadJson(STORAGE_KEY_THEME, null);
    const preferDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (preferDark ? 'dark' : 'light'));

    document.getElementById('btnTheme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      saveJson(STORAGE_KEY_THEME, next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.getElementById('themeIcon').textContent = theme === 'dark' ? '☀️' : '🌙';
    document.getElementById('themeLabel').textContent = theme === 'dark' ? '浅色模式' : '深色模式';
  }

  /* -------------------- 倒计时引擎 -------------------- */
  function updateCountdown() {
    const now = Date.now();
    const upcoming = DATA.exams
      .slice()
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .find((e) => new Date(e.date).getTime() > now);

    const badge = document.getElementById('nextExamBadge');
    const title = document.getElementById('nextExamTitle');
    const dateEl = document.getElementById('nextExamDate');

    if (!upcoming) {
      badge.textContent = '🎉 全部考试已结束';
      title.textContent = '祝期末高分通过，寒假快乐！';
      dateEl.textContent = '所有科目均已考完，可以随时回来查阅整理好的笔记。';
      ['cdDays', 'cdHours', 'cdMins', 'cdSecs'].forEach((id) => (document.getElementById(id).textContent = '00'));
      return;
    }

    const diff = Math.max(0, new Date(upcoming.date).getTime() - now);
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);

    const sameDay = DATA.exams.filter((e) => e.date.slice(0, 10) === upcoming.date.slice(0, 10));
    badge.textContent = days <= 3 ? '🔥 紧急倒计时' : '⏳ 最近一场考试';
    title.textContent = sameDay.map((e) => e.name).join(' / ');
    dateEl.textContent = `考试时间：${formatDateCn(upcoming.date)} · 点击下方科目卡片立即开刷`;

    document.getElementById('cdDays').textContent = String(days).padStart(2, '0');
    document.getElementById('cdHours').textContent = String(hours).padStart(2, '0');
    document.getElementById('cdMins').textContent = String(mins).padStart(2, '0');
    document.getElementById('cdSecs').textContent = String(secs).padStart(2, '0');
  }

  /* -------------------- 顶部 7 科导航 -------------------- */
  function renderSubjectNav() {
    const nav = document.getElementById('subjectNav');
    nav.innerHTML = DATA.exams
      .map((ex) => {
        const dLeft = daysLeft(ex.date);
        const chipCls = dLeft <= 0 ? 'done' : dLeft <= 5 ? 'soon' : '';
        const chipTxt = dLeft <= 0 ? '已考' : `剩 ${dLeft} 天`;
        const typeLabel = ex.type === 'flashcard' ? '背诵闪卡' : ex.type === 'algo' ? '算法演示+速查' : '公式速查';
        return `
          <button class="subj-tab ${appState.currentView === ex.id ? 'active' : ''}" data-subj="${ex.id}" type="button">
            <div class="subj-tab-top">
              <span>${ex.date.slice(5, 10)}</span>
              <span class="days-chip ${chipCls}">${chipTxt}</span>
            </div>
            <div class="subj-tab-name">${ex.icon} ${esc(ex.shortName)}</div>
            <div class="subj-tab-meta">
              <span>${typeLabel}</span>
            </div>
          </button>`;
      })
      .join('');

    nav.querySelectorAll('[data-subj]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.subj));
    });

    const activeTab = nav.querySelector('.subj-tab.active');
    if (activeTab && window.innerWidth <= 980) {
      activeTab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  /* -------------------- 视图切换总控 -------------------- */
  function switchView(viewId) {
    if (window.AlgoViz) window.AlgoViz.unmount();
    appState.currentView = viewId;
    document.body.classList.toggle('in-subject', viewId !== 'overview');
    appState.fcChapter = 'ALL';
    appState.fcStatus = 'ALL';
    appState.fcCursor = 0;
    appState.fcFlipped = false;
    appState.fcShuffled = false;
    appState.csSearch = '';
    appState.csOnlyStarred = false;

    renderSubjectNav();
    if (viewId === 'overview') {
      renderOverview();
    } else {
      const exam = DATA.exams.find((e) => e.id === viewId);
      if (!exam) return renderOverview();
      if (exam.type === 'flashcard') renderFlashcardView(exam);
      else if (exam.type === 'algo') renderDataStructuresView(exam);
      else renderCheatsheetView(exam);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* -------------------- XMind 风格横向思维导图渲染与点击跳转 -------------------- */
  function buildMindmapHtml(exam) {
    const mm = DATA.mindmaps && DATA.mindmaps[exam.id];
    if (!mm) return '';
    if (appState.mmOpen[exam.id] === undefined) appState.mmOpen[exam.id] = true;
    const isOpen = !!appState.mmOpen[exam.id];
    const tones = ['primary', 'purple', 'success', 'warning', 'danger'];
    const branchesHtml = mm.branches
      .map((br, idx) => {
        const tone = tones[idx % tones.length];
        const leavesHtml = br.nodes
          .map(
            (nd) =>
              `<div class="xmind-leaf-wrap"><button class="xmind-leaf" type="button" data-mm-ch="${esc(br.targetChapter || '')}" data-mm-item="${esc(nd.targetItem || '')}" data-mm-fc="${esc(br.targetFcChapter || '')}">${esc(nd.label)}</button></div>`
          )
          .join('');
        return `
          <div class="xmind-branch" data-tone="${tone}">
            <button class="xmind-topic" type="button" data-mm-ch="${esc(br.targetChapter || '')}" data-mm-fc="${esc(br.targetFcChapter || '')}">
              <span>${esc(br.title)}</span>
              ${br.weight ? `<span class="xmind-weight">${esc(br.weight)}</span>` : ''}
            </button>
            <div class="xmind-leaves">${leavesHtml}</div>
          </div>`;
      })
      .join('');

    return `
      <section class="mindmap-box ${isOpen ? 'open' : ''}" id="mindmapBox">
        <button class="mindmap-head" id="btnMindmapToggle" type="button">
          <span>🗺️ XMind 风格学科思维导图（点击任意分支/节点直达对应考点）</span>
          <span class="mindmap-chev">▶</span>
        </button>
        <div class="mindmap-body">
          <div class="xmind-canvas">
            <div class="xmind-root">${exam.icon} ${esc(mm.root || exam.name)}</div>
            <div class="xmind-branches">${branchesHtml}</div>
          </div>
          <div class="xmind-tip">💡 提示：左右滑动可查看完整思维导图，点击任意节点立即定位到对应知识点卡片。</div>
        </div>
      </section>`;
  }

  function bindMindmapEvents(exam, container) {
    const box = container.querySelector('#mindmapBox');
    if (!box) return;
    box.querySelector('#btnMindmapToggle').addEventListener('click', () => {
      const willOpen = !box.classList.contains('open');
      box.classList.toggle('open', willOpen);
      appState.mmOpen[exam.id] = willOpen;
    });

    box.querySelectorAll('[data-mm-ch], [data-mm-item], [data-mm-fc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fcCh = btn.dataset.mmFc;
        const chId = btn.dataset.mmCh;
        const itemId = btn.dataset.mmItem;

        // 闪卡科目：点击导图分支直接切换对应章节
        if (exam.type === 'flashcard' && fcCh) {
          appState.fcChapter = fcCh;
          appState.fcStatus = 'ALL';
          renderFlashcardView(exam, false);
          showToast(`已切换至：${fcCh}`);
          return;
        }

        // 数据结构：若当前在算法可视化标签页，自动切到速查表标签页并定位
        if (exam.type === 'algo' && appState.dsSubTab !== 'cheatsheet') {
          if (window.AlgoViz) window.AlgoViz.unmount();
          appState.dsSubTab = 'cheatsheet';
          if (chId) {
            if (!appState.csOpenChapters[exam.id]) appState.csOpenChapters[exam.id] = {};
            appState.csOpenChapters[exam.id][chId] = true;
          }
          renderDataStructuresView(exam);
          scrollToTarget(chId, itemId);
          return;
        }

        // 速查表科目：展开对应章节并平滑定位高亮
        if (chId) {
          if (!appState.csOpenChapters[exam.id]) appState.csOpenChapters[exam.id] = {};
          appState.csOpenChapters[exam.id][chId] = true;
          appState.csSearch = '';
          appState.csOnlyStarred = false;
          renderCheatsheetBody(exam, document.getElementById('viewContainer'));
          scrollToTarget(chId, itemId);
        }
      });
    });
  }

  function scrollToTarget(chId, itemId) {
    setTimeout(() => {
      const target =
        (itemId && document.getElementById('item-' + itemId)) ||
        (chId && document.querySelector(`[data-ch-id="${chId}"]`));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (target.classList.contains('item-card')) {
          target.classList.remove('jump-hl');
          void target.offsetWidth;
          target.classList.add('jump-hl');
        }
      }
    }, 60);
  }

  /* -------------------- 视图 0：全部考试总览 -------------------- */
  function renderOverview() {
    const header = document.getElementById('subjectHeader');
    const container = document.getElementById('viewContainer');

    header.innerHTML = `
      <div class="subject-header-row">
        <div>
          <h2 class="subject-title">📅 2027 期末 7 科作战日程表</h2>
          <p class="subject-desc">已基于你上传的 173 张本校模拟试题、往年试卷与马原题库提炼核心考点；无本地资料的《大学英语》已按四六级高频题型生成完整冲刺模板并标注“待补充本地资料”。</p>
        </div>
        <span class="pill pill-success">离线独立运行 · 零外网依赖</span>
      </div>
    `;

    const cards = DATA.exams
      .map((ex) => {
        const dLeft = daysLeft(ex.date);
        let statsLine = '';
        let pct = 0;

        if (ex.type === 'flashcard') {
          const list = DATA.flashcards[ex.id] || [];
          const mastered = list.filter((c) => fcProgress[c.id] === 'mastered').length;
          const review = list.filter((c) => fcProgress[c.id] === 'review').length;
          pct = list.length ? Math.round((mastered / list.length) * 100) : 0;
          statsLine = `共 ${list.length} 张闪卡 · 已掌握 ${mastered} · 需再背 ${review}`;
        } else {
          const cs = DATA.cheatsheets[ex.id];
          const totalItems = cs ? cs.chapters.reduce((s, ch) => s + ch.items.length, 0) : 0;
          const starCount = cs
            ? cs.chapters.reduce((s, ch) => s + ch.items.filter((it) => starredItems[it.id]).length, 0)
            : 0;
          pct = totalItems ? Math.min(100, Math.round((starCount / totalItems) * 100)) : 0;
          statsLine =
            ex.type === 'algo'
              ? `4 大算法单步可视化 + ${totalItems} 条高频考点速查`
              : `${cs ? cs.chapters.length : 0} 大章节 · ${totalItems} 条公式与题型 · 已标星 ${starCount}`;
        }

        const pillCls = ex.needsLocalData ? 'pill-warning' : 'pill-primary';
        return `
          <div class="overview-card" data-open-subj="${ex.id}">
            <div class="overview-card-head">
              <span class="pill ${pillCls}">${esc(ex.sourceBadge)}</span>
              <span class="days-chip ${dLeft <= 5 && dLeft > 0 ? 'soon' : ''}">${dLeft <= 0 ? '已结束' : `还有 ${dLeft} 天`}</span>
            </div>
            <h3>${ex.icon} ${esc(ex.name)}</h3>
            <div style="font-size:13px;color:var(--text-muted)">🗓 考试日期：${formatDateCn(ex.date)}</div>
            <div style="font-size:13px;color:var(--text-muted)">${esc(ex.examPattern)}</div>
            <div style="font-size:12.5px;font-weight:700;color:var(--primary)">${statsLine}</div>
            ${ex.type === 'flashcard' ? `<div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
          </div>`;
      })
      .join('');

    container.innerHTML = `<div class="overview-grid">${cards}</div>`;
    container.querySelectorAll('[data-open-subj]').forEach((el) => {
      el.addEventListener('click', () => switchView(el.dataset.openSubj));
    });
  }

  /* -------------------- 视图 1：背诵闪卡（马原 / 大英） -------------------- */
  function getFilteredFlashcards(examId) {
    const all = DATA.flashcards[examId] || [];
    return all.filter((c) => {
      if (appState.fcChapter !== 'ALL' && c.chapter !== appState.fcChapter) return false;
      const st = fcProgress[c.id] || 'unseen';
      if (appState.fcStatus !== 'ALL' && st !== appState.fcStatus) return false;
      return true;
    });
  }

  function rebuildFlashcardOrder(examId, shuffle) {
    const filtered = getFilteredFlashcards(examId);
    const ids = filtered.map((c) => c.id);
    if (shuffle) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }
    appState.fcOrder = ids;
    appState.fcCursor = 0;
    appState.fcFlipped = false;
    appState.fcShuffled = !!shuffle;
  }

  function renderFlashcardView(exam, keepOrder) {
    const all = DATA.flashcards[exam.id] || [];
    if (!keepOrder) rebuildFlashcardOrder(exam.id, appState.fcShuffled);

    const chapters = [...new Set(all.map((c) => c.chapter))];
    const masteredCnt = all.filter((c) => fcProgress[c.id] === 'mastered').length;
    const reviewCnt = all.filter((c) => fcProgress[c.id] === 'review').length;
    const unseenCnt = all.length - masteredCnt - reviewCnt;
    const pct = all.length ? Math.round((masteredCnt / all.length) * 100) : 0;

    const header = document.getElementById('subjectHeader');
    header.innerHTML = `
      <div class="subject-header-row">
        <div>
          <h2 class="subject-title">
            ${exam.icon} ${esc(exam.name)}
            <span class="pill ${exam.needsLocalData ? 'pill-warning' : 'pill-primary'}">${esc(exam.sourceBadge)}</span>
          </h2>
          <p class="subject-desc">🗓 ${formatDateCn(exam.date)} · ${esc(exam.examPattern)}</p>
        </div>
        <div style="min-width:190px">
          <div style="font-size:12.5px;font-weight:700;margin-bottom:4px;display:flex;justify-content:space-between">
            <span>背诵掌握度</span><span>${pct}% (${masteredCnt}/${all.length})</span>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
      </div>
    `;

    const cardMap = {};
    all.forEach((c) => (cardMap[c.id] = c));
    const orderedCards = appState.fcOrder.map((id) => cardMap[id]).filter(Boolean);
    if (appState.fcCursor >= orderedCards.length) appState.fcCursor = Math.max(0, orderedCards.length - 1);
    const curCard = orderedCards[appState.fcCursor];

    const container = document.getElementById('viewContainer');
    let bodyHtml = '';

    if (orderedCards.length === 0) {
      bodyHtml = `<div class="empty-state">当前筛选条件下没有卡片啦 🎉 点击上方“全部状态”或切换章节继续背诵！</div>`;
    } else if (appState.fcMode === 'list') {
      bodyHtml = `<div class="fc-list">${orderedCards
        .map((c, idx) => {
          const st = fcProgress[c.id];
          const stBadge =
            st === 'mastered'
              ? '<span class="pill pill-success">已掌握</span>'
              : st === 'review'
              ? '<span class="pill pill-warning">需再背</span>'
              : '<span class="pill pill-primary">未学习</span>';
          return `
            <div class="fc-list-item">
              <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
                <div><span class="pill pill-purple">${esc(c.chapter)}</span> <span class="pill ${c.source.includes('待补充') ? 'pill-warning' : 'pill-primary'}">${esc(c.source)}</span></div>
                ${stBadge}
              </div>
              <div class="fc-list-q">${idx + 1}. ${esc(c.q)}</div>
              <div class="fc-list-a">答：${esc(c.a)}</div>
              ${c.tip ? `<div class="fc-tip">💡 ${esc(c.tip)}</div>` : ''}
            </div>`;
        })
        .join('')}</div>`;
    } else {
      const st = fcProgress[curCard.id];
      const stBadge =
        st === 'mastered'
          ? '<span class="pill pill-success">✅ 已掌握</span>'
          : st === 'review'
          ? '<span class="pill pill-warning">🔁 需再背</span>'
          : '<span class="pill pill-primary">🆕 未标记</span>';

      bodyHtml = `
        <div class="fc-stage">
          <div class="fc-card ${appState.fcFlipped ? 'flipped' : ''}" id="fcCardEl">
            <div class="fc-face fc-front">
              <div class="fc-face-top">
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <span class="pill pill-purple">${esc(curCard.chapter)}</span>
                  <span class="pill ${curCard.source.includes('待补充') ? 'pill-warning' : 'pill-primary'}">${esc(curCard.source)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px">
                  ${stBadge}
                  <span style="font-size:12.5px;font-weight:700;color:var(--text-soft)">${appState.fcCursor + 1} / ${orderedCards.length}</span>
                </div>
              </div>
              <div class="fc-q">${esc(curCard.q)}</div>
              <div class="fc-hint">👆 点击卡片或按 <kbd>Space</kbd> 翻看标准答案</div>
            </div>

            <div class="fc-face fc-back">
              <div class="fc-face-top">
                <span class="pill pill-success">标准答案与记忆点</span>
                <span style="font-size:12.5px;font-weight:700;color:var(--text-soft)">${appState.fcCursor + 1} / ${orderedCards.length}</span>
              </div>
              <div>
                <div class="fc-a">${esc(curCard.a)}</div>
                ${curCard.tip ? `<div class="fc-tip"><strong>💡 记忆锚点 / 避坑：</strong>${esc(curCard.tip)}</div>` : ''}
              </div>
              <div class="fc-hint">👆 再次点击翻回题面</div>
            </div>
          </div>
        </div>

        <div class="fc-controls">
          <button class="btn" id="btnFcPrev" type="button" ${appState.fcCursor <= 0 ? 'disabled' : ''}>← 上一题</button>
          <button class="btn btn-warning" id="btnMarkReview" type="button">🔁 标记“需再背”</button>
          <button class="btn btn-success" id="btnMarkMastered" type="button">✅ 标记“已掌握”</button>
          <button class="btn" id="btnFcNext" type="button" ${appState.fcCursor >= orderedCards.length - 1 ? 'disabled' : ''}>下一题 →</button>
        </div>
        <div class="fc-shortcut-bar">
          快捷键：<kbd>Space</kbd> 翻面 · <kbd>←</kbd> / <kbd>→</kbd> 切题 · <kbd>1</kbd> 已掌握 · <kbd>2</kbd> 需再背
        </div>
        <div class="fc-swipe-hint">
          👆 点击卡片翻面 · 👈 👉 左右滑动切换上/下一题
        </div>
      `;
    }

    container.innerHTML = `
      ${buildMindmapHtml(exam)}
      <div class="fc-stats">
        <div class="stat-card"><div class="stat-num">${all.length}</div><div class="stat-label">本课总卡片</div></div>
        <div class="stat-card"><div class="stat-num" style="color:var(--success)">${masteredCnt}</div><div class="stat-label">已掌握</div></div>
        <div class="stat-card"><div class="stat-num" style="color:var(--warning)">${reviewCnt}</div><div class="stat-label">需再背</div></div>
        <div class="stat-card"><div class="stat-num" style="color:var(--primary)">${unseenCnt}</div><div class="stat-label">待首刷</div></div>
      </div>

      <div class="fc-toolbar">
        <div class="fc-filters">
          <select id="selFcChapter" class="select-input">
            <option value="ALL">全部章节 (${all.length})</option>
            ${chapters.map((ch) => `<option value="${esc(ch)}" ${appState.fcChapter === ch ? 'selected' : ''}>${esc(ch)}</option>`).join('')}
          </select>
          <select id="selFcStatus" class="select-input">
            <option value="ALL" ${appState.fcStatus === 'ALL' ? 'selected' : ''}>全部状态</option>
            <option value="review" ${appState.fcStatus === 'review' ? 'selected' : ''}>仅抽查“需再背” (${reviewCnt})</option>
            <option value="unseen" ${appState.fcStatus === 'unseen' ? 'selected' : ''}>仅看未学习 (${unseenCnt})</option>
            <option value="mastered" ${appState.fcStatus === 'mastered' ? 'selected' : ''}>仅看已掌握 (${masteredCnt})</option>
          </select>
        </div>
        <div class="fc-filters">
          <button class="btn btn-sm ${appState.fcShuffled ? 'btn-primary' : ''}" id="btnFcShuffle" type="button">🔀 随机乱序抽查</button>
          <button class="btn btn-sm" id="btnFcMode" type="button">${appState.fcMode === 'card' ? '📋 切换速览列表' : '🃏 切换翻卡模式'}</button>
          <button class="btn btn-sm btn-ghost" id="btnFcReset" type="button">🗑 清空本课进度</button>
        </div>
      </div>

      ${bodyHtml}
    `;

    // 绑定事件
    bindMindmapEvents(exam, container);
    container.querySelector('#selFcChapter').addEventListener('change', (e) => {
      appState.fcChapter = e.target.value;
      renderFlashcardView(exam, false);
    });
    container.querySelector('#selFcStatus').addEventListener('change', (e) => {
      appState.fcStatus = e.target.value;
      renderFlashcardView(exam, false);
    });
    container.querySelector('#btnFcShuffle').addEventListener('click', () => {
      rebuildFlashcardOrder(exam.id, true);
      showToast('已随机打乱当前题组顺序！');
      renderFlashcardView(exam, true);
    });
    container.querySelector('#btnFcMode').addEventListener('click', () => {
      appState.fcMode = appState.fcMode === 'card' ? 'list' : 'card';
      renderFlashcardView(exam, true);
    });
    container.querySelector('#btnFcReset').addEventListener('click', () => {
      if (!confirm(`确定要清空《${exam.name}》在本浏览器的背诵进度吗？`)) return;
      all.forEach((c) => delete fcProgress[c.id]);
      saveJson(STORAGE_KEY_FC, fcProgress);
      showToast('已清空本课本地进度');
      renderFlashcardView(exam, false);
    });

    if (curCard && appState.fcMode === 'card') {
      const cardEl = container.querySelector('#fcCardEl');
      let touchStartX = 0, touchStartY = 0, swiped = false;

      cardEl.addEventListener('touchstart', (e) => {
        if (!e.touches || !e.touches[0]) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        swiped = false;
      }, { passive: true });

      cardEl.addEventListener('touchend', (e) => {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          swiped = true;
          if (dx < 0 && appState.fcCursor < orderedCards.length - 1) {
            appState.fcCursor++;
            appState.fcFlipped = false;
            renderFlashcardView(exam, true);
          } else if (dx > 0 && appState.fcCursor > 0) {
            appState.fcCursor--;
            appState.fcFlipped = false;
            renderFlashcardView(exam, true);
          }
        }
      }, { passive: true });

      cardEl.addEventListener('click', () => {
        if (swiped) { swiped = false; return; }
        appState.fcFlipped = !appState.fcFlipped;
        cardEl.classList.toggle('flipped', appState.fcFlipped);
      });
      container.querySelector('#btnFcPrev').addEventListener('click', () => {
        if (appState.fcCursor > 0) {
          appState.fcCursor--;
          appState.fcFlipped = false;
          renderFlashcardView(exam, true);
        }
      });
      container.querySelector('#btnFcNext').addEventListener('click', () => {
        if (appState.fcCursor < orderedCards.length - 1) {
          appState.fcCursor++;
          appState.fcFlipped = false;
          renderFlashcardView(exam, true);
        }
      });
      const mark = (status) => {
        fcProgress[curCard.id] = status;
        saveJson(STORAGE_KEY_FC, fcProgress);
        showToast(status === 'mastered' ? '✅ 已标记为“已掌握”' : '🔁 已加入“需再背”队列');
        if (appState.fcStatus !== 'ALL') {
          rebuildFlashcardOrder(exam.id, appState.fcShuffled);
        } else if (appState.fcCursor < orderedCards.length - 1) {
          appState.fcCursor++;
        }
        appState.fcFlipped = false;
        renderFlashcardView(exam, true);
      };
      container.querySelector('#btnMarkMastered').addEventListener('click', () => mark('mastered'));
      container.querySelector('#btnMarkReview').addEventListener('click', () => mark('review'));
    }

    renderMath(container);
  }

  /* -------------------- 视图 2：公式与题型速查表 -------------------- */
  function renderCheatsheetBody(exam, container) {
    const cs = DATA.cheatsheets[exam.id];
    if (!cs) {
      container.innerHTML = '<div class="empty-state">该科目暂无速查表数据。</div>';
      return;
    }

    const kw = appState.csSearch.trim();
    const kwLow = kw.toLowerCase();

    // 默认打开前两章
    if (!appState.csOpenChapters[exam.id]) {
      appState.csOpenChapters[exam.id] = {};
      cs.chapters.forEach((ch, idx) => {
        appState.csOpenChapters[exam.id][ch.id] = idx < 2;
      });
    }

    let matchCount = 0;
    const chaptersHtml = cs.chapters
      .map((ch) => {
        const items = ch.items.filter((it) => {
          if (appState.csOnlyStarred && !starredItems[it.id]) return false;
          if (!kwLow) return true;
          const hay = [
            ch.title,
            it.title,
            it.badge || '',
            it.formula || '',
            (it.points || []).join(' '),
            (it.steps || []).join(' '),
            (it.pitfalls || []).join(' '),
            it.example || '',
            it.code ? (it.code.title || '') + ' ' + (it.code.content || it.code) : '',
            (it.quiz || []).map((qz) => qz.q + ' ' + qz.options.join(' ') + ' ' + (qz.explain || '')).join(' ')
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(kwLow);
        });
        if (!items.length) return '';
        matchCount += items.length;

        const isOpen = kwLow ? true : !!appState.csOpenChapters[exam.id][ch.id];
        const cardsHtml = items
          .map((it) => {
            const isStar = !!starredItems[it.id];
            return `
              <article class="item-card" id="item-${it.id}">
                <div class="item-card-head">
                  <div>
                    <h4 class="item-title">${highlightText(it.title, kw)}</h4>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                      ${it.badge ? `<span class="pill pill-danger">${esc(it.badge)}</span>` : ''}
                      ${it.source ? `<span class="pill pill-primary">${esc(it.source)}</span>` : ''}
                    </div>
                  </div>
                  <button class="star-btn ${isStar ? 'starred' : ''}" data-star-id="${it.id}" type="button" title="标星重点，考前速看">
                    ${isStar ? '⭐' : '☆'}
                  </button>
                </div>

                ${it.formula ? `<div class="formula-box">${esc(it.formula)}</div>` : ''}

                ${
                  it.points && it.points.length
                    ? `<div style="font-size:13.5px">
                        <div class="block-label" style="color:var(--text-muted)">📌 核心要点</div>
                        <ul>${it.points.map((p) => `<li>${highlightText(p, kw)}</li>`).join('')}</ul>
                      </div>`
                    : ''
                }

                ${
                  it.steps && it.steps.length
                    ? `<div class="steps-box">
                        <div class="block-label" style="color:var(--primary)">🧭 标准解题步骤</div>
                        <ol>${it.steps.map((s) => `<li>${highlightText(s, kw)}</li>`).join('')}</ol>
                      </div>`
                    : ''
                }

                ${
                  it.pitfalls && it.pitfalls.length
                    ? `<div class="pitfall-box">
                        <div class="block-label" style="color:var(--danger)">⚠️ 常见陷阱与易错点</div>
                        <ul>${it.pitfalls.map((p) => `<li>${highlightText(p, kw)}</li>`).join('')}</ul>
                      </div>`
                    : ''
                }

                ${
                  it.example
                    ? `<div class="example-box">
                        <div class="block-label" style="color:var(--success)">🎯 真题 / 模拟题经典拆解</div>
                        <div>${highlightText(it.example, kw)}</div>
                      </div>`
                    : ''
                }

                ${
                  it.code
                    ? `<div class="cpp-box">
                        <div class="cpp-box-head">
                          <span>💻 ${esc(typeof it.code === 'string' ? 'C++ 核心实现代码' : it.code.title || 'C++ 核心实现代码')}</span>
                          <button class="cpp-copy-btn" data-copy-code="${it.id}" type="button">📋 复制代码</button>
                        </div>
                        <pre class="cpp-pre" id="code-${it.id}">${esc(typeof it.code === 'string' ? it.code : it.code.content)}</pre>
                      </div>`
                    : ''
                }

                ${
                  it.quiz && it.quiz.length
                    ? (() => {
                        const isQOpen = kwLow ? true : !!appState.openQuizCards[it.id];
                        const qDone = it.quiz.filter((qz) => quizAnswers[qz.id] !== undefined).length;
                        const qRight = it.quiz.filter((qz) => quizAnswers[qz.id] === qz.answer).length;
                        return `
                      <div class="quiz-fold ${isQOpen ? 'open' : ''}" data-quiz-fold="${it.id}">
                        <button class="quiz-fold-head" data-toggle-quiz="${it.id}" type="button">
                          <span>📝 随堂刷题练习（共 ${it.quiz.length} 题 · 已做 ${qDone}/${it.quiz.length}${qDone ? ` · 对 ${qRight}` : ''}）</span>
                          <span class="quiz-fold-right">
                            <span>${isQOpen ? '收起' : '展开刷题'}</span>
                            <span class="quiz-fold-chev">▶</span>
                          </span>
                        </button>
                        <div class="quiz-section">
                          ${it.quiz
                            .map((qz, qIdx) => {
                              const chosen = quizAnswers[qz.id];
                              const answered = chosen !== undefined;
                              const isRight = answered && chosen === qz.answer;
                              return `
                                <div class="quiz-card">
                                  <div class="quiz-q">${qIdx + 1}. ${highlightText(qz.q, kw)}</div>
                                  <div class="quiz-options">
                                    ${qz.options
                                      .map((opt, optIdx) => {
                                        let cls = '';
                                        let mark = '';
                                        if (answered) {
                                          if (optIdx === qz.answer) {
                                            cls = 'correct';
                                            mark = '✅';
                                          } else if (optIdx === chosen) {
                                            cls = 'wrong';
                                            mark = '❌';
                                          }
                                        }
                                        return `<button class="quiz-opt ${cls}" data-quiz-id="${qz.id}" data-opt-idx="${optIdx}" type="button" ${answered ? 'disabled' : ''}><span>${highlightText(opt, kw)}</span><span>${mark}</span></button>`;
                                      })
                                      .join('')}
                                  </div>
                                  ${
                                    answered
                                      ? `<div class="quiz-explain">
                                          <div class="quiz-explain-head">
                                            <span style="color:${isRight ? 'var(--success)' : 'var(--danger)'}">${isRight ? '✅ 回答正确！' : '❌ 答错了，再看一眼解析：'}</span>
                                            <button class="quiz-reset-btn" data-quiz-reset="${qz.id}" type="button">↺ 重做</button>
                                          </div>
                                          <div>${highlightText(qz.explain || '', kw)}</div>
                                        </div>`
                                      : ''
                                  }
                                </div>`;
                            })
                            .join('')}
                        </div>
                      </div>`;
                      })()
                    : ''
                }
              </article>`;
          })
          .join('');

        return `
          <div class="chapter-box ${isOpen ? 'open' : ''}" data-ch-id="${ch.id}">
            <button class="chapter-head" type="button">
              <span>${highlightText(ch.title, kw)} <span style="font-size:12.5px;font-weight:600;color:var(--text-soft)">(${items.length} 条)</span></span>
              <span class="chapter-chevron">▶</span>
            </button>
            <div class="chapter-body">${cardsHtml}</div>
          </div>`;
      })
      .join('');

    // 统计本课选择题作答进度
    let totalQuiz = 0, doneQuiz = 0, rightQuiz = 0;
    cs.chapters.forEach((ch) =>
      ch.items.forEach((it) =>
        (it.quiz || []).forEach((qz) => {
          totalQuiz++;
          if (quizAnswers[qz.id] !== undefined) {
            doneQuiz++;
            if (quizAnswers[qz.id] === qz.answer) rightQuiz++;
          }
        })
      )
    );

    container.innerHTML = `
      ${buildMindmapHtml(exam)}
      <div class="cs-toolbar">
        <div class="cs-search-wrap">
          <span class="cs-search-icon">🔍</span>
          <input id="inpCsSearch" class="search-input" type="search" value="${esc(appState.csSearch)}" placeholder="实时搜索公式、定理、芯片型号、C++代码、选择题关键词…" />
        </div>
        <button class="btn btn-sm ${appState.csOnlyStarred ? 'active' : ''}" id="btnOnlyStarred" type="button">⭐ 仅看标星重点</button>
        <button class="btn btn-sm" id="btnExpandAll" type="button">展开全部</button>
        <button class="btn btn-sm" id="btnCollapseAll" type="button">折叠全部</button>
        ${totalQuiz ? `<span class="pill pill-purple" style="margin-left:auto">📝 随堂选择：已刷 ${doneQuiz}/${totalQuiz}${doneQuiz ? `（正确率 ${Math.round((rightQuiz / doneQuiz) * 100)}%）` : ''}</span>` : ''}
      </div>
      ${cs.examSummary ? `<div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 16px;margin-bottom:14px;font-size:13.5px;color:var(--text-muted)"><strong>📋 本校试卷画像：</strong>${esc(cs.examSummary)}</div>` : ''}
      ${matchCount ? chaptersHtml : '<div class="empty-state">没有找到匹配的考点，换个关键词或取消“仅看标星”试试。</div>'}
    `;

    // 绑定导图跳转与恢复搜索焦点
    bindMindmapEvents(exam, container);
    const searchEl = container.querySelector('#inpCsSearch');
    searchEl.addEventListener('input', (e) => {
      appState.csSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderCheatsheetBody(exam, container);
      const nextInput = container.querySelector('#inpCsSearch');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(pos, pos);
      }
    });

    container.querySelector('#btnOnlyStarred').addEventListener('click', () => {
      appState.csOnlyStarred = !appState.csOnlyStarred;
      renderCheatsheetBody(exam, container);
    });
    container.querySelector('#btnExpandAll').addEventListener('click', () => {
      cs.chapters.forEach((ch) => (appState.csOpenChapters[exam.id][ch.id] = true));
      renderCheatsheetBody(exam, container);
    });
    container.querySelector('#btnCollapseAll').addEventListener('click', () => {
      cs.chapters.forEach((ch) => (appState.csOpenChapters[exam.id][ch.id] = false));
      renderCheatsheetBody(exam, container);
    });

    container.querySelectorAll('.chapter-head').forEach((btn) => {
      btn.addEventListener('click', () => {
        const box = btn.closest('.chapter-box');
        const chId = box.dataset.chId;
        const willOpen = !box.classList.contains('open');
        box.classList.toggle('open', willOpen);
        appState.csOpenChapters[exam.id][chId] = willOpen;
      });
    });

    container.querySelectorAll('[data-star-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.starId;
        if (starredItems[id]) delete starredItems[id];
        else starredItems[id] = true;
        saveJson(STORAGE_KEY_STARS, starredItems);
        showToast(starredItems[id] ? '⭐ 已加入重点标星' : '已取消标星');
        renderCheatsheetBody(exam, container);
      });
    });

    // 复制 C++ 代码按钮
    container.querySelectorAll('[data-copy-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pre = container.querySelector('#code-' + btn.dataset.copyCode);
        if (!pre) return;
        const text = pre.textContent;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showToast('📋 C++ 代码已复制到剪贴板')).catch(() => showToast('请长按代码手动复制'));
        } else {
          showToast('请长按代码手动复制');
        }
      });
    });

    // 折叠/展开某张卡片的例题区
    container.querySelectorAll('[data-toggle-quiz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.toggleQuiz;
        const fold = btn.closest('.quiz-fold');
        const willOpen = !fold.classList.contains('open');
        fold.classList.toggle('open', willOpen);
        appState.openQuizCards[itemId] = willOpen;
        const label = btn.querySelector('.quiz-fold-right span');
        if (label) label.textContent = willOpen ? '收起' : '展开刷题';
        if (willOpen) renderMath(fold);
      });
    });

    // 交互选择题作答与重做（保持当前滚动位置不跳动！）
    container.querySelectorAll('[data-quiz-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.quizId;
        const optIdx = Number(btn.dataset.optIdx);
        const y = window.scrollY;
        quizAnswers[qid] = optIdx;
        saveJson(STORAGE_KEY_QUIZ, quizAnswers);
        renderCheatsheetBody(exam, container);
        window.scrollTo(0, y);
      });
    });

    container.querySelectorAll('[data-quiz-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.quizReset;
        const y = window.scrollY;
        delete quizAnswers[qid];
        saveJson(STORAGE_KEY_QUIZ, quizAnswers);
        renderCheatsheetBody(exam, container);
        window.scrollTo(0, y);
      });
    });

    renderMath(container);
  }

  function renderCheatsheetView(exam) {
    const header = document.getElementById('subjectHeader');
    header.innerHTML = `
      <div class="subject-header-row">
        <div>
          <h2 class="subject-title">
            ${exam.icon} ${esc(exam.name)}
            <span class="pill ${exam.needsLocalData ? 'pill-warning' : 'pill-primary'}">${esc(exam.sourceBadge)}</span>
          </h2>
          <p class="subject-desc">🗓 ${formatDateCn(exam.date)} · ${esc(exam.examPattern)}</p>
        </div>
        <span class="pill pill-purple">KaTeX 本地公式渲染</span>
      </div>
    `;
    renderCheatsheetBody(exam, document.getElementById('viewContainer'));
  }

  /* -------------------- 视图 3：数据结构（算法可视化 + 真题速查双标签） -------------------- */
  function renderDataStructuresView(exam) {
    const header = document.getElementById('subjectHeader');
    header.innerHTML = `
      <div class="subject-header-row">
        <div>
          <h2 class="subject-title">
            ${exam.icon} ${esc(exam.name)}
            <span class="pill pill-primary">${esc(exam.sourceBadge)}</span>
          </h2>
          <p class="subject-desc">🗓 ${formatDateCn(exam.date)} · ${esc(exam.examPattern)}</p>
        </div>
      </div>
      <div class="sub-tabs">
        <button class="btn btn-sm ${appState.dsSubTab === 'algo' ? 'active' : ''}" id="tabDsAlgo" type="button">🎮 交互算法可视化（排序/KMP/Dijkstra/树遍历）</button>
        <button class="btn btn-sm ${appState.dsSubTab === 'cheatsheet' ? 'active' : ''}" id="tabDsCs" type="button">📖 真题高频考点与手算速查表</button>
      </div>
    `;

    header.querySelector('#tabDsAlgo').addEventListener('click', () => {
      appState.dsSubTab = 'algo';
      renderDataStructuresView(exam);
    });
    header.querySelector('#tabDsCs').addEventListener('click', () => {
      if (window.AlgoViz) window.AlgoViz.unmount();
      appState.dsSubTab = 'cheatsheet';
      renderDataStructuresView(exam);
    });

    const container = document.getElementById('viewContainer');
    if (appState.dsSubTab === 'algo') {
      container.innerHTML = `${buildMindmapHtml(exam)}<div id="algoMount"></div>`;
      bindMindmapEvents(exam, container);
      window.AlgoViz.mount(container.querySelector('#algoMount'));
    } else {
      renderCheatsheetBody(exam, container);
    }
  }

  /* -------------------- 全局键盘快捷键（仅闪卡页） -------------------- */
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    const exam = DATA.exams.find((x) => x.id === appState.currentView);
    if (!exam || exam.type !== 'flashcard' || appState.fcMode !== 'card') return;

    if (e.code === 'Space') {
      e.preventDefault();
      const cardEl = document.getElementById('fcCardEl');
      if (cardEl) cardEl.click();
    } else if (e.key === 'ArrowLeft') {
      const btn = document.getElementById('btnFcPrev');
      if (btn && !btn.disabled) btn.click();
    } else if (e.key === 'ArrowRight') {
      const btn = document.getElementById('btnFcNext');
      if (btn && !btn.disabled) btn.click();
    } else if (e.key === '1') {
      const btn = document.getElementById('btnMarkMastered');
      if (btn) btn.click();
    } else if (e.key === '2') {
      const btn = document.getElementById('btnMarkReview');
      if (btn) btn.click();
    }
  });

  /* -------------------- 初始化 -------------------- */
  if (DATA.meta) {
    document.getElementById('siteTitle').textContent = DATA.meta.title;
    document.getElementById('siteSub').textContent = DATA.meta.subtitle;
  }

  initTheme();
  updateCountdown();
  setInterval(updateCountdown, 1000);

  document.getElementById('btnOverview').addEventListener('click', () => switchView('overview'));

  /* -------------------- 设置与手动检查更新弹窗 -------------------- */
  const settingsModal = document.getElementById('settingsModal');
  const updateStatusBox = document.getElementById('updateStatusBox');
  const settingVerInfo = document.getElementById('settingVerInfo');
  const btnCheckUpdate = document.getElementById('btnCheckUpdate');

  function refreshVersionLabel() {
    const dataVer = (DATA.meta && DATA.meta.dataVersion) || '2026.12.22.6';
    settingVerInfo.textContent = `当前题库版本：v${dataVer}（纯网页 / PWA 版）`;
  }

  function setUpdateStatus(msg, done) {
    if (updateStatusBox) updateStatusBox.textContent = msg;
    if (btnCheckUpdate && done) {
      btnCheckUpdate.disabled = false;
      btnCheckUpdate.textContent = '立即检查更新';
    }
    refreshVersionLabel();
  }

  function openSettings() {
    refreshVersionLabel();
    settingsModal.classList.add('open');
    settingsModal.setAttribute('aria-hidden', 'false');
  }

  function closeSettings() {
    settingsModal.classList.remove('open');
    settingsModal.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('btnSettings').addEventListener('click', openSettings);
  document.getElementById('btnCloseSettings').addEventListener('click', closeSettings);
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) closeSettings();
  });

  btnCheckUpdate.addEventListener('click', () => {
    btnCheckUpdate.disabled = true;
    btnCheckUpdate.textContent = '检查中…';

    if (location.protocol === 'file:') {
      setUpdateStatus('当前为本地离线双击打开（file://），请访问在线网页版或下载最新压缩包获取更新。', true);
      return;
    }

    updateStatusBox.textContent = '正在向服务器检查最新版本…';
    fetch('./version.json?t=' + Date.now(), { cache: 'no-store' })
      .then((r) => r.json())
      .then((info) => {
        const cur = (DATA.meta && DATA.meta.dataVersion) || '';
        if (navigator.serviceWorker) {
          navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((rg) => rg.update()));
        }
        if (info.version && info.version !== cur) {
          setUpdateStatus(`发现新版本 v${info.version}！\n${info.notes || ''}\n正在刷新页面加载最新内容…`, true);
          setTimeout(() => location.reload(true), 800);
        } else {
          setUpdateStatus(`✅ 当前已是最新版本 v${info.version || cur}！\n${info.notes || ''}`, true);
        }
      })
      .catch(() => {
        setUpdateStatus('⚠️ 当前处于离线状态，已继续使用本地离线缓存题库。', true);
      });
  });

  document.getElementById('btnResetAllData').addEventListener('click', () => {
    if (!confirm('确定清空本机所有的背诵进度、重点标星和选择题答题记录吗？')) return;
    fcProgress = {};
    starredItems = {};
    quizAnswers = {};
    saveJson(STORAGE_KEY_FC, fcProgress);
    saveJson(STORAGE_KEY_STARS, starredItems);
    saveJson(STORAGE_KEY_QUIZ, quizAnswers);
    showToast('已清空本机全部学习记录');
    closeSettings();
    switchView(appState.currentView);
  });

  const btnTop = document.getElementById('btnTop');
  window.addEventListener('scroll', () => {
    btnTop.classList.toggle('show', window.scrollY > 280);
  });
  btnTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  renderSubjectNav();
  renderOverview();

  /* -------------------- PWA Service Worker 安全注册 -------------------- */
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
