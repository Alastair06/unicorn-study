/**
 * 独角兽小作家口袋书房 — 核心应用脚本 (app.js)
 * 极简书房版：纯本地运行、去网游化、去除灵兽系统、专注阅读积累与动笔打卡
 */

(function () {
  'use strict';

  // ==========================================================================
  // 1. 数据校验与降级适配
  // ==========================================================================
  const rawData = window.UNICORN_DATA || {};
  const goldenSentences = rawData.goldenSentences || [];
  const methods = rawData.methods || [];
  const interactivePacks = rawData.interactivePacks || {};
  const magicFlips = interactivePacks.magic_flips || [];
  const gachaPrompts = interactivePacks.gacha_prompts || [];
  const examTopics = interactivePacks.exam_topics || [];
  const quizzes = interactivePacks.quizzes || [];

  // ==========================================================================
  // 2. 本地持久化 (LocalStorage)
  // ==========================================================================
  const STORAGE_KEY = 'UNICORN_WRITER_STUDY_DESK_V2';

  function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseLocalDate(str) {
    if (!str || typeof str !== 'string') return new Date();
    const parts = str.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatLocalDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function showToast(message, type = 'info', duration = 2600) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `study-toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 260);
    }, duration);
  }

  function getEmptyCheckinItems() {
    return {
      readSentence: false,
      reviewMethod: false,
      writingPractice: false,
      dailyQuiz: false,
      focusPomodoro: false
    };
  }

  const defaultState = {
    streak: 0,
    lastActiveDate: getTodayStr(),
    soundMuted: false,
    customSentences: [],
    sentenceStatus: {}, // { [id]: { memorized: boolean, favorite: boolean, needPractice: boolean } }
    wordbook: [
      { id: 'w1', wrongWord: '拔涉', correctWord: '跋涉', note: '长途跋涉是用脚走，所以是足字旁。', remembered: false, date: getTodayStr() },
      { id: 'w2', wrongWord: '迫不急待', correctWord: '迫不及待', note: '及是“赶得上”的意思，不是着急的急。', remembered: false, date: getTodayStr() }
    ],
    dailyCheckins: {
      date: getTodayStr(),
      items: getEmptyCheckinItems()
    },
    checkinHistory: []
  };

  function recalculateStreak(state) {
    const historySet = new Set(Array.isArray(state.checkinHistory) ? state.checkinHistory : []);
    const todayStr = getTodayStr();
    const todayItems = (state.dailyCheckins && state.dailyCheckins.date === todayStr && state.dailyCheckins.items)
      ? state.dailyCheckins.items
      : getEmptyCheckinItems();
    const hasTodayCheckin = Object.values(todayItems).some(Boolean);

    if (hasTodayCheckin) {
      historySet.add(todayStr);
    } else {
      historySet.delete(todayStr);
    }

    state.checkinHistory = Array.from(historySet).sort();

    // 计算从今天（若今天未打则从昨天）往前连续打卡天数
    let cursor = parseLocalDate(todayStr);
    if (!historySet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    while (historySet.has(formatLocalDate(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    state.streak = streak;
  }

  function normalizeStudyState(raw) {
    const base = JSON.parse(JSON.stringify(defaultState));
    const state = Object.assign(base, raw && typeof raw === 'object' ? raw : {});
    const today = getTodayStr();

    state.customSentences = Array.isArray(state.customSentences) ? state.customSentences : [];
    state.sentenceStatus = state.sentenceStatus && typeof state.sentenceStatus === 'object' ? state.sentenceStatus : {};
    state.wordbook = Array.isArray(state.wordbook) ? state.wordbook : JSON.parse(JSON.stringify(defaultState.wordbook));
    state.checkinHistory = Array.isArray(state.checkinHistory) ? state.checkinHistory : [];

    if (!state.dailyCheckins || state.dailyCheckins.date !== today) {
      state.dailyCheckins = {
        date: today,
        items: getEmptyCheckinItems()
      };
    } else {
      state.dailyCheckins.items = Object.assign(getEmptyCheckinItems(), state.dailyCheckins.items || {});
    }
    state.lastActiveDate = today;
    recalculateStreak(state);
    return state;
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        const fresh = JSON.parse(JSON.stringify(defaultState));
        recalculateStreak(fresh);
        return fresh;
      }
      const parsed = JSON.parse(saved);
      return normalizeStudyState(parsed);
    } catch (e) {
      console.warn('读取本地数据失败，采用初始状态:', e);
      return JSON.parse(JSON.stringify(defaultState));
    }
  }

  let appState = loadState();

  function saveState(options) {
    const fromRemote = Boolean(options && options.fromRemote);
    try {
      recalculateStreak(appState);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
      updateGlobalStatusBadges();
      renderDashboardStats();
      if (!fromRemote && typeof markLocalStateModified === 'function') {
        markLocalStateModified();
      }
    } catch (e) {
      console.error('保存本地数据失败:', e);
    }
  }

  // ==========================================================================
  // 3. Web Audio API 音效引擎 (清幽纯音，去游戏刺耳声)
  // ==========================================================================
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        audioCtx = new AudioContext();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.08) {
    if (appState.soundMuted) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) {}
  }

  function playGentleChime() {
    playTone(523.25, 0.35, 'sine', 0.1);
    setTimeout(() => playTone(659.25, 0.45, 'sine', 0.08), 120);
  }

  function playBellChime() {
    const bells = [523.25, 659.25, 783.99];
    bells.forEach((freq, idx) => {
      setTimeout(() => playTone(freq, 0.8, 'sine', 0.12), idx * 220);
    });
  }

  // ==========================================================================
  // 4. 全局状态栏与统计数据
  // ==========================================================================
  function updateGlobalStatusBadges() {
    const memorizedCountEl = document.getElementById('top-memorized-count');
    const streakCountEl = document.getElementById('top-streak-count');

    const totalSentences = getAllSentenceList().length;
    const memorizedCount = Object.values(appState.sentenceStatus).filter(s => s && s.memorized).length;

    if (memorizedCountEl) memorizedCountEl.textContent = `已背牢：${memorizedCount}/${totalSentences}`;
    if (streakCountEl) streakCountEl.textContent = `持笔打卡：${appState.streak}天`;

    // 检查每日5项打卡是否全满
    const c = appState.dailyCheckins.items;
    const allDone = c.readSentence && c.reviewMethod && c.writingPractice && c.dailyQuiz && c.focusPomodoro;
    const banner = document.getElementById('anti-addiction-banner');
    if (banner) {
      banner.style.display = allDone ? 'flex' : 'none';
    }
  }

  // ==========================================================================
  // 5. 页面 1：好句精选库
  // ==========================================================================
  let sentenceFilter = {
    scene: '全部',
    grade: '全部年级',
    search: '',
    maskMode: true,
    unmasteredOnly: false,
    subView: 'all' // 'all' | 'magic'
  };

  function getAllSentenceList() {
    return [...appState.customSentences, ...goldenSentences];
  }

  // 安全单次正则遮词：先转义 HTML，再按词长降序一次性替换，防止切碎 <span> 标签
  function buildMaskedSentenceHtml(rawSentence, maskWords) {
    const safeText = escapeHtml(rawSentence || '');
    if (!sentenceFilter.maskMode || !Array.isArray(maskWords) || maskWords.length === 0) {
      return safeText;
    }
    const safeWords = Array.from(new Set(maskWords.filter(Boolean).map(w => escapeHtml(w))))
      .sort((a, b) => b.length - a.length);
    if (safeWords.length === 0) return safeText;
    const regex = new RegExp(safeWords.map(escapeRegExp).join('|'), 'g');
    return safeText.replace(regex, matched => {
      return `<span class="mask-token" data-word="${matched}" title="点击揭晓词语">______</span>`;
    });
  }

  function renderSentencePocket() {
    const container = document.getElementById('sentence-card-grid');
    if (!container) return;

    const allList = getAllSentenceList();
    const filtered = allList.filter(item => {
      const st = appState.sentenceStatus[item.id] || {};
      if (sentenceFilter.scene === '⭐ 我的必背收藏') {
        if (!st.favorite) return false;
      } else if (sentenceFilter.scene === '✍️ 我自己收的好句') {
        if (!item.isCustom) return false;
      } else if (sentenceFilter.scene !== '全部') {
        if (item.scene !== sentenceFilter.scene) return false;
      }

      if (sentenceFilter.grade !== '全部年级') {
        if (item.grade_level !== sentenceFilter.grade) return false;
      }

      if (sentenceFilter.unmasteredOnly && st.memorized) {
        return false;
      }

      if (sentenceFilter.search) {
        const kw = sentenceFilter.search.toLowerCase();
        const inSentence = (item.sentence || '').toLowerCase().includes(kw);
        const inTitle = (item.title || '').toLowerCase().includes(kw);
        const inComment = (item.teacher_comment || '').toLowerCase().includes(kw);
        const inHow = (item.how_to_use || '').toLowerCase().includes(kw);
        const inSource = (item.source || '').toLowerCase().includes(kw);
        if (!inSentence && !inTitle && !inComment && !inHow && !inSource) return false;
      }
      return true;
    });

    // 智能排序：标了“再练练”的排最前 -> 未背牢居中 -> 已背牢沉底
    const getPriority = (item) => {
      const st = appState.sentenceStatus[item.id] || {};
      if (st.needPractice) return 0;
      if (!st.memorized) return 1;
      return 2;
    };
    filtered.sort((a, b) => getPriority(a) - getPriority(b));

    const countLabel = document.getElementById('sentence-total-count');
    if (countLabel) {
      countLabel.textContent = `（共检索到 ${filtered.length} 条好句 · 标“再练练”的好句已自动置顶）`;
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; background: #fff; border-radius: 10px; border: 1px dashed var(--border-light);">
          <div style="font-size: 15px; color: var(--text-secondary); font-weight: 600;">暂无符合条件的好句</div>
          <div style="font-size: 13px; color: var(--text-muted); margin-top: 6px;">可尝试清空搜索词、关闭“只看未背牢”，或点击上方【收录一条我的好句】添加摘抄。</div>
        </div>`;
      return;
    }

    container.innerHTML = filtered.map(item => {
      const status = appState.sentenceStatus[item.id] || {};
      const isFav = !!status.favorite;
      const isMemorized = !!status.memorized;
      const needPractice = !!status.needPractice;
      const safeId = escapeHtml(item.id);
      const sentenceHtml = buildMaskedSentenceHtml(item.sentence, item.mask_words);

      return `
      <div class="sentence-card ${isMemorized ? 'mastered' : ''}" data-id="${safeId}">
        ${isMemorized ? '<div class="master-stamp">印 · 已背牢</div>' : ''}
        <div class="card-top-row">
          <div class="card-tags">
            <span class="tag-badge tag-scene">${escapeHtml(item.scene || '素材')}</span>
            <span class="tag-badge tag-grade">${escapeHtml(item.grade_level || '通用')}</span>
            <span class="tag-badge tag-source">${escapeHtml(item.source || '精选')}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 4px;">
            ${item.isCustom ? `<button class="btn-delete-custom" onclick="window.deleteCustomSentence('${safeId}')" title="删除这条个人摘录">删除</button>` : ''}
            <button class="btn-star-fav ${isFav ? 'active' : ''}" onclick="window.toggleSentenceFavorite('${safeId}')" title="加入必背收藏">
              ${isFav ? '★' : '☆'}
            </button>
          </div>
        </div>

        <div class="sentence-quote-box">
          <div class="sentence-text">${sentenceHtml}</div>
        </div>

        <div class="card-annotation">
          <div class="annotation-item">
            <span class="annotation-label">老师点拨：</span>${escapeHtml(item.teacher_comment || '精妙生动的好句。')}
          </div>
          <div class="annotation-item">
            <span class="annotation-label">仿写技巧：</span>${escapeHtml(item.how_to_use || '适时套用于相应作文场景。')}
          </div>
        </div>

        <div class="card-action-bar">
          <button class="btn btn-secondary btn-card-action btn-practice-act" onclick="window.markSentencePractice('${safeId}')" style="${needPractice ? 'border-color: var(--seal-vermilion); color: var(--seal-vermilion);' : ''}">
            ${needPractice ? '● 再练练（已置顶）' : '再练练'}
          </button>
          <button class="btn btn-primary btn-card-action btn-master-act" onclick="window.markSentenceMastered('${safeId}')">
            ${isMemorized ? '✓ 已背牢' : '标记已背牢'}
          </button>
        </div>
      </div>`;
    }).join('');

    // 绑定填空点击揭晓事件
    container.querySelectorAll('.mask-token').forEach(token => {
      token.addEventListener('click', function () {
        if (this.classList.contains('revealed')) return;
        const rawWord = this.getAttribute('data-word');
        this.innerHTML = rawWord;
        this.classList.add('revealed');
        playGentleChime();
      });
    });
  }

  // 局部更新单张好句卡片 DOM，避免重绘整页导致旁边已揭晓的遮词被重置
  function syncSingleSentenceCardDOM(id) {
    const card = document.querySelector(`.sentence-card[data-id="${CSS.escape(id)}"]`);
    if (!card) return;
    const st = appState.sentenceStatus[id] || {};
    const isFav = !!st.favorite;
    const isMemorized = !!st.memorized;
    const needPractice = !!st.needPractice;

    card.classList.toggle('mastered', isMemorized);
    let stamp = card.querySelector('.master-stamp');
    if (isMemorized && !stamp) {
      stamp = document.createElement('div');
      stamp.className = 'master-stamp';
      stamp.textContent = '印 · 已背牢';
      card.prepend(stamp);
    } else if (!isMemorized && stamp) {
      stamp.remove();
    }

    const favBtn = card.querySelector('.btn-star-fav');
    if (favBtn) {
      favBtn.classList.toggle('active', isFav);
      favBtn.textContent = isFav ? '★' : '☆';
    }

    const practiceBtn = card.querySelector('.btn-practice-act');
    if (practiceBtn) {
      practiceBtn.textContent = needPractice ? '● 再练练（已置顶）' : '再练练';
      practiceBtn.style.borderColor = needPractice ? 'var(--seal-vermilion)' : '';
      practiceBtn.style.color = needPractice ? 'var(--seal-vermilion)' : '';
    }

    const masterBtn = card.querySelector('.btn-master-act');
    if (masterBtn) {
      masterBtn.textContent = isMemorized ? '✓ 已背牢' : '标记已背牢';
    }
  }

  window.toggleSentenceFavorite = function (id) {
    if (!appState.sentenceStatus[id]) appState.sentenceStatus[id] = {};
    appState.sentenceStatus[id].favorite = !appState.sentenceStatus[id].favorite;
    saveState();
    if (sentenceFilter.scene === '⭐ 我的必背收藏') {
      renderSentencePocket();
    } else {
      syncSingleSentenceCardDOM(id);
    }
    showToast(appState.sentenceStatus[id].favorite ? '已加入“必背收藏”' : '已取消收藏', 'info', 1600);
  };

  window.markSentencePractice = function (id) {
    if (!appState.sentenceStatus[id]) appState.sentenceStatus[id] = {};
    appState.sentenceStatus[id].needPractice = !appState.sentenceStatus[id].needPractice;
    if (appState.sentenceStatus[id].needPractice) {
      appState.sentenceStatus[id].memorized = false;
    }
    saveState();
    syncSingleSentenceCardDOM(id);
    showToast(appState.sentenceStatus[id].needPractice ? '已标记“再练练”，下次打开将自动排在最前' : '已取消“再练练”标记', 'info', 2000);
  };

  window.markSentenceMastered = function (id) {
    if (!appState.sentenceStatus[id]) appState.sentenceStatus[id] = {};
    const nextVal = !appState.sentenceStatus[id].memorized;
    appState.sentenceStatus[id].memorized = nextVal;
    if (nextVal) {
      appState.sentenceStatus[id].needPractice = false;
      appState.dailyCheckins.items.readSentence = true;
      playGentleChime();
    }
    saveState();
    renderCheckinList();
    if (sentenceFilter.unmasteredOnly && nextVal) {
      renderSentencePocket();
    } else {
      syncSingleSentenceCardDOM(id);
    }
    showToast(nextVal ? '太棒了，又背牢 1 条好句！' : '已取消“已背牢”标记', nextVal ? 'success' : 'info', 1800);
  };

  window.deleteCustomSentence = function (id) {
    if (!confirm('确定要删除这条个人摘录的好句吗？')) return;
    appState.customSentences = appState.customSentences.filter(s => s.id !== id);
    delete appState.sentenceStatus[id];
    saveState();
    renderSentencePocket();
    showToast('已删除该条个人摘录', 'info', 1800);
  };

  // 3D 变身卡
  let currentFlipIndex = 0;
  function render3DFlipCard() {
    const cardEl = document.getElementById('magic-flip-card-inner');
    const tipEl = document.getElementById('magic-flip-tip');
    if (!cardEl || magicFlips.length === 0) return;

    const item = magicFlips[currentFlipIndex];
    const frontText = document.getElementById('flip-front-text');
    const backText = document.getElementById('flip-back-text');
    const counterText = document.getElementById('flip-counter-text');

    if (frontText) frontText.textContent = item.dry;
    if (backText) backText.textContent = item.magic;
    if (tipEl) tipEl.textContent = `心法点拨：${item.tip}`;
    if (counterText) counterText.textContent = `${currentFlipIndex + 1} / ${magicFlips.length}`;

    cardEl.classList.remove('is-flipped');
  }

  window.toggleFlipCard = function () {
    const cardEl = document.getElementById('magic-flip-card-inner');
    if (cardEl) {
      cardEl.classList.toggle('is-flipped');
      playTone(440, 0.15, 'sine', 0.08);
    }
  };

  window.nextFlipCard = function () {
    currentFlipIndex = (currentFlipIndex + 1) % magicFlips.length;
    render3DFlipCard();
  };

  // ==========================================================================
  // 6. 核心方法馆（首页主模块） & 提纲积木台
  // ==========================================================================
  let methodCategoryFilter = '全部';
  let activeMethodDetailId = null;

  function getMethodActionButtonHtml(m) {
    if (m.id === 'm02') {
      return `<button class="btn btn-primary" onclick="window.jumpToBlockMode('far-near-person')" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">✍️ 运用此法列开头提纲 →</button>`;
    } else if (m.id === 'm03' || m.id === 'm04') {
      return `<button class="btn btn-primary" onclick="window.jumpToBlockMode('three-punch')" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">✍️ 运用此法练写连贯动作 →</button>`;
    } else if (m.id === 'm05') {
      return `<button class="btn btn-primary" onclick="window.jumpToBlockMode('senses')" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">✍️ 调动五官扩写段落 →</button>`;
    } else if (m.id === 'm06') {
      return `<button class="btn btn-primary" onclick="window.jumpToMagicFlips()" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">✨ 查看“绕一绕”变身翻翻卡 →</button>`;
    } else if (m.id === 'm08') {
      return `<button class="btn btn-primary" onclick="window.jumpToQuiz('的/地/得')" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">🎮 前往“的/地/得”专项自测 →</button>`;
    } else if (m.id === 'm16' || m.id === 'm17') {
      return `<button class="btn btn-primary" onclick="window.jumpToQuiz('校园防身')" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">🛡️ 做安全防身常识练习 →</button>`;
    } else if (m.id === 'm13') {
      return `<button class="btn btn-primary" onclick="window.switchMainTab('focus')" style="font-size: 16px; padding: 10px 20px; min-height: 46px;">⏰ 去开启 20 分钟番茄钟 →</button>`;
    }
    return '';
  }

  function renderMethodsList() {
    const listEl = document.getElementById('methods-card-grid');
    const detailEl = document.getElementById('method-detail-view');
    const filterRow = document.querySelector('#subtab-wrap-methods .filter-pills-row');
    if (!listEl) return;

    const filtered = methods.filter(m => {
      if (methodCategoryFilter === '全部') return true;
      return m.category === methodCategoryFilter;
    });

    // 若当前处于单招精讲详情页
    if (activeMethodDetailId && detailEl) {
      const idx = filtered.findIndex(m => m.id === activeMethodDetailId);
      const target = idx !== -1 ? filtered[idx] : methods.find(m => m.id === activeMethodDetailId);
      if (target) {
        listEl.style.display = 'none';
        if (filterRow) filterRow.style.display = 'none';
        detailEl.style.display = 'block';

        const prevItem = idx > 0 ? filtered[idx - 1] : null;
        const nextItem = idx !== -1 && idx < filtered.length - 1 ? filtered[idx + 1] : null;
        const detailsList = Array.isArray(target.details) && target.details.length > 0
          ? target.details
          : (target.steps || []).map((st, i) => ({ term: `要点 ${i + 1}`, text: st }));
        const actionBtn = getMethodActionButtonHtml(target);

        detailEl.innerHTML = `
          <div class="method-detail-card">
            <div class="method-detail-topbar">
              <button class="btn btn-secondary" onclick="window.closeMethodDetail()" style="font-size: 15px; padding: 8px 16px; min-height: 42px;">
                ← 返回方法总目录
              </button>
              <div class="card-tags">
                <span class="tag-badge tag-scene">${escapeHtml(target.category)}</span>
                <span class="tag-badge tag-grade">${escapeHtml(target.tag || '')}</span>
                <span class="tag-badge tag-source">${escapeHtml(target.source || '')}</span>
              </div>
            </div>

            <div class="method-detail-title">${escapeHtml(target.name)}</div>
            <div class="method-detail-mnemonic-box">${escapeHtml(target.mnemonic)}</div>

            <div class="method-detail-section-label">📖 课程原话逐条详解</div>
            <div class="method-detail-items">
              ${detailsList.map(d => `
                <div class="method-detail-item">
                  <div class="method-detail-term">${escapeHtml(d.term)}</div>
                  <div class="method-detail-text">${escapeHtml(d.text)}</div>
                </div>
              `).join('')}
            </div>

            ${target.example ? `
              <div class="method-detail-section-label">📌 课堂原例 / 原话</div>
              <div class="method-detail-example">${escapeHtml(target.example)}</div>
            ` : ''}

            ${actionBtn ? `<div style="margin-top: 8px;">${actionBtn}</div>` : ''}

            <div class="method-detail-nav">
              ${prevItem
                ? `<button class="btn btn-secondary" onclick="window.openMethodDetail('${escapeHtml(prevItem.id)}')" style="font-size: 15px; min-height: 44px;">← 上一招：${escapeHtml(prevItem.name)}</button>`
                : `<span></span>`
              }
              ${nextItem
                ? `<button class="btn btn-secondary" onclick="window.openMethodDetail('${escapeHtml(nextItem.id)}')" style="font-size: 15px; min-height: 44px;">下一招：${escapeHtml(nextItem.name)} →</button>`
                : `<button class="btn btn-secondary" onclick="window.closeMethodDetail()" style="font-size: 15px; min-height: 44px;">回到方法总目录</button>`
              }
            </div>
          </div>
        `;
        return;
      } else {
        activeMethodDetailId = null;
      }
    }

    // 默认显示：单列全宽大字总方法目录
    if (detailEl) detailEl.style.display = 'none';
    if (filterRow) filterRow.style.display = '';
    listEl.style.display = 'flex';

    listEl.innerHTML = filtered.map((m, i) => {
      const safeId = escapeHtml(m.id);
      const numStr = String(i + 1).padStart(2, '0');
      return `
        <div class="method-dir-row" onclick="window.openMethodDetail('${safeId}')" role="button" tabindex="0">
          <div class="method-dir-left">
            <div class="method-dir-num">${numStr}</div>
            <div class="method-dir-info">
              <div class="method-dir-header">
                <span class="method-dir-title">${escapeHtml(m.name)}</span>
                <span class="tag-badge tag-scene">${escapeHtml(m.category)}</span>
                <span class="tag-badge tag-grade">${escapeHtml(m.tag || '')}</span>
                <span class="tag-badge tag-source">${escapeHtml(m.source || '')}</span>
              </div>
              <div class="method-dir-mnemonic">${escapeHtml(m.mnemonic)}</div>
            </div>
          </div>
          <div class="method-dir-cta">查看详解 →</div>
        </div>
      `;
    }).join('');
  }

  window.openMethodDetail = function (id) {
    activeMethodDetailId = id;
    appState.dailyCheckins.items.reviewMethod = true;
    saveState();
    renderCheckinList();
    renderMethodsList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.closeMethodDetail = function () {
    activeMethodDetailId = null;
    renderMethodsList();
  };

  window.jumpToBlockMode = function (mode) {
    window.switchMainTab('methods');
    window.switchMethodSubTab('blocks');
    window.switchBlockMode(mode);
  };

  window.jumpToMagicFlips = function () {
    window.switchMainTab('sentences');
    window.switchSentenceSubView('magic');
  };

  window.jumpToQuiz = function (cat) {
    window.switchMainTab('quiz');
    window.switchQuizCategory(cat);
  };

  // 考场母题选择器
  let selectedTopicId = 't01';
  function renderExamTopicSelector() {
    const pillsWrap = document.getElementById('exam-topic-pills');
    if (!pillsWrap) return;

    pillsWrap.innerHTML = examTopics.map(t => {
      const active = t.id === selectedTopicId ? 'active' : '';
      return `<button class="topic-pill ${active}" onclick="window.selectExamTopic('${t.id}')">${t.title}</button>`;
    }).join('');

    renderExamTopicDetail();
  }

  function renderExamTopicDetail() {
    const detailBox = document.getElementById('exam-topic-detail-box');
    if (!detailBox) return;

    const topic = examTopics.find(t => t.id === selectedTopicId) || examTopics[0];
    if (!topic) return;

    const relatedSentences = topic.sample_ids.map(id => {
      const s = goldenSentences.find(g => g.id === id);
      return s ? `“${s.sentence}”` : '';
    }).filter(Boolean).slice(0, 2).join('；');

    detailBox.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
        <span style="font-size: 15px; font-weight: 700; color: var(--accent-slate);">${topic.title}（${topic.grade}）</span>
        <span style="font-size: 14px; color: var(--text-secondary);">推荐技法：${topic.recommended_methods.join('、')}</span>
      </div>
      <div class="topic-pitfall" style="margin-bottom: 4px;">
        避坑警示：${topic.pitfall}
      </div>
      <div style="color: var(--text-secondary); margin-bottom: 6px;">
        破题思路：${topic.tip}
      </div>
      ${relatedSentences ? `
      <div style="background: var(--bg-canvas); padding: 8px 12px; border-radius: 6px; font-size: 14px; color: var(--text-secondary);">
        参考范句：<span style="color: var(--brand-pine); font-weight: 600;">${relatedSentences}</span>
      </div>` : ''}
    `;
  }

  window.selectExamTopic = function (id) {
    selectedTopicId = id;
    renderExamTopicSelector();
  };

  // 积木模式切换
  let currentBlockMode = 'far-near-person';
  window.switchBlockMode = function (mode) {
    currentBlockMode = mode;
    document.querySelectorAll('.block-mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
    });

    const farNearEl = document.getElementById('block-mode-far-near');
    const sensesEl = document.getElementById('block-mode-senses');
    const punchEl = document.getElementById('block-mode-punch');

    if (farNearEl) farNearEl.style.display = mode === 'far-near-person' ? 'block' : 'none';
    if (sensesEl) sensesEl.style.display = mode === 'senses' ? 'block' : 'none';
    if (punchEl) punchEl.style.display = mode === 'three-punch' ? 'block' : 'none';

    updateBlockPreview();
  };

  function updateBlockPreview() {
    const previewEl = document.getElementById('live-preview-content');
    if (!previewEl) return;

    if (currentBlockMode === 'far-near-person') {
      const far = escapeHtml(document.getElementById('input-far')?.value.trim() || '窗外黑漆漆的一片，只有几颗星星在眨眼');
      const near = escapeHtml(document.getElementById('input-near')?.value.trim() || '书桌上的小台灯亮着暖黄色的光，作业本平摊着');
      const person = escapeHtml(document.getElementById('input-person')?.value.trim() || '我咬着笔头，突然想起妈妈刚才温柔的话语……');
      previewEl.innerHTML = `<span class="highlight-snippet">${far}</span>（远景），<span class="highlight-snippet">${near}</span>（近景）。<span class="highlight-snippet">${person}</span>（人物）。`;
    } else if (currentBlockMode === 'senses') {
      const activeSenses = [];
      const eye = document.getElementById('input-sense-eye')?.value.trim();
      const ear = document.getElementById('input-sense-ear')?.value.trim();
      const nose = document.getElementById('input-sense-nose')?.value.trim();
      const tongue = document.getElementById('input-sense-tongue')?.value.trim();
      const touch = document.getElementById('input-sense-touch')?.value.trim();

      if (eye) activeSenses.push(`眼见：${escapeHtml(eye)}`);
      if (ear) activeSenses.push(`耳闻：${escapeHtml(ear)}`);
      if (nose) activeSenses.push(`鼻嗅：${escapeHtml(nose)}`);
      if (tongue) activeSenses.push(`舌尝：${escapeHtml(tongue)}`);
      if (touch) activeSenses.push(`手触：${escapeHtml(touch)}`);

      if (activeSenses.length === 0) {
        previewEl.innerHTML = `<span style="color: var(--text-muted);">点击上方感官选项，输入观察所得，此处将实时拼合成一段生动的细节描写。</span>`;
      } else {
        previewEl.innerHTML = activeSenses.map(s => `<span class="highlight-snippet">${s}</span>`).join('；');
      }
    } else if (currentBlockMode === 'three-punch') {
      const p1 = escapeHtml(document.getElementById('input-punch-1')?.value.trim() || '他快速放下书包');
      const p2 = escapeHtml(document.getElementById('input-punch-2')?.value.trim() || '大步跨到窗台前');
      const p3 = escapeHtml(document.getElementById('input-punch-3')?.value.trim() || '一把推开了紧闭的窗户！');
      previewEl.innerHTML = `<span class="highlight-snippet">${p1}</span>（动作一），<span class="highlight-snippet">${p2}</span>（动作二），<span class="highlight-snippet">${p3}</span>（动作三）。连贯动作如放映画面。`;
    }
  }

  window.toggleSenseOrgan = function (organKey) {
    const btn = document.getElementById(`btn-sense-${organKey}`);
    const inputWrap = document.getElementById(`wrap-sense-${organKey}`);
    if (btn && inputWrap) {
      btn.classList.toggle('active');
      const isActive = btn.classList.contains('active');
      inputWrap.style.display = isActive ? 'block' : 'none';
      if (isActive) {
        inputWrap.querySelector('input')?.focus();
      }
      updateBlockPreview();
    }
  };

  function fallbackCopyText(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  window.copyBlockOutline = function () {
    const previewEl = document.getElementById('live-preview-content');
    if (!previewEl) return;
    const text = previewEl.innerText;
    const onSuccess = () => {
      appState.dailyCheckins.items.writingPractice = true;
      saveState();
      renderCheckinList();
      showToast('提纲已复制好啦，快去纸上落笔写作文吧！', 'success');
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
        if (fallbackCopyText(text)) onSuccess();
        else showToast('当前浏览器限制自动复制，请长按上方提纲文字手动复制。', 'warn', 3200);
      });
    } else {
      if (fallbackCopyText(text)) onSuccess();
      else showToast('当前浏览器限制自动复制，请长按上方提纲文字手动复制。', 'warn', 3200);
    }
  };

  window.checkChecklistComplete = function () {
    const c1 = document.getElementById('chk-title')?.checked;
    const c2 = document.getElementById('chk-paragraphs')?.checked;
    const c3 = document.getElementById('chk-ending')?.checked;
    const c4 = document.getElementById('chk-dedide')?.checked;

    if (c1 && c2 && c3 && c4) {
      playGentleChime();
      showToast('4 项自检全部通过，结构清晰严谨，可以誊抄交卷啦！', 'success', 3000);
    }
  };

  // 每日观察微便签 (替代浮夸扭蛋机)
  let currentMemoPrompt = '';
  function refreshObservationMemo() {
    const memoTextEl = document.getElementById('memo-card-text');
    if (!memoTextEl || gachaPrompts.length === 0) return;
    const randomItem = gachaPrompts[Math.floor(Math.random() * gachaPrompts.length)];
    currentMemoPrompt = randomItem;
    memoTextEl.textContent = `“${randomItem}”`;
  }

  window.refreshObservationMemo = function () {
    refreshObservationMemo();
    playTone(520, 0.1, 'sine', 0.05);
  };

  window.useMemoInBlocks = function () {
    if (!currentMemoPrompt) refreshObservationMemo();
    window.switchMethodSubTab('blocks');
    const farInput = document.getElementById('input-far');
    if (farInput) {
      farInput.value = currentMemoPrompt;
      updateBlockPreview();
    }
    showToast('已将今日观察便签带入开头积木台。', 'warn');
  };

  // 页面 1 子页签切换
  window.switchMethodSubTab = function (sub) {
    const wrapBlocks = document.getElementById('subtab-wrap-blocks');
    const wrapMethods = document.getElementById('subtab-wrap-methods');
    const wrapMemo = document.getElementById('subtab-wrap-memo');
    const wrapDiary = document.getElementById('subtab-wrap-diary');

    if (wrapBlocks) wrapBlocks.style.display = sub === 'blocks' ? 'block' : 'none';
    if (wrapMethods) wrapMethods.style.display = sub === 'methods' ? 'block' : 'none';
    if (wrapMemo) wrapMemo.style.display = sub === 'memo' ? 'block' : 'none';
    if (wrapDiary) wrapDiary.style.display = sub === 'diary' ? 'block' : 'none';

    document.getElementById('btn-subtab-blocks')?.classList.toggle('active', sub === 'blocks');
    document.getElementById('btn-subtab-methods')?.classList.toggle('active', sub === 'methods');
    document.getElementById('btn-subtab-memo')?.classList.toggle('active', sub === 'memo');
    document.getElementById('btn-subtab-diary')?.classList.toggle('active', sub === 'diary');
  };

  // ==========================================================================
  // 6.5 日记小诊所（逐句定位本地诊断 + 可选 AI 直出精批 + 一键复制提示词）
  // ==========================================================================
  const DIARY_DRAFT_KEY = 'UNICORN_WRITER_DIARY_DRAFT_V1';
  const DIARY_AI_CONFIG_KEY = 'UNICORN_WRITER_DIARY_AI_V1';

  const DIARY_AI_PRESETS = {
    sensenova: { baseUrl: 'https://token.sensenova.cn/v1/chat/completions', model: 'sensenova-6.8-flash-lite' },
    deepseek: { baseUrl: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat' },
    qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-plus' },
    gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', model: 'gemini-2.5-flash' },
    custom: { baseUrl: '', model: '' }
  };

  const DIARY_REF_POOL = [
    { keywords: ['开心', '高兴', '乐', '笑', '好玩', '兴奋'], scene: '写开心', text: '“我爸乐坏了，眼珠子都快找不见了！”' },
    { keywords: ['紧张', '害怕', '怕', '担心', '慌', '心'], scene: '写紧张', text: '“那短短 5 米的路，我像走了 5 个小时一样漫长。”' },
    { keywords: ['安静', '静', '夜', '睡', '考'], scene: '写安静', text: '“周围安静到可以听见自己心脏扑通扑通的跳动声。”' },
    { keywords: ['难过', '伤心', '哭', '眼泪', '委屈'], scene: '写伤心', text: '“我一句话也没说，躲在被子里偷偷难过了一晚上。”' },
    { keywords: ['想', '希望', '愿望', '如果', '以后', '吃'], scene: '写愿望与童趣结尾', text: '“如果有一天我是校长，我一定让大家吃鸡块吃到饱！”' },
    { keywords: ['上课', '下课', '老师', '同学', '学校', '铃'], scene: '写上下课对比', text: '“第一声上课哨响是恶魔的坏笑，第二声下课哨响则是天使的拥抱。”' },
    { keywords: ['走', '离开', '想念', '回家', '一个人', '门'], scene: '写思念与离别', text: '“我甚至不愿意去想，惆怅地走出大门，院子里的那些作物绿得依旧，可我是一个人，身后少了一个熟悉的身影。”' },
    { keywords: ['游乐', '公园', '风景', '去过', '地方', '玩'], scene: '写惊艳对比开头', text: '“我去过很多游乐园，去过迪士尼，也去过环球影城，但是没有一个地方像独角兽游乐园这样让我牵肠挂肚……”' }
  ];

  function loadDiaryAiConfig() {
    try {
      const raw = localStorage.getItem(DIARY_AI_CONFIG_KEY);
      if (!raw) return Object.assign({ provider: 'sensenova', apiKey: '' }, DIARY_AI_PRESETS.sensenova);
      const parsed = JSON.parse(raw);
      const provider = parsed.provider && DIARY_AI_PRESETS[parsed.provider] ? parsed.provider : 'sensenova';
      return {
        provider,
        baseUrl: (parsed.baseUrl || DIARY_AI_PRESETS[provider].baseUrl || '').trim(),
        model: (parsed.model || DIARY_AI_PRESETS[provider].model || '').trim(),
        apiKey: (parsed.apiKey || '').trim()
      };
    } catch (e) {
      return Object.assign({ provider: 'sensenova', apiKey: '' }, DIARY_AI_PRESETS.sensenova);
    }
  }

  function saveDiaryAiConfigToStorage(cfg) {
    try { localStorage.setItem(DIARY_AI_CONFIG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  let diaryAiConfig = loadDiaryAiConfig();

  function syncDiaryAiInputsFromConfig() {
    const provEl = document.getElementById('diary-ai-provider');
    const urlEl = document.getElementById('diary-ai-baseurl');
    const modelEl = document.getElementById('diary-ai-model');
    const keyEl = document.getElementById('diary-ai-apikey');
    if (provEl) provEl.value = diaryAiConfig.provider || 'deepseek';
    if (urlEl) urlEl.value = diaryAiConfig.baseUrl || '';
    if (modelEl) modelEl.value = diaryAiConfig.model || '';
    if (keyEl) keyEl.value = diaryAiConfig.apiKey || '';
  }

  window.onDiaryAiProviderChange = function () {
    const prov = document.getElementById('diary-ai-provider')?.value || 'deepseek';
    const preset = DIARY_AI_PRESETS[prov] || DIARY_AI_PRESETS.custom;
    const urlEl = document.getElementById('diary-ai-baseurl');
    const modelEl = document.getElementById('diary-ai-model');
    if (prov !== 'custom') {
      if (urlEl) urlEl.value = preset.baseUrl;
      if (modelEl) modelEl.value = preset.model;
    }
  };

  window.saveDiaryAiConfig = function () {
    const provider = document.getElementById('diary-ai-provider')?.value || 'deepseek';
    const baseUrl = document.getElementById('diary-ai-baseurl')?.value.trim() || '';
    const model = document.getElementById('diary-ai-model')?.value.trim() || '';
    const apiKey = document.getElementById('diary-ai-apikey')?.value.trim() || '';
    if (!apiKey) {
      showToast('请先输入 API Key。', 'warn');
      return;
    }
    if (!baseUrl) {
      showToast('请填写接口地址 (Endpoint URL)。', 'warn');
      return;
    }
    diaryAiConfig = { provider, baseUrl, model, apiKey };
    saveDiaryAiConfigToStorage(diaryAiConfig);
    const details = document.getElementById('diary-ai-config-details');
    if (details) details.open = false;
    showToast('AI 批改配置已保存在本机，可以直接点击“AI 老师深度精批”啦！', 'success');
  };

  window.clearDiaryAiConfig = function () {
    diaryAiConfig.apiKey = '';
    saveDiaryAiConfigToStorage(diaryAiConfig);
    const keyEl = document.getElementById('diary-ai-apikey');
    if (keyEl) keyEl.value = '';
    showToast('已清除本机 AI API Key。', 'info');
  };

  function updateDiaryDraftStats(text) {
    const statsEl = document.getElementById('diary-draft-stats');
    if (!statsEl) return;
    const raw = text || '';
    const charCount = raw.replace(/\s+/g, '').length;
    const paraCount = raw.split(/\n+/).map(s => s.trim()).filter(Boolean).length;
    statsEl.textContent = `当前：${charCount} 字 · ${paraCount} 段`;
  }

  function splitDiarySentences(text) {
    const paragraphs = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const sentences = [];
    paragraphs.forEach((p, paraIdx) => {
      const matches = p.match(/[^。！？!?…\n]+[。！？!?…]*/g) || [p];
      matches.forEach(raw => {
        const clean = raw.trim();
        if (clean) {
          sentences.push({ idx: sentences.length + 1, paraIdx, text: clean });
        }
      });
    });
    return { paragraphs, sentences };
  }

  function scoreDiarySentence(sText) {
    let score = 0;
    const hits = [];

    const dialogMatch = sText.match(/[“"][^”"]{2,}[”"]/);
    if (dialogMatch) {
      score += 4;
      hits.push(`写出了真实原话 ${dialogMatch[0]}`);
    }

    const simileMatch = sText.match(/(?:像|仿佛|好像|犹如)[^，。！？]{2,14}/);
    if (simileMatch) {
      score += 4;
      hits.push(`用了生动的比喻“${simileMatch[0]}”`);
    }

    const sensoryMatch = sText.match(/(?:红彤彤|绿油油|亮晶晶|金灿灿|黑漆漆|暖洋洋|冷冰冰|香喷喷|甜丝丝|酸溜溜|扑通|沙沙|哗啦|滴答|叮铃|咕咕|吱吱|看到|看见|听到|听见|闻到|尝到|摸到)/);
    if (sensoryMatch) {
      score += 3;
      hits.push(`抓住了“${sensoryMatch[0]}”这样的感官细节`);
    }

    const actionMatch = sText.match(/(?:一把|猛地|悄悄|轻轻|大步|飞奔|转身|低头|抬起|拿起|放下|推开|钻进|跳起来|瞪大|咬着|攥着|小跑|扑)/);
    if (actionMatch) {
      score += 3;
      hits.push(`用“${actionMatch[0]}”把动作写活了`);
    }

    const anchorMatch = sText.match(/(?:\d+分钟|\d+点|\d+米|\d+小时|早晨|傍晚|夕阳|黄昏|深夜|刚才|一瞬间)/);
    if (anchorMatch) {
      score += 2;
      hits.push(`有具体的时间/画面锚点“${anchorMatch[0]}”`);
    }

    return { score, hits };
  }

  function pickDiaryReferenceMatch(text) {
    const sceneRules = [
      { test: /妈妈|爸爸|奶奶|爷爷|外婆|外公|妹妹|弟弟/, scene: '写妈妈与亲人', reason: '家人相处' },
      { test: /考试|作业|老师|上课|下课|同学|校园|教室|分数/, scene: '写校园与学习', reason: '校园学习' },
      { test: /吃|面|饭|菜|果|糖|蛋糕|冰淇淋|香|甜|辣/, scene: '写美食与趣事', reason: '美食味道' },
      { test: /猫|狗|鸟|鱼|花|树|草|蝴蝶|蚂蚁|虫/, scene: '写动物植物', reason: '动物植物' },
      { test: /太阳|夕阳|月亮|星星|雨|风|雪|云|天空|晚霞|公园|风景/, scene: '写风景四季', reason: '风景天气' },
      { test: /开心|高兴|紧张|害怕|伤心|难过|生气|激动|哭|笑/, scene: '写心情情绪', reason: '心情起伏' }
    ];

    let matchedRule = null;
    for (let i = 0; i < sceneRules.length; i++) {
      const m = text.match(sceneRules[i].test);
      if (m) {
        matchedRule = { scene: sceneRules[i].scene, reason: sceneRules[i].reason, hit: m[0] };
        break;
      }
    }

    if (matchedRule && Array.isArray(goldenSentences) && goldenSentences.length > 0) {
      const candidates = goldenSentences.filter(g => g.scene === matchedRule.scene);
      if (candidates.length > 0) {
        const picked = candidates[text.length % candidates.length];
        return {
          scene: `${matchedRule.scene}（与你写的“${matchedRule.hit}”同场景）`,
          text: `“${picked.sentence}”`,
          tip: picked.how_to_use || picked.teacher_comment || ''
        };
      }
    }

    for (let i = 0; i < DIARY_REF_POOL.length; i++) {
      const item = DIARY_REF_POOL[i];
      const hitKw = item.keywords.find(kw => text.includes(kw));
      if (hitKw) {
        return {
          scene: `${item.scene}（匹配你文中的“${hitKw}”）`,
          text: item.text,
          tip: '留意小伙伴怎么用具体画面或夸张感受代替干巴形容。'
        };
      }
    }
    return {
      scene: DIARY_REF_POOL[0].scene,
      text: DIARY_REF_POOL[0].text,
      tip: '用动作或神态把心情演出来。'
    };
  }

  window.clearDiaryDraft = function () {
    const inputEl = document.getElementById('diary-draft-input');
    const resultEl = document.getElementById('diary-clinic-result');
    if (inputEl) inputEl.value = '';
    if (resultEl) {
      resultEl.style.display = 'none';
      resultEl.innerHTML = '';
    }
    try { localStorage.removeItem(DIARY_DRAFT_KEY); } catch (e) {}
    updateDiaryDraftStats('');
    showToast('已清空草稿，可以重新下笔啦。', 'info', 1800);
  };

  window.runDiaryLocalCheck = function () {
    const inputEl = document.getElementById('diary-draft-input');
    const resultEl = document.getElementById('diary-clinic-result');
    const text = inputEl ? inputEl.value.trim() : '';
    if (!text || text.replace(/\s+/g, '').length < 6) {
      showToast('请先写几句日记再体检哦（至少 6 个字）。', 'warn');
      return;
    }

    const { paragraphs, sentences } = splitDiarySentences(text);
    const charCount = text.replace(/\s+/g, '').length;

    // 1. 🌟 逐句评分并引用原文真实闪光句
    const scored = sentences.map(s => Object.assign({}, s, scoreDiarySentence(s.text)));
    const topScored = [...scored].sort((a, b) => b.score - a.score);
    const praiseList = [];

    if (topScored[0] && topScored[0].score > 0) {
      const best = topScored[0];
      praiseList.push(
        `第 ${best.idx} 句写得很有画面感（${best.hits.map(escapeHtml).join('，')}）：<span class="diary-quote-chip">“${escapeHtml(best.text)}”</span>`
      );
      if (topScored[1] && topScored[1].score > 0) {
        const second = topScored[1];
        praiseList.push(
          `第 ${second.idx} 句也很真实（${second.hits.map(escapeHtml).join('，')}）：<span class="diary-quote-chip">“${escapeHtml(second.text)}”</span>`
        );
      }
    } else {
      const anchorS = sentences[Math.min(1, sentences.length - 1)] || sentences[0];
      praiseList.push(
        `你在第 ${anchorS.idx} 句里老老实实记下了真实经历，没有胡编乱造：<span class="diary-quote-chip">“${escapeHtml(anchorS.text)}”</span>`
      );
    }

    if (paragraphs.length >= 2) {
      praiseList.push(`全文自然分成了 <strong>${paragraphs.length} 段</strong>，结构清爽，没有写“连体裤”！`);
    }

    // 2. ✨ 紧扣具体句子，挑选最多 2 个对症升级魔法
    const magics = [];
    const usedSentenceIdx = new Set();

    // 魔法 A：直白情绪词“绕一绕”原句定位
    const emotionRegex = /(很开心|很高兴|很兴奋|非常开心|好开心|真开心|特别开心|开心极了|很难过|很伤心|真难过|很生气|好生气|很害怕|很紧张|很后悔|非常感动|特别难忘|真好玩|真有趣)/;
    const emoSentence = sentences.find(s => emotionRegex.test(s.text));
    if (emoSentence) {
      const emWord = emoSentence.text.match(emotionRegex)[1];
      usedSentenceIdx.add(emoSentence.idx);
      let emQuestions = '当时你的脸蛋、嘴角或手脚做了什么小动作？周围感觉变快了还是变慢了？';
      if (/开心|高兴|兴奋|好玩|有趣/.test(emWord)) {
        emQuestions = '如果不说“' + emWord + '”，你当时嘴角翘到了哪儿？是不是差点跳起来、拍巴掌，或者心里像放了小烟花？';
      } else if (/紧张|害怕/.test(emWord)) {
        emQuestions = '如果不说“' + emWord + '”，手心有没有出汗？心跳是不是扑通扑通变快了？那几步路是不是走得像慢动作？';
      } else if (/难过|伤心|生气|后悔/.test(emWord)) {
        emQuestions = '如果不说“' + emWord + '”，当时鼻头有没有酸酸的？是不是低着头踢石子、攥紧拳头，或者一句话都不想说？';
      }
      magics.push(
        `<strong>【绕一绕法则 · 改写第 ${emoSentence.idx} 句】</strong>这句直接写了“${escapeHtml(emWord)}”，试着把它藏进动作和表情里：<span class="diary-quote-chip">“${escapeHtml(emoSentence.text)}”</span>💡 问自己：${escapeHtml(emQuestions)}`
      );
    }

    // 魔法 B：一段到底“连体裤”精准找切分句
    if (magics.length < 2 && paragraphs.length === 1 && charCount >= 55 && sentences.length >= 3) {
      const splitTarget = sentences[Math.floor(sentences.length / 2)];
      magics.push(
        `<strong>【分段小魔法 · 告别“连体裤”】</strong>整篇 ${charCount} 字现在挤在 1 段里。可以试试在下面这句前面按一下回车换行，把“起因”和“经过/心情”拆开：<span class="diary-quote-chip">👉 第 ${splitTarget.idx} 句前分段：“${escapeHtml(splitTarget.text)}”</span>`
      );
    }

    // 魔法 C：开头第 1 句“远近人”定位
    const sFirst = sentences[0];
    if (
      magics.length < 2 &&
      sFirst &&
      !usedSentenceIdx.has(sFirst.idx) &&
      !/天空|窗外|太阳|阳光|云|雨|雪|风|月亮|星星|教室|操场|客厅|台灯|傍晚|夕阳|院子/.test(sFirst.text)
    ) {
      usedSentenceIdx.add(sFirst.idx);
      let farNearHint = '先看一眼窗外天空/天气（远），再扫一眼身边桌椅或手中物品（近），最后再引出自己！';
      if (/教室|学校|上课|老师|同学|放学/.test(sFirst.text)) {
        farNearHint = '动笔前先加 1～2 句镜头：教室窗外的天色/操场声音（远）→ 课桌上的卷子或铃声（近）→ 再写自己！';
      } else if (/公园|草地|游乐|街|路|山|河/.test(sFirst.text)) {
        farNearHint = '开头先用镜头扫一下：头顶的天空、风或树影（远）→ 脚下的路面或身边的景物（近）→ 再写发生了什么！';
      }
      magics.push(
        `<strong>【远近人开头 · 丰满第 1 句】</strong>开头第 1 句直接进事了，有点匆忙：<span class="diary-quote-chip">“${escapeHtml(sFirst.text)}”</span>💡 试试在前面垫 1 句环境镜头：${escapeHtml(farNearHint)}`
      );
    }

    // 魔法 D：概括动作句“农夫三拳法”定位
    const broadVerbRegex = /(玩了|吃了|去了|做了|买了|打扫|踢球|骑车|游泳|画画|写作业|收拾|帮妈妈|打针|比赛|表演|跑步|看书|玩游戏|做饭|摸摸|抓)/;
    const verbSentence = sentences.find(
      s => !usedSentenceIdx.has(s.idx) && broadVerbRegex.test(s.text) && !/(先.*接着|一会儿.*一会儿|一把.*猛地)/.test(s.text)
    );
    if (magics.length < 2 && verbSentence) {
      const hitVerb = verbSentence.text.match(broadVerbRegex)[1];
      usedSentenceIdx.add(verbSentence.idx);
      magics.push(
        `<strong>【农夫三拳法 · 放慢第 ${verbSentence.idx} 句】</strong>这句里的“${escapeHtml(hitVerb)}”一笔带过太快啦：<span class="diary-quote-chip">“${escapeHtml(verbSentence.text)}”</span>💡 挑最精彩的 3 秒放慢镜头：做“${escapeHtml(hitVerb)}”时，手先怎么动？接着身体怎么配合？最后结果怎样？拆成连续 3 个小动作！`
      );
    }

    // 魔法 E：食物/动植物/风景“五官法”定位
    const objectNounRegex = /(猫|狗|鸟|鱼|花|树|草|面|饭|菜|果|糖|蛋糕|冰淇淋|太阳|夕阳|月亮|风|雨|云|晚霞)/;
    const objSentence = sentences.find(
      s => !usedSentenceIdx.has(s.idx) && objectNounRegex.test(s.text) && !/(香喷喷|红彤彤|亮晶晶|暖洋洋|冰凉|甜丝丝|沙沙|哗啦|闻到|尝到|听见)/.test(s.text)
    );
    if (magics.length < 2 && objSentence) {
      const hitObj = objSentence.text.match(objectNounRegex)[1];
      usedSentenceIdx.add(objSentence.idx);
      magics.push(
        `<strong>【五官法 · 写活第 ${objSentence.idx} 句的“${escapeHtml(hitObj)}”】</strong><span class="diary-quote-chip">“${escapeHtml(objSentence.text)}”</span>💡 给“${escapeHtml(hitObj)}”打开 1～2 个感官：它是什么颜色或形状？摸起来、闻起来或听起来是什么感觉？`
      );
    }

    // 魔法 F：结尾余味定位（若前面不足 2 条）
    const sLast = sentences[sentences.length - 1];
    if (
      magics.length < 2 &&
      sLast &&
      sentences.length >= 2 &&
      !usedSentenceIdx.has(sLast.idx) &&
      !/想|希望|觉得|明白|下次|原来|真希望|心里|一直|记得/.test(sLast.text)
    ) {
      magics.push(
        `<strong>【自然收尾 · 升级最后一句】</strong>写到这里事情刚讲完：<span class="diary-quote-chip">“${escapeHtml(sLast.text)}”</span>💡 如果在末尾加 1 句你当时心里冒出的小念头或对明天的小愿望，整篇日记就会更有回甘！`
      );
    }

    if (magics.length === 0) {
      magics.push('<strong>【整体很棒！】</strong>这段话结构、感官和情绪都很自然，挑你最喜欢的一句再读两遍，看看能不能换上更精准的动词。');
    }

    // 3. 顺手轻提醒（的/地/得）
    const dedideWarnings = [];
    const deBeforeVerb = text.match(/[^，。！？\s]{1,2}的(?:跑|走|跳|笑|哭|说|看|喊|飞奔|大喊|点头|拍手|钻|爬|冲)/g) || [];
    const deAfterAdj = text.match(/(?:开心|高兴|激动|紧张|飞快|轻轻|悄悄|快速|大声)的(?:跳|跑|走|笑|说|看|喊|冲)/g) || [];
    const deAfterVerb = text.match(/(?:跑|跳|笑|写|吃|玩|说|飞)的(?:很快|很慢|很好|很开心|很香|极了|不得了)/g) || [];
    const allDe = Array.from(new Set([...deBeforeVerb, ...deAfterAdj, ...deAfterVerb])).slice(0, 2);
    if (allDe.length > 0) {
      dedideWarnings.push(`（顺手小提醒：文中的 ${allDe.map(w => `“${escapeHtml(w)}”`).join('、')} 可以对照一下“动词前面用‘地’，动词后面接程度用‘得’”哦。）`);
    }

    const refItem = pickDiaryReferenceMatch(text);

    if (resultEl) {
      resultEl.innerHTML = `
        <div class="diary-diag-block">
          <div class="diary-diag-title">1. 🌟 写得最真、最棒的地方</div>
          <ul class="diary-diag-list">
            ${praiseList.map(p => `<li>${p}</li>`).join('')}
          </ul>
        </div>
        <div class="diary-diag-block magic">
          <div class="diary-diag-title">2. ✨ 今天送你 ${magics.length} 个升级小魔法（挑 1 个试试就行）</div>
          <ul class="diary-diag-list">
            ${magics.map(m => `<li>${m}</li>`).join('')}
            ${dedideWarnings.map(w => `<li style="color: var(--text-muted);">${w}</li>`).join('')}
          </ul>
        </div>
        <div class="diary-diag-block ref">
          <div class="diary-diag-title">3. 📖 课上小伙伴的灵感参考（${escapeHtml(refItem.scene)}）</div>
          <div style="font-size: 14.5px; color: var(--text-primary); line-height: 1.7; font-weight: 600;">${escapeHtml(refItem.text)}</div>
          ${refItem.tip ? `<div style="font-size: 13px; color: var(--text-secondary); margin-top: 4px;">参考思路：${escapeHtml(refItem.tip)}</div>` : ''}
        </div>
      `;
      resultEl.style.display = 'flex';
    }

    appState.dailyCheckins.items.writingPractice = true;
    saveState();
    renderCheckinList();
    playGentleChime();
    showToast('已结合你的原句完成诊断，挑 1 个小魔法试试吧！', 'success');
  };

  function buildDiaryCoachPromptParts(text) {
    const systemPrompt = [
      '请你化身《独角兽写作营》的木头老师，用温暖、平等、孩子听得懂的大白话，按以下纯写作技法点评这篇日记：',
      '【核心技法库（只对症挑 1-2 招）】',
      '- 远近人：先写远景环境，再写近处细节，最后引出人物；',
      '- 农夫三拳法：把最精彩瞬间的动作拆成连续 3 个小动作；',
      '- 五官法：点亮眼、耳、鼻、嘴、手中的 1-2 个感官细节；',
      '- 绕一绕法则：删掉“很开心/很难过/很紧张”等干巴情绪词，改写成表情、身体反应或小动作；',
      '- 写景三段式：天空 -> 光影 -> 周边事物；',
      '- 分段与结尾：别写“连体裤”一段到底，结尾可补自然感受或愿望；',
      '【铁律】',
      '1. 绝不代写或给出“修改后范文”，把笔留给孩子；',
      '2. 严禁出现“四要四不要”或任何对家长的说教；',
      '3. 若有明显的错漏字或“的/地/得”混用，只在末尾用括号轻轻提醒 1-2 处；',
      '【固定输出三步】',
      '1. 🌟 写得最真、最棒的地方：直接引用 1-2 处孩子原句精准夸奖；',
      '2. ✨ 今天送你 1-2 个升级小魔法：用“挑 1 个试试就行”的轻松口吻，结合原句提 2-3 个好回答的启发小问题；',
      '3. 📖 课上小伙伴的灵感参考：附 1 句贴近本篇场景的课上好句。'
    ].join('\n');

    return {
      systemPrompt,
      userPrompt: `请点评下面这篇孩子的日记：\n\n${text}`,
      combined: `${systemPrompt}\n\n【孩子的日记正文】\n${text}`
    };
  }

  function formatSafeCoachMarkdown(rawText) {
    const safe = escapeHtml(rawText || '');
    const withBold = safe.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    return withBold
      .split(/\n{2,}/)
      .map(block => `<p>${block.replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  window.runDiaryAiCoach = async function () {
    const inputEl = document.getElementById('diary-draft-input');
    const resultEl = document.getElementById('diary-clinic-result');
    const btnEl = document.getElementById('btn-diary-ai-coach');
    const text = inputEl ? inputEl.value.trim() : '';

    if (!text || text.replace(/\s+/g, '').length < 6) {
      showToast('请先写几句日记再请 AI 老师点评哦。', 'warn');
      return;
    }

    if (!diaryAiConfig.apiKey) {
      const details = document.getElementById('diary-ai-config-details');
      if (details) details.open = true;
      showToast('请先在下方配置你自己的 AI API Key（仅存本机），或使用右侧一键复制去豆包/Gemini。', 'warn', 3600);
      return;
    }

    const parts = buildDiaryCoachPromptParts(text);
    const oldBtnText = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '⏳ 老师正在细读...';
    }

    try {
      let replyText = '';
      if (diaryAiConfig.provider === 'gemini') {
        const endpoint = diaryAiConfig.baseUrl || DIARY_AI_PRESETS.gemini.baseUrl;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': diaryAiConfig.apiKey
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: parts.systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: parts.userPrompt }] }]
          })
        });
        if (!resp.ok) throw new Error(`AI 接口返回异常 (HTTP ${resp.status})`);
        const data = await resp.json();
        replyText = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      } else {
        const endpoint = diaryAiConfig.baseUrl;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${diaryAiConfig.apiKey}`
          },
          body: JSON.stringify({
            model: diaryAiConfig.model || 'deepseek-chat',
            temperature: 0.7,
            messages: [
              { role: 'system', content: parts.systemPrompt },
              { role: 'user', content: parts.userPrompt }
            ]
          })
        });
        if (!resp.ok) throw new Error(`AI 接口返回异常 (HTTP ${resp.status})`);
        const data = await resp.json();
        replyText = data?.choices?.[0]?.message?.content || '';
      }

      if (!replyText.trim()) throw new Error('模型返回内容为空，请检查模型名称或稍后重试。');

      if (resultEl) {
        resultEl.innerHTML = `<div class="diary-ai-output">${formatSafeCoachMarkdown(replyText)}</div>`;
        resultEl.style.display = 'flex';
      }
      appState.dailyCheckins.items.writingPractice = true;
      saveState();
      renderCheckinList();
      playGentleChime();
      showToast('AI 老师深度精批完成！', 'success');
    } catch (err) {
      showToast(err && err.message ? err.message : '请求 AI 接口失败，请检查 Key 或网络。', 'warn', 3500);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = oldBtnText || '🤖 AI 老师深度精批';
      }
    }
  };

  window.copyDiaryCoachPrompt = function () {
    const inputEl = document.getElementById('diary-draft-input');
    const text = inputEl ? inputEl.value.trim() : '';
    if (!text) {
      showToast('请先输入或粘贴孩子的日记正文，再复制提示词哦。', 'warn');
      return;
    }

    const promptText = buildDiaryCoachPromptParts(text).combined;
    const onSuccess = () => {
      showToast('点评提示词已复制！切到豆包或 Gemini 直接粘贴即可。', 'success', 3200);
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(promptText).then(onSuccess).catch(() => {
        if (fallbackCopyText(promptText)) onSuccess();
        else showToast('当前浏览器限制自动复制，请长按输入框手动复制日记。', 'warn', 3200);
      });
    } else {
      if (fallbackCopyText(promptText)) onSuccess();
      else showToast('当前浏览器限制自动复制，请长按输入框手动复制日记。', 'warn', 3200);
    }
  };

  // ==========================================================================
  // 7. 页面 3：随堂测验 & 错字本
  // ==========================================================================
  let quizFilterType = '全部混合';
  let currentQuizRound = [];
  let currentQuizIndex = 0;
  let currentRoundScore = 0;

  function startQuizRound() {
    let pool = quizzes;
    if (quizFilterType !== '全部混合') {
      pool = quizzes.filter(q => q.type === quizFilterType);
    }
    const shuffled = [...pool].sort(() => 0.5 - Math.random());
    currentQuizRound = shuffled.slice(0, 5);
    currentQuizIndex = 0;
    currentRoundScore = 0;
    renderCurrentQuizQuestion();
  }

  function renderCurrentQuizQuestion() {
    const wrap = document.getElementById('quiz-play-area');
    const summaryWrap = document.getElementById('quiz-summary-area');
    if (!wrap || !summaryWrap) return;

    if (currentQuizIndex >= currentQuizRound.length) {
      wrap.style.display = 'none';
      summaryWrap.style.display = 'block';
      const scoreEl = document.getElementById('quiz-round-score');
      if (scoreEl) scoreEl.textContent = `本轮测试：答对 ${currentRoundScore} / ${currentQuizRound.length} 题`;
      appState.dailyCheckins.items.dailyQuiz = true;
      saveState();
      return;
    }

    wrap.style.display = 'block';
    summaryWrap.style.display = 'none';

    const q = currentQuizRound[currentQuizIndex];
    const fillBar = document.getElementById('quiz-progress-fill');
    const stepLabel = document.getElementById('quiz-step-label');
    const qText = document.getElementById('quiz-question-text');
    const optionsWrap = document.getElementById('quiz-options-list');
    const explainBox = document.getElementById('quiz-explain-card');
    const nextBtn = document.getElementById('quiz-next-btn');

    if (fillBar) fillBar.style.width = `${((currentQuizIndex + 1) / currentQuizRound.length) * 100}%`;
    if (stepLabel) stepLabel.textContent = `第 ${currentQuizIndex + 1} / ${currentQuizRound.length} 题 · 【${q.type}】`;
    if (qText) qText.textContent = q.q;
    if (explainBox) explainBox.style.display = 'none';
    if (nextBtn) nextBtn.style.display = 'none';

    if (optionsWrap) {
      optionsWrap.innerHTML = q.options.map((opt, idx) => {
        return `<button class="quiz-option-btn" data-index="${idx}" onclick="window.chooseQuizOption(${idx})">${opt}</button>`;
      }).join('');
    }
  }

  window.chooseQuizOption = function (selectedIdx) {
    const q = currentQuizRound[currentQuizIndex];
    const optionsWrap = document.getElementById('quiz-options-list');
    const explainBox = document.getElementById('quiz-explain-card');
    const nextBtn = document.getElementById('quiz-next-btn');
    if (!optionsWrap) return;

    const btns = optionsWrap.querySelectorAll('.quiz-option-btn');
    btns.forEach(btn => btn.disabled = true);

    const isCorrect = selectedIdx === q.answer;

    if (isCorrect) {
      currentRoundScore += 1;
      btns[selectedIdx].classList.add('correct');
      playGentleChime();
    } else {
      btns[selectedIdx].classList.add('wrong');
      btns[q.answer].classList.add('correct');
      playTone(220, 0.2, 'sine', 0.08);
    }

    if (explainBox) {
      explainBox.innerHTML = `<strong>解析：</strong>${q.explain}`;
      explainBox.style.display = 'block';
    }

    if (nextBtn) {
      nextBtn.style.display = 'inline-flex';
    }
    saveState();
  };

  window.nextQuizQuestion = function () {
    currentQuizIndex += 1;
    renderCurrentQuizQuestion();
  };

  window.restartQuizRound = function () {
    startQuizRound();
  };

  window.switchQuizCategory = function (cat) {
    quizFilterType = cat;
    document.querySelectorAll('.quiz-cat-pill').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-cat') === cat);
    });
    startQuizRound();
  };

  window.switchQuizSubTab = function (sub) {
    const wrapQuiz = document.getElementById('subtab-wrap-quiz');
    const wrapWordbook = document.getElementById('subtab-wrap-wordbook');

    if (wrapQuiz) wrapQuiz.style.display = sub === 'quiz' ? 'block' : 'none';
    if (wrapWordbook) wrapWordbook.style.display = sub === 'wordbook' ? 'block' : 'none';

    document.getElementById('btn-subtab-quiz')?.classList.toggle('active', sub === 'quiz');
    document.getElementById('btn-subtab-wordbook')?.classList.toggle('active', sub === 'wordbook');
  };

  // 我的错字本
  function renderWordbook() {
    const container = document.getElementById('wordbook-card-grid');
    if (!container) return;

    if (appState.wordbook.length === 0) {
      container.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 26px; background: #fff; border-radius: 8px; border: 1px dashed var(--border-light);">
          <div style="font-size: 14px; color: var(--text-secondary);">暂无错字收录。日常书写遇到易错字随时添加在此。</div>
        </div>`;
      return;
    }

    container.innerHTML = appState.wordbook.map(w => {
      const leadChar = escapeHtml((w.correctWord || '字')[0]);
      const safeId = escapeHtml(w.id);
      return `
      <div class="word-card ${w.remembered ? 'remembered' : ''}">
        <div style="display: flex; gap: 12px; align-items: center; margin-bottom: 10px;">
          <div class="rice-grid-box">${leadChar}</div>
          <div>
            <div style="font-size: 14px; color: var(--seal-vermilion); text-decoration: line-through;">误写：${escapeHtml(w.wrongWord)}</div>
            <div style="font-size: 17px; font-weight: 700; color: var(--brand-pine);">正字：${escapeHtml(w.correctWord)}</div>
          </div>
        </div>
        <div style="font-size: 14px; color: var(--text-secondary); line-height: 1.6; margin-bottom: 10px; background: var(--bg-canvas); padding: 8px 10px; border-radius: 6px;">
          要点：${escapeHtml(w.note || '牢记结构与笔画。')}
        </div>
        <div style="margin-top: auto; display: flex; justify-content: space-between; align-items: center;">
          <button class="btn btn-secondary" onclick="window.toggleWordRemembered('${safeId}')" style="font-size: 13px; padding: 5px 12px; min-height: 36px;">
            ${w.remembered ? '✓ 已掌握' : '标记掌握'}
          </button>
          <button style="border: none; background: none; color: var(--text-muted); cursor: pointer; font-size: 13px; padding: 6px 8px;" onclick="window.deleteWord('${safeId}')">
            移除
          </button>
        </div>
      </div>`;
    }).join('');
  }

  window.addWordbookItem = function () {
    const wrongInput = document.getElementById('input-wrong-word');
    const correctInput = document.getElementById('input-correct-word');
    const noteInput = document.getElementById('input-word-note');

    const wrong = wrongInput?.value.trim();
    const correct = correctInput?.value.trim();
    const note = noteInput?.value.trim();

    if (!wrong || !correct) {
      showToast('请填写误写字与正确写法。', 'warn');
      return;
    }

    appState.wordbook.unshift({
      id: 'w_' + Date.now(),
      wrongWord: wrong,
      correctWord: correct,
      note: note || '牢记正字，多加自检。',
      remembered: false,
      date: getTodayStr()
    });

    if (wrongInput) wrongInput.value = '';
    if (correctInput) correctInput.value = '';
    if (noteInput) noteInput.value = '';

    saveState();
    renderWordbook();
  };

  window.toggleWordRemembered = function (id) {
    const item = appState.wordbook.find(w => w.id === id);
    if (item) {
      item.remembered = !item.remembered;
      saveState();
      renderWordbook();
    }
  };

  window.deleteWord = function (id) {
    if (confirm('确认从错字本中移除该项？')) {
      appState.wordbook = appState.wordbook.filter(w => w.id !== id);
      saveState();
      renderWordbook();
    }
  };

  // ==========================================================================
  // 8. 页面 4：作家档案看板 & 沉浸番茄钟 (替代灵兽系统)
  // ==========================================================================
  function renderDashboardStats() {
    const totalSentences = getAllSentenceList().length;
    const memorizedCount = Object.values(appState.sentenceStatus).filter(s => s && s.memorized).length;
    const unmasteredWords = appState.wordbook.filter(w => !w.remembered).length;

    const statSentencesEl = document.getElementById('stat-memorized-count');
    const statStreakEl = document.getElementById('stat-streak-count');
    const statWordsEl = document.getElementById('stat-unmastered-words');

    if (statSentencesEl) statSentencesEl.textContent = `${memorizedCount} / ${totalSentences}`;
    if (statStreakEl) statStreakEl.textContent = `${appState.streak} 天`;
    if (statWordsEl) statWordsEl.textContent = `${unmasteredWords} 个`;

    // 渲染 21 天书房印章足迹
    render21DayStreakGrid();
  }

  function render21DayStreakGrid() {
    const gridEl = document.getElementById('stamp-grid-21');
    if (!gridEl) return;

    let html = '';
    for (let day = 1; day <= 21; day++) {
      const isStamped = day <= appState.streak;
      html += `
        <div class="stamp-cell ${isStamped ? 'active' : ''}">
          <span>第 ${day} 天</span>
        </div>
      `;
    }
    gridEl.innerHTML = html;
  }

  // 沉浸番茄钟
  let pomoMode = 'writing';
  let pomoTotalSeconds = 20 * 60;
  let pomoRemainingSeconds = 20 * 60;
  let pomoTimerId = null;
  let pomoEndTime = null;

  function updatePomodoroDisplay() {
    const displayEl = document.getElementById('pomo-time-text');
    const circleEl = document.getElementById('pomo-progress-circle');

    const m = String(Math.floor(pomoRemainingSeconds / 60)).padStart(2, '0');
    const s = String(pomoRemainingSeconds % 60).padStart(2, '0');
    if (displayEl) displayEl.textContent = `${m}:${s}`;

    if (circleEl) {
      const radius = 90;
      const circumference = 2 * Math.PI * radius;
      const progress = pomoRemainingSeconds / pomoTotalSeconds;
      const offset = circumference * (1 - progress);
      circleEl.style.strokeDasharray = `${circumference}`;
      circleEl.style.strokeDashoffset = `${offset}`;
    }
  }

  function tickPomodoro() {
    if (!pomoEndTime) return;
    const remain = Math.max(0, Math.ceil((pomoEndTime - Date.now()) / 1000));
    pomoRemainingSeconds = remain;
    updatePomodoroDisplay();

    if (remain <= 0) {
      clearInterval(pomoTimerId);
      pomoTimerId = null;
      pomoEndTime = null;
      const startBtn = document.getElementById('btn-pomo-start');
      if (startBtn) startBtn.textContent = '开始专注';
      playBellChime();
      appState.dailyCheckins.items.focusPomodoro = true;
      saveState();
      renderCheckinList();
      showToast('专注时间达成！请起身休息 5 分钟，远眺窗外放松眼睛。', 'success', 4500);
      pomoRemainingSeconds = pomoTotalSeconds;
      updatePomodoroDisplay();
    }
  }

  window.switchPomodoroMode = function (mode) {
    clearInterval(pomoTimerId);
    pomoTimerId = null;
    pomoEndTime = null;
    pomoMode = mode;
    pomoTotalSeconds = (mode === 'writing' ? 20 : 10) * 60;
    pomoRemainingSeconds = pomoTotalSeconds;

    document.querySelectorAll('.pomo-mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
    });

    const startBtn = document.getElementById('btn-pomo-start');
    if (startBtn) startBtn.textContent = '开始专注';
    updatePomodoroDisplay();
  };

  window.togglePomodoro = function () {
    const startBtn = document.getElementById('btn-pomo-start');
    if (pomoTimerId) {
      tickPomodoro();
      clearInterval(pomoTimerId);
      pomoTimerId = null;
      pomoEndTime = null;
      if (startBtn) startBtn.textContent = '继续专注';
    } else {
      if (startBtn) startBtn.textContent = '暂停';
      pomoEndTime = Date.now() + pomoRemainingSeconds * 1000;
      pomoTimerId = setInterval(tickPomodoro, 250);
    }
  };

  window.resetPomodoro = function () {
    clearInterval(pomoTimerId);
    pomoTimerId = null;
    pomoEndTime = null;
    pomoRemainingSeconds = pomoTotalSeconds;
    const startBtn = document.getElementById('btn-pomo-start');
    if (startBtn) startBtn.textContent = '开始专注';
    updatePomodoroDisplay();
  };

  // iPad 锁屏唤醒或切回页面时立即校准番茄钟真实剩余时间
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && pomoTimerId && pomoEndTime) {
      tickPomodoro();
    }
  });

  function renderCheckinList() {
    const c = appState.dailyCheckins.items;
    const map = [
      { key: 'readSentence', title: '朗读或熟记 2 条好句' },
      { key: 'reviewMethod', title: '温习 1 张写作心法口诀' },
      { key: 'writingPractice', title: '积木台热身或动笔写日记' },
      { key: 'dailyQuiz', title: '完成 1 组随堂专项自测' },
      { key: 'focusPomodoro', title: '完成 1 个无干扰专注时段' }
    ];

    const container = document.getElementById('daily-checkin-list');
    if (!container) return;

    container.innerHTML = map.map(item => {
      const checked = c[item.key] ? 'checked' : '';
      return `
      <div class="checkin-item">
        <span>${item.title}</span>
        <input type="checkbox" ${checked} onchange="window.toggleCheckinItem('${item.key}', this.checked)">
      </div>`;
    }).join('');
  }

  window.toggleCheckinItem = function (key, isChecked) {
    appState.dailyCheckins.items[key] = isChecked;
    saveState();
    renderCheckinList();
  };

  // ==========================================================================
  // 9. 备份与 GitHub 私有库同步引擎 (复用 Alastair06/family-checkin-data)
  // ==========================================================================
  const SYNC_CONFIG_KEY = 'UNICORN_WRITER_GITHUB_SYNC_V1';
  const SYNC_META_KEY = 'UNICORN_WRITER_SYNC_META_V1';

  const defaultSyncConfig = {
    owner: 'Alastair06',
    repo: 'family-checkin-data',
    branch: 'main',
    path: 'unicorn-study/state.json',
    token: ''
  };

  const defaultSyncMeta = {
    dirty: false,
    localUpdatedAt: 0,
    lastSyncedAt: 0,
    lastRemoteUpdatedAt: 0,
    lastRemoteSha: null,
    lastError: ''
  };

  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_CONFIG_KEY);
      if (!raw) return Object.assign({}, defaultSyncConfig);
      const parsed = JSON.parse(raw);
      return {
        owner: (parsed.owner || defaultSyncConfig.owner).trim(),
        repo: (parsed.repo || defaultSyncConfig.repo).trim(),
        branch: (parsed.branch || defaultSyncConfig.branch).trim(),
        path: (parsed.path || defaultSyncConfig.path).trim().replace(/^\/+|\/+$/g, ''),
        token: (parsed.token || '').trim()
      };
    } catch (e) {
      return Object.assign({}, defaultSyncConfig);
    }
  }

  function saveSyncConfig(cfg) {
    try {
      localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(cfg));
    } catch (e) {}
  }

  function loadSyncMeta() {
    try {
      const raw = localStorage.getItem(SYNC_META_KEY);
      if (!raw) return Object.assign({}, defaultSyncMeta);
      return Object.assign({}, defaultSyncMeta, JSON.parse(raw));
    } catch (e) {
      return Object.assign({}, defaultSyncMeta);
    }
  }

  function saveSyncMeta(meta) {
    try {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    } catch (e) {}
  }

  let syncConfig = loadSyncConfig();
  let syncMeta = loadSyncMeta();
  let syncDebounceTimer = null;
  let isSyncInFlight = false;
  let syncVisualState = syncConfig.token ? (syncMeta.dirty ? 'warn' : 'synced') : 'idle';

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToUtf8(base64) {
    const clean = (base64 || '').replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function formatSyncClock(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function updateSyncStatusUI() {
    const btn = document.getElementById('btn-sync-status');
    const pill = document.getElementById('sync-modal-state-pill');
    const metaEl = document.getElementById('sync-modal-meta-text');
    const hasToken = Boolean(syncConfig.token);

    if (btn) {
      btn.classList.remove('synced', 'syncing', 'warn');
      if (!hasToken) {
        btn.textContent = '☁️ 同步/备份';
      } else if (syncVisualState === 'syncing') {
        btn.classList.add('syncing');
        btn.textContent = '🔄 同步中...';
      } else if (syncVisualState === 'warn' || syncMeta.lastError) {
        btn.classList.add('warn');
        btn.textContent = syncMeta.dirty ? '⚠️ 待同步' : '⚠️ 同步异常';
      } else {
        btn.classList.add('synced');
        btn.textContent = '☁️ 已同步';
      }
    }

    if (pill) {
      pill.classList.remove('ok', 'warn');
      if (!hasToken) {
        pill.textContent = '未配置';
      } else if (syncVisualState === 'syncing') {
        pill.textContent = '同步中...';
      } else if (syncMeta.lastError) {
        pill.classList.add('warn');
        pill.textContent = '待重试';
      } else if (syncMeta.dirty) {
        pill.classList.add('warn');
        pill.textContent = '本地有新改动';
      } else {
        pill.classList.add('ok');
        pill.textContent = '已连接';
      }
    }

    if (metaEl) {
      const targetStr = `${syncConfig.owner}/${syncConfig.repo}（${syncConfig.path}）`;
      if (!hasToken) {
        metaEl.textContent = `默认复用私有库：${targetStr}`;
      } else if (syncMeta.lastError) {
        metaEl.textContent = `目标：${targetStr} · 状态：${syncMeta.lastError}`;
      } else if (syncMeta.lastSyncedAt) {
        metaEl.textContent = `目标：${targetStr} · 上次同步 ${formatSyncClock(syncMeta.lastSyncedAt)}`;
      } else {
        metaEl.textContent = `目标：${targetStr} · 已保存令牌，等待首次同步`;
      }
    }
  }

  function mergeById(primaryList, secondaryList, resolveDuplicate) {
    const map = new Map();
    (Array.isArray(secondaryList) ? secondaryList : []).forEach(item => {
      if (item && item.id) map.set(item.id, item);
    });
    (Array.isArray(primaryList) ? primaryList : []).forEach(item => {
      if (!item || !item.id) return;
      if (map.has(item.id) && resolveDuplicate) {
        map.set(item.id, resolveDuplicate(item, map.get(item.id)));
      } else {
        map.set(item.id, item);
      }
    });
    return Array.from(map.values());
  }

  function mergeStudyStates(localRaw, remoteRaw, localTs, remoteTs) {
    const local = normalizeStudyState(localRaw);
    const remote = normalizeStudyState(remoteRaw);
    const preferLocal = (localTs || 0) >= (remoteTs || 0);
    const primary = preferLocal ? local : remote;
    const secondary = preferLocal ? remote : local;

    const mergedHistory = Array.from(new Set([...local.checkinHistory, ...remote.checkinHistory])).sort();
    const today = getTodayStr();
    const mergedDailyItems = getEmptyCheckinItems();
    Object.keys(mergedDailyItems).forEach(k => {
      mergedDailyItems[k] = Boolean((local.dailyCheckins.items && local.dailyCheckins.items[k]) || (remote.dailyCheckins.items && remote.dailyCheckins.items[k]));
    });

    const mergedSentenceStatus = Object.assign({}, secondary.sentenceStatus, primary.sentenceStatus);
    const mergedCustom = mergeById(primary.customSentences, secondary.customSentences);
    const mergedWordbook = mergeById(primary.wordbook, secondary.wordbook, (a, b) => {
      return Object.assign({}, b, a, { remembered: Boolean(a.remembered || b.remembered) });
    });

    return normalizeStudyState({
      soundMuted: primary.soundMuted,
      customSentences: mergedCustom,
      sentenceStatus: mergedSentenceStatus,
      wordbook: mergedWordbook,
      dailyCheckins: { date: today, items: mergedDailyItems },
      checkinHistory: mergedHistory
    });
  }

  function refreshAllViewsAfterSync() {
    updateGlobalStatusBadges();
    renderSentencePocket();
    renderWordbook();
    renderDashboardStats();
    renderCheckinList();
    const muteBtn = document.getElementById('btn-toggle-sound');
    if (muteBtn) muteBtn.textContent = appState.soundMuted ? '🔇' : '🔊';
  }

  function buildGithubHeaders(cfg, isWrite) {
    const headers = {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (isWrite) headers['Content-Type'] = 'application/json';
    return headers;
  }

  function buildGithubContentsUrl(cfg, withRef) {
    const encodedPath = cfg.path.split('/').map(encodeURIComponent).join('/');
    const base = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}`;
    return withRef ? `${base}?ref=${encodeURIComponent(cfg.branch)}` : base;
  }

  async function fetchRemoteGithubState(cfg) {
    const resp = await fetch(buildGithubContentsUrl(cfg, true), {
      method: 'GET',
      cache: 'no-store',
      headers: buildGithubHeaders(cfg, false)
    });

    if (resp.status === 404) {
      return { missing: true, sha: null, remoteState: null, remoteUpdatedAt: 0 };
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('GitHub Token 无效或缺少该私有库的 Contents 读写权限');
    }
    if (!resp.ok) {
      throw new Error(`拉取云端数据失败 (HTTP ${resp.status})`);
    }

    const data = await resp.json();
    const rawText = base64ToUtf8(data.content || '');
    const parsed = rawText.trim() ? JSON.parse(rawText) : {};
    const remoteState = parsed.state ? normalizeStudyState(parsed.state) : normalizeStudyState(parsed);
    return {
      missing: false,
      sha: data.sha || null,
      remoteState,
      remoteUpdatedAt: Number(parsed.updatedAt) || 0
    };
  }

  async function pushStateToGithub(cfg, stateToPush, sha, updatedAt) {
    const payload = {
      schemaVersion: 1,
      updatedAt: updatedAt || Date.now(),
      updatedBy: navigator.userAgent.includes('iPad') ? 'iPad' : 'Web',
      state: stateToPush
    };
    const body = {
      message: `unicorn-study: sync (${getTodayStr()})`,
      content: utf8ToBase64(JSON.stringify(payload, null, 2) + '\n'),
      branch: cfg.branch
    };
    if (sha) body.sha = sha;

    const resp = await fetch(buildGithubContentsUrl(cfg, false), {
      method: 'PUT',
      cache: 'no-store',
      headers: buildGithubHeaders(cfg, true),
      body: JSON.stringify(body)
    });

    if (resp.status === 409) {
      const err = new Error('CONFLICT_409');
      err.code = 409;
      throw err;
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('GitHub Token 无效或缺少写入权限');
    }
    if (!resp.ok) {
      throw new Error(`写入云端失败 (HTTP ${resp.status})`);
    }

    const resData = await resp.json();
    return {
      sha: resData && resData.content ? resData.content.sha : sha,
      updatedAt: payload.updatedAt
    };
  }

  async function syncWithGithub(options = {}) {
    const silent = Boolean(options.silent);
    if (syncDebounceTimer) {
      clearTimeout(syncDebounceTimer);
      syncDebounceTimer = null;
    }
    if (!syncConfig.token) {
      syncVisualState = 'idle';
      updateSyncStatusUI();
      return false;
    }
    if (isSyncInFlight) return false;

    isSyncInFlight = true;
    syncVisualState = 'syncing';
    updateSyncStatusUI();

    try {
      const remote = await fetchRemoteGithubState(syncConfig);
      let finalSha = remote.sha;
      let finalRemoteUpdatedAt = remote.remoteUpdatedAt;

      if (remote.missing) {
        const pushTs = syncMeta.localUpdatedAt || Date.now();
        const pushed = await pushStateToGithub(syncConfig, appState, null, pushTs);
        finalSha = pushed.sha;
        finalRemoteUpdatedAt = pushed.updatedAt;
      } else if (!syncMeta.dirty && (syncMeta.localUpdatedAt === 0 || remote.remoteUpdatedAt > syncMeta.lastRemoteUpdatedAt)) {
        appState = remote.remoteState;
        saveState({ fromRemote: true });
        refreshAllViewsAfterSync();
        finalRemoteUpdatedAt = remote.remoteUpdatedAt;
      } else if (syncMeta.dirty) {
        const merged = mergeStudyStates(appState, remote.remoteState, syncMeta.localUpdatedAt, remote.remoteUpdatedAt);
        appState = merged;
        saveState({ fromRemote: true });
        refreshAllViewsAfterSync();

        const pushTs = Math.max(Date.now(), syncMeta.localUpdatedAt || 0, remote.remoteUpdatedAt + 1);
        try {
          const pushed = await pushStateToGithub(syncConfig, appState, remote.sha, pushTs);
          finalSha = pushed.sha;
          finalRemoteUpdatedAt = pushed.updatedAt;
        } catch (pushErr) {
          if (pushErr && pushErr.code === 409) {
            const latest = await fetchRemoteGithubState(syncConfig);
            appState = mergeStudyStates(appState, latest.remoteState, pushTs, latest.remoteUpdatedAt);
            saveState({ fromRemote: true });
            refreshAllViewsAfterSync();
            const retryPushed = await pushStateToGithub(syncConfig, appState, latest.sha, Date.now());
            finalSha = retryPushed.sha;
            finalRemoteUpdatedAt = retryPushed.updatedAt;
          } else {
            throw pushErr;
          }
        }
      }

      syncMeta.dirty = false;
      syncMeta.lastSyncedAt = Date.now();
      syncMeta.lastRemoteUpdatedAt = finalRemoteUpdatedAt;
      syncMeta.lastRemoteSha = finalSha;
      syncMeta.lastError = '';
      saveSyncMeta(syncMeta);

      syncVisualState = 'synced';
      updateSyncStatusUI();
      if (!silent) {
        showToast('已完成 GitHub 私有库双向同步！', 'success');
      }
      return true;
    } catch (err) {
      syncMeta.lastError = err && err.message ? err.message : '网络异常，稍后重试';
      saveSyncMeta(syncMeta);
      syncVisualState = 'warn';
      updateSyncStatusUI();
      if (!silent) {
        showToast(syncMeta.lastError, 'warn', 3200);
      }
      return false;
    } finally {
      isSyncInFlight = false;
    }
  }

  function scheduleGithubPush() {
    if (!syncConfig.token) return;
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    syncDebounceTimer = setTimeout(() => {
      syncDebounceTimer = null;
      syncWithGithub({ silent: true });
    }, 1500);
  }

  function markLocalStateModified() {
    syncMeta.dirty = true;
    syncMeta.localUpdatedAt = Date.now();
    saveSyncMeta(syncMeta);
    if (syncConfig.token) {
      syncVisualState = 'warn';
      updateSyncStatusUI();
      scheduleGithubPush();
    }
  }

  window.openBackupModal = function () {
    const tokenEl = document.getElementById('sync-github-token');
    const ownerEl = document.getElementById('sync-github-owner');
    const repoEl = document.getElementById('sync-github-repo');
    const branchEl = document.getElementById('sync-github-branch');
    const pathEl = document.getElementById('sync-github-path');
    if (tokenEl) tokenEl.value = syncConfig.token || '';
    if (ownerEl) ownerEl.value = syncConfig.owner || defaultSyncConfig.owner;
    if (repoEl) repoEl.value = syncConfig.repo || defaultSyncConfig.repo;
    if (branchEl) branchEl.value = syncConfig.branch || defaultSyncConfig.branch;
    if (pathEl) pathEl.value = syncConfig.path || defaultSyncConfig.path;
    updateSyncStatusUI();

    const modal = document.getElementById('backup-modal');
    if (modal) modal.classList.add('active');
  };

  window.closeBackupModal = function () {
    const modal = document.getElementById('backup-modal');
    if (modal) modal.classList.remove('active');
  };

  window.saveAndTestGithubSync = async function () {
    const token = document.getElementById('sync-github-token')?.value.trim() || '';
    const owner = document.getElementById('sync-github-owner')?.value.trim() || defaultSyncConfig.owner;
    const repo = document.getElementById('sync-github-repo')?.value.trim() || defaultSyncConfig.repo;
    const branch = document.getElementById('sync-github-branch')?.value.trim() || defaultSyncConfig.branch;
    const path = (document.getElementById('sync-github-path')?.value.trim() || defaultSyncConfig.path).replace(/^\/+|\/+$/g, '');

    if (!token) {
      showToast('请先粘贴你的 GitHub Token (PAT)。', 'warn');
      return;
    }

    const nextCfg = { owner, repo, branch, path, token };
    syncVisualState = 'syncing';
    updateSyncStatusUI();

    try {
      const repoResp = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
        method: 'GET',
        cache: 'no-store',
        headers: buildGithubHeaders(nextCfg, false)
      });
      if (repoResp.status === 401 || repoResp.status === 403 || repoResp.status === 404) {
        throw new Error('无法访问该私有仓库，请检查 Token 权限或仓库名');
      }
      if (!repoResp.ok) {
        throw new Error(`连接校验失败 (HTTP ${repoResp.status})`);
      }

      syncConfig = nextCfg;
      saveSyncConfig(syncConfig);
      syncMeta.lastError = '';
      saveSyncMeta(syncMeta);
      await syncWithGithub({ silent: false });
    } catch (err) {
      syncMeta.lastError = err && err.message ? err.message : '连接测试失败';
      saveSyncMeta(syncMeta);
      syncVisualState = 'warn';
      updateSyncStatusUI();
      showToast(syncMeta.lastError, 'warn', 3200);
    }
  };

  window.syncWithGithubNow = function () {
    if (!syncConfig.token) {
      showToast('请先填写并保存 GitHub Token。', 'warn');
      return Promise.resolve(false);
    }
    return syncWithGithub({ silent: false });
  };

  window.clearGithubSyncToken = function () {
    if (syncDebounceTimer) {
      clearTimeout(syncDebounceTimer);
      syncDebounceTimer = null;
    }
    syncConfig.token = '';
    saveSyncConfig(syncConfig);
    syncMeta.lastError = '';
    saveSyncMeta(syncMeta);
    const tokenEl = document.getElementById('sync-github-token');
    if (tokenEl) tokenEl.value = '';
    syncVisualState = 'idle';
    updateSyncStatusUI();
    showToast('已清除本机 GitHub 令牌，改为仅本地保存。', 'info');
  };

  window.exportBackupJson = function () {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(appState, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `writer_desk_backup_${getTodayStr()}.json`);
    dlAnchor.click();
    dlAnchor.remove();
  };

  window.importBackupJson = function (event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const imported = JSON.parse(e.target.result);
        appState = normalizeStudyState(imported);
        saveState();
        showToast('备份数据已恢复，即将刷新页面...', 'success', 1500);
        setTimeout(() => window.location.reload(), 900);
      } catch (err) {
        showToast('导入失败，请选择正确的 JSON 备份文件。', 'warn');
      }
    };
    reader.readAsText(file);
  };

  // 自定义好句
  window.openAddSentenceModal = function () {
    const modal = document.getElementById('add-sentence-modal');
    if (modal) modal.classList.add('active');
  };

  window.closeAddSentenceModal = function () {
    const modal = document.getElementById('add-sentence-modal');
    if (modal) modal.classList.remove('active');
  };

  window.submitCustomSentence = function () {
    const sentenceText = document.getElementById('cust-sentence')?.value.trim();
    const titleText = document.getElementById('cust-title')?.value.trim() || '随手摘录';
    const sceneText = document.getElementById('cust-scene')?.value || '写心情情绪';
    const gradeText = document.getElementById('cust-grade')?.value || '通用百搭';
    const maskText = document.getElementById('cust-mask')?.value.trim();
    const commentText = document.getElementById('cust-comment')?.value.trim() || '读书随笔摘录。';

    if (!sentenceText) {
      showToast('请先填写好句正文哦。', 'warn');
      return;
    }

    const masks = maskText ? maskText.split(/[,，、\s]+/).filter(Boolean) : [];

    const newObj = {
      id: 'custom_' + Date.now(),
      scene: sceneText,
      sub_tag: '自选摘录',
      title: titleText,
      sentence: sentenceText,
      mask_words: masks,
      teacher_comment: commentText,
      how_to_use: '适时套用于习作构思。',
      source: '个人摘抄',
      grade_level: gradeText,
      isCustom: true
    };

    appState.customSentences.unshift(newObj);
    saveState();
    ['cust-title', 'cust-sentence', 'cust-mask', 'cust-comment'].forEach(fid => { const el = document.getElementById(fid); if (el) el.value = ''; });
    closeAddSentenceModal();
    renderSentencePocket();
    showToast('已成功收录到你的好句库！', 'success');
  };

  // ==========================================================================
  // 10. 全局路由与初始化
  // ==========================================================================
  window.switchMainTab = function (pageId) {
    document.querySelectorAll('.page-view').forEach(p => p.classList.remove('active'));
    const target = document.getElementById(`view-${pageId}`);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === pageId);
    });

    document.querySelectorAll('.mobile-nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === pageId);
    });

    if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    updateGlobalStatusBadges();
    renderSentencePocket();
    render3DFlipCard();

    // 场景筛选
    document.querySelectorAll('.pill-scene').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-scene').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        sentenceFilter.scene = this.getAttribute('data-scene');
        renderSentencePocket();
      });
    });

    // 年级筛选
    document.querySelectorAll('.pill-grade').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-grade').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        sentenceFilter.grade = this.getAttribute('data-grade');
        renderSentencePocket();
      });
    });

    // 搜索
    const searchInput = document.getElementById('sentence-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        sentenceFilter.search = this.value.trim();
        renderSentencePocket();
      });
    }

    // 填空遮词开关
    const maskSwitch = document.getElementById('toggle-mask-mode');
    if (maskSwitch) {
      maskSwitch.addEventListener('change', function () {
        sentenceFilter.maskMode = this.checked;
        renderSentencePocket();
      });
    }

    // 只看未背牢 / 再练练开关
    const unmasteredSwitch = document.getElementById('toggle-unmastered-only');
    if (unmasteredSwitch) {
      unmasteredSwitch.addEventListener('change', function () {
        sentenceFilter.unmasteredOnly = this.checked;
        renderSentencePocket();
      });
    }

    // 好句视图切换 (全部 vs 变身卡)
    window.switchSentenceSubView = function (sub) {
      sentenceFilter.subView = sub;
      document.querySelectorAll('.sentence-view-toggle-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-sub') === sub);
      });
      const allWrap = document.getElementById('sentence-all-view-wrap');
      const flipWrap = document.getElementById('sentence-magic-view-wrap');
      if (allWrap) allWrap.style.display = sub === 'all' ? 'block' : 'none';
      if (flipWrap) flipWrap.style.display = sub === 'magic' ? 'block' : 'none';
    };

    // 默认进入主页面：核心方法馆（展示 17 张核心心法）
    window.switchMainTab('methods');
    window.switchMethodSubTab('methods');

    // 积木台与方法卡
    renderMethodsList();
    renderExamTopicSelector();
    updateBlockPreview();
    refreshObservationMemo();

    ['input-far', 'input-near', 'input-person', 'input-punch-1', 'input-punch-2', 'input-punch-3',
     'input-sense-eye', 'input-sense-ear', 'input-sense-nose', 'input-sense-tongue', 'input-sense-touch'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', updateBlockPreview);
    });

    document.querySelectorAll('.pill-method-cat').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-method-cat').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        methodCategoryFilter = this.getAttribute('data-cat');
        activeMethodDetailId = null;
        renderMethodsList();
      });
    });

    // 测验与错字
    startQuizRound();
    renderWordbook();

    // 作家看板与番茄钟
    renderDashboardStats();
    updatePomodoroDisplay();
    renderCheckinList();

    // 音效开关
    const muteBtn = document.getElementById('btn-toggle-sound');
    if (muteBtn) {
      muteBtn.addEventListener('click', function () {
        appState.soundMuted = !appState.soundMuted;
        this.textContent = appState.soundMuted ? '🔇' : '🔊';
        saveState();
      });
      muteBtn.textContent = appState.soundMuted ? '🔇' : '🔊';
    }

    // 日记小诊所草稿恢复与自动保存
    const diaryInput = document.getElementById('diary-draft-input');
    if (diaryInput) {
      try {
        const savedDraft = localStorage.getItem(DIARY_DRAFT_KEY);
        if (savedDraft) diaryInput.value = savedDraft;
      } catch (e) {}
      updateDiaryDraftStats(diaryInput.value);
      diaryInput.addEventListener('input', function () {
        updateDiaryDraftStats(this.value);
        try { localStorage.setItem(DIARY_DRAFT_KEY, this.value); } catch (e) {}
      });
    }
    syncDiaryAiInputsFromConfig();

    // GitHub 私有库同步状态初始化与自动拉取/恢复推送
    updateSyncStatusUI();
    if (syncConfig.token) {
      syncWithGithub({ silent: true });
    }

    window.addEventListener('online', function () {
      if (syncConfig.token && syncMeta.dirty) {
        syncWithGithub({ silent: true });
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && syncConfig.token && (Date.now() - (syncMeta.lastSyncedAt || 0) > 30000)) {
        syncWithGithub({ silent: true });
      }
    });
  });

})();
