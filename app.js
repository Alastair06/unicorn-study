/**
 * 独角兽口袋书房 V2.0 · 核心应用脚本 (app.js)
 * 定位：iPad 亲子共学 · 纯白画廊风 · 零 API 失败日记成长闭环 · GitHub 私有库同步
 */

(function () {
  'use strict';

  // ==========================================================================
  // 1. 数据源读取与基础工具
  // ==========================================================================
  const rawData = window.UNICORN_DATA || {};
  const goldenSentences = Array.isArray(rawData.goldenSentences) ? rawData.goldenSentences : [];
  const methods = Array.isArray(rawData.methods) ? rawData.methods : [];
  const interactivePacks = rawData.interactivePacks || {};
  const magicFlips = Array.isArray(interactivePacks.magic_flips) ? interactivePacks.magic_flips : [];
  const gachaPrompts = Array.isArray(interactivePacks.gacha_prompts) ? interactivePacks.gacha_prompts : [];
  const examTopics = Array.isArray(interactivePacks.exam_topics) ? interactivePacks.exam_topics : [];
  const quizzes = Array.isArray(interactivePacks.quizzes) ? interactivePacks.quizzes : [];
  const sgsGenerals = Array.isArray(rawData.sgsGenerals) ? rawData.sgsGenerals : [];

  const STORAGE_KEY = 'UNICORN_WRITER_STUDY_DESK_V2';
  const SYNC_CONFIG_KEY = 'UNICORN_WRITER_GITHUB_SYNC_V1';
  const SYNC_META_KEY = 'UNICORN_WRITER_SYNC_META_V1';
  const DIARY_DRAFT_KEY = 'UNICORN_WRITER_DIARY_DRAFT_V1';

  const SCENE_DISPLAY_LABELS = {
    '写心情情绪': '心情情绪',
    '写妈妈与亲人': '妈妈亲人',
    '写风景四季': '风景四季',
    '写动物植物': '动物植物',
    '写美食与趣事': '美食趣事',
    '写校园与学习': '校园学习',
    '万能惊艳开头': '惊艳开头',
    '满分哲理结尾': '哲理结尾',
    '个人摘抄': '个人摘抄'
  };

  function getSceneLabel(scene) {
    return SCENE_DISPLAY_LABELS[scene] || scene || '素材';
  }

  function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getTodayDisplayStr() {
    const d = new Date();
    const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${d.getMonth() + 1}月${d.getDate()}日 ${weekDays[d.getDay()]} · 每天 10 分钟亲子共学`;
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
      setTimeout(() => {
        if (typeof toast.remove === 'function') toast.remove();
      }, 240);
    }, duration);
  }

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
    if (typeof ta.remove === 'function') ta.remove();
    return ok;
  }

  function copyTextWithFallback(text, successMsg, failMsg) {
    const onSuccess = () => showToast(successMsg, 'success', 3000);
    const onFail = () => showToast(failMsg || '当前浏览器限制自动复制，请长按文字手动复制。', 'warn', 3200);
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
        if (fallbackCopyText(text)) onSuccess();
        else onFail();
      });
    } else {
      if (fallbackCopyText(text)) onSuccess();
      else onFail();
    }
  }

  // ==========================================================================
  // 2. 状态模型与向下兼容迁移
  // ==========================================================================
  const defaultWordbook = [
    { id: 'w1', wrongWord: '拔涉', correctWord: '跋涉', note: '长途跋涉是用脚走，所以是足字旁。', remembered: false, date: getTodayStr() },
    { id: 'w2', wrongWord: '迫不急待', correctWord: '迫不及待', note: '及是“赶得上”的意思，不是着急的急。', remembered: false, date: getTodayStr() }
  ];

  function createEmptyDailyStudy(dateStr) {
    return {
      date: dateStr || getTodayStr(),
      methodId: '',
      sentenceIds: [],
      promptText: '',
      methodDone: false,
      sentenceDoneIds: [],
      diaryDone: false,
      reviewedMethodIds: []
    };
  }

  function createEmptySgsProgress() {
    return {
      unlockedIds: [],
      lastUnlockDate: '',
      todayOfferDate: '',
      todayOfferIds: [],
      todayUnlockedId: ''
    };
  }

  function createDefaultState() {
    return {
      soundMuted: false,
      customSentences: [],
      sentenceStatus: {},
      wordbook: JSON.parse(JSON.stringify(defaultWordbook)),
      dailyStudy: createEmptyDailyStudy(getTodayStr()),
      diaryEntries: [],
      sgsProgress: createEmptySgsProgress(),
      // 保留旧字段只做兼容透传，防止旧备份或旧端读取出错
      lastActiveDate: getTodayStr(),
      checkinHistory: []
    };
  }

  function normalizeDiaryEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const date = typeof entry.date === 'string' && entry.date ? entry.date : getTodayStr();
    const id = entry.id ? String(entry.id) : `diary_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return {
      id,
      date,
      title: String(entry.title || `${date} 晚间日记`),
      originalText: String(entry.originalText || ''),
      feedback: String(entry.feedback || ''),
      revisedText: String(entry.revisedText || ''),
      reviewFeedback: String(entry.reviewFeedback || ''),
      updatedAt: Number(entry.updatedAt) || Date.now()
    };
  }

  function normalizeStudyState(raw) {
    const base = createDefaultState();
    const src = raw && typeof raw === 'object' ? raw : {};
    const today = getTodayStr();

    const state = Object.assign(base, src);
    state.soundMuted = Boolean(src.soundMuted);
    state.customSentences = Array.isArray(src.customSentences) ? src.customSentences : [];
    state.sentenceStatus = src.sentenceStatus && typeof src.sentenceStatus === 'object' ? src.sentenceStatus : {};
    state.wordbook = Array.isArray(src.wordbook) ? src.wordbook : JSON.parse(JSON.stringify(defaultWordbook));
    state.checkinHistory = Array.isArray(src.checkinHistory) ? src.checkinHistory : [];
    state.lastActiveDate = today;

    // 迁移/归一化 diaryEntries
    state.diaryEntries = (Array.isArray(src.diaryEntries) ? src.diaryEntries : [])
      .map(normalizeDiaryEntry)
      .filter(Boolean)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    // 迁移/归一化 dailyStudy
    const oldDaily = src.dailyStudy && typeof src.dailyStudy === 'object' ? src.dailyStudy : {};
    const reviewedSet = new Set(Array.isArray(oldDaily.reviewedMethodIds) ? oldDaily.reviewedMethodIds : []);
    const sameDay = oldDaily.date === today;
    state.dailyStudy = {
      date: today,
      methodId: sameDay && typeof oldDaily.methodId === 'string' ? oldDaily.methodId : '',
      sentenceIds: sameDay && Array.isArray(oldDaily.sentenceIds) ? oldDaily.sentenceIds.filter(Boolean) : [],
      promptText: sameDay && typeof oldDaily.promptText === 'string' ? oldDaily.promptText : '',
      methodDone: sameDay ? Boolean(oldDaily.methodDone) : false,
      sentenceDoneIds: sameDay && Array.isArray(oldDaily.sentenceDoneIds) ? oldDaily.sentenceDoneIds.filter(Boolean) : [],
      diaryDone: sameDay ? Boolean(oldDaily.diaryDone) : false,
      reviewedMethodIds: Array.from(reviewedSet)
    };

    // 兼容旧 V1 dailyCheckins：若今天已经完成过某项，温和继承
    if (src.dailyCheckins && src.dailyCheckins.date === today && src.dailyCheckins.items) {
      if (src.dailyCheckins.items.reviewMethod) state.dailyStudy.methodDone = true;
      if (src.dailyCheckins.items.writingPractice && state.diaryEntries.some(e => e.date === today)) {
        state.dailyStudy.diaryDone = true;
      }
    }

    // 迁移/归一化 sgsProgress
    const validGeneralIds = new Set(sgsGenerals.map(g => g.id));
    const oldSgs = src.sgsProgress && typeof src.sgsProgress === 'object' ? src.sgsProgress : {};
    const unlockedIds = Array.from(new Set(
      (Array.isArray(oldSgs.unlockedIds) ? oldSgs.unlockedIds : []).filter(id => validGeneralIds.size === 0 || validGeneralIds.has(id))
    ));
    state.sgsProgress = {
      unlockedIds,
      lastUnlockDate: typeof oldSgs.lastUnlockDate === 'string' ? oldSgs.lastUnlockDate : '',
      todayOfferDate: typeof oldSgs.todayOfferDate === 'string' ? oldSgs.todayOfferDate : '',
      todayOfferIds: Array.isArray(oldSgs.todayOfferIds) ? oldSgs.todayOfferIds.filter(Boolean) : [],
      todayUnlockedId: typeof oldSgs.todayUnlockedId === 'string' ? oldSgs.todayUnlockedId : ''
    };

    return state;
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return createDefaultState();
      return normalizeStudyState(JSON.parse(saved));
    } catch (e) {
      console.warn('读取本地数据失败，使用默认状态:', e);
      return createDefaultState();
    }
  }

  let appState = loadState();

  function saveState(options) {
    const fromRemote = Boolean(options && options.fromRemote);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
      if (!fromRemote && typeof markLocalStateModified === 'function') {
        markLocalStateModified();
      }
    } catch (e) {
      console.error('保存本地数据失败:', e);
    }
  }

  function getAllSentenceList() {
    return [...appState.customSentences, ...goldenSentences];
  }

  function buildMaskedSentenceHtml(rawSentence, maskWords, maskEnabled) {
    const safeText = escapeHtml(rawSentence || '');
    if (!maskEnabled || !Array.isArray(maskWords) || maskWords.length === 0) {
      return safeText;
    }
    const safeWords = Array.from(new Set(maskWords.filter(Boolean).map(w => escapeHtml(w))))
      .sort((a, b) => b.length - a.length);
    if (safeWords.length === 0) return safeText;
    const pattern = new RegExp(safeWords.map(escapeRegExp).join('|'), 'g');
    return safeText.replace(pattern, matched => {
      return `<span class="mask-token" data-word="${matched}" title="点击揭晓词语">______</span>`;
    });
  }

  function bindMaskRevealEvents(rootEl) {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    rootEl.querySelectorAll('.mask-token').forEach(token => {
      token.addEventListener('click', function () {
        if (this.classList.contains('revealed')) return;
        const rawWord = this.getAttribute('data-word');
        this.innerHTML = rawWord;
        this.classList.add('revealed');
        playGentleChime();
      });
    });
  }

  // ==========================================================================
  // 3. 轻柔纯音提示
  // ==========================================================================
  let audioCtx = null;

  function playTone(freq, duration = 0.14, type = 'sine', volume = 0.05) {
    if (appState.soundMuted) return;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) audioCtx = new AudioContextClass();
      }
      if (!audioCtx) return;
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(volume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {}
  }

  function playGentleChime() {
    playTone(587.33, 0.14, 'sine', 0.045);
    setTimeout(() => playTone(880, 0.22, 'sine', 0.035), 90);
  }

  // ==========================================================================
  // 4. 主场景 1：今日共学（智能轮播 1 招心法 + 2 句好句 + 1 篇日记）
  // ==========================================================================
  let todayMaskEnabled = false;

  function pickNextMethodId(excludeIds) {
    if (methods.length === 0) return '';
    const excluded = new Set(excludeIds || []);
    const reviewed = new Set(appState.dailyStudy.reviewedMethodIds || []);
    const writingMethods = methods.filter(m => m.category === '写作魔法');
    const pools = [
      writingMethods.filter(m => !reviewed.has(m.id) && !excluded.has(m.id)),
      methods.filter(m => !reviewed.has(m.id) && !excluded.has(m.id)),
      writingMethods.filter(m => !excluded.has(m.id)),
      methods.filter(m => !excluded.has(m.id)),
      methods
    ];
    for (let i = 0; i < pools.length; i++) {
      if (pools[i].length > 0) {
        return pools[i][0].id;
      }
    }
    return methods[0].id;
  }

  function pickSentenceCandidates(count, excludeIds) {
    const allList = getAllSentenceList();
    if (allList.length === 0) return [];
    const excluded = new Set(excludeIds || []);
    const filtered = allList.filter(s => !excluded.has(s.id));
    const pool = filtered.length >= count ? filtered : allList;

    const getPriority = (item) => {
      const st = appState.sentenceStatus[item.id] || {};
      if (st.needPractice) return 0;
      if (!st.memorized) return 1;
      return 2;
    };

    const sorted = [...pool].sort((a, b) => getPriority(a) - getPriority(b));
    return sorted.slice(0, count).map(s => s.id);
  }

  function ensureTodayPlan() {
    const today = getTodayStr();
    if (!appState.dailyStudy || appState.dailyStudy.date !== today) {
      const prevReviewed = (appState.dailyStudy && Array.isArray(appState.dailyStudy.reviewedMethodIds))
        ? appState.dailyStudy.reviewedMethodIds
        : [];
      appState.dailyStudy = createEmptyDailyStudy(today);
      appState.dailyStudy.reviewedMethodIds = prevReviewed;
    }

    let changed = false;
    const validMethodIds = new Set(methods.map(m => m.id));
    if (!appState.dailyStudy.methodId || !validMethodIds.has(appState.dailyStudy.methodId)) {
      appState.dailyStudy.methodId = pickNextMethodId([]);
      changed = true;
    }

    const allSentenceMap = new Map(getAllSentenceList().map(s => [s.id, s]));
    appState.dailyStudy.sentenceIds = (appState.dailyStudy.sentenceIds || []).filter(id => allSentenceMap.has(id));
    if (appState.dailyStudy.sentenceIds.length < 2) {
      const need = 2 - appState.dailyStudy.sentenceIds.length;
      const picked = pickSentenceCandidates(need, appState.dailyStudy.sentenceIds);
      appState.dailyStudy.sentenceIds = [...appState.dailyStudy.sentenceIds, ...picked];
      changed = true;
    }

    if (!appState.dailyStudy.promptText && gachaPrompts.length > 0) {
      appState.dailyStudy.promptText = gachaPrompts[Math.floor(Math.random() * gachaPrompts.length)];
      changed = true;
    }

    if (!appState.dailyStudy.diaryDone && appState.diaryEntries.some(e => e.date === today)) {
      appState.dailyStudy.diaryDone = true;
      changed = true;
    }

    if (changed) saveState({ fromRemote: false });
  }

  function renderTodayView() {
    ensureTodayPlan();
    const ds = appState.dailyStudy;
    const allSentenceMap = new Map(getAllSentenceList().map(s => [s.id, s]));

    const dateLabel = document.getElementById('today-date-label');
    if (dateLabel) dateLabel.textContent = getTodayDisplayStr();

    // 1. 今日 1 招心法
    const methodObj = methods.find(m => m.id === ds.methodId) || methods[0];
    if (methodObj) {
      const catEl = document.getElementById('today-method-category');
      const srcEl = document.getElementById('today-method-source');
      const titleEl = document.getElementById('today-method-title');
      const mnEl = document.getElementById('today-method-mnemonic');
      const bodyEl = document.getElementById('today-method-detail-body');
      const doneBtn = document.getElementById('btn-today-method-done');

      if (catEl) catEl.textContent = methodObj.category || '写作魔法';
      if (srcEl) srcEl.textContent = methodObj.source || '核心讲义';
      if (titleEl) titleEl.textContent = methodObj.name || '';
      if (mnEl) mnEl.textContent = methodObj.mnemonic || '';

      if (bodyEl) {
        const detailsHtml = (Array.isArray(methodObj.details) ? methodObj.details : []).map(d => `
          <div>
            <div class="detail-item-term">${escapeHtml(d.term)}</div>
            <div class="detail-item-text">${escapeHtml(d.text)}</div>
          </div>
        `).join('');
        const stepsHtml = Array.isArray(methodObj.steps) && methodObj.steps.length > 0
          ? `<ol class="detail-steps-list">${methodObj.steps.map(st => `<li>${escapeHtml(st)}</li>`).join('')}</ol>`
          : '';
        const exampleHtml = methodObj.example
          ? `<div class="detail-example-box">${escapeHtml(methodObj.example)}</div>`
          : '';
        bodyEl.innerHTML = `${detailsHtml}${stepsHtml}${exampleHtml}`;
      }

      if (doneBtn) {
        doneBtn.classList.toggle('done', Boolean(ds.methodDone));
        doneBtn.textContent = ds.methodDone ? '✓ 今晚已看' : '今晚已看';
      }
    }

    // 2. 今日 2 句好句
    const sentListEl = document.getElementById('today-sentence-list');
    const sentIds = (ds.sentenceIds || []).slice(0, 2);
    const doneSet = new Set(ds.sentenceDoneIds || []);
    let sentDoneCount = 0;

    if (sentListEl) {
      sentListEl.innerHTML = sentIds.map((id, idx) => {
        const item = allSentenceMap.get(id);
        if (!item) return '';
        const st = appState.sentenceStatus[id] || {};
        const isDone = doneSet.has(id) || Boolean(st.memorized && doneSet.has(id));
        if (isDone) sentDoneCount += 1;
        const safeId = escapeHtml(id);
        const sentenceHtml = buildMaskedSentenceHtml(item.sentence, item.mask_words, todayMaskEnabled);
        return `
          <div class="today-sentence-item" data-id="${safeId}">
            <div class="today-sentence-text">${sentenceHtml}</div>
            <p class="today-sentence-comment">点拨：${escapeHtml(item.teacher_comment || '熟读成诵，留意动词与细节。')}</p>
            <div class="today-sentence-foot">
              <div class="today-sentence-tags">
                <span class="meta-chip subtle">${escapeHtml(getSceneLabel(item.scene))}</span>
                <span class="meta-chip subtle">${escapeHtml(item.grade_level || '通用百搭')}</span>
                ${st.needPractice ? '<span class="meta-chip">待再练练</span>' : ''}
              </div>
              <div class="today-sentence-actions">
                <button type="button" class="btn-ghost" onclick="window.swapTodaySentence(${idx})">换一句</button>
                <button type="button" class="btn-step-check ${isDone ? 'done' : ''}" onclick="window.toggleTodaySentenceDone('${safeId}')">${isDone ? '✓ 已抄背' : '已抄背'}</button>
              </div>
            </div>
          </div>`;
      }).join('');
      bindMaskRevealEvents(sentListEl);
    }

    const sentencesDoneAll = sentIds.length > 0 && sentDoneCount >= sentIds.length;
    const sentProgressEl = document.getElementById('today-sentences-progress');
    if (sentProgressEl) {
      sentProgressEl.textContent = `${sentDoneCount} / ${sentIds.length} 已抄背`;
      sentProgressEl.classList.toggle('success', sentencesDoneAll);
      sentProgressEl.classList.toggle('subtle', !sentencesDoneAll);
    }

    // 3. 今晚日记
    const promptEl = document.getElementById('today-diary-prompt');
    const diaryStatusEl = document.getElementById('today-diary-status');
    const diaryDoneBtn = document.getElementById('btn-today-diary-done');
    if (promptEl) {
      promptEl.textContent = ds.promptText
        ? `“${ds.promptText}”`
        : '“记下今天最有趣、印象最深的一件小事。”';
    }
    if (diaryStatusEl) {
      diaryStatusEl.textContent = ds.diaryDone ? '已完成' : '待记录';
      diaryStatusEl.classList.toggle('success', Boolean(ds.diaryDone));
      diaryStatusEl.classList.toggle('subtle', !ds.diaryDone);
    }
    if (diaryDoneBtn) {
      diaryDoneBtn.classList.toggle('done', Boolean(ds.diaryDone));
      diaryDoneBtn.textContent = ds.diaryDone ? '✓ 今晚已写' : '今晚已写';
    }

    // 顶部 3 步轻进度
    const stepsState = {
      method: Boolean(ds.methodDone),
      sentences: sentencesDoneAll,
      diary: Boolean(ds.diaryDone)
    };
    const totalDone = Object.values(stepsState).filter(Boolean).length;
    document.querySelectorAll('#today-progress-steps .step-pill').forEach(pill => {
      const k = pill.getAttribute('data-step');
      pill.classList.toggle('done', Boolean(stepsState[k]));
    });
    const countEl = document.getElementById('today-progress-count');
    if (countEl) countEl.textContent = `已完成 ${totalDone} / 3 步`;

    const doneBanner = document.getElementById('today-done-banner');
    if (doneBanner) doneBanner.style.display = totalDone === 3 ? 'block' : 'none';

    renderTodayRewardCard(totalDone === 3);
    updateGeneralsHeaderBadge();
  }

  // ==========================================================================
  // 4.5 三国杀武将册 & 完课彩蛋（3 步全完触发三选一翻牌 / 神将里程碑）
  // ==========================================================================
  let activeGeneralsFaction = '全部';
  let activeGeneralDetailId = null;

  const FACTION_CLASS_MAP = {
    '魏': 'faction-wei',
    '蜀': 'faction-shu',
    '吴': 'faction-wu',
    '群': 'faction-qun',
    '神': 'faction-god'
  };

  function getFactionChipHtml(faction) {
    const cls = FACTION_CLASS_MAP[faction] || 'faction-qun';
    return `<span class="faction-chip ${cls}">${escapeHtml(faction)}</span>`;
  }

  function findGeneralById(id) {
    return sgsGenerals.find(g => g.id === id) || null;
  }

  function updateGeneralsHeaderBadge() {
    const total = sgsGenerals.length || 50;
    const unlockedCount = (appState.sgsProgress && Array.isArray(appState.sgsProgress.unlockedIds))
      ? appState.sgsProgress.unlockedIds.length
      : 0;
    const progressText = document.getElementById('generals-progress-text');
    if (progressText) {
      progressText.textContent = `每晚完成今日共学 3 步解锁 1 位 · 已收集 ${unlockedCount} / ${total} 位`;
    }
  }

  function getPendingMilestoneGod() {
    const unlockedSet = new Set(appState.sgsProgress.unlockedIds || []);
    const nextNum = unlockedSet.size + 1;
    return sgsGenerals.find(g => g.isGod && Number(g.milestoneAt) === nextNum && !unlockedSet.has(g.id)) || null;
  }

  function pickTodayOfferIds() {
    const today = getTodayStr();
    const prog = appState.sgsProgress;
    const unlockedSet = new Set(prog.unlockedIds || []);

    // 若当日已有有效候选且都未解锁，直接沿用（防刷新重刷）
    if (prog.todayOfferDate === today && Array.isArray(prog.todayOfferIds) && prog.todayOfferIds.length > 0) {
      const stillValid = prog.todayOfferIds
        .map(findGeneralById)
        .filter(g => g && !g.isGod && !unlockedSet.has(g.id));
      if (stillValid.length >= Math.min(3, sgsGenerals.filter(g => !g.isGod && !unlockedSet.has(g.id)).length) && stillValid.length > 0) {
        return stillValid.slice(0, 3).map(g => g.id);
      }
    }

    const candidates = sgsGenerals.filter(g => !g.isGod && !unlockedSet.has(g.id));
    if (candidates.length === 0) return [];

    // 随机打乱并尽量凑满 3 个不同势力
    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    const chosen = [];
    const usedFactions = new Set();

    for (let i = 0; i < shuffled.length && chosen.length < 3; i++) {
      if (!usedFactions.has(shuffled[i].faction)) {
        chosen.push(shuffled[i]);
        usedFactions.add(shuffled[i].faction);
      }
    }
    for (let i = 0; i < shuffled.length && chosen.length < 3; i++) {
      if (!chosen.some(c => c.id === shuffled[i].id)) {
        chosen.push(shuffled[i]);
      }
    }

    prog.todayOfferDate = today;
    prog.todayOfferIds = chosen.map(g => g.id);
    saveState({ fromRemote: false });
    return prog.todayOfferIds;
  }

  function renderTodayRewardCard(allThreeDone) {
    const card = document.getElementById('today-reward-card');
    if (!card || sgsGenerals.length === 0) return;

    const today = getTodayStr();
    const prog = appState.sgsProgress;
    const unlockedToday = prog.lastUnlockDate === today && prog.todayUnlockedId ? findGeneralById(prog.todayUnlockedId) : null;

    if (!allThreeDone && !unlockedToday) {
      card.style.display = 'none';
      card.innerHTML = '';
      return;
    }

    card.style.display = 'block';
    const unlockedCount = (prog.unlockedIds || []).length;
    const totalCount = sgsGenerals.length;

    // 情况 1：今晚已经解锁过 1 位（每天限 1 位，展示今日收获）
    if (unlockedToday) {
      const skillSummary = (unlockedToday.skills || []).map(sk => `<strong>${escapeHtml(sk.name)}</strong>`).join(' · ');
      const firstQuote = (unlockedToday.quotes && unlockedToday.quotes[0]) ? `“${escapeHtml(unlockedToday.quotes[0])}”` : '';
      card.innerHTML = `
        <div class="card-head-row">
          <div class="card-kicker-group">
            <span class="card-kicker">今晚完课彩蛋 · 已收入武将册</span>
            <span class="meta-chip success">${unlockedCount} / ${totalCount} 位</span>
          </div>
          <button type="button" class="btn-ghost" onclick="window.openGeneralsModal('${escapeHtml(unlockedToday.id)}')">查看完整档案 →</button>
        </div>
        <div class="reward-revealed-card">
          <div class="reward-revealed-head">
            <div class="reward-revealed-name-wrap">
              ${getFactionChipHtml(unlockedToday.faction)}
              <span class="reward-revealed-name">${escapeHtml(unlockedToday.name)}</span>
              <span class="meta-chip subtle">${escapeHtml(unlockedToday.title)}</span>
              <span class="meta-chip subtle">${unlockedToday.hp} 体力</span>
            </div>
            <span class="meta-chip subtle">${escapeHtml(unlockedToday.pack)}</span>
          </div>
          <div class="reward-revealed-skills">技能：${skillSummary}</div>
          ${firstQuote ? `<div class="reward-revealed-quote">${firstQuote}</div>` : ''}
        </div>`;
      return;
    }

    // 情况 2：全部 50 位已收齐
    if (unlockedCount >= totalCount) {
      card.innerHTML = `
        <div class="card-head-row">
          <div class="card-kicker-group">
            <span class="card-kicker">今晚完课彩蛋 · 已全部集齐</span>
            <span class="meta-chip success">${totalCount} / ${totalCount} 位</span>
          </div>
          <button type="button" class="btn-ghost" onclick="window.openGeneralsModal()">翻阅全部武将 →</button>
        </div>
        <p class="reward-subtitle">恭喜集齐全部 ${totalCount} 位三国名将，随时打开右上角“武将册”重温经典技能与典故。</p>`;
      return;
    }

    // 情况 3：里程碑神将（第 10 / 20 / 30 / 40 / 50 位）
    const milestoneGod = getPendingMilestoneGod();
    if (milestoneGod) {
      card.innerHTML = `
        <div class="card-head-row">
          <div class="card-kicker-group">
            <span class="card-kicker">里程碑惊喜 · 第 ${milestoneGod.milestoneAt} 位神将降临</span>
            <span class="meta-chip subtle">${unlockedCount} / ${totalCount} 位</span>
          </div>
        </div>
        <div class="reward-milestone-box">
          <div class="reward-milestone-title">今晚解锁第 ${milestoneGod.milestoneAt} 位专属神将</div>
          <p class="reward-milestone-desc">线索：${escapeHtml(milestoneGod.faction)} · 「${escapeHtml(milestoneGod.title)}」。点击揭晓并收入武将册！</p>
          <button type="button" class="btn btn-primary" onclick="window.claimTodayGeneral('${escapeHtml(milestoneGod.id)}')">揭晓专属神将</button>
        </div>`;
      return;
    }

    // 情况 4：常规三选一盲牌（不泄露武将真名）
    const offerIds = pickTodayOfferIds();
    const offerHtml = offerIds.map((id, idx) => {
      const g = findGeneralById(id);
      if (!g) return '';
      return `
        <button type="button" class="reward-blind-card" onclick="window.claimTodayGeneral('${escapeHtml(g.id)}')">
          ${getFactionChipHtml(g.faction)}
          <div class="reward-blind-title">「${escapeHtml(g.title)}」</div>
          <div class="reward-blind-cta">线索卡 ${idx + 1} · 猜猜是谁，翻开 ›</div>
        </button>`;
    }).join('');

    card.innerHTML = `
      <div class="card-head-row">
        <div class="card-kicker-group">
          <span class="card-kicker">今晚完课彩蛋 · 三选一翻牌</span>
          <span class="meta-chip subtle">已收集 ${unlockedCount} / ${totalCount} 位</span>
        </div>
        <button type="button" class="btn-ghost" onclick="window.openGeneralsModal()">查看武将册</button>
      </div>
      <p class="reward-subtitle">今晚 3 步全部完成！先和孩子根据“势力 + 称号”猜猜是谁，再亲手挑 1 张翻开收入武将册（每晚限翻 1 张）。</p>
      <div class="reward-offer-list">${offerHtml}</div>`;
  }

  window.claimTodayGeneral = function (id) {
    const today = getTodayStr();
    const prog = appState.sgsProgress;
    if (prog.lastUnlockDate === today && prog.todayUnlockedId) {
      showToast('今晚已经解锁过武将啦，明天再来翻牌吧。', 'info', 2200);
      return;
    }
    const g = findGeneralById(id);
    if (!g) return;

    if (!prog.unlockedIds.includes(id)) {
      prog.unlockedIds.push(id);
    }
    prog.lastUnlockDate = today;
    prog.todayUnlockedId = id;
    saveState();
    playGentleChime();
    renderTodayRewardCard(true);
    updateGeneralsHeaderBadge();
    showToast(`恭喜解锁「${g.name}」（${g.title}）！`, 'success', 2800);
  };

  window.openGeneralsModal = function (focusId) {
    const modal = document.getElementById('generals-modal');
    if (modal) modal.classList.add('active');
    updateGeneralsHeaderBadge();
    if (focusId && (appState.sgsProgress.unlockedIds || []).includes(focusId)) {
      activeGeneralDetailId = focusId;
    } else {
      activeGeneralDetailId = null;
    }
    renderGeneralsModalContent();
  };

  window.closeGeneralsModal = function () {
    const modal = document.getElementById('generals-modal');
    if (modal) modal.classList.remove('active');
  };

  window.filterGeneralsFaction = function (faction) {
    activeGeneralsFaction = faction;
    activeGeneralDetailId = null;
    document.querySelectorAll('#generals-faction-filters .pill-item').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-faction') === faction);
    });
    renderGeneralsModalContent();
  };

  window.openGeneralDetail = function (id) {
    const unlockedSet = new Set(appState.sgsProgress.unlockedIds || []);
    if (!unlockedSet.has(id)) {
      showToast('完成今晚共学 3 步，有机会翻牌解锁这位武将。', 'info', 2200);
      return;
    }
    activeGeneralDetailId = id;
    renderGeneralsModalContent();
  };

  window.closeGeneralDetail = function () {
    activeGeneralDetailId = null;
    renderGeneralsModalContent();
  };

  function renderGeneralsModalContent() {
    const listView = document.getElementById('generals-list-view');
    const detailView = document.getElementById('general-detail-view');
    const grid = document.getElementById('generals-grid');
    if (!listView || !detailView || !grid) return;

    const unlockedSet = new Set(appState.sgsProgress.unlockedIds || []);

    if (activeGeneralDetailId && unlockedSet.has(activeGeneralDetailId)) {
      const g = findGeneralById(activeGeneralDetailId);
      if (g) {
        listView.style.display = 'none';
        detailView.style.display = 'block';
        const skillsHtml = (g.skills || []).map(sk => `
          <div class="general-skill-item">
            <div class="general-skill-name">${escapeHtml(sk.name)}</div>
            <div class="general-skill-desc">${escapeHtml(sk.desc)}</div>
          </div>`).join('');
        const quotesHtml = (g.quotes || []).map(q => `<div>“${escapeHtml(q)}”</div>`).join('');

        detailView.innerHTML = `
          <button type="button" class="btn btn-secondary" onclick="window.closeGeneralDetail()">← 返回武将册</button>
          <div class="general-detail-card">
            <div class="card-kicker-group">
              ${getFactionChipHtml(g.faction)}
              <span class="meta-chip subtle">${escapeHtml(g.pack)}</span>
              <span class="meta-chip subtle">体力 ${g.hp}</span>
              ${g.isGod ? `<span class="meta-chip">第 ${g.milestoneAt} 位里程碑</span>` : ''}
            </div>
            <div class="general-detail-title-row">
              <h3 class="general-detail-name">${escapeHtml(g.name)}</h3>
              <span class="general-detail-epithet">${escapeHtml(g.title)}</span>
            </div>
            <div class="general-skill-list">${skillsHtml}</div>
            ${quotesHtml ? `<div class="general-quote-box">${quotesHtml}</div>` : ''}
            ${g.history ? `<div class="general-history-box"><strong>历史典故：</strong>${escapeHtml(g.history)}</div>` : ''}
          </div>`;
        return;
      }
      activeGeneralDetailId = null;
    }

    detailView.style.display = 'none';
    listView.style.display = 'block';

    let list = sgsGenerals;
    if (activeGeneralsFaction === '已解锁') {
      list = sgsGenerals.filter(g => unlockedSet.has(g.id));
    } else if (activeGeneralsFaction !== '全部') {
      list = sgsGenerals.filter(g => g.faction === activeGeneralsFaction);
    }

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-title">还没有解锁这里的武将</div>
          <div class="empty-state-sub">每晚完成今日共学 3 步，就可以翻牌解锁 1 位三国名将。</div>
        </div>`;
      return;
    }

    grid.innerHTML = list.map(g => {
      const unlocked = unlockedSet.has(g.id);
      const safeId = escapeHtml(g.id);
      const orderTag = g.isGod ? `里程碑 #${g.milestoneAt}` : `#${String(g.order).padStart(2, '0')}`;
      if (unlocked) {
        const skillNames = (g.skills || []).map(s => s.name).join(' · ');
        return `
          <button type="button" class="general-card" onclick="window.openGeneralDetail('${safeId}')">
            <div class="general-card-top">
              ${getFactionChipHtml(g.faction)}
              <span class="general-order">${orderTag}</span>
            </div>
            <div class="general-card-name">${escapeHtml(g.name)}</div>
            <div class="general-card-sub">${escapeHtml(g.title)} · ${escapeHtml(skillNames)}</div>
          </button>`;
      }
      return `
        <button type="button" class="general-card locked" onclick="window.openGeneralDetail('${safeId}')">
          <div class="general-card-top">
            ${getFactionChipHtml(g.faction)}
            <span class="general-order">${orderTag} · 待解锁</span>
          </div>
          <div class="general-card-name">「${escapeHtml(g.title)}」</div>
          <div class="general-card-sub">${g.isGod ? `累计解锁第 ${g.milestoneAt} 位时自动降临` : '完成今晚共学 3 步有机会翻牌解锁'}</div>
        </button>`;
    }).join('');
  }

  window.swapTodayMethod = function () {
    if (methods.length <= 1) return;
    const currentId = appState.dailyStudy.methodId;
    const curIdx = methods.findIndex(m => m.id === currentId);
    const nextIdx = (curIdx + 1) % methods.length;
    appState.dailyStudy.methodId = methods[nextIdx].id;
    appState.dailyStudy.methodDone = false;
    const detailsEl = document.getElementById('today-method-details');
    if (detailsEl) detailsEl.open = false;
    saveState();
    renderTodayView();
    playTone(520, 0.08, 'sine', 0.04);
  };

  window.toggleTodayMethodDone = function () {
    const ds = appState.dailyStudy;
    ds.methodDone = !ds.methodDone;
    if (ds.methodDone && ds.methodId) {
      const set = new Set(ds.reviewedMethodIds || []);
      set.add(ds.methodId);
      ds.reviewedMethodIds = Array.from(set);
      playGentleChime();
      showToast('已标记今晚看过这招心法', 'success', 1800);
    }
    saveState();
    renderTodayView();
  };

  window.swapTodaySentence = function (slotIdx) {
    const currentIds = [...(appState.dailyStudy.sentenceIds || [])];
    const oldId = currentIds[slotIdx];
    const nextList = pickSentenceCandidates(1, currentIds);
    if (nextList.length === 0) return;
    const nextId = nextList[0];
    currentIds[slotIdx] = nextId;
    appState.dailyStudy.sentenceIds = currentIds;
    appState.dailyStudy.sentenceDoneIds = (appState.dailyStudy.sentenceDoneIds || []).filter(id => id !== oldId);
    saveState();
    renderTodayView();
    playTone(540, 0.08, 'sine', 0.04);
  };

  window.toggleTodaySentenceDone = function (id) {
    const doneSet = new Set(appState.dailyStudy.sentenceDoneIds || []);
    const willBeDone = !doneSet.has(id);
    if (willBeDone) {
      doneSet.add(id);
      if (!appState.sentenceStatus[id]) appState.sentenceStatus[id] = {};
      appState.sentenceStatus[id].memorized = true;
      appState.sentenceStatus[id].needPractice = false;
      playGentleChime();
      showToast('太棒了，已标记抄背完成', 'success', 1800);
    } else {
      doneSet.delete(id);
    }
    appState.dailyStudy.sentenceDoneIds = Array.from(doneSet);
    saveState();
    renderTodayView();
    renderSentencePocket();
  };

  window.refreshTodayPrompt = function () {
    if (gachaPrompts.length === 0) return;
    const current = appState.dailyStudy.promptText;
    const others = gachaPrompts.filter(p => p !== current);
    const pool = others.length > 0 ? others : gachaPrompts;
    appState.dailyStudy.promptText = pool[Math.floor(Math.random() * pool.length)];
    saveState();
    renderTodayView();
    playTone(520, 0.08, 'sine', 0.04);
  };

  window.toggleTodayDiaryDone = function () {
    appState.dailyStudy.diaryDone = !appState.dailyStudy.diaryDone;
    if (appState.dailyStudy.diaryDone) {
      playGentleChime();
      showToast('今晚日记已打卡', 'success', 1800);
    }
    saveState();
    renderTodayView();
  };

  window.goToDiaryFromToday = function () {
    window.switchMainTab('diary');
  };

  // ==========================================================================
  // 5. 主场景 2：心法好句库（17 招心法 / 典范好句 / 干巴句翻翻卡）
  // ==========================================================================
  let methodCategoryFilter = '全部';
  let activeMethodDetailId = null;

  const sentenceFilter = {
    scene: '全部',
    grade: '全部年级',
    search: '',
    maskMode: false,
    unmasteredOnly: false
  };

  let currentFlipIndex = 0;

  window.switchLibrarySubTab = function (sub) {
    document.querySelectorAll('#view-library .seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-sub') === sub);
    });
    const wrapMethods = document.getElementById('lib-wrap-methods');
    const wrapSentences = document.getElementById('lib-wrap-sentences');
    const wrapFlips = document.getElementById('lib-wrap-flips');
    if (wrapMethods) wrapMethods.style.display = sub === 'methods' ? 'block' : 'none';
    if (wrapSentences) wrapSentences.style.display = sub === 'sentences' ? 'block' : 'none';
    if (wrapFlips) wrapFlips.style.display = sub === 'flips' ? 'block' : 'none';
  };

  function getMethodActionButtonHtml(m) {
    if (m.id === 'm02') {
      return `<button type="button" class="btn btn-primary" onclick="window.jumpToBlockMode('far-near-person')">去写前积木台练开头 →</button>`;
    }
    if (m.id === 'm03' || m.id === 'm04') {
      return `<button type="button" class="btn btn-primary" onclick="window.jumpToBlockMode('three-punch')">去写前积木台练动作 →</button>`;
    }
    if (m.id === 'm05') {
      return `<button type="button" class="btn btn-primary" onclick="window.jumpToBlockMode('senses')">去写前积木台练五官 →</button>`;
    }
    if (m.id === 'm06') {
      return `<button type="button" class="btn btn-primary" onclick="window.jumpToMagicFlips()">去翻翻卡看绕一绕 →</button>`;
    }
    if (m.id === 'm08') {
      return `<button type="button" class="btn btn-primary" onclick="window.jumpToQuiz('的/地/得')">去字词本练的/地/得 →</button>`;
    }
    if (m.id === 'm16' || m.id === 'm17') {
      return `<button type="button" class="btn btn-primary" onclick="window.jumpToQuiz('校园防身')">去字词本练防身常识 →</button>`;
    }
    return '';
  }

  function renderMethodsList() {
    const listEl = document.getElementById('methods-card-grid');
    const detailEl = document.getElementById('method-detail-view');
    const filterRow = document.getElementById('method-cat-filter-row');
    if (!listEl) return;

    if (activeMethodDetailId) {
      const m = methods.find(item => item.id === activeMethodDetailId);
      if (m && detailEl) {
        if (filterRow) filterRow.style.display = 'none';
        listEl.style.display = 'none';
        detailEl.style.display = 'block';

        const detailsHtml = (Array.isArray(m.details) ? m.details : []).map(d => `
          <div>
            <div class="detail-item-term">${escapeHtml(d.term)}</div>
            <div class="detail-item-text">${escapeHtml(d.text)}</div>
          </div>
        `).join('');
        const stepsHtml = Array.isArray(m.steps) && m.steps.length > 0
          ? `<div class="method-detail-section-title">实操步骤</div><ol class="detail-steps-list">${m.steps.map(st => `<li>${escapeHtml(st)}</li>`).join('')}</ol>`
          : '';
        const exampleHtml = m.example
          ? `<div class="method-detail-section-title">课堂范例</div><div class="detail-example-box">${escapeHtml(m.example)}</div>`
          : '';
        const actionBtn = getMethodActionButtonHtml(m);

        detailEl.innerHTML = `
          <button type="button" class="btn btn-secondary" onclick="window.closeMethodDetail()">← 返回心法目录</button>
          <div class="method-detail-card">
            <div class="card-kicker-group">
              <span class="meta-chip">${escapeHtml(m.category)}</span>
              <span class="meta-chip subtle">${escapeHtml(m.tag || '')}</span>
              <span class="meta-chip subtle">${escapeHtml(m.source || '')}</span>
            </div>
            <h2 class="method-detail-title">${escapeHtml(m.name)}</h2>
            <div class="method-detail-mnemonic-box">${escapeHtml(m.mnemonic)}</div>
            <div class="method-detail-body">${detailsHtml}</div>
            ${stepsHtml}
            ${exampleHtml}
            <div class="method-detail-action-row">
              ${actionBtn}
              <button type="button" class="btn btn-secondary" onclick="window.markMethodReviewed('${escapeHtml(m.id)}')">标记已温习</button>
            </div>
          </div>`;
        return;
      }
      activeMethodDetailId = null;
    }

    if (filterRow) filterRow.style.display = 'flex';
    if (detailEl) detailEl.style.display = 'none';
    listEl.style.display = 'flex';

    const filtered = methodCategoryFilter === '全部'
      ? methods
      : methods.filter(m => m.category === methodCategoryFilter);

    listEl.innerHTML = filtered.map((m, idx) => {
      const reviewed = (appState.dailyStudy.reviewedMethodIds || []).includes(m.id);
      return `
        <button type="button" class="method-dir-row" onclick="window.openMethodDetail('${escapeHtml(m.id)}')">
          <div class="method-dir-left">
            <span class="method-dir-num">${idx + 1}</span>
            <div>
              <div class="method-dir-header">
                <span class="method-dir-title">${escapeHtml(m.name)}</span>
                <span class="meta-chip subtle">${escapeHtml(m.category)}</span>
                ${reviewed ? '<span class="meta-chip success">已看</span>' : ''}
              </div>
              <div class="method-dir-mnemonic">${escapeHtml(m.mnemonic)}</div>
            </div>
          </div>
          <span class="method-dir-arrow" aria-hidden="true">›</span>
        </button>`;
    }).join('');
  }

  window.openMethodDetail = function (id) {
    activeMethodDetailId = id;
    renderMethodsList();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.closeMethodDetail = function () {
    activeMethodDetailId = null;
    renderMethodsList();
  };

  window.markMethodReviewed = function (id) {
    const set = new Set(appState.dailyStudy.reviewedMethodIds || []);
    set.add(id);
    appState.dailyStudy.reviewedMethodIds = Array.from(set);
    if (appState.dailyStudy.methodId === id) {
      appState.dailyStudy.methodDone = true;
    }
    saveState();
    renderMethodsList();
    renderTodayView();
    playGentleChime();
    showToast('已记入温习记录', 'success', 1800);
  };

  window.jumpToBlockMode = function (mode) {
    window.switchMainTab('diary');
    const drawer = document.getElementById('diary-helper-drawer');
    if (drawer) drawer.open = true;
    window.switchHelperSubTab('blocks');
    window.switchBlockMode(mode);
  };

  window.jumpToMagicFlips = function () {
    window.switchMainTab('library');
    window.switchLibrarySubTab('flips');
  };

  window.jumpToQuiz = function (cat) {
    window.openWordQuizModal('quiz');
    window.switchQuizCategory(cat);
  };

  // 典范好句库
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

      if (sentenceFilter.grade !== '全部年级' && item.grade_level !== sentenceFilter.grade) {
        return false;
      }

      if (sentenceFilter.unmasteredOnly && st.memorized) {
        return false;
      }

      if (sentenceFilter.search) {
        const kw = sentenceFilter.search.toLowerCase();
        const hit = [item.sentence, item.title, item.teacher_comment, item.how_to_use, item.source]
          .some(v => (v || '').toLowerCase().includes(kw));
        if (!hit) return false;
      }
      return true;
    });

    const getPriority = (item) => {
      const st = appState.sentenceStatus[item.id] || {};
      if (st.needPractice) return 0;
      if (!st.memorized) return 1;
      return 2;
    };
    filtered.sort((a, b) => getPriority(a) - getPriority(b));

    const countEl = document.getElementById('sentence-total-count');
    if (countEl) countEl.textContent = `共 ${filtered.length} 条好句`;

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-title">没有找到符合条件的好句</div>
          <div class="empty-state-sub">试试清空搜索词、关闭“只看未背牢”，或点击右上角“＋ 收录好句”添加摘抄。</div>
        </div>`;
      return;
    }

    container.innerHTML = filtered.map(item => {
      const st = appState.sentenceStatus[item.id] || {};
      const isFav = Boolean(st.favorite);
      const isMemorized = Boolean(st.memorized);
      const needPractice = Boolean(st.needPractice);
      const safeId = escapeHtml(item.id);
      const sentenceHtml = buildMaskedSentenceHtml(item.sentence, item.mask_words, sentenceFilter.maskMode);

      return `
        <article class="sentence-card ${isMemorized ? 'mastered' : ''}" data-id="${safeId}">
          <div class="sentence-card-top">
            <div class="sentence-tags">
              <span class="meta-chip subtle">${escapeHtml(getSceneLabel(item.scene))}</span>
              <span class="meta-chip subtle">${escapeHtml(item.grade_level || '通用百搭')}</span>
              ${isMemorized ? '<span class="meta-chip success">已背牢</span>' : ''}
            </div>
            <div class="sentence-top-actions">
              ${item.isCustom ? `<button type="button" class="btn-text-danger" onclick="window.deleteCustomSentence('${safeId}')">删除</button>` : ''}
              <button type="button" class="btn-star-fav ${isFav ? 'active' : ''}" onclick="window.toggleSentenceFavorite('${safeId}')" aria-label="收藏好句" title="收藏好句">${isFav ? '★' : '☆'}</button>
            </div>
          </div>
          <div class="sentence-text">${sentenceHtml}</div>
          <div class="sentence-annotations">
            <div><span class="annotation-label">老师点拨：</span>${escapeHtml(item.teacher_comment || '精妙生动的好句。')}</div>
            <div><span class="annotation-label">仿写思路：</span>${escapeHtml(item.how_to_use || '适时套用于相应作文场景。')}</div>
          </div>
          <div class="sentence-card-actions">
            <button type="button" class="btn btn-secondary btn-practice-act ${needPractice ? 'active' : ''}" onclick="window.markSentencePractice('${safeId}')">${needPractice ? '再练练（已置顶）' : '再练练'}</button>
            <button type="button" class="btn btn-primary btn-master-act ${isMemorized ? 'active' : ''}" onclick="window.markSentenceMastered('${safeId}')">${isMemorized ? '✓ 已背牢' : '标记已背牢'}</button>
          </div>
        </article>`;
    }).join('');

    bindMaskRevealEvents(container);
  }

  function syncSingleSentenceCardDOM(id) {
    const selectorId = (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') ? CSS.escape(id) : id;
    const card = document.querySelector(`.sentence-card[data-id="${selectorId}"]`);
    if (!card) return;
    const st = appState.sentenceStatus[id] || {};
    const isFav = Boolean(st.favorite);
    const isMemorized = Boolean(st.memorized);
    const needPractice = Boolean(st.needPractice);

    card.classList.toggle('mastered', isMemorized);
    const tagsWrap = card.querySelector('.sentence-tags');
    if (tagsWrap) {
      const oldBadge = tagsWrap.querySelector('.meta-chip.success');
      if (isMemorized && !oldBadge) {
        const badge = document.createElement('span');
        badge.className = 'meta-chip success';
        badge.textContent = '已背牢';
        tagsWrap.appendChild(badge);
      } else if (!isMemorized && oldBadge && typeof oldBadge.remove === 'function') {
        oldBadge.remove();
      }
    }

    const favBtn = card.querySelector('.btn-star-fav');
    if (favBtn) {
      favBtn.classList.toggle('active', isFav);
      favBtn.textContent = isFav ? '★' : '☆';
    }

    const practiceBtn = card.querySelector('.btn-practice-act');
    if (practiceBtn) {
      practiceBtn.classList.toggle('active', needPractice);
      practiceBtn.textContent = needPractice ? '再练练（已置顶）' : '再练练';
    }

    const masterBtn = card.querySelector('.btn-master-act');
    if (masterBtn) {
      masterBtn.classList.toggle('active', isMemorized);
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
    showToast(appState.sentenceStatus[id].favorite ? '已加入收藏' : '已取消收藏', 'info', 1600);
  };

  window.markSentencePractice = function (id) {
    if (!appState.sentenceStatus[id]) appState.sentenceStatus[id] = {};
    appState.sentenceStatus[id].needPractice = !appState.sentenceStatus[id].needPractice;
    if (appState.sentenceStatus[id].needPractice) {
      appState.sentenceStatus[id].memorized = false;
    }
    saveState();
    syncSingleSentenceCardDOM(id);
    renderTodayView();
    showToast(appState.sentenceStatus[id].needPractice ? '已标为“再练练”，下次自动排在最前' : '已取消“再练练”', 'info', 1800);
  };

  window.markSentenceMastered = function (id) {
    if (!appState.sentenceStatus[id]) appState.sentenceStatus[id] = {};
    const nextVal = !appState.sentenceStatus[id].memorized;
    appState.sentenceStatus[id].memorized = nextVal;
    if (nextVal) {
      appState.sentenceStatus[id].needPractice = false;
      playGentleChime();
    }
    saveState();
    if (sentenceFilter.unmasteredOnly && nextVal) {
      renderSentencePocket();
    } else {
      syncSingleSentenceCardDOM(id);
    }
    renderTodayView();
    showToast(nextVal ? '已标记为背牢' : '已取消“已背牢”', nextVal ? 'success' : 'info', 1600);
  };

  window.deleteCustomSentence = function (id) {
    if (typeof confirm === 'function' && !confirm('确定要删除这条个人摘录的好句吗？')) return;
    appState.customSentences = appState.customSentences.filter(s => s.id !== id);
    delete appState.sentenceStatus[id];
    saveState();
    renderSentencePocket();
    renderTodayView();
    showToast('已删除个人摘录', 'info', 1600);
  };

  // 3D 翻翻卡
  function render3DFlipCard() {
    if (magicFlips.length === 0) return;
    const item = magicFlips[currentFlipIndex];
    const frontEl = document.getElementById('flip-front-text');
    const backEl = document.getElementById('flip-back-text');
    const tipEl = document.getElementById('magic-flip-tip');
    const counterEl = document.getElementById('flip-counter-text');
    const innerEl = document.getElementById('magic-flip-card-inner');

    if (frontEl) frontEl.textContent = item.dry;
    if (backEl) backEl.textContent = item.magic;
    if (tipEl) tipEl.textContent = item.tip;
    if (counterEl) counterEl.textContent = `${currentFlipIndex + 1} / ${magicFlips.length}`;
    if (innerEl) innerEl.classList.remove('flipped');
  }

  window.toggleFlipCard = function () {
    const innerEl = document.getElementById('magic-flip-card-inner');
    if (!innerEl) return;
    innerEl.classList.toggle('flipped');
    playTone(520, 0.08, 'sine', 0.035);
  };

  window.nextFlipCard = function () {
    if (magicFlips.length === 0) return;
    currentFlipIndex = (currentFlipIndex + 1) % magicFlips.length;
    render3DFlipCard();
  };

  window.prevFlipCard = function () {
    if (magicFlips.length === 0) return;
    currentFlipIndex = (currentFlipIndex - 1 + magicFlips.length) % magicFlips.length;
    render3DFlipCard();
  };

  // ==========================================================================
  // 6. 主场景 3：日记成长台（写前锦囊 + 首评/复评提示词 + 本地体检 + 成长册）
  // ==========================================================================
  let currentBlockMode = 'far-near-person';
  let selectedTopicId = examTopics.length > 0 ? examTopics[0].id : null;
  let currentMemoPrompt = '';
  let activeDiaryEntryId = null;

  const DIARY_REF_POOL = [
    { keywords: ['开心', '高兴', '乐', '笑', '好玩', '兴奋'], scene: '写开心', text: '“我爸乐坏了，眼珠子都快找不见了！”' },
    { keywords: ['紧张', '害怕', '怕', '担心', '慌', '心'], scene: '写紧张', text: '“那短短 5 米的路，我像走了 5 个小时一样漫长。”' },
    { keywords: ['安静', '静', '夜', '睡', '考'], scene: '写安静', text: '“周围安静到可以听见自己心脏扑通扑通的跳动声。”' },
    { keywords: ['难过', '伤心', '哭', '眼泪', '委屈'], scene: '写伤心', text: '“我一句话也没说，躲在被子里偷偷难过了一晚上。”' },
    { keywords: ['想', '希望', '愿望', '如果', '以后', '吃'], scene: '写愿望童趣结尾', text: '“如果有一天我是校长，我一定让大家吃鸡块吃到饱！”' },
    { keywords: ['上课', '下课', '老师', '同学', '学校', '铃'], scene: '写上下课对比', text: '“第一声上课哨响是恶魔的坏笑，第二声下课哨响则是天使的拥抱。”' },
    { keywords: ['走', '离开', '想念', '回家', '一个人', '门'], scene: '写思念离别', text: '“我甚至不愿意去想，惆怅地走出大门，院子里的那些作物绿得依旧，可我是一个人，身后少了一个熟悉的身影。”' },
    { keywords: ['游乐', '公园', '风景', '去过', '地方', '玩'], scene: '写对比开头', text: '“我去过很多游乐园，去过迪士尼，也去过环球影城，但是没有一个地方像独角兽游乐园这样让我牵肠挂肚……”' }
  ];

  window.switchHelperSubTab = function (sub) {
    const btnBlocks = document.getElementById('btn-helper-blocks');
    const btnMemo = document.getElementById('btn-helper-memo');
    const wrapBlocks = document.getElementById('helper-wrap-blocks');
    const wrapMemo = document.getElementById('helper-wrap-memo');
    if (btnBlocks) btnBlocks.classList.toggle('active', sub === 'blocks');
    if (btnMemo) btnMemo.classList.toggle('active', sub === 'memo');
    if (wrapBlocks) wrapBlocks.style.display = sub === 'blocks' ? 'block' : 'none';
    if (wrapMemo) wrapMemo.style.display = sub === 'memo' ? 'block' : 'none';
  };

  function renderExamTopicSelector() {
    const pillsWrap = document.getElementById('exam-topic-pills');
    if (!pillsWrap || examTopics.length === 0) return;
    pillsWrap.innerHTML = examTopics.map(t => `
      <button type="button" class="pill-item ${t.id === selectedTopicId ? 'active' : ''}" onclick="window.selectExamTopic('${escapeHtml(t.id)}')">${escapeHtml(t.title)}</button>
    `).join('');
    renderExamTopicDetail();
  }

  function renderExamTopicDetail() {
    const detailBox = document.getElementById('exam-topic-detail-box');
    if (!detailBox || !selectedTopicId) return;
    const topic = examTopics.find(t => t.id === selectedTopicId);
    if (!topic) return;

    const sampleStr = (topic.sample_ids || []).map(id => {
      const s = goldenSentences.find(g => g.id === id);
      return s ? `“${s.sentence}”` : '';
    }).filter(Boolean).slice(0, 2).join('；');

    detailBox.innerHTML = `
      <div class="topic-detail-head">
        <span class="topic-detail-title">${escapeHtml(topic.title)}（${escapeHtml(topic.grade)}）</span>
        <span class="meta-chip subtle">推荐：${escapeHtml((topic.recommended_methods || []).join('、'))}</span>
      </div>
      <div><strong>避坑提醒：</strong>${escapeHtml(topic.pitfall)}</div>
      <div style="margin-top: 4px;"><strong>破题思路：</strong>${escapeHtml(topic.tip)}</div>
      ${sampleStr ? `<div style="margin-top: 6px; color: var(--text-primary);"><strong>范句参考：</strong>${escapeHtml(sampleStr)}</div>` : ''}
    `;
  }

  window.selectExamTopic = function (id) {
    selectedTopicId = id;
    renderExamTopicSelector();
  };

  window.switchBlockMode = function (mode) {
    currentBlockMode = mode;
    document.querySelectorAll('.block-mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
    });
    const fnEl = document.getElementById('block-mode-far-near');
    const seEl = document.getElementById('block-mode-senses');
    const puEl = document.getElementById('block-mode-punch');
    if (fnEl) fnEl.style.display = mode === 'far-near-person' ? 'flex' : 'none';
    if (seEl) seEl.style.display = mode === 'senses' ? 'block' : 'none';
    if (puEl) puEl.style.display = mode === 'three-punch' ? 'flex' : 'none';
    updateBlockPreview();
  };

  window.toggleSenseOrgan = function (organ) {
    const btn = document.getElementById(`btn-sense-${organ}`);
    const wrap = document.getElementById(`wrap-sense-${organ}`);
    if (!btn || !wrap) return;
    const isActive = btn.classList.toggle('active');
    wrap.style.display = isActive ? 'block' : 'none';
    updateBlockPreview();
  };

  function getOutlinePlainText() {
    if (currentBlockMode === 'far-near-person') {
      const far = document.getElementById('input-far')?.value.trim() || '窗外黑漆漆的一片，只有几颗星星在眨眼';
      const near = document.getElementById('input-near')?.value.trim() || '书桌上的台灯亮着暖黄色的光';
      const person = document.getElementById('input-person')?.value.trim() || '我握着笔，脑海里浮现出今天好玩的一幕';
      return `${far}，${near}。${person}。`;
    }
    if (currentBlockMode === 'senses') {
      const parts = [];
      const eye = document.getElementById('input-sense-eye')?.value.trim();
      const ear = document.getElementById('input-sense-ear')?.value.trim();
      const nose = document.getElementById('input-sense-nose')?.value.trim();
      const tongue = document.getElementById('input-sense-tongue')?.value.trim();
      const touch = document.getElementById('input-sense-touch')?.value.trim();
      if (eye) parts.push(`眼见：${eye}`);
      if (ear) parts.push(`耳闻：${ear}`);
      if (nose) parts.push(`鼻嗅：${nose}`);
      if (tongue) parts.push(`舌尝：${tongue}`);
      if (touch) parts.push(`手触：${touch}`);
      return parts.join('；');
    }
    const p1 = document.getElementById('input-punch-1')?.value.trim() || '他快速放下沉甸甸的书包';
    const p2 = document.getElementById('input-punch-2')?.value.trim() || '大步流星跨到窗台前';
    const p3 = document.getElementById('input-punch-3')?.value.trim() || '猛地推开了紧闭了一整天的窗户！';
    return `${p1}，${p2}，${p3}`;
  }

  function updateBlockPreview() {
    const previewEl = document.getElementById('live-preview-content');
    if (!previewEl) return;
    if (currentBlockMode === 'far-near-person') {
      const far = escapeHtml(document.getElementById('input-far')?.value.trim() || '窗外黑漆漆的一片，只有几颗星星在眨眼');
      const near = escapeHtml(document.getElementById('input-near')?.value.trim() || '书桌上的台灯亮着暖黄色的光');
      const person = escapeHtml(document.getElementById('input-person')?.value.trim() || '我握着笔，脑海里浮现出今天好玩的一幕');
      previewEl.innerHTML = `<span class="highlight-snippet">${far}</span>，<span class="highlight-snippet">${near}</span>。<span class="highlight-snippet">${person}</span>。`;
    } else if (currentBlockMode === 'senses') {
      const text = getOutlinePlainText();
      previewEl.innerHTML = text
        ? text.split('；').map(s => `<span class="highlight-snippet">${escapeHtml(s)}</span>`).join('；')
        : '点亮上方感官按钮并输入观察细节，这里会实时拼成一段话。';
    } else {
      const p1 = escapeHtml(document.getElementById('input-punch-1')?.value.trim() || '他快速放下沉甸甸的书包');
      const p2 = escapeHtml(document.getElementById('input-punch-2')?.value.trim() || '大步流星跨到窗台前');
      const p3 = escapeHtml(document.getElementById('input-punch-3')?.value.trim() || '猛地推开了紧闭了一整天的窗户！');
      previewEl.innerHTML = `<span class="highlight-snippet">${p1}</span>，<span class="highlight-snippet">${p2}</span>，<span class="highlight-snippet">${p3}</span>`;
    }
  }

  window.copyBlockOutline = function () {
    const text = getOutlinePlainText();
    if (!text) {
      showToast('请先填入一点观察细节再复制。', 'warn');
      return;
    }
    copyTextWithFallback(text, '提纲已复制，快去落笔吧');
  };

  window.applyOutlineToDiary = function () {
    const text = getOutlinePlainText();
    if (!text) {
      showToast('请先填入一点观察细节。', 'warn');
      return;
    }
    const diaryEl = document.getElementById('diary-draft-input');
    if (diaryEl) {
      diaryEl.value = diaryEl.value.trim() ? `${diaryEl.value.trim()}\n${text}` : text;
      updateDiaryDraftStats(diaryEl.value);
      saveDiaryDraftLocal(diaryEl.value);
      showToast('已填入日记正文', 'success', 1800);
    }
  };

  window.checkChecklistComplete = function () {
    const ok = ['chk-title', 'chk-paragraphs', 'chk-ending', 'chk-dedide']
      .every(id => document.getElementById(id)?.checked);
    if (ok) {
      playGentleChime();
      showToast('4 项自检全部通过，可以准备点评啦', 'success', 2600);
    }
  };

  function refreshObservationMemo() {
    const memoTextEl = document.getElementById('memo-card-text');
    if (!memoTextEl || gachaPrompts.length === 0) return;
    currentMemoPrompt = gachaPrompts[Math.floor(Math.random() * gachaPrompts.length)];
    memoTextEl.textContent = `“${currentMemoPrompt}”`;
  }

  window.refreshObservationMemo = function () {
    refreshObservationMemo();
    playTone(520, 0.08, 'sine', 0.04);
  };

  window.useMemoInBlocks = function () {
    if (!currentMemoPrompt) refreshObservationMemo();
    window.switchHelperSubTab('blocks');
    window.switchBlockMode('far-near-person');
    const farEl = document.getElementById('input-far');
    if (farEl) {
      farEl.value = currentMemoPrompt;
      updateBlockPreview();
    }
    showToast('已带入开头积木', 'info', 1800);
  };

  window.useMemoInDiary = function () {
    if (!currentMemoPrompt) refreshObservationMemo();
    const diaryEl = document.getElementById('diary-draft-input');
    if (diaryEl) {
      diaryEl.value = diaryEl.value.trim() ? `${diaryEl.value.trim()}\n${currentMemoPrompt}` : currentMemoPrompt;
      updateDiaryDraftStats(diaryEl.value);
      saveDiaryDraftLocal(diaryEl.value);
      showToast('已带入日记正文', 'success', 1800);
    }
  };

  // 日记草稿统计与本地暂存
  function saveDiaryDraftLocal(text) {
    try { localStorage.setItem(DIARY_DRAFT_KEY, text || ''); } catch (e) {}
  }

  function updateDiaryDraftStats(text) {
    const statsEl = document.getElementById('diary-draft-stats');
    if (!statsEl) return;
    const raw = text || '';
    const charCount = raw.replace(/\s+/g, '').length;
    const paraCount = raw.split(/\n+/).map(s => s.trim()).filter(Boolean).length;
    statsEl.textContent = `当前：${charCount} 字 · ${paraCount} 段`;
  }

  function updateEditingBadge() {
    const badge = document.getElementById('diary-editing-badge');
    if (!badge) return;
    if (activeDiaryEntryId) {
      badge.textContent = '编辑历史记录';
      badge.classList.remove('subtle');
    } else {
      badge.textContent = '新草稿';
      badge.classList.add('subtle');
    }
  }

  window.startNewDiaryEntry = function () {
    activeDiaryEntryId = null;
    const titleEl = document.getElementById('diary-title-input');
    const draftEl = document.getElementById('diary-draft-input');
    const fbEl = document.getElementById('diary-feedback-input');
    const revEl = document.getElementById('diary-revised-input');
    const revFbEl = document.getElementById('diary-review-feedback-input');
    const resultEl = document.getElementById('diary-clinic-result');
    const reviseDetails = document.getElementById('diary-revise-details');

    if (titleEl) titleEl.value = `${getTodayStr()} 晚间日记`;
    if (draftEl) draftEl.value = '';
    if (fbEl) fbEl.value = '';
    if (revEl) revEl.value = '';
    if (revFbEl) revFbEl.value = '';
    if (resultEl) {
      resultEl.style.display = 'none';
      resultEl.innerHTML = '';
    }
    if (reviseDetails) reviseDetails.open = false;
    saveDiaryDraftLocal('');
    updateDiaryDraftStats('');
    updateEditingBadge();
    showToast('已准备好新日记草稿', 'info', 1600);
  };

  window.clearDiaryDraft = function () {
    const draftEl = document.getElementById('diary-draft-input');
    const resultEl = document.getElementById('diary-clinic-result');
    if (draftEl) draftEl.value = '';
    if (resultEl) {
      resultEl.style.display = 'none';
      resultEl.innerHTML = '';
    }
    saveDiaryDraftLocal('');
    updateDiaryDraftStats('');
    showToast('已清空当前草稿', 'info', 1600);
  };

  // 本地逐句诊断（引用原句编号与原话）
  function splitDiarySentences(text) {
    const paragraphs = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const sentences = [];
    paragraphs.forEach((p, paraIdx) => {
      const matches = p.match(/[^。！？!?…\n]+[。！？!?…]*/g) || [p];
      matches.forEach(raw => {
        const clean = raw.trim();
        if (clean) sentences.push({ idx: sentences.length + 1, paraIdx, text: clean });
      });
    });
    return { paragraphs, sentences };
  }

  function scoreDiarySentence(sText) {
    let score = 0;
    const hits = [];
    const dialogMatch = sText.match(/[“"][^”"]{2,}[”"]/);
    if (dialogMatch) { score += 4; hits.push(`写出了真实原话 ${dialogMatch[0]}`); }
    const simileMatch = sText.match(/(?:像|仿佛|好像|犹如)[^，。！？]{2,14}/);
    if (simileMatch) { score += 4; hits.push(`用了生动的比喻“${simileMatch[0]}”`); }
    const sensoryMatch = sText.match(/(?:红彤彤|绿油油|亮晶晶|金灿灿|黑漆漆|暖洋洋|冷冰冰|香喷喷|甜丝丝|酸溜溜|扑通|沙沙|哗啦|滴答|叮铃|咕咕|吱吱|看到|看见|听到|听见|闻到|尝到|摸到)/);
    if (sensoryMatch) { score += 3; hits.push(`抓住了“${sensoryMatch[0]}”这样的感官细节`); }
    const actionMatch = sText.match(/(?:一把|猛地|悄悄|轻轻|大步|飞奔|转身|低头|抬起|拿起|放下|推开|钻进|跳起来|瞪大|咬着|攥着|小跑|扑)/);
    if (actionMatch) { score += 3; hits.push(`用“${actionMatch[0]}”把动作写活了`); }
    const anchorMatch = sText.match(/(?:\d+分钟|\d+点|\d+米|\d+小时|早晨|傍晚|夕阳|黄昏|深夜|刚才|一瞬间)/);
    if (anchorMatch) { score += 2; hits.push(`有具体的时间锚点“${anchorMatch[0]}”`); }
    return { score, hits };
  }

  function pickDiaryReferenceMatch(text) {
    const sceneRules = [
      { test: /妈妈|爸爸|奶奶|爷爷|外婆|外公|妹妹|弟弟/, scene: '写妈妈与亲人' },
      { test: /考试|作业|老师|上课|下课|同学|校园|教室|分数/, scene: '写校园与学习' },
      { test: /吃|面|饭|菜|果|糖|蛋糕|冰淇淋|香|甜|辣/, scene: '写美食与趣事' },
      { test: /猫|狗|鸟|鱼|花|树|草|蝴蝶|蚂蚁|虫/, scene: '写动物植物' },
      { test: /太阳|夕阳|月亮|星星|雨|风|雪|云|天空|晚霞|公园|风景/, scene: '写风景四季' },
      { test: /开心|高兴|紧张|害怕|伤心|难过|生气|激动|哭|笑/, scene: '写心情情绪' }
    ];
    for (let i = 0; i < sceneRules.length; i++) {
      const m = text.match(sceneRules[i].test);
      if (m && goldenSentences.length > 0) {
        const candidates = goldenSentences.filter(g => g.scene === sceneRules[i].scene);
        if (candidates.length > 0) {
          const picked = candidates[text.length % candidates.length];
          return {
            scene: getSceneLabel(sceneRules[i].scene),
            text: `“${picked.sentence}”`,
            tip: picked.how_to_use || picked.teacher_comment || ''
          };
        }
      }
    }
    for (let i = 0; i < DIARY_REF_POOL.length; i++) {
      const item = DIARY_REF_POOL[i];
      if (item.keywords.some(kw => text.includes(kw))) {
        return { scene: item.scene, text: item.text, tip: '留意小伙伴怎么用具体画面代替干巴形容。' };
      }
    }
    return { scene: DIARY_REF_POOL[0].scene, text: DIARY_REF_POOL[0].text, tip: '用动作或神态把心情演出来。' };
  }

  window.runDiaryLocalCheck = function () {
    const inputEl = document.getElementById('diary-draft-input');
    const resultEl = document.getElementById('diary-clinic-result');
    const text = inputEl ? inputEl.value.trim() : '';
    if (!text || text.replace(/\s+/g, '').length < 6) {
      showToast('请先写几句日记再体检（至少 6 个字）。', 'warn');
      return;
    }

    const { paragraphs, sentences } = splitDiarySentences(text);
    const charCount = text.replace(/\s+/g, '').length;

    const scored = sentences.map(s => Object.assign({}, s, scoreDiarySentence(s.text)));
    const topScored = [...scored].sort((a, b) => b.score - a.score);
    const praiseList = [];

    if (topScored[0] && topScored[0].score > 0) {
      const best = topScored[0];
      praiseList.push(`第 ${best.idx} 句很有画面感（${best.hits.map(escapeHtml).join('，')}）：<span class="diary-quote-chip">“${escapeHtml(best.text)}”</span>`);
      if (topScored[1] && topScored[1].score > 0) {
        const second = topScored[1];
        praiseList.push(`第 ${second.idx} 句也很真实（${second.hits.map(escapeHtml).join('，')}）：<span class="diary-quote-chip">“${escapeHtml(second.text)}”</span>`);
      }
    } else {
      const anchorS = sentences[Math.min(1, sentences.length - 1)] || sentences[0];
      praiseList.push(`第 ${anchorS.idx} 句真实记下了发生的事：<span class="diary-quote-chip">“${escapeHtml(anchorS.text)}”</span>`);
    }
    if (paragraphs.length >= 2) {
      praiseList.push(`全文自然分成了 <strong>${paragraphs.length} 段</strong>，读起来很清爽。`);
    }

    const magics = [];
    const usedIdx = new Set();

    const emotionRegex = /(很开心|很高兴|很兴奋|非常开心|好开心|真开心|特别开心|开心极了|很难过|很伤心|真难过|很生气|好生气|很害怕|很紧张|很后悔|非常感动|特别难忘|真好玩|真有趣)/;
    const emoSentence = sentences.find(s => emotionRegex.test(s.text));
    if (emoSentence) {
      const emWord = emoSentence.text.match(emotionRegex)[1];
      usedIdx.add(emoSentence.idx);
      let q = '如果不说这个词，当时你的表情或手脚做了什么小动作？';
      if (/开心|高兴|兴奋|好玩|有趣/.test(emWord)) q = `如果不说“${emWord}”，当时嘴角翘到了哪儿？有没有拍巴掌或差点跳起来？`;
      else if (/紧张|害怕/.test(emWord)) q = `如果不说“${emWord}”，手心有没有出汗？心跳是不是扑通扑通变快了？`;
      else if (/难过|伤心|生气|后悔/.test(emWord)) q = `如果不说“${emWord}”，鼻头有没有酸酸的？是不是低着头攥紧了拳头？`;
      magics.push(`<strong>绕一绕法则 · 改写第 ${emoSentence.idx} 句</strong><span class="diary-quote-chip">“${escapeHtml(emoSentence.text)}”</span>试着问自己：${escapeHtml(q)}`);
    }

    if (magics.length < 2 && paragraphs.length === 1 && charCount >= 55 && sentences.length >= 3) {
      const splitTarget = sentences[Math.floor(sentences.length / 2)];
      magics.push(`<strong>分段小魔法 · 告别连体裤</strong>整篇 ${charCount} 字挤在 1 段里，建议在这句前回车换行：<span class="diary-quote-chip">第 ${splitTarget.idx} 句：“${escapeHtml(splitTarget.text)}”</span>`);
    }

    const sFirst = sentences[0];
    if (magics.length < 2 && sFirst && !usedIdx.has(sFirst.idx) && !/天空|窗外|太阳|阳光|云|雨|雪|风|月亮|星星|教室|操场|客厅|台灯|傍晚|夕阳|院子/.test(sFirst.text)) {
      usedIdx.add(sFirst.idx);
      magics.push(`<strong>远近人开头 · 丰满第 1 句</strong><span class="diary-quote-chip">“${escapeHtml(sFirst.text)}”</span>开头可以先加 1 句环境镜头：远处天空或声音，再到身边物件，最后引出自己。`);
    }

    const broadVerbRegex = /(玩了|吃了|去了|做了|买了|打扫|踢球|骑车|游泳|画画|写作业|收拾|帮妈妈|打针|比赛|表演|跑步|看书|玩游戏|做饭|摸摸|抓)/;
    const verbSentence = sentences.find(s => !usedIdx.has(s.idx) && broadVerbRegex.test(s.text));
    if (magics.length < 2 && verbSentence) {
      const hitVerb = verbSentence.text.match(broadVerbRegex)[1];
      usedIdx.add(verbSentence.idx);
      magics.push(`<strong>农夫三拳法 · 放慢第 ${verbSentence.idx} 句</strong><span class="diary-quote-chip">“${escapeHtml(verbSentence.text)}”</span>把“${escapeHtml(hitVerb)}”拆成连续 3 个小动作，手先怎么动，身体怎么配合，最后结果怎样？`);
    }

    if (magics.length === 0) {
      magics.push('整体画面感和情绪都很自然，挑你最喜欢的一句再读两遍，看看能不能换上更精准的动词。');
    }

    const dedideWarnings = [];
    const deBeforeVerb = text.match(/[^，。！？\s]{1,2}的(?:跑|走|跳|笑|哭|说|看|喊|飞奔|大喊|点头|拍手|钻|爬|冲)/g) || [];
    const deAfterAdj = text.match(/(?:开心|高兴|激动|紧张|飞快|轻轻|悄悄|快速|大声)的(?:跳|跑|走|笑|说|看|喊|冲)/g) || [];
    const deAfterVerb = text.match(/(?:跑|跳|笑|写|吃|玩|说|飞)的(?:很快|很慢|很好|很开心|很香|极了|不得了)/g) || [];
    const allDe = Array.from(new Set([...deBeforeVerb, ...deAfterAdj, ...deAfterVerb])).slice(0, 2);
    if (allDe.length > 0) {
      dedideWarnings.push(`（轻提醒：文中的 ${allDe.map(w => `“${escapeHtml(w)}”`).join('、')} 可核对“动词前用‘地’，动词后接程度用‘得’”。）`);
    }

    const refItem = pickDiaryReferenceMatch(text);

    if (resultEl) {
      resultEl.innerHTML = `
        <div class="diary-diag-block success">
          <div class="diary-diag-title">1. 写得真、写得棒的地方</div>
          <ul class="diary-diag-list">${praiseList.map(p => `<li>${p}</li>`).join('')}</ul>
        </div>
        <div class="diary-diag-block">
          <div class="diary-diag-title">2. 今天送你 ${magics.length} 个升级小魔法（挑 1 个试试）</div>
          <ul class="diary-diag-list">
            ${magics.map(m => `<li>${m}</li>`).join('')}
            ${dedideWarnings.map(w => `<li style="color: var(--text-muted);">${w}</li>`).join('')}
          </ul>
        </div>
        <div class="diary-diag-block">
          <div class="diary-diag-title">3. 课上小伙伴的灵感参考（${escapeHtml(refItem.scene)}）</div>
          <div class="diary-quote-chip">${escapeHtml(refItem.text)}</div>
          ${refItem.tip ? `<div style="font-size: 14px; color: var(--text-secondary);">思路：${escapeHtml(refItem.tip)}</div>` : ''}
        </div>`;
      resultEl.style.display = 'flex';
    }

    playGentleChime();
    showToast('本地逐句体检完成', 'success', 1800);
  };

  window.copyDiaryCoachPrompt = function () {
    const text = document.getElementById('diary-draft-input')?.value.trim() || '';
    if (!text) {
      showToast('请先输入或粘贴孩子的日记正文。', 'warn');
      return;
    }
    const promptText = [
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
      '2. 不提“四要四不要”或任何对家长的说教；',
      '3. 若有明显的错漏字或“的/地/得”混用，只在末尾用括号轻提醒 1-2 处；',
      '【固定输出三步】',
      '1. 写得最真、最棒的地方：直接引用 1-2 处孩子原句精准夸奖；',
      '2. 今天送你 1-2 个升级小魔法：用“挑 1 个试试就行”的口吻，结合原句提 2-3 个好回答的启发小问题；',
      '3. 课上小伙伴的灵感参考：附 1 句贴近本篇场景的课上好句。',
      '',
      '【孩子的日记正文】',
      text
    ].join('\n');

    copyTextWithFallback(promptText, '已复制首评提示词，去豆包、Gemini 或对话里粘贴即可');
  };

  window.copyDiaryRevisionPrompt = function () {
    const original = document.getElementById('diary-draft-input')?.value.trim() || '';
    const feedback = document.getElementById('diary-feedback-input')?.value.trim() || '';
    const revised = document.getElementById('diary-revised-input')?.value.trim() || '';

    if (!revised) {
      showToast('请先输入孩子修改后的新稿。', 'warn');
      return;
    }

    const promptText = [
      '请你继续化身《独角兽写作营》的木头老师，为孩子的修改稿做二轮复评：',
      '【复评要求】',
      '1. 第一步先重点对比初稿和修改稿，精准夸出孩子这次改得最棒的变化（直接引用新写的原句）；',
      '2. 如果还有余力，最多再轻轻点 1 个小亮点或小问题，绝不代写、不说教；',
      '3. 口吻温暖平等，保护孩子改稿的成就感。',
      '',
      '【初稿】',
      original || '（未填写初稿）',
      '',
      '【上次老师点评】',
      feedback || '（未填写上次点评）',
      '',
      '【孩子修改稿】',
      revised
    ].join('\n');

    copyTextWithFallback(promptText, '已复制改稿复评提示词，粘贴即可拿复评');
  };

  window.saveDiaryEntry = function () {
    const titleEl = document.getElementById('diary-title-input');
    const draftEl = document.getElementById('diary-draft-input');
    const fbEl = document.getElementById('diary-feedback-input');
    const revEl = document.getElementById('diary-revised-input');
    const revFbEl = document.getElementById('diary-review-feedback-input');

    const originalText = draftEl ? draftEl.value.trim() : '';
    const revisedText = revEl ? revEl.value.trim() : '';
    if (!originalText && !revisedText) {
      showToast('请先写入日记正文再存档。', 'warn');
      return;
    }

    const today = getTodayStr();
    const title = (titleEl?.value.trim()) || `${today} 晚间日记`;
    const feedback = fbEl ? fbEl.value.trim() : '';
    const reviewFeedback = revFbEl ? revFbEl.value.trim() : '';
    const now = Date.now();

    if (activeDiaryEntryId) {
      const idx = appState.diaryEntries.findIndex(e => e.id === activeDiaryEntryId);
      if (idx !== -1) {
        appState.diaryEntries[idx] = Object.assign({}, appState.diaryEntries[idx], {
          title,
          originalText,
          feedback,
          revisedText,
          reviewFeedback,
          updatedAt: now
        });
      } else {
        appState.diaryEntries.unshift({
          id: activeDiaryEntryId,
          date: today,
          title,
          originalText,
          feedback,
          revisedText,
          reviewFeedback,
          updatedAt: now
        });
      }
    } else {
      const newEntry = {
        id: `diary_${now}`,
        date: today,
        title,
        originalText,
        feedback,
        revisedText,
        reviewFeedback,
        updatedAt: now
      };
      activeDiaryEntryId = newEntry.id;
      appState.diaryEntries.unshift(newEntry);
    }

    appState.diaryEntries.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    appState.dailyStudy.diaryDone = true;
    saveState();
    updateEditingBadge();
    renderDiaryArchive();
    renderTodayView();
    playGentleChime();
    showToast('已存入日记成长册', 'success');
  };

  function getDiaryEntryStatusBadge(entry) {
    if (entry.revisedText && entry.reviewFeedback) return { label: '已改稿复评', cls: 'success' };
    if (entry.revisedText) return { label: '已改稿', cls: '' };
    if (entry.feedback) return { label: '已点评', cls: '' };
    return { label: '初稿留档', cls: 'subtle' };
  }

  function renderDiaryArchive() {
    const listEl = document.getElementById('diary-archive-list');
    const countEl = document.getElementById('diary-archive-count');
    const entries = Array.isArray(appState.diaryEntries) ? appState.diaryEntries : [];
    if (countEl) countEl.textContent = `共 ${entries.length} 篇`;
    if (!listEl) return;

    if (entries.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-title">还没有存档的日记</div>
          <div class="empty-state-sub">在上方写完或贴入日记后点击“存入日记成长册”，记录会永久保存并支持云同步。</div>
        </div>`;
      return;
    }

    listEl.innerHTML = entries.map(entry => {
      const safeId = escapeHtml(entry.id);
      const badge = getDiaryEntryStatusBadge(entry);
      const displayBody = entry.revisedText || entry.originalText || '';
      const charLen = displayBody.replace(/\s+/g, '').length;
      return `
        <article class="archive-card" data-id="${safeId}">
          <div class="archive-card-top">
            <div>
              <div class="archive-card-title">${escapeHtml(entry.title)}</div>
              <div class="archive-card-meta">${escapeHtml(entry.date)} · ${charLen} 字</div>
            </div>
            <span class="meta-chip ${badge.cls}">${badge.label}</span>
          </div>
          <div class="archive-card-snippet">${escapeHtml(displayBody)}</div>
          <div class="archive-card-actions">
            <button type="button" class="btn btn-secondary" onclick="window.loadDiaryEntry('${safeId}')">查看 / 改稿</button>
            <button type="button" class="btn-text-danger" onclick="window.deleteDiaryEntry('${safeId}')">删除</button>
          </div>
        </article>`;
    }).join('');
  }

  window.loadDiaryEntry = function (id) {
    const entry = appState.diaryEntries.find(e => e.id === id);
    if (!entry) return;
    activeDiaryEntryId = entry.id;

    const titleEl = document.getElementById('diary-title-input');
    const draftEl = document.getElementById('diary-draft-input');
    const fbEl = document.getElementById('diary-feedback-input');
    const revEl = document.getElementById('diary-revised-input');
    const revFbEl = document.getElementById('diary-review-feedback-input');
    const reviseDetails = document.getElementById('diary-revise-details');

    if (titleEl) titleEl.value = entry.title || '';
    if (draftEl) draftEl.value = entry.originalText || '';
    if (fbEl) fbEl.value = entry.feedback || '';
    if (revEl) revEl.value = entry.revisedText || '';
    if (revFbEl) revFbEl.value = entry.reviewFeedback || '';
    if (reviseDetails) reviseDetails.open = Boolean(entry.revisedText || entry.reviewFeedback);

    saveDiaryDraftLocal(entry.originalText || '');
    updateDiaryDraftStats(entry.originalText || '');
    updateEditingBadge();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`已载入《${entry.title}》`, 'info', 1600);
  };

  window.deleteDiaryEntry = function (id) {
    if (typeof confirm === 'function' && !confirm('确定要删除这篇日记存档吗？')) return;
    appState.diaryEntries = appState.diaryEntries.filter(e => e.id !== id);
    if (activeDiaryEntryId === id) {
      activeDiaryEntryId = null;
      updateEditingBadge();
    }
    saveState();
    renderDiaryArchive();
    showToast('已删除日记存档', 'info', 1600);
  };

  // ==========================================================================
  // 7. 弹层 1：字词本（错字本 · 随堂自测）
  // ==========================================================================
  let quizFilterType = '全部混合';
  let currentQuizRound = [];
  let currentQuizIndex = 0;
  let currentRoundScore = 0;

  window.openWordQuizModal = function (subTab) {
    const modal = document.getElementById('wordquiz-modal');
    if (modal) modal.classList.add('active');
    if (subTab === 'quiz' || subTab === 'wordbook') {
      window.switchWordQuizSubTab(subTab);
    }
    renderWordbook();
  };

  window.closeWordQuizModal = function () {
    const modal = document.getElementById('wordquiz-modal');
    if (modal) modal.classList.remove('active');
  };

  window.switchWordQuizSubTab = function (sub) {
    const btnWb = document.getElementById('btn-wq-wordbook');
    const btnQz = document.getElementById('btn-wq-quiz');
    const wrapWb = document.getElementById('wq-wrap-wordbook');
    const wrapQz = document.getElementById('wq-wrap-quiz');
    if (btnWb) btnWb.classList.toggle('active', sub === 'wordbook');
    if (btnQz) btnQz.classList.toggle('active', sub === 'quiz');
    if (wrapWb) wrapWb.style.display = sub === 'wordbook' ? 'block' : 'none';
    if (wrapQz) wrapQz.style.display = sub === 'quiz' ? 'block' : 'none';
  };

  function renderWordbook() {
    const container = document.getElementById('wordbook-card-grid');
    if (!container) return;
    if (appState.wordbook.length === 0) {
      container.innerHTML = `
        <div class="empty-state-box">
          <div class="empty-state-title">错字本还是空的</div>
          <div class="empty-state-sub">日常书写遇到易错字，随时记在这里反复复习。</div>
        </div>`;
      return;
    }

    container.innerHTML = appState.wordbook.map(w => {
      const leadChar = escapeHtml((w.correctWord || '字')[0]);
      const safeId = escapeHtml(w.id);
      return `
        <div class="word-card ${w.remembered ? 'remembered' : ''}">
          <div class="word-card-head">
            <div class="char-box">${leadChar}</div>
            <div>
              <div class="word-wrong">误写：${escapeHtml(w.wrongWord)}</div>
              <div class="word-correct">正字：${escapeHtml(w.correctWord)}</div>
            </div>
          </div>
          <div class="word-note">要点：${escapeHtml(w.note || '牢记结构与笔画。')}</div>
          <div class="word-card-actions">
            <button type="button" class="btn btn-secondary" onclick="window.toggleWordRemembered('${safeId}')">${w.remembered ? '✓ 已掌握' : '标记掌握'}</button>
            <button type="button" class="btn-text-danger" onclick="window.deleteWord('${safeId}')">移除</button>
          </div>
        </div>`;
    }).join('');
  }

  window.addWordbookItem = function () {
    const wrongInput = document.getElementById('input-wrong-word');
    const correctInput = document.getElementById('input-correct-word');
    const noteInput = document.getElementById('input-word-note');
    const wrong = wrongInput?.value.trim() || '';
    const correct = correctInput?.value.trim() || '';
    const note = noteInput?.value.trim() || '';

    if (!wrong || !correct) {
      showToast('请填写误写字及正确写法。', 'warn');
      return;
    }

    appState.wordbook.unshift({
      id: `w_${Date.now()}`,
      wrongWord: wrong,
      correctWord: correct,
      note: note || '注意字形结构。',
      remembered: false,
      date: getTodayStr()
    });
    if (wrongInput) wrongInput.value = '';
    if (correctInput) correctInput.value = '';
    if (noteInput) noteInput.value = '';
    saveState();
    renderWordbook();
    showToast('已加入错字本', 'success', 1600);
  };

  window.toggleWordRemembered = function (id) {
    const item = appState.wordbook.find(w => w.id === id);
    if (!item) return;
    item.remembered = !item.remembered;
    if (item.remembered) playGentleChime();
    saveState();
    renderWordbook();
  };

  window.deleteWord = function (id) {
    appState.wordbook = appState.wordbook.filter(w => w.id !== id);
    saveState();
    renderWordbook();
  };

  // 随堂自测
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
      if (scoreEl) scoreEl.textContent = `本轮答对 ${currentRoundScore} / ${currentQuizRound.length} 题`;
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
    if (stepLabel) stepLabel.textContent = `第 ${currentQuizIndex + 1} / ${currentQuizRound.length} 题 · ${q.type}`;
    if (qText) qText.textContent = q.q;
    if (explainBox) explainBox.style.display = 'none';
    if (nextBtn) nextBtn.style.display = 'none';

    if (optionsWrap) {
      optionsWrap.innerHTML = (q.options || []).map((opt, idx) =>
        `<button type="button" class="quiz-option-btn" data-index="${idx}" onclick="window.chooseQuizOption(${idx})">${escapeHtml(opt)}</button>`
      ).join('');
    }
  }

  window.chooseQuizOption = function (selectedIdx) {
    const q = currentQuizRound[currentQuizIndex];
    const optionsWrap = document.getElementById('quiz-options-list');
    const explainBox = document.getElementById('quiz-explain-card');
    const nextBtn = document.getElementById('quiz-next-btn');
    if (!q || !optionsWrap) return;

    optionsWrap.querySelectorAll('.quiz-option-btn').forEach((btn, idx) => {
      btn.disabled = true;
      if (idx === q.answer) btn.classList.add('correct');
      else if (idx === selectedIdx) btn.classList.add('wrong');
    });

    if (selectedIdx === q.answer) {
      currentRoundScore += 1;
      playGentleChime();
    } else {
      playTone(300, 0.14, 'triangle', 0.04);
    }

    if (explainBox) {
      explainBox.innerHTML = `<strong>${selectedIdx === q.answer ? '答对了。' : '再记一下。'}</strong> ${escapeHtml(q.explain || '')}`;
      explainBox.style.display = 'block';
    }
    if (nextBtn) {
      nextBtn.style.display = 'inline-flex';
      nextBtn.textContent = currentQuizIndex === currentQuizRound.length - 1 ? '查看成绩 →' : '下一题 →';
    }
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

  // ==========================================================================
  // 8. 弹层 2：GitHub 私有库同步引擎（复用 Alastair06/family-checkin-data）
  // ==========================================================================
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
    try { localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(cfg)); } catch (e) {}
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
    try { localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta)); } catch (e) {}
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
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function updateSyncStatusUI() {
    const btn = document.getElementById('btn-sync-status');
    const pill = document.getElementById('sync-modal-state-pill');
    const metaEl = document.getElementById('sync-modal-meta-text');
    const hasToken = Boolean(syncConfig.token);

    if (btn) {
      btn.classList.remove('synced', 'syncing', 'warn');
      if (!hasToken) {
        btn.textContent = '云同步';
      } else if (syncVisualState === 'syncing') {
        btn.classList.add('syncing');
        btn.textContent = '同步中';
      } else if (syncVisualState === 'warn' || syncMeta.lastError) {
        btn.classList.add('warn');
        btn.textContent = syncMeta.dirty ? '待同步' : '同步异常';
      } else {
        btn.classList.add('synced');
        btn.textContent = '已同步';
      }
    }

    if (pill) {
      pill.classList.remove('success', 'subtle');
      if (!hasToken) {
        pill.classList.add('subtle');
        pill.textContent = '未配置';
      } else if (syncVisualState === 'syncing') {
        pill.textContent = '同步中';
      } else if (syncMeta.lastError || syncMeta.dirty) {
        pill.classList.add('subtle');
        pill.textContent = syncMeta.lastError ? '待重试' : '有本地新改动';
      } else {
        pill.classList.add('success');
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
    const today = getTodayStr();

    const mergedCustom = mergeById(primary.customSentences, secondary.customSentences);
    const mergedSentenceStatus = Object.assign({}, secondary.sentenceStatus, primary.sentenceStatus);
    const mergedWordbook = mergeById(primary.wordbook, secondary.wordbook, (a, b) => {
      return Object.assign({}, b, a, { remembered: Boolean(a.remembered || b.remembered) });
    });

    const mergedDiaryEntries = mergeById(local.diaryEntries, remote.diaryEntries, (a, b) => {
      return (Number(a.updatedAt) || 0) >= (Number(b.updatedAt) || 0) ? a : b;
    }).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));

    const reviewedMethodIds = Array.from(new Set([
      ...(local.dailyStudy.reviewedMethodIds || []),
      ...(remote.dailyStudy.reviewedMethodIds || [])
    ]));

    const sameTodayBoth = local.dailyStudy.date === today && remote.dailyStudy.date === today;
    const mergedDailyStudy = {
      date: today,
      methodId: primary.dailyStudy.methodId || secondary.dailyStudy.methodId,
      sentenceIds: (primary.dailyStudy.sentenceIds && primary.dailyStudy.sentenceIds.length >= 2)
        ? primary.dailyStudy.sentenceIds
        : secondary.dailyStudy.sentenceIds,
      promptText: primary.dailyStudy.promptText || secondary.dailyStudy.promptText,
      methodDone: sameTodayBoth ? Boolean(local.dailyStudy.methodDone || remote.dailyStudy.methodDone) : Boolean(primary.dailyStudy.methodDone),
      sentenceDoneIds: Array.from(new Set([
        ...(local.dailyStudy.sentenceDoneIds || []),
        ...(remote.dailyStudy.sentenceDoneIds || [])
      ])),
      diaryDone: sameTodayBoth ? Boolean(local.dailyStudy.diaryDone || remote.dailyStudy.diaryDone) : Boolean(primary.dailyStudy.diaryDone),
      reviewedMethodIds
    };

    const mergedHistory = Array.from(new Set([...local.checkinHistory, ...remote.checkinHistory])).sort();

    // 合并三国杀武将收集进度（unlockedIds 取并集）
    const mergedUnlockedIds = Array.from(new Set([
      ...(local.sgsProgress.unlockedIds || []),
      ...(remote.sgsProgress.unlockedIds || [])
    ]));
    const useLocalSgs = (local.sgsProgress.lastUnlockDate || '') > (remote.sgsProgress.lastUnlockDate || '')
      || ((local.sgsProgress.lastUnlockDate || '') === (remote.sgsProgress.lastUnlockDate || '') && preferLocal);
    const chosenSgs = useLocalSgs ? local.sgsProgress : remote.sgsProgress;
    const otherSgs = useLocalSgs ? remote.sgsProgress : local.sgsProgress;
    const mergedSgsProgress = {
      unlockedIds: mergedUnlockedIds,
      lastUnlockDate: chosenSgs.lastUnlockDate || otherSgs.lastUnlockDate || '',
      todayOfferDate: chosenSgs.todayOfferDate || otherSgs.todayOfferDate || '',
      todayOfferIds: (chosenSgs.todayOfferIds && chosenSgs.todayOfferIds.length > 0)
        ? chosenSgs.todayOfferIds
        : (otherSgs.todayOfferIds || []),
      todayUnlockedId: chosenSgs.todayUnlockedId || otherSgs.todayUnlockedId || ''
    };

    return normalizeStudyState({
      soundMuted: primary.soundMuted,
      customSentences: mergedCustom,
      sentenceStatus: mergedSentenceStatus,
      wordbook: mergedWordbook,
      dailyStudy: mergedDailyStudy,
      diaryEntries: mergedDiaryEntries,
      sgsProgress: mergedSgsProgress,
      checkinHistory: mergedHistory
    });
  }

  const ICON_SOUND_ON = '<svg class="sound-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  const ICON_SOUND_OFF = '<svg class="sound-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

  function renderSoundToggleIcon() {
    const muteBtn = document.getElementById('btn-toggle-sound');
    if (!muteBtn) return;
    muteBtn.innerHTML = appState.soundMuted ? ICON_SOUND_OFF : ICON_SOUND_ON;
    muteBtn.setAttribute('aria-pressed', String(Boolean(appState.soundMuted)));
    muteBtn.setAttribute('title', appState.soundMuted ? '已静音（点击开启）' : '提示音已开启（点击静音）');
  }

  function refreshAllViewsAfterSync() {
    renderTodayView();
    renderMethodsList();
    renderSentencePocket();
    renderDiaryArchive();
    renderWordbook();
    renderSoundToggleIcon();
    updateGeneralsHeaderBadge();
    const modal = document.getElementById('generals-modal');
    if (modal && modal.classList.contains('active')) {
      renderGeneralsModalContent();
    }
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
      schemaVersion: 2,
      updatedAt: updatedAt || Date.now(),
      updatedBy: (typeof navigator !== 'undefined' && /iPad/.test(navigator.userAgent || '')) ? 'iPad' : 'Web',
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
        appState = mergeStudyStates(appState, remote.remoteState, syncMeta.localUpdatedAt, remote.remoteUpdatedAt);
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
      if (!silent) showToast('已完成 GitHub 私有库双向同步', 'success');
      return true;
    } catch (err) {
      syncMeta.lastError = err && err.message ? err.message : '网络异常，稍后重试';
      saveSyncMeta(syncMeta);
      syncVisualState = 'warn';
      updateSyncStatusUI();
      if (!silent) showToast(syncMeta.lastError, 'warn', 3200);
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
      showToast('请先粘贴你的 GitHub Token。', 'warn');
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
    showToast('已清除本机令牌，改为仅本地保存', 'info');
  };

  window.exportBackupJson = function () {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(appState, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `unicorn_study_backup_${getTodayStr()}.json`);
    dlAnchor.click();
    if (typeof dlAnchor.remove === 'function') dlAnchor.remove();
  };

  window.importBackupJson = function (event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      try {
        const imported = JSON.parse(e.target.result);
        appState = normalizeStudyState(imported);
        saveState();
        refreshAllViewsAfterSync();
        showToast('备份已恢复', 'success', 2000);
        window.closeBackupModal();
      } catch (err) {
        showToast('导入失败，请选择正确的 JSON 备份文件。', 'warn');
      }
    };
    reader.readAsText(file);
  };

  // ==========================================================================
  // 9. 弹层 3：收录课外好句
  // ==========================================================================
  window.openAddSentenceModal = function () {
    const modal = document.getElementById('add-sentence-modal');
    if (modal) modal.classList.add('active');
  };

  window.closeAddSentenceModal = function () {
    const modal = document.getElementById('add-sentence-modal');
    if (modal) modal.classList.remove('active');
  };

  window.submitCustomSentence = function () {
    const sentenceText = document.getElementById('cust-sentence')?.value.trim() || '';
    const titleText = document.getElementById('cust-title')?.value.trim() || '随手摘录';
    const sceneText = document.getElementById('cust-scene')?.value || '写心情情绪';
    const gradeText = document.getElementById('cust-grade')?.value || '通用百搭';
    const maskText = document.getElementById('cust-mask')?.value.trim() || '';
    const commentText = document.getElementById('cust-comment')?.value.trim() || '读书随笔摘录。';

    if (!sentenceText) {
      showToast('请先填写好句正文。', 'warn');
      return;
    }

    const masks = maskText ? maskText.split(/[,，、\s]+/).filter(Boolean) : [];
    appState.customSentences.unshift({
      id: `custom_${Date.now()}`,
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
    });
    saveState();
    ['cust-title', 'cust-sentence', 'cust-mask', 'cust-comment'].forEach(fid => {
      const el = document.getElementById(fid);
      if (el) el.value = '';
    });
    window.closeAddSentenceModal();
    renderSentencePocket();
    renderTodayView();
    showToast('已收录到好句库', 'success');
  };

  // ==========================================================================
  // 10. 全局主导航与初始化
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
    // 弹层点击遮罩关闭
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', function (e) {
        if (e.target === this) this.classList.remove('active');
      });
    });

    // 今日共学遮词抽背开关
    const todayMaskToggle = document.getElementById('today-mask-toggle');
    if (todayMaskToggle) {
      todayMaskToggle.addEventListener('change', function () {
        todayMaskEnabled = this.checked;
        renderTodayView();
      });
    }

    // 心法分类筛选
    document.querySelectorAll('.pill-method-cat').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-method-cat').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        methodCategoryFilter = this.getAttribute('data-cat');
        activeMethodDetailId = null;
        renderMethodsList();
      });
    });

    // 好句场景筛选
    document.querySelectorAll('.pill-scene').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-scene').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        sentenceFilter.scene = this.getAttribute('data-scene');
        renderSentencePocket();
      });
    });

    // 好句年级筛选
    document.querySelectorAll('.pill-grade').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-grade').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        sentenceFilter.grade = this.getAttribute('data-grade');
        renderSentencePocket();
      });
    });

    // 好句搜索
    const searchInput = document.getElementById('sentence-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        sentenceFilter.search = this.value.trim();
        renderSentencePocket();
      });
    }

    // 好句遮词 & 只看未背牢
    const maskSwitch = document.getElementById('toggle-mask-mode');
    if (maskSwitch) {
      maskSwitch.addEventListener('change', function () {
        sentenceFilter.maskMode = this.checked;
        renderSentencePocket();
      });
    }

    const unmasteredSwitch = document.getElementById('toggle-unmastered-only');
    if (unmasteredSwitch) {
      unmasteredSwitch.addEventListener('change', function () {
        sentenceFilter.unmasteredOnly = this.checked;
        renderSentencePocket();
      });
    }

    // 提纲积木输入监听
    [
      'input-far', 'input-near', 'input-person',
      'input-punch-1', 'input-punch-2', 'input-punch-3',
      'input-sense-eye', 'input-sense-ear', 'input-sense-nose',
      'input-sense-tongue', 'input-sense-touch'
    ].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', updateBlockPreview);
    });

    // 日记标题默认值 & 草稿自动暂存
    const diaryTitleInput = document.getElementById('diary-title-input');
    if (diaryTitleInput && !diaryTitleInput.value) {
      diaryTitleInput.value = `${getTodayStr()} 晚间日记`;
    }

    const diaryInput = document.getElementById('diary-draft-input');
    if (diaryInput) {
      try {
        const savedDraft = localStorage.getItem(DIARY_DRAFT_KEY);
        if (savedDraft) diaryInput.value = savedDraft;
      } catch (e) {}
      updateDiaryDraftStats(diaryInput.value);
      diaryInput.addEventListener('input', function () {
        updateDiaryDraftStats(this.value);
        saveDiaryDraftLocal(this.value);
      });
    }

    // 音效开关
    const muteBtn = document.getElementById('btn-toggle-sound');
    if (muteBtn) {
      muteBtn.addEventListener('click', function () {
        appState.soundMuted = !appState.soundMuted;
        renderSoundToggleIcon();
        saveState();
      });
      renderSoundToggleIcon();
    }

    // 初始渲染全部模块
    renderTodayView();
    renderMethodsList();
    renderSentencePocket();
    render3DFlipCard();
    renderExamTopicSelector();
    updateBlockPreview();
    refreshObservationMemo();
    renderDiaryArchive();
    renderWordbook();
    startQuizRound();
    updateEditingBadge();

    // GitHub 同步初始化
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
