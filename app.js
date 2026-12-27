/* v27 人生图鉴 · 极简 PWA + GitCode 私仓双向同步引擎 (v4 · 含兴趣领域图文与 IndexedDB 缓存) */
(() => {
  const LOCAL_DEF = window.LIFE_ATLAS_DEFAULTS || {};
  const LS_CFG = 'life_atlas_cfg_v1';
  const LS_DATA = 'life_atlas_data_v1';
  const LS_SHA = 'life_atlas_sha_v1';
  const LS_PENDING = 'life_atlas_pending_v1';
  const LS_INT_DATA = 'life_atlas_int_data_v1';
  const LS_INT_SHA = 'life_atlas_int_sha_v1';
  const LS_INT_PENDING = 'life_atlas_int_pending_v1';
  const LS_Q_DATA = 'life_atlas_q_data_v1';
  const LS_Q_SHA = 'life_atlas_q_sha_v1';
  const LS_Q_PENDING = 'life_atlas_q_pending_v1';
  const LS_COURSES_DATA = 'life_atlas_courses_data_v1';
  const LS_COURSES_SHA = 'life_atlas_courses_sha_v1';
  const LS_COURSES_PENDING = 'life_atlas_courses_pending_v1';
  const LS_GROWTH_DATA = 'life_atlas_growth_data_v1';
  const LS_GROWTH_SHA = 'life_atlas_growth_sha_v1';
  const LS_GROWTH_PENDING = 'life_atlas_growth_pending_v1';
  const LS_MEMO_DATA = 'life_atlas_memo_data_v1';
  const LS_MEMO_SHA = 'life_atlas_memo_sha_v1';
  const LS_MEMO_PENDING = 'life_atlas_memo_pending_v1';
  const LS_LEDGER_DATA = 'life_atlas_ledger_data_v1';
  const LS_LEDGER_SHA = 'life_atlas_ledger_sha_v1';
  const LS_LEDGER_PENDING = 'life_atlas_ledger_pending_v1';
  const LS_DATES_DATA = 'life_atlas_dates_data_v1';
  const LS_DATES_SHA = 'life_atlas_dates_sha_v1';
  const LS_DATES_PENDING = 'life_atlas_dates_pending_v1';
  const LS_PREFS = 'life_atlas_prefs_v1';
  const LS_MEDIA_CFG = 'life_atlas_media_cfg_v1';
  const LS_TAB_ORDER = 'life_atlas_tab_order_v1';
  const LS_TAB_TITLES = 'life_atlas_tab_titles_v1';
  const LS_FAVORITES = 'life_atlas_favs_v1';
  const LS_OUTLINE_STATE = 'life_atlas_outline_state_v1';
  const LS_V32_CLOUD_RESET = 'life_atlas_v32_cloud_reset';

  const DEFAULT_CFG = {
    owner: 'beau1',
    repo: 'life-guide',
    branch: 'main',
    path: 'data/entertainment.json',
    interestsPath: 'data/interests.json',
    quotesPath: 'data/quotes.json',
    coursesPath: 'data/courses.json',
    growthPath: 'data/growth.json',
    memoPath: 'data/memo.json',
    ledgerPath: 'data/ledger.json',
    datesPath: 'data/dates.json',
    token: '',
    autoSync: true,
  };

  let cfg = { ...DEFAULT_CFG, ...loadJSON(LS_CFG, DEFAULT_CFG) };
  if ((cfg.owner || 'beau1') === 'beau1' && cfg.repo === 'life-atlas') {
    cfg.repo = 'life-guide';
    saveJSON(LS_CFG, cfg);
    for (const key of [LS_SHA, LS_INT_SHA, LS_Q_SHA, LS_COURSES_SHA]) localStorage.removeItem(key);
  }
  if (!cfg.token) cfg.token = LOCAL_DEF.gitcode?.token || '';
  const DEFAULT_MEDIA_CFG = {
    provider: 's3',
    endpoint: 'https://zb-life-map-1555280148.cos.ap-shanghai.myqcloud.com',
    publicBase: 'https://zb-life-map-1555280148.cos.ap-shanghai.myqcloud.com',
    region: 'ap-shanghai',
    prefix: 'lifeguide/',
    accessKeyId: '',
    secretAccessKey: '',
  };
  let mediaCfg = { ...DEFAULT_MEDIA_CFG, ...loadJSON(LS_MEDIA_CFG, DEFAULT_MEDIA_CFG) };
  if (!mediaCfg.endpoint) mediaCfg.endpoint = DEFAULT_MEDIA_CFG.endpoint;
  for (const field of ['accessKeyId', 'secretAccessKey']) {
    if (!mediaCfg[field]) mediaCfg[field] = LOCAL_DEF.media?.[field] || '';
  }
  const MEDIA_CACHE = 'life-atlas-media-v1';
  const LS_MEDIA_CACHE_INDEX = 'life_atlas_media_cache_index_v1';
  const mediaDownloads = new Map();
  const mediaDeletions = new Map();
  let mediaCacheRevision = 0;

  function mediaCacheKey(value) {
    const url = httpUrl(value);
    if (!url) return '';
    url.hash = '';
    return url.href;
  }

  function currentMediaLocation() {
    if (activeTabId === 'courses') return { l1: 'courses', l2: activeCourseCategoryId, l3: activeCourseId };
    if (activeTabId === 'growth') return { l1: 'growth', l2: activeGrowthGroupId, l3: activeGrowthSheetId };
    return { l1: getActiveTab()?.id || '', l2: getActiveGroup()?.id || '', l3: getActiveSheet()?.id || '' };
  }

  function recordCachedMedia(url, kind, location, size) {
    const index = loadJSON(LS_MEDIA_CACHE_INDEX, {});
    const previous = index[url];
    if (previous?.l3 || (previous && !location.l3)) return;
    index[url] = { kind, ...location, size, ts: previous?.ts ?? Date.now() };
    try {
      saveJSON(LS_MEDIA_CACHE_INDEX, index);
    } catch (error) {
      console.warn('Media cache index unavailable:', error);
    }
  }

  async function readCachedMedia(url, kind, location) {
    const key = mediaCacheKey(url);
    if (!key || !globalThis.caches || mediaDeletions.has(key)) return null;
    const revision = mediaCacheRevision;
    try {
      const response = await (await caches.open(MEDIA_CACHE)).match(key);
      if (!response?.ok || response.status !== 200) return null;
      const blob = await response.blob();
      if (revision !== mediaCacheRevision) return null;
      recordCachedMedia(key, kind, location, blob.size);
      return blob;
    } catch (error) {
      console.warn('Media cache read failed:', error);
      return null;
    }
  }

  function cacheMedia(url, kind, location) {
    const key = mediaCacheKey(url);
    if (!key || !globalThis.caches || mediaDeletions.has(key)) return Promise.resolve(null);
    const ongoing = mediaDownloads.get(key);
    if (ongoing) return ongoing.promise;
    const controller = new AbortController();
    const { signal } = controller;
    const promise = (async () => {
      try {
        const cache = await caches.open(MEDIA_CACHE);
        const response = await fetch(key, { cache: 'no-store', signal });
        if (!response.ok || response.status !== 200) return null;
        const blob = await response.clone().blob();
        if (signal.aborted) return null;
        await cache.put(key, response);
        if (signal.aborted) return null;
        recordCachedMedia(key, kind, location, blob.size);
        return blob;
      } catch (error) {
        if (!signal.aborted) console.warn('Media cache download failed:', error);
        return null;
      } finally {
        mediaDownloads.delete(key);
      }
    })();
    mediaDownloads.set(key, { controller, promise });
    return promise;
  }

  function deleteCachedMediaUrl(url) {
    const key = mediaCacheKey(url);
    if (!key) return Promise.resolve();
    if (mediaDeletions.has(key)) return mediaDeletions.get(key);
    mediaCacheRevision++;
    const deletion = (async () => {
      const download = mediaDownloads.get(key);
      download?.controller.abort();
      await download?.promise;
      if (globalThis.caches) await (await caches.open(MEDIA_CACHE)).delete(key);
      const index = loadJSON(LS_MEDIA_CACHE_INDEX, {});
      if (key in index) {
        delete index[key];
        saveJSON(LS_MEDIA_CACHE_INDEX, index);
      }
    })().finally(() => mediaDeletions.delete(key));
    mediaDeletions.set(key, deletion);
    return deletion;
  }
  let prefs = loadJSON(LS_PREFS, { compact: false, wide: false });
  let entData = loadJSON(LS_DATA, null);
  let entSha = localStorage.getItem(LS_SHA) || '';
  let entPending = localStorage.getItem(LS_PENDING) === '1';

  let intData = loadJSON(LS_INT_DATA, null);
  let intSha = localStorage.getItem(LS_INT_SHA) || '';
  let intPending = localStorage.getItem(LS_INT_PENDING) === '1';

  let quotesData = loadJSON(LS_Q_DATA, null);
  let quotesSha = localStorage.getItem(LS_Q_SHA) || '';
  let quotesPending = localStorage.getItem(LS_Q_PENDING) === '1';
  let coursesData = loadJSON(LS_COURSES_DATA, null);
  let coursesSha = localStorage.getItem(LS_COURSES_SHA) || '';
  let coursesPending = localStorage.getItem(LS_COURSES_PENDING) === '1';
  let growthData = loadJSON(LS_GROWTH_DATA, null);
  let growthSha = localStorage.getItem(LS_GROWTH_SHA) || '';
  let growthPending = localStorage.getItem(LS_GROWTH_PENDING) === '1';
  let memoData = loadJSON(LS_MEMO_DATA, null);
  let memoSha = localStorage.getItem(LS_MEMO_SHA) || '';
  let memoPending = localStorage.getItem(LS_MEMO_PENDING) === '1';
  let ledgerData = loadJSON(LS_LEDGER_DATA, null);
  let ledgerSha = localStorage.getItem(LS_LEDGER_SHA) || '';
  let ledgerPending = localStorage.getItem(LS_LEDGER_PENDING) === '1';
  let datesData = loadJSON(LS_DATES_DATA, null);
  let datesSha = localStorage.getItem(LS_DATES_SHA) || '';
  let datesPending = localStorage.getItem(LS_DATES_PENDING) === '1';
  let activeGrowthGroupId = '';
  let activeQuoteGroup = 'all';
  let isEditMode = false;
  let isPulling = false;
  let isForcePushing = false;
  const domainPushes = new Map();
  const globalUndoStack = [];
  function canEdit() {
    return (isEditMode || activeTabId === 'memo') && !isPulling && !isForcePushing;
  }

  function applyEditMode() {
    const editableNow = isEditMode || activeTabId === 'memo';
    document.body.classList.toggle('readonly-mode', !editableNow);
    const button = $('btn-edit-mode');
    button.textContent = isEditMode ? '编辑' : '只读';
    button.setAttribute('aria-pressed', String(isEditMode));
    elUndoButton.disabled = !canEdit() || !globalUndoStack.length;
    if (elUndoButton.disabled) setDropdownOpen(elUndoButton, elUndoDropdown, false);
    document.querySelectorAll('.notes-grid textarea, .notes-grid input, #nf-content, #nf-title').forEach((input) => {
      input.readOnly = !canEdit();
    });
  }

  function undoLabel(action, title) {
    const text = String(title ?? '').replace(/\s+/g, ' ').trim();
    const chars = Array.from(text);
    return text ? `${action}「${chars.slice(0, 24).join('')}${chars.length > 24 ? '…' : ''}」` : action;
  }

  function pushUndo(stores, label = '上一步修改') {
    globalUndoStack.push({ snapshots: JSON.parse(JSON.stringify(stores)), label });
    if (globalUndoStack.length > 20) globalUndoStack.shift();
    elUndoButton.disabled = !canEdit();
  }
  function saveQuoteUndo(label) {
    pushUndo({ quotes: quotesData || { schemaVersion: 1, groups: [{ id: 'default', title: '默认' }], entries: [] } }, label);
  }
  function snapshotActiveStore(label) {
    if (activeTabId === 'quotes') saveQuoteUndo(label);
    else if (activeTabId === 'courses') pushUndo({ courses: coursesData }, label);
    else if (activeTabId === 'growth') {
      const snap = { growth: growthData };
      if (docVaultSession) snap._docSections = docVaultSession.sections;
      pushUndo(snap, label);
    }
    else if (activeTabId === 'memo') pushUndo({ memo: memoData }, label);
    else if (activeTabId === 'ledger') pushUndo({ ledger: ensureLedgerData() }, label);
    else if (activeTabId === 'dates') pushUndo({ dates: ensureDatesData() }, label);
    else if (activeTabId === 'interest') pushUndo({ interest: intData }, label);
    else pushUndo({ experience: entData }, label);
  }

  function undoLastChange() {
    if (!canEdit() || !globalUndoStack.length) return;
    const { snapshots, label } = globalUndoStack.pop();
    setDropdownOpen(elUndoButton, elUndoDropdown, false);
    closeEditModals();
    if ('experience' in snapshots) entData = snapshots.experience;
    if ('interest' in snapshots) intData = snapshots.interest;
    if ('memo' in snapshots) memoData = snapshots.memo;
    if ('ledger' in snapshots) ledgerData = snapshots.ledger;
    if ('dates' in snapshots) {
      datesData = snapshots.dates;
      syncDatesToNative();
    }
    if ('courses' in snapshots) {
      coursesData = snapshots.courses;
      renderedCourse = undefined;
    }
    if ('growth' in snapshots) {
      growthData = snapshots.growth;
    }
    if ('_docSections' in snapshots && docVaultSession) {
      docVaultSession.sections = snapshots._docSections;
    }
    if ('quotes' in snapshots) {
      quotesData = snapshots.quotes;
      if (!quotesData.groups.some((g) => g.id === activeQuoteGroup)) activeQuoteGroup = 'all';
    }
    for (const store of Object.keys(snapshots)) {
      if (store.startsWith('_')) continue;
      void pushCurrentDomain(`撤回：${label}`, false, store, undefined, false);
    }
    renderApp();
    (elUndoButton.disabled ? $('btn-edit-mode') : elUndoButton).focus({ preventScroll: true });
    showToast(`已撤回：${label}`);
  }

  // In-memory image packs { museum: { 'image5.png': 'data:image/png;base64,...' } }
  const imgPackCache = {};
  const imgPackLoading = {};

  let activeTabId = 'experience';
  let activeGroupId = '';
  let activeSheetId = '';
  let activeSectionId = null;
  let activeCourseCategoryId = '';
  let activeCourseId = '';
  let activeCourseSectionId = '';
  let browseCourseCategoryId = '';
  let searchScope = 'sheet'; // 'sheet' | 'global'

  const $ = (id) => document.getElementById(id);
  const elSyncPill = $('sync-pill');
  const elGroupBar = $('group-bar');
  const elSheetStrip = $('sheet-strip');
  const elSearchRow = $('search-row');
  const elSearchInput = $('search-input');
  const elSearchClear = $('search-clear');
  const elScopeBtn = $('scope-btn');
  const elSearchStatus = $('search-status');
  const elSetupScreen = $('setup-screen');
  const elSheetView = $('sheet-view');
  const elQuotesView = $('quotes-view');
  const elCourseView = $('course-view');
  const elGrowthView = $('growth-view');
  const elLedgerView = $('ledger-view');
  const elDatesView = $('dates-view');
  const elMemoView = $('memo-view');
  const elMemoDetailBar = $('memo-detail-bar');
  const elGlobalResults = $('global-results');
  const elFab = $('fab-add');
  const elToast = $('toast');
  const elTabSwitchBtn = $('tab-switch-btn');
  const elActiveTabTitle = $('active-tab-title');
  const elTabDropdown = $('tab-dropdown');
  const elGroupSwitchBtn = $('group-switch-btn');
  const elActiveGroupTitle = $('active-group-title');
  const elGroupDropdown = $('group-dropdown');
  const elGroupDropdownList = $('group-dropdown-list');
  const elUndoButton = $('global-undo');
  const elUndoDropdown = $('undo-dropdown');
  const elChipsBar = $('chips-bar');
  const TAB_TITLES = {
    experience: '人生体验',
    hobby: '个人爱好',
    interest: '通识',
    quotes: '摘抄',
    courses: '课程',
    growth: '个人',
    memo: '记录',
    ledger: '记账',
    dates: '日期',
  };
  const TAB_ICONS = { experience: '⛰', hobby: '✦', interest: '❖', quotes: '✎', courses: '▤', growth: '◎', memo: '📋', ledger: '¥', dates: '🎂' };
  const TOOL_TABS = new Set(['memo', 'ledger', 'dates']);
  const defaultTabOrder = Object.keys(TAB_TITLES);
  const savedTabOrder = loadJSON(LS_TAB_ORDER, []);
  let tabOrder = [...new Set([
    ...(Array.isArray(savedTabOrder) ? savedTabOrder.filter((id) => defaultTabOrder.includes(id)) : []),
    ...defaultTabOrder,
  ])];
  const tabTitles = { ...loadJSON(LS_TAB_TITLES, {}) };
  const savedFavorites = loadJSON(LS_FAVORITES, []);
  let favorites = Array.isArray(savedFavorites) ? savedFavorites.filter((entry) => entry?.tabId && entry.groupId && entry.sheetId) : [];
  let launcherTrigger;
  const GROUP_ACCENTS = ['#2C5E4F', '#8C4A32', '#3B5B76', '#6B5B3E', '#4F5D75', '#7A4E5B'];

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : structuredClone(fallback);
    } catch {
      return structuredClone(fallback);
    }
  }

  function saveJSON(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  function uid() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeNewlines(text) {
    return String(text ?? '').replace(/\r\n?/g, '\n');
  }

  function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function decodeBase64Utf8(b64) {
    const clean = b64.replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 2200);
  }

  function setSyncState(state, titleText) {
    elSyncPill.className = 'sync-dot-btn ' + state;
    elSyncPill.title = titleText || '同步状态';
  }

  // --- IndexedDB for Image Packs ---
  function openImgDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('life_atlas_img_db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('packs')) {
          req.result.createObjectStore('packs');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await openImgDB();
      return await new Promise((resolve) => {
        const tx = db.transaction('packs', 'readonly');
        const req = tx.objectStore('packs').get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async function idbSet(key, val) {
    try {
      const db = await openImgDB();
      await new Promise((resolve) => {
        const tx = db.transaction('packs', 'readwrite');
        tx.objectStore('packs').put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {}
  }

  // --- GitCode v5 API ---
  function gitcodeUrl(filePath) {
    const p = filePath.split('/').map(encodeURIComponent).join('/');
    return `https://api.gitcode.com/api/v5/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${p}`;
  }

  async function fetchGitCodeFile(filePath) {
    const url = `${gitcodeUrl(filePath)}?ref=${encodeURIComponent(cfg.branch)}&_t=${Date.now()}`;
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${cfg.token}` },
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw Object.assign(new Error(`HTTP ${resp.status}: ${txt.slice(0, 100)}`), { status: resp.status });
    }
    const res = await resp.json();
    return { text: decodeBase64Utf8(res.content || ''), sha: res.sha || '' };
  }

  async function putGitCodeFile(filePath, contentStr, sha, commitMessage, forceFetchSha = false) {
    let useSha = sha;
    if (forceFetchSha || !useSha) {
      try {
        const meta = await fetchGitCodeFile(filePath);
        useSha = meta.sha;
      } catch (err) {
        if (err.status !== 404) throw err;
        useSha = '';
      }
    }
    const b64 = encodeBase64Utf8(contentStr);
    const method = useSha ? 'PUT' : 'POST';
    const payload = { content: b64, message: commitMessage || '更新：人生图鉴', branch: cfg.branch };
    if (useSha) payload.sha = useSha;

    const resp = await fetch(gitcodeUrl(filePath), {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw Object.assign(new Error(`HTTP ${resp.status}: ${txt.slice(0, 120)}`), { status: resp.status });
    }
    const res = await resp.json();
    return (res.content && res.content.sha) || useSha;
  }

  function syncIsBusy() {
    return isPulling || isForcePushing || domainPushes.size > 0;
  }

  function pendingDomains() {
    return [
      entPending && 'experience',
      intPending && 'interest',
      quotesPending && 'quotes',
      coursesPending && 'courses',
      growthPending && 'growth',
      memoPending && 'memo',
      ledgerPending && 'ledger',
      datesPending && 'dates',
    ].filter(Boolean);
  }

  const syncTrackingKeys = [LS_PENDING, LS_INT_PENDING, LS_Q_PENDING, LS_COURSES_PENDING, LS_GROWTH_PENDING, LS_MEMO_PENDING, LS_LEDGER_PENDING, LS_DATES_PENDING, LS_SHA, LS_INT_SHA, LS_Q_SHA, LS_COURSES_SHA, LS_GROWTH_SHA, LS_MEMO_SHA, LS_LEDGER_SHA, LS_DATES_SHA];

  function clearSyncTracking() {
    entPending = intPending = quotesPending = coursesPending = growthPending = memoPending = ledgerPending = datesPending = false;
    entSha = intSha = quotesSha = coursesSha = growthSha = memoSha = ledgerSha = datesSha = '';
    for (const key of syncTrackingKeys) localStorage.removeItem(key);
  }

  async function overwriteFromCloud() {
    const tracking = syncTrackingKeys.map((key) => localStorage.getItem(key));
    closeEditModals();
    clearSyncTracking();
    if (await pullAllFromGitCode(false, true)) return;
    const [ent, int, quotes, courses, growth, memo, ledger, dates, entFileSha, intFileSha, quotesFileSha, coursesFileSha, growthFileSha, memoFileSha, ledgerFileSha, datesFileSha] = tracking;
    entPending = ent === '1';
    intPending = int === '1';
    quotesPending = quotes === '1';
    coursesPending = courses === '1';
    growthPending = growth === '1';
    memoPending = memo === '1';
    ledgerPending = ledger === '1';
    datesPending = dates === '1';
    entSha = entFileSha || '';
    intSha = intFileSha || '';
    quotesSha = quotesFileSha || '';
    coursesSha = coursesFileSha || '';
    growthSha = growthFileSha || '';
    memoSha = memoFileSha || '';
    ledgerSha = ledgerFileSha || '';
    datesSha = datesFileSha || '';
    tracking.forEach((value, index) => {
      if (value !== null) localStorage.setItem(syncTrackingKeys[index], value);
    });
    if (pendingDomains().length) setSyncState('pending', '有未同步修改');
  }

  async function fetchOptionalGitCodeFile(path) {
    try {
      return await fetchGitCodeFile(path);
    } catch (err) {
      if (err.status !== 404) throw err;
      return null;
    }
  }

  async function pullAllFromGitCode(silent = false, overwrite = false) {
    if (!cfg.token) {
      setSyncState('', '未连接 GitCode');
      return false;
    }
    isPulling = true;
    applyEditMode();
    setSyncState('syncing', '正在同步最新数据…');
    try {
      const [r1, r2, r3, courseFile, growthFile, memoFile, ledgerFile, datesFile] = await Promise.all([
        fetchGitCodeFile(cfg.path),
        fetchOptionalGitCodeFile(cfg.interestsPath || 'data/interests.json'),
        fetchOptionalGitCodeFile(cfg.quotesPath || 'data/quotes.json'),
        fetchOptionalGitCodeFile(cfg.coursesPath),
        fetchOptionalGitCodeFile(cfg.growthPath || 'data/growth.json'),
        fetchOptionalGitCodeFile(cfg.memoPath || 'data/memo.json'),
        fetchOptionalGitCodeFile(cfg.ledgerPath || 'data/ledger.json'),
        fetchOptionalGitCodeFile(cfg.datesPath || 'data/dates.json'),
      ]);
      const nextEnt = JSON.parse(r1.text);
      const nextInt = r2 ? JSON.parse(r2.text) : intData;
      const nextQuotes = r3 ? JSON.parse(r3.text) : quotesData;
      const nextCourses = courseFile ? parseCourses(JSON.parse(courseFile.text)) : null;
      const nextGrowth = growthFile ? JSON.parse(growthFile.text) : growthData;
      const nextMemo = memoFile ? JSON.parse(memoFile.text) : memoData;
      const nextLedger = ledgerFile ? JSON.parse(ledgerFile.text) : ledgerData;
      const nextDates = datesFile ? JSON.parse(datesFile.text) : datesData;
      const changedStores = [
        r1.sha !== entSha && 'experience',
        r2 && r2.sha !== intSha && 'interest',
        r3 && r3.sha !== quotesSha && 'quotes',
        growthFile && growthFile.sha !== growthSha && 'growth',
        memoFile && memoFile.sha !== memoSha && 'memo',
        ledgerFile && ledgerFile.sha !== ledgerSha && 'ledger',
        datesFile && datesFile.sha !== datesSha && 'dates',
      ].filter(Boolean);
      if (courseFile || overwrite) {
        if (nextCourses) saveJSON(LS_COURSES_DATA, nextCourses);
        else localStorage.removeItem(LS_COURSES_DATA);
        coursesData = nextCourses;
        coursesSha = courseFile?.sha || '';
        coursesPending = false;
        localStorage.setItem(LS_COURSES_SHA, coursesSha);
        localStorage.setItem(LS_COURSES_PENDING, '0');
      }
      if (growthFile || overwrite) {
        if (nextGrowth) saveJSON(LS_GROWTH_DATA, nextGrowth);
        else localStorage.removeItem(LS_GROWTH_DATA);
        growthData = nextGrowth;
        growthSha = growthFile?.sha || '';
        growthPending = false;
        localStorage.setItem(LS_GROWTH_SHA, growthSha);
        localStorage.setItem(LS_GROWTH_PENDING, '0');
      }
      if (memoFile || overwrite) {
        if (nextMemo) saveJSON(LS_MEMO_DATA, nextMemo);
        else localStorage.removeItem(LS_MEMO_DATA);
        memoData = nextMemo;
        memoSha = memoFile?.sha || '';
        memoPending = false;
        localStorage.setItem(LS_MEMO_SHA, memoSha);
        localStorage.setItem(LS_MEMO_PENDING, '0');
      }
      if (ledgerFile || overwrite) {
        if (nextLedger) saveJSON(LS_LEDGER_DATA, nextLedger);
        else localStorage.removeItem(LS_LEDGER_DATA);
        ledgerData = nextLedger;
        ledgerSha = ledgerFile?.sha || '';
        ledgerPending = false;
        localStorage.setItem(LS_LEDGER_SHA, ledgerSha);
        localStorage.setItem(LS_LEDGER_PENDING, '0');
      }
      if (datesFile || overwrite) {
        if (nextDates) saveJSON(LS_DATES_DATA, nextDates);
        else localStorage.removeItem(LS_DATES_DATA);
        datesData = nextDates;
        datesSha = datesFile?.sha || '';
        datesPending = false;
        localStorage.setItem(LS_DATES_SHA, datesSha);
        localStorage.setItem(LS_DATES_PENDING, '0');
        syncDatesToNative();
      }
      closeEditModals();
      entData = nextEnt;
      entSha = r1.sha;
      entPending = false;
      saveJSON(LS_DATA, entData);
      localStorage.setItem(LS_SHA, entSha);
      localStorage.setItem(LS_PENDING, '0');

      if (r2) {
        intData = nextInt;
        intSha = r2.sha;
        intPending = false;
        saveJSON(LS_INT_DATA, intData);
        localStorage.setItem(LS_INT_SHA, intSha);
        localStorage.setItem(LS_INT_PENDING, '0');
      }

      if (r3) {
        quotesData = nextQuotes;
        quotesSha = r3.sha;
        quotesPending = false;
        saveJSON(LS_Q_DATA, quotesData);
        localStorage.setItem(LS_Q_SHA, quotesSha);
        localStorage.setItem(LS_Q_PENDING, '0');
      }

      for (let i = globalUndoStack.length - 1; i >= 0; i--) {
        if (overwrite || changedStores.some((store) => store in globalUndoStack[i].snapshots)) globalUndoStack.splice(i, 1);
      }
      setSyncState('synced', '已与 GitCode 同步（点击刷新）');
      if (!silent) showToast('已从 GitCode 拉取最新图鉴');
      return true;
    } catch (err) {
      console.error('Pull failed:', err);
      const anyPending = pendingDomains().length > 0;
      setSyncState(anyPending ? 'pending' : 'error', anyPending ? '有未同步修改' : (entData || intData || quotesData || coursesData) ? '离线模式' : '连接失败');
      if (!silent) showToast('拉取失败：' + err.message);
      return false;
    } finally {
      isPulling = false;
      renderApp();
    }
  }

  async function pushCurrentDomain(commitMessage, forceFetchSha = false, tabId = activeTabId, prepare, notify = true) {
    const isInt = tabId === 'interest';
    const isMemo = tabId === 'memo';
    const isLedger = tabId === 'ledger';
    const isDates = tabId === 'dates';
    const isQuotes = tabId === 'quotes';
    const isCourses = tabId === 'courses';
    const isGrowth = tabId === 'growth';
    const targetData = isDates ? datesData : isLedger ? ledgerData : isMemo ? memoData : isGrowth ? growthData : isCourses ? coursesData : isQuotes ? quotesData : isInt ? intData : entData;
    const targetPath = isDates ? (cfg.datesPath || 'data/dates.json') : isLedger ? (cfg.ledgerPath || 'data/ledger.json') : isMemo ? (cfg.memoPath || 'data/memo.json') : isGrowth ? (cfg.growthPath || 'data/growth.json') : isCourses ? cfg.coursesPath : isQuotes ? cfg.quotesPath || 'data/quotes.json' : isInt ? cfg.interestsPath || 'data/interests.json' : cfg.path;
    if (!targetData) return false;

    if (isGrowth && docVaultSession && growthData?.groups) {
      for (const g of growthData.groups) {
        const ds = (g.sheets || []).find((s) => s.id === docVaultSession.sheetId && s.type === 'encrypted-sheet');
        if (ds) {
          ds.vault = await vaultEncrypt({ sections: docVaultSession.sections, mediaKey: docVaultSession.mediaKeyB64 }, docVaultSession.key, docVaultSession.saltBytes);
          delete ds.sections;
        }
      }
    }

    if (!isCourses) targetData.updatedAt = new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-');
    if (isDates) saveJSON(LS_DATES_DATA, datesData);
    else if (isLedger) saveJSON(LS_LEDGER_DATA, ledgerData);
    else if (isMemo) saveJSON(LS_MEMO_DATA, memoData);
    else if (isGrowth) saveJSON(LS_GROWTH_DATA, growthData);
    else if (isCourses) saveJSON(LS_COURSES_DATA, coursesData);
    else if (isQuotes) saveJSON(LS_Q_DATA, quotesData);
    else if (isInt) saveJSON(LS_INT_DATA, intData);
    else saveJSON(LS_DATA, entData);

    const setPendingFlag = (val) => {
      if (isDates) {
        datesPending = val;
        localStorage.setItem(LS_DATES_PENDING, val ? '1' : '0');
      } else if (isLedger) {
        ledgerPending = val;
        localStorage.setItem(LS_LEDGER_PENDING, val ? '1' : '0');
      } else if (isMemo) {
        memoPending = val;
        localStorage.setItem(LS_MEMO_PENDING, val ? '1' : '0');
      } else if (isGrowth) {
        growthPending = val;
        localStorage.setItem(LS_GROWTH_PENDING, val ? '1' : '0');
      } else if (isCourses) {
        coursesPending = val;
        localStorage.setItem(LS_COURSES_PENDING, val ? '1' : '0');
      } else if (isQuotes) {
        quotesPending = val;
        localStorage.setItem(LS_Q_PENDING, val ? '1' : '0');
      } else if (isInt) {
        intPending = val;
        localStorage.setItem(LS_INT_PENDING, val ? '1' : '0');
      } else {
        entPending = val;
        localStorage.setItem(LS_PENDING, val ? '1' : '0');
      }
    };

    setPendingFlag(true);
    if (cfg.autoSync === false && !forceFetchSha) {
      setSyncState('pending', '已存本机（自动同步已关，点击同步）');
      return Promise.resolve(false);
    }
    const domain = isDates || isLedger || isMemo || isGrowth || isCourses || isQuotes || isInt ? tabId : 'experience';
    const content = JSON.stringify(targetData, null, 2);
    const previous = domainPushes.get(domain) || Promise.resolve();
    const push = previous.then(async () => {
      try {
        if (prepare) await prepare();
        if (!cfg.token) {
          setSyncState('pending', '仅本机保存（未配置令牌）');
          if (notify) showToast('已保存到本机');
          return false;
        }
        setSyncState('syncing', '正在同步到 GitCode…');
        const curSha = isDates ? datesSha : isLedger ? ledgerSha : isMemo ? memoSha : isGrowth ? growthSha : isCourses ? coursesSha : isQuotes ? quotesSha : isInt ? intSha : entSha;
        const newSha = await putGitCodeFile(targetPath, content, curSha, commitMessage, forceFetchSha);
        if (isDates) {
          datesSha = newSha;
          localStorage.setItem(LS_DATES_SHA, datesSha);
        } else if (isLedger) {
          ledgerSha = newSha;
          localStorage.setItem(LS_LEDGER_SHA, ledgerSha);
        } else if (isMemo) {
          memoSha = newSha;
          localStorage.setItem(LS_MEMO_SHA, memoSha);
        } else if (isGrowth) {
          growthSha = newSha;
          localStorage.setItem(LS_GROWTH_SHA, growthSha);
        } else if (isCourses) {
          coursesSha = newSha;
          localStorage.setItem(LS_COURSES_SHA, coursesSha);
        } else if (isQuotes) {
          quotesSha = newSha;
          localStorage.setItem(LS_Q_SHA, quotesSha);
        } else if (isInt) {
          intSha = newSha;
          localStorage.setItem(LS_INT_SHA, intSha);
        } else {
          entSha = newSha;
          localStorage.setItem(LS_SHA, entSha);
        }
        if (domainPushes.get(domain) === push) setPendingFlag(false);
        const hasPending = pendingDomains().length > 0;
        setSyncState(hasPending ? 'pending' : 'synced', hasPending ? '有未同步修改' : '已与 GitCode 同步');
        if (notify && !hasPending) showToast('已同步到 GitCode 私仓');
        return true;
      } catch (err) {
        console.error('Push failed:', err);
        setSyncState('pending', '同步失败，点击同步状态处理');
        if (err.status === 409 || err.status === 422) openSyncConflict(err.status);
        else if (notify) showToast('本机已保存，云同步失败（可稍后重试）');
        return false;
      }
    }).finally(() => {
      if (domainPushes.get(domain) === push) domainPushes.delete(domain);
      refreshSyncConflict();
    });
    domainPushes.set(domain, push);
    refreshSyncConflict();
    return push;
  }

  async function ensureImagePack(packName) {
    if (imgPackCache[packName]) return imgPackCache[packName];
    if (imgPackLoading[packName]) return imgPackLoading[packName];

    imgPackLoading[packName] = (async () => {
      // 1. Try IndexedDB first (instant offline!)
      const cached = await idbGet(`pack:${packName}`);
      if (cached) {
        imgPackCache[packName] = cached;
        hydrateVisibleImages(packName);
        return cached;
      }
      // 2. Pull from GitCode private repo once and cache in IndexedDB
      if (!cfg.token) return null;
      try {
        const res = await fetchGitCodeFile(`data/images/${packName}.json`);
        const parsed = JSON.parse(res.text);
        imgPackCache[packName] = parsed;
        await idbSet(`pack:${packName}`, parsed);
        hydrateVisibleImages(packName);
        return parsed;
      } catch (err) {
        console.error(`Failed loading image pack ${packName}:`, err);
        return null;
      }
    })().finally(() => delete imgPackLoading[packName]);

    return imgPackLoading[packName];
  }

  function hydrateVisibleImages(packName) {
    const pack = imgPackCache[packName];
    if (!pack) return;
    document.querySelectorAll('[data-imgpack]').forEach((holder) => {
      if (holder.dataset.imgpack !== packName) return;
      const key = holder.dataset.imgkey;
      const src = pack[key];
      if (!src) return;
      if (holder instanceof HTMLImageElement) {
        holder.src = src;
        return;
      }
      const img = document.createElement('img');
      img.className = 'cell-thumb';
      img.src = src;
      img.alt = holder.dataset.caption || '';
      holder.replaceWith(img);
    });
  }

  // --- Lightbox ---
  const lbStage = $('lb-stage');
  const lbImage = $('lb-img');
  const lbPointers = new Map();
  let lbScale = 1;
  let lbX = 0;
  let lbY = 0;
  let lbGesture;
  let lbTap;
  let lbFocus;
  let lbItems = [];
  let lbIndex = 0;
  let lbRequest = 0;
  let lbObjectUrl;
  let lbLocation;

  function releaseLightboxImage() {
    lbImage.removeAttribute('src');
    if (lbObjectUrl) URL.revokeObjectURL(lbObjectUrl);
    lbObjectUrl = null;
  }

  function updateLightbox() {
    const limitX = Math.max(0, (lbImage.offsetWidth * lbScale - lbStage.clientWidth) / 2);
    const limitY = Math.max(0, (lbImage.offsetHeight * lbScale - lbStage.clientHeight) / 2);
    lbX = Math.max(-limitX, Math.min(limitX, lbX));
    lbY = Math.max(-limitY, Math.min(limitY, lbY));
    lbImage.style.transform = `translate(${lbX}px, ${lbY}px) scale(${lbScale})`;
    lbStage.classList.toggle('is-zoomed', lbScale > 1);
    $('lb-reset').textContent = `重置 · ${Math.round(lbScale * 100)}%`;
  }

  function resetLightbox() {
    lbScale = 1;
    lbX = lbY = 0;
    updateLightbox();
  }

  function lightboxPoint(event) {
    const rect = lbStage.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }

  function lightboxPointerCenter() {
    const [a, b] = lbPointers.values();
    return b
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
      : a;
  }

  function moveLightbox(scale, center, origin, startScale, startX, startY) {
    lbScale = Math.max(1, Math.min(6, scale));
    lbX = center.x - (origin.x - startX) * lbScale / startScale;
    lbY = center.y - (origin.y - startY) * lbScale / startScale;
    updateLightbox();
  }

  function openLightbox(src, caption, itemsList = [{ url: src, caption }], startIndex = 0) {
    lbFocus = document.activeElement;
    lbItems = itemsList;
    lbLocation = currentMediaLocation();
    $('lightbox').hidden = false;
    showLightboxImage(startIndex);
    $('lb-close').focus();
  }

  async function showLightboxImage(index) {
    lbIndex = index;
    const { url, caption, remove } = lbItems[index];
    const request = ++lbRequest;
    const counter = $('lb-counter');
    counter.hidden = lbItems.length < 2;
    counter.textContent = `${index + 1} / ${lbItems.length}`;
    lbTap = null;
    resetLightbox();
    releaseLightboxImage();
    lbImage.alt = caption || '图鉴大图';
    $('lb-caption').textContent = caption || '';
    $('lb-caption').hidden = !caption;
    $('lb-download').onclick = () => downloadMedia(url, caption || 'image');
    $('lb-delete').hidden = !remove;
    $('lb-delete').onclick = remove || null;
    if (isEncryptedImageUrl(url)) {
      if (!docVaultSession?.mediaKey) {
        showToast('请先解锁证件库后再查看加密图片');
        return;
      }
      try {
        const blob = await fetchDecryptedBlob(url, docVaultSession.mediaKey);
        if (request !== lbRequest) return;
        lbObjectUrl = URL.createObjectURL(blob);
        lbImage.src = lbObjectUrl;
        $('lb-download').onclick = () => downloadBlob(blob, caption || '证件照片');
      } catch {
        if (request === lbRequest) showToast('加密图片解密失败');
      }
      return;
    }
    const location = lbLocation;
    const cached = await readCachedMedia(url, 'image', location);
    if (request !== lbRequest) return;
    if (cached) lbObjectUrl = URL.createObjectURL(cached);
    lbImage.src = lbObjectUrl || url;
    if (!cached) void cacheMedia(url, 'image', location);
  }

  function downloadBlob(blob, filename) {
    if (!blob) return;
    let name = String(filename || 'image').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'image';
    const mimeExt = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[blob.type] || '.jpg';
    if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += mimeExt;
    if (window.AndroidAtlas?.downloadBase64) {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const b64 = res.includes(',') ? res.split(',')[1] : res;
        window.AndroidAtlas.downloadBase64(b64, blob.type || 'image/jpeg', name);
      };
      reader.readAsDataURL(blob);
      return;
    }
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
  }

  function stepLightbox(direction) {
    const next = lbIndex + direction;
    if (next >= 0 && next < lbItems.length) showLightboxImage(next);
  }

  function downloadMedia(url, filename) {
    if (!url) return;
    let name = String(filename || 'download').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'download';
    try {
      const extension = new URL(url).pathname.split('/').pop().match(/\.[a-z0-9]{2,5}$/i)?.[0];
      if (extension && !/\.[a-z0-9]{2,5}$/i.test(name)) name += extension;
    } catch {}
    if (/^https:\/\//i.test(url) && window.AndroidAtlas?.downloadFile) {
      window.AndroidAtlas.downloadFile(url, name);
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
  }

  function closeLightbox() {
    $('lightbox').hidden = true;
    lbRequest++;
    lbItems = [];
    releaseLightboxImage();
    lbPointers.clear();
    lbGesture = lbTap = null;
    lbFocus?.focus({ preventScroll: true });
  }

  $('lb-close').addEventListener('click', closeLightbox);
  $('lb-reset').addEventListener('click', resetLightbox);
  $('lightbox').addEventListener('click', (e) => {
    if (e.target === $('lightbox')) closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if ($('lightbox').hidden) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      stepLightbox(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  lbImage.addEventListener('load', () => {
    updateLightbox();
    lbImage.animate([{ opacity: 0.5 }, { opacity: 1 }], 150);
  });
  window.addEventListener('resize', () => {
    if (!$('lightbox').hidden) updateLightbox();
  });
  lbStage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const point = lightboxPoint(e);
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? lbStage.clientHeight : 1);
    moveLightbox(lbScale * Math.exp(-delta * 0.002), point, point, lbScale, lbX, lbY);
  }, { passive: false });
  lbStage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || lbPointers.size >= 2) return;
    lbStage.setPointerCapture(e.pointerId);
    lbPointers.set(e.pointerId, lightboxPoint(e));
    lbGesture = {
      center: lightboxPointerCenter(), scale: lbScale, x: lbX, y: lbY,
      time: performance.now(), tap: lbPointers.size === 1,
      swipe: e.pointerType === 'touch' && lbPointers.size === 1 && lbScale <= 1.05,
    };
    if (!lbGesture.tap) lbTap = null;
  });
  lbStage.addEventListener('pointermove', (e) => {
    if (!lbPointers.has(e.pointerId)) return;
    lbPointers.set(e.pointerId, lightboxPoint(e));
    const center = lightboxPointerCenter();
    const initial = lbGesture.center;
    const ratio = center.distance === undefined ? 1 : center.distance / Math.max(1, initial.distance);
    if (Math.hypot(center.x - initial.x, center.y - initial.y) > 10) lbGesture.tap = false;
    moveLightbox(lbGesture.scale * ratio, center, initial, lbGesture.scale, lbGesture.x, lbGesture.y);
  });

  function endLightboxGesture(e) {
    if (!lbPointers.delete(e.pointerId)) return;
    if (lbPointers.size) {
      lbGesture = { center: lightboxPointerCenter(), scale: lbScale, x: lbX, y: lbY, tap: false };
      return;
    }
    const now = performance.now();
    const point = lightboxPoint(e);
    const dx = point.x - lbGesture.center.x;
    const dy = point.y - lbGesture.center.y;
    if (e.type === 'pointerup' && lbGesture.swipe && lbScale <= 1.05 && Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepLightbox(dx > 0 ? -1 : 1);
      lbTap = null;
    } else if (e.type === 'pointerup' && lbGesture.tap && now - lbGesture.time < 300) {
      if (lbTap && now - lbTap.time < 320 && Math.hypot(point.x - lbTap.x, point.y - lbTap.y) < 30) {
        moveLightbox(lbScale > 1 ? 1 : 2.5, point, point, lbScale, lbX, lbY);
        lbTap = null;
      } else {
        lbTap = { ...point, time: now };
      }
    } else {
      lbTap = null;
    }
    lbGesture = null;
  }

  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((event) => {
    lbStage.addEventListener(event, endLightboxGesture);
  });

  // --- Unified Tab Helpers ---
  function getAllTabs() {
    const tabs = [];
    if (entData && Array.isArray(entData.tabs)) tabs.push(...entData.tabs);
    if (intData && intData.tab) tabs.push(intData.tab);
    if (memoData && memoData.tab) tabs.push(memoData.tab);
    return tabs;
  }

  function getActiveTab() {
    if (activeTabId === 'courses') return null;
    const tabs = getAllTabs();
    if (!tabs.length) return null;
    return tabs.find((t) => t.id === activeTabId) || tabs[0];
  }

  function tabDisplayTitle(id) {
    return tabTitles[id] || TAB_TITLES[id];
  }

  function getActiveGroup() {
    if (activeTabId === 'growth') {
      const groups = growthGroups();
      return groups.find((g) => g.id === activeGrowthGroupId) || groups[0] || null;
    }
    const tab = getActiveTab();
    if (!tab) return null;
    return tab.groups.find((g) => g.id === activeGroupId) || tab.groups[0];
  }

  function getActiveSheet() {
    const grp = getActiveGroup();
    if (!grp) return null;
    if (activeTabId === 'growth') return getActiveGrowthSheet(grp);
    return grp.sheets.find((s) => s.id === activeSheetId) || grp.sheets[0];
  }

  function getTargetTable(sheet = getActiveSheet()) {
    if (!sheet) return;
    const sections = getSheetSections(sheet);
    return (sections.find((sec) => sec.id === activeSectionId) || (sections.length === 1 ? sections[0] : null))?.table;
  }

  function getSheetSections(sheet) {
    if (sheet?.type === 'encrypted-sheet' && docVaultSession?.sheetId === sheet.id) {
      return docVaultSession.sections;
    }
    if (Array.isArray(sheet.sections)) return sheet.sections;
    return [{ id: '__single__', title: sheet.title, note: sheet.tableNote, table: sheet.table, _isVirtual: true }];
  }

  function isNotesOnly(sheet, table) {
    return table.mode !== 'gallery' && table.mode !== 'grid' && table.mode !== 'notes' &&
      (sheet.pureNotes || (!table.rows.length && !!sheet.notes?.length));
  }

  function materializeSection(sheet, section, title = section.title) {
    let { table } = section;
    if (isNotesOnly(sheet, table) && !table.rows.length) {
      table = { mode: 'notes', items: sheet.notes || [] };
      delete sheet.notes;
      delete sheet.pureNotes;
    }
    const id = uid();
    sheet.sections = [{ id, title, table, ...(section.note ? { note: section.note } : {}) }];
    delete sheet.table;
    delete sheet.tableNote;
    return id;
  }

  function calcSheetCount(sheet) {
    return getSheetSections(sheet).reduce((sum, { table }) => sum + calcTableCount(table, sheet.countBanners), 0);
  }

  function calcTableCount(t, countBanners) {
    if (t.mode === 'gallery' || t.mode === 'notes') return (t.items || []).length;
    if (t.mode === 'rich-doc') {
      return (t.blocks || []).reduce((sum, b) => sum + (b.type === 'table' ? (b.rows || []).length : 1), 0);
    }
    const rows = t.rows || [];
    if (t.mode === 'grid') {
      return rows.filter((row) => !row.isHeader && (countBanners || !row.isBanner))
        .reduce((count, row) => count + Math.max(1, Number(row.count) || 1), 0);
    }
    const targetRows = countBanners ? rows : rows.filter((r) => !r.isBanner);
    return targetRows.reduce((acc, r) => acc + Math.max(1, Number(r.count) || 1), 0);
  }

  // --- Preferences ---
  function applyPrefs() {
    document.body.classList.toggle('wide-mode', !!prefs.wide);
    $('btn-wide').classList.toggle('on', !!prefs.wide);
    $('btn-wide').textContent = prefs.wide ? '手机框' : '宽屏';
  }

  // --- Reusable Mouse Wheel + Drag Horizontal Scroller ---
  function attachHorizontalDrag(el) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startScroll = 0;

    el.addEventListener(
      'wheel',
      (e) => {
        if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          el.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      },
      { passive: false }
    );

    el.addEventListener('mousedown', (e) => {
      if (el.scrollWidth <= el.clientWidth) return;
      dragging = true;
      moved = false;
      startX = e.pageX;
      startScroll = el.scrollLeft;
      el.classList.add('dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging || el.querySelector('.drag-reordering')) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 8) moved = true;
      if (moved) el.scrollLeft = startScroll - dx;
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      setTimeout(() => {
        moved = false;
      }, 30);
    });

    return () => moved;
  }

  const isStripMoved = attachHorizontalDrag(elSheetStrip);
  const isGroupMoved = attachHorizontalDrag(elGroupBar);

  function attachTitleReorder(container, selector, horizontal, delay, onDrop, preview = false) {
    let press;
    let suppressClick = false;
    let clickTimer;

    function moveItem(position, direction) {
      const { item } = press;
      const siblings = preview ? press.siblings : [...container.querySelectorAll(selector)];
      if (preview) {
        let index = press.targetIndex;
        while (siblings[index + direction]) {
          const rect = siblings[index + direction].getBoundingClientRect();
          if ((position - (rect.top + rect.height / 2)) * direction <= 0) break;
          index += direction;
        }
        if (index === press.targetIndex) return;
        siblings[press.targetIndex].classList.remove('row-drop-before', 'row-drop-after');
        if (index !== press.originalIndex) {
          siblings[index].classList.add(index < press.originalIndex ? 'row-drop-before' : 'row-drop-after');
        }
        press.targetIndex = index;
        return;
      }
      let index = siblings.indexOf(item);
      for (let neighbor = siblings[index + direction]; neighbor; neighbor = siblings[index + direction]) {
        const rect = neighbor.getBoundingClientRect();
        const center = horizontal ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
        if ((position - center) * direction <= 0) break;
        if (direction < 0) neighbor.before(item);
        else neighbor.after(item);
        index += direction;
      }
    }

    function scrollAtEdge() {
      if (!press) return;
      if (!canEdit() || !container.isConnected || press.item.parentElement !== container) return finish();
      if (preview) {
        if (press.hasMoved) {
          const edge = 36;
          const direction = press.y < $('topbar').offsetHeight + edge ? -1 : press.y > window.innerHeight - edge ? 1 : 0;
          if (direction) {
            const previous = window.scrollY;
            window.scrollBy({ top: direction * 8, behavior: 'instant' });
            if (window.scrollY !== previous) moveItem(press.y, direction);
          }
        }
        press.frame = requestAnimationFrame(scrollAtEdge);
        return;
      }
      if (!horizontal) return;
      const { left, right, top, bottom } = container.getBoundingClientRect();
      const { x, y } = press;
      if (press.hasMoved && y >= top - 24 && y <= bottom + 24) {
        const edge = 24;
        const direction = x < left + edge ? -1 : x > right - edge ? 1 : 0;
        if (direction) {
          const previous = container.scrollLeft;
          container.scrollLeft += direction * 7;
          if (container.scrollLeft !== previous) {
            moveItem(Math.max(left, Math.min(x, right)), direction);
          }
        }
      }
      press.frame = requestAnimationFrame(scrollAtEdge);
    }

    function move(e) {
      if (!canEdit() || !container.isConnected) return finish();
      if (press.touchId !== undefined && e.touches.length > 1) {
        finish();
        return;
      }
      const point = press.touchId === undefined
        ? e
        : Array.from(e.touches).find((touch) => touch.identifier === press.touchId);
      if (!point || press.item.parentElement !== container) {
        finish();
        return;
      }
      const { clientX: x, clientY: y } = point;
      if (!press.active && Math.hypot(x - press.x, y - press.y) > 8) {
        finish();
        return;
      }
      if (!press.active) return;
      if (e.cancelable) e.preventDefault();
      const position = horizontal ? x : y;
      const direction = Math.sign(position - (horizontal ? press.x : press.y));
      press.x = x;
      press.y = y;
      if (direction) {
        press.hasMoved = true;
        moveItem(position, direction);
      }
    }

    function finish(commit = false) {
      if (!press) return;
      const { item, originalNext, active, timer, frame, siblings, originalIndex, targetIndex } = press;
      press = undefined;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
      window.removeEventListener('blur', cancel);
      if (!active) return;
      item.classList.remove('drag-reordering');
      suppressClick = true;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => { suppressClick = false; }, 450);
      if (item.parentElement !== container) return;
      commit = commit && canEdit();
      if (preview) {
        siblings[targetIndex].classList.remove('row-drop-before', 'row-drop-after');
        if (commit && targetIndex !== originalIndex) {
          siblings.splice(originalIndex, 1);
          siblings.splice(targetIndex, 0, item);
          // Keep the old rows mounted through mouseup's click so the capture handler can consume it.
          setTimeout(() => {
            if (canEdit() && container.isConnected) onDrop(siblings);
          }, 0);
        }
      } else if (commit) {
        if (item.nextElementSibling !== originalNext) onDrop([...container.querySelectorAll(selector)]);
      } else {
        container.insertBefore(item, originalNext);
      }
    }

    function cancel() {
      finish();
    }

    function end(e) {
      if (press.touchId !== undefined && !Array.from(e.changedTouches).some((touch) => touch.identifier === press.touchId)) return;
      if (press.active && e.cancelable) e.preventDefault();
      finish(e.type !== 'touchcancel');
    }

    function start(e) {
      if (!canEdit() || press || (e.touches ? e.touches.length !== 1 : e.button !== 0)) return;
      suppressClick = false;
      const item = e.target.closest(selector);
      if (!item || e.target.closest(preview ? 'a, button, .cell-img-wrap' : '.tab-dd-edit')) return;
      const point = e.touches ? e.touches[0] : e;
      press = {
        item,
        originalNext: item.nextElementSibling,
        touchId: point.identifier,
        x: point.clientX,
        y: point.clientY,
        active: false,
        timer: setTimeout(() => {
          if (!canEdit() || item.parentElement !== container || container.hidden || !container.isConnected) return finish();
          if (preview) {
            press.siblings = [...container.querySelectorAll(selector)];
            press.originalIndex = press.targetIndex = press.siblings.indexOf(item);
          }
          press.active = true;
          container.classList.remove('dragging');
          item.classList.add('drag-reordering');
          navigator.vibrate?.(25);
          if (horizontal || preview) scrollAtEdge();
        }, delay),
      };
      if (e.touches) {
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('touchend', end, { passive: false });
        window.addEventListener('touchcancel', end);
      } else {
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', end);
      }
      window.addEventListener('blur', cancel);
    }

    container.addEventListener('mousedown', start);
    container.addEventListener('touchstart', start, { passive: true });
    container.addEventListener('contextmenu', (e) => {
      if (canEdit() && press) e.preventDefault();
    });
    container.addEventListener('click', (e) => {
      if (!canEdit() || !suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  function reorderItems(items, ids, message, strip) {
    if (!canEdit()) return;
    if (!items) return;
    const byId = new Map(items.map((item) => [item.id, item]));
    const reordered = ids.map((id) => byId.get(id));
    if (reordered.some((item) => !item)) return;
    snapshotActiveStore(message);
    const movedIds = new Set(ids);
    let next = 0;
    for (let i = 0; i < items.length; i++) {
      if (movedIds.has(items[i].id)) items[i] = reordered[next++];
    }
    const scrollLeft = strip.scrollLeft;
    renderApp();
    strip.scrollLeft = scrollLeft;
    pushCurrentDomain(message);
  }

  attachTitleReorder(elTabDropdown, '.tab-dd-item', false, 250, (items) => {
    tabOrder = items.map((item) => item.dataset.tab);
    saveJSON(LS_TAB_ORDER, tabOrder);
  });
  attachTitleReorder(elGroupDropdownList, '.tab-dd-item[data-group]', false, 250, (items) => {
    if (activeTabId === 'growth') {
      reorderItems(growthGroups(), items.map((item) => item.dataset.group), '调整成长分组顺序', elGroupDropdownList);
      return;
    }
    const groups = getActiveTab()?.groups;
    if (!groups) return;
    reorderItems(groups, items.map((item) => item.dataset.group), '调整分组顺序', elGroupDropdownList);
  });
  attachTitleReorder(elGroupBar, '.group-btn[data-qgrp]:not([data-qgrp="all"])', true, 260, (items) => {
    reorderItems(quotesData?.groups, items.map((item) => item.dataset.qgrp), '调整分组顺序', elGroupBar);
  });
  attachTitleReorder(elSheetStrip, '.sheet-pill[data-sh]', true, 260, (items) => {
    reorderItems(getActiveGroup()?.sheets, items.map((item) => item.dataset.sh), '调整子表顺序', elSheetStrip);
  });
  attachTitleReorder(elChipsBar, '.chip[data-section]', true, 260, (items) => {
    reorderItems(getActiveSheet()?.sections, items.map((item) => item.dataset.section), '调整四级模块顺序', elChipsBar);
  });

  function reorderGridRows(rows, ordered) {
    // Explicit rowspans belong to the original rows they cover. Split them if those rows become disjoint.
    const positions = new Map(ordered.map((row, index) => [row, index]));
    const originalCells = rows.map((row) => [...row.cells]);
    rows.forEach((owner, index) => {
      for (const cell of originalCells[index]) {
        if (!(cell.rowspan > 1)) continue;
        const covered = rows.slice(index, index + cell.rowspan);
        const positionsInOrder = covered.map((row) => positions.get(row)).sort((a, b) => a - b);
        const first = positionsInOrder[0];
        if (ordered[first] === owner && positionsInOrder.at(-1) === first + covered.length - 1) continue;
        owner.cells.splice(owner.cells.indexOf(cell), 1);
        for (let start = 0; start < positionsInOrder.length;) {
          let end = start + 1;
          while (positionsInOrder[end] === positionsInOrder[end - 1] + 1) end++;
          const row = ordered[positionsInOrder[start]];
          row.cells.push({ ...cell, id: start === 0 ? cell.id : uid(), rowspan: end - start });
          row.cells.sort((a, b) => a.colIdx - b.colIdx);
          start = end;
        }
      }
    });
  }

  function bindTableRowReorder(container, table, selector) {
    attachTitleReorder(container.querySelector('tbody'), selector, false, 260, (elements) => {
      const byId = new Map(table.rows.map((row) => [row.id, row]));
      const movable = elements.map((element) => byId.get(element.dataset.id));
      if (movable.some((row) => !row)) return;
      const moved = new Set(movable);
      let index = 0;
      const ordered = table.rows.map((row) => moved.has(row) ? movable[index++] : row);
      snapshotActiveStore('调整行顺序');
      if (table.mode === 'grid') reorderGridRows(table.rows, ordered);
      table.rows = ordered;
      renderApp();
      pushCurrentDomain('调整行顺序');
    }, true);
  }

  // --- Rendering ---
  function quoteGroupButton(group, activeId) {
    const active = group.id === activeId;
    const editable = isEditMode && active && group.id !== 'all';
    const gear = editable ? '<span class="group-gear" aria-hidden="true">⚙</span>' : '';
    return `<button type="button" class="group-btn${active ? ' active' : ''}" data-qgrp="${esc(group.id)}" style="--grp-accent:#5B4B3A" ${editable ? 'aria-haspopup="dialog" title="分组设置"' : ''}>${esc(group.title)}${gear}</button>`;
  }

  async function copyQuote(quote) {
    const attribution = [quote.author, quote.source ? `《${quote.source}》` : ''].filter(Boolean).join(' · ');
    const text = quote.quote + (attribution ? `\n—— ${attribution}` : '');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = document.createElement('textarea');
      const focused = document.activeElement;
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.append(field);
      field.select();
      try {
        if (!document.execCommand('copy')) throw new Error('Copy failed');
      } catch {
        showToast('复制失败');
        return;
      } finally {
        field.remove();
        focused?.focus({ preventScroll: true });
      }
    }
    showToast('已复制');
  }

  function renderQuoteGroupBar(groups) {
    const grpList = [{ id: 'all', title: '全部' }, ...groups];
    if (!grpList.some((group) => group.id === activeQuoteGroup)) activeQuoteGroup = 'all';
    elGroupBar.classList.add('scrollable');
    elGroupBar.style.gridTemplateColumns = '';
    elGroupBar.innerHTML =
      grpList.map((g) => quoteGroupButton(g, activeQuoteGroup)).join('') +
      `<button class="group-btn add-tab-btn" id="btn-add-qgroup" title="新增摘抄分组">+</button>`;

    elGroupBar.querySelectorAll('.group-btn[data-qgrp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isGroupMoved()) return;
        if (btn.dataset.qgrp === activeQuoteGroup && activeQuoteGroup !== 'all') {
          openGroupSettings();
          return;
        }
        activeQuoteGroup = btn.dataset.qgrp;
        renderQuotesTab();
      });
    });
    const btnAddQGrp = $('btn-add-qgroup');
    if (btnAddQGrp) {
      btnAddQGrp.addEventListener('click', () => openAddGroupModal('quotes'));
    }
  }

  function renderQuotesTab() {
    elSheetStrip.hidden = true;
    elSheetView.hidden = true;
    if (activeInlineOutline) deactivateInlineOutline();
    syncMubuBars();
    elQuotesView.hidden = false;
    elFab.hidden = false;
    document.documentElement.style.setProperty('--accent', '#5B4B3A');

    const qd = quotesData || { groups: [{ id: 'default', title: '默认' }], entries: [] };
    renderQuoteGroupBar(qd.groups || []);

    const grpMap = {};
    (qd.groups || []).forEach((g) => (grpMap[g.id] = g.title));

    const q = elSearchInput.value.trim().toLowerCase();
    const list = (qd.entries || []).filter((e) => {
      if (activeQuoteGroup !== 'all' && e.group !== activeQuoteGroup) return false;
      if (searchScope === 'sheet' && q) {
        const hay = [e.quote, e.author, e.source, (e.tags || []).join(' ')].join(' ').toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    if (searchScope === 'sheet' && q) {
      elSearchStatus.textContent = `当前分组找到 ${list.length} 条摘抄`;
      elSearchStatus.classList.add('show');
    } else if (searchScope === 'sheet') {
      elSearchStatus.classList.remove('show');
    }

    const formatDate = (val) => {
      if (!val) return '';
      const d = new Date(val);
      if (isNaN(d.getTime())) return '';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const listEl = $('quotes-list');
    listEl.innerHTML = list.length
      ? list
          .map((e) => {
            const metaParts = [];
            if (e.author) metaParts.push(esc(e.author));
            if (e.source) metaParts.push(`《${esc(e.source)}》`);
            const tagsHtml = (e.tags || []).map((t) => `<span class="quote-tag">#${esc(t)}</span>`).join('');
            const dt = formatDate(e.createdAt);
            return `
          <div class="quote-card" data-qid="${esc(e.id)}">
            <span class="quote-bullet" title="长按拖动排序">•</span>
            <div class="quote-body">
              <div class="quote-text">${esc(e.quote)}</div>
              <div class="quote-meta">
                <div class="quote-meta-left">
                  ${metaParts.length ? `<span>—— ${metaParts.join(' · ')}</span>` : ''}
                  ${tagsHtml}
                </div>
                <span>${esc(dt)}</span>
              </div>
            </div>
          </div>`;
          })
          .join('')
      : '<div style="text-align:center;color:var(--ink-faint);padding:28px 0;font-size:13px;">暂无匹配的摘抄</div>';

    let suppressQuoteClick = false;
    listEl.querySelectorAll('.quote-card').forEach((card, index) => {
      card.addEventListener('click', () => {
        if (suppressQuoteClick) return;
        openQuoteModal(card.dataset.qid);
      });

      const bullet = card.querySelector('.quote-bullet');
      if (!bullet) return;

      const startDragSetup = (startY, isTouch) => {
        if (!canEdit() || q) return; // 搜索过滤时不拖动排序
        let holdTimer = null;
        let dragging = false;
        let moved = false;

        const onMove = (ev) => {
          if (!canEdit() || !card.isConnected) return onEnd();
          const clientY = isTouch ? (ev.touches[0] && ev.touches[0].clientY) : ev.clientY;
          if (clientY == null) return;
          if (!dragging) {
            if (Math.abs(clientY - startY) > 8) {
              clearTimeout(holdTimer);
              cleanup();
            }
            return;
          }
          if (ev.cancelable) ev.preventDefault();
          moved = true;

          // Edge auto-scroll
          if (clientY < 80) window.scrollBy(0, -10);
          else if (clientY > window.innerHeight - 80) window.scrollBy(0, 10);

          const siblings = [...listEl.querySelectorAll('.quote-card:not(.quote-dragging)')];
          let inserted = false;
          for (const sib of siblings) {
            const rect = sib.getBoundingClientRect();
            if (clientY < rect.top + rect.height / 2) {
              if (card.nextElementSibling !== sib) {
                listEl.insertBefore(card, sib);
              }
              inserted = true;
              break;
            }
          }
          if (!inserted && listEl.lastElementChild !== card) {
            listEl.appendChild(card);
          }
        };

        const onEnd = async () => {
          clearTimeout(holdTimer);
          const wasDragging = dragging;
          cleanup();
          if (!wasDragging) return;

          suppressQuoteClick = true;
          setTimeout(() => (suppressQuoteClick = false), 220);

          if (!canEdit() || !card.isConnected || !moved) return;
          const newVisibleIds = [...listEl.querySelectorAll('.quote-card')].map((c) => c.dataset.qid);
          const oldVisibleIds = list.map((x) => x.id);
          if (newVisibleIds.join(',') === oldVisibleIds.join(',')) return;

          const visibleSet = new Set(oldVisibleIds);
          saveQuoteUndo('调整摘抄顺序');
          const byId = new Map((quotesData.entries || []).map((x) => [x.id, x]));
          let vi = 0;
          quotesData.entries = (quotesData.entries || []).map((x) =>
            visibleSet.has(x.id) ? byId.get(newVisibleIds[vi++]) : x
          );
          await pushCurrentDomain('调整摘抄顺序');
        };

        const cleanup = () => {
          dragging = false;
          card.classList.remove('quote-dragging');
          listEl.classList.remove('quotes-reordering');
          if (isTouch) {
            window.removeEventListener('touchmove', onMove);
            window.removeEventListener('touchend', onEnd);
            window.removeEventListener('touchcancel', onEnd);
          } else {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onEnd);
          }
        };

        holdTimer = setTimeout(() => {
          if (!canEdit() || !card.isConnected) return cleanup();
          dragging = true;
          card.classList.add('quote-dragging');
          listEl.classList.add('quotes-reordering');
          if (navigator.vibrate) navigator.vibrate(25);
        }, 240);

        if (isTouch) {
          window.addEventListener('touchmove', onMove, { passive: false });
          window.addEventListener('touchend', onEnd);
          window.addEventListener('touchcancel', onEnd);
        } else {
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onEnd);
        }
      };

      bullet.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length !== 1) return;
          startDragSetup(e.touches[0].clientY, true);
        },
        { passive: true }
      );

      bullet.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        startDragSetup(e.clientY, false);
      });
    });
  }

  function updateTabHeaderUI() {
    document.body.classList.toggle('courses-mode', activeTabId === 'courses');
    elActiveTabTitle.textContent = tabDisplayTitle(activeTabId) || '人生';
    elTabDropdown.querySelectorAll('.tab-dd-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeTabId);
    });
    if (window.AndroidAtlas && typeof window.AndroidAtlas.onTabChanged === 'function') {
      try {
        window.AndroidAtlas.onTabChanged(activeTabId);
      } catch {}
    }
  }

  function updateGroupSwitcherVisibility() {
    elGroupSwitchBtn.hidden = !elSetupScreen.hidden || !$('launcher').hidden || activeTabId === 'quotes' || activeTabId === 'ledger' || activeTabId === 'dates' || activeTabId === 'memo';
    if (elGroupSwitchBtn.hidden) setDropdownOpen(elGroupSwitchBtn, elGroupDropdown, false);
  }

  function renderGroupDropdown(tab, group) {
    elGroupDropdown.classList.remove('is-course-dropdown');
    elGroupDropdownList.hidden = $('btn-add-group').hidden = false;
    $('course-menu').hidden = true;
    elActiveGroupTitle.textContent = group?.title || '分组';
    elGroupDropdownList.innerHTML = tab.groups.map(({ id, title }) => {
      const active = id === group?.id;
      const label = esc(title);
      return `<div class="tab-dd-item${active ? ' active' : ''}" data-group="${esc(id)}">
        <button type="button" class="tab-dd-select"${active ? ' aria-current="true"' : ''}>${label}</button>
        <button type="button" class="tab-dd-edit" data-edit-group aria-label="编辑：${label}" title="编辑" aria-haspopup="dialog">✎</button>
      </div>`;
    }).join('');
  }

  function parseCourses(data) {
    if (!Array.isArray(data?.categories) || data.categories.some((category) =>
      !Array.isArray(category?.courses) || category.courses.some((course) => !Array.isArray(course?.blocks) && !Array.isArray(course?.sections))
    )) throw new Error('课程 JSON 格式不匹配');
    return data;
  }

  function courseCategories() {
    return coursesData?.categories || [];
  }

  function renderCourseMenu(categoryId, refreshCategories = true) {
    const categories = courseCategories();
    const current = categories.find(({ id }) => id === categoryId);
    browseCourseCategoryId = current?.id || '';
    const categoryList = $('course-categories');
    if (refreshCategories) {
      categoryList.innerHTML = categories.map(({ id, name }) => `<div class="tab-dd-item" data-cat-item="${esc(id)}">
        <button type="button" class="tab-dd-select" data-category="${esc(id)}">${esc(name)}</button>
        <button type="button" class="tab-dd-edit course-edit-only" data-edit-cat="${esc(id)}" aria-label="编辑分类：${esc(name)}" title="编辑分类">✎</button>
      </div>`).join('');
    }
    categoryList.querySelectorAll('[data-category]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.category === browseCourseCategoryId));
    });
    if (current?.courses.length) {
      let lastSg = '';
      $('course-options').innerHTML = current.courses.map(({ id, name, subGroup }) => {
        const sg = (subGroup || '').trim();
        let hdr = '';
        if (sg && sg !== lastSg) {
          hdr = `<div class="course-subgroup-label">${esc(sg)}</div>`;
          lastSg = sg;
        }
        return `${hdr}<div class="tab-dd-item" data-course-item="${esc(id)}">
          <button type="button" class="tab-dd-select" data-course="${esc(id)}" aria-current="${current.id === activeCourseCategoryId && id === activeCourseId}">${esc(name)}</button>
          <button type="button" class="tab-dd-edit course-edit-only" data-edit-course="${esc(id)}" aria-label="编辑课程：${esc(name)}" title="编辑课程">✎</button>
        </div>`;
      }).join('');
    } else {
      $('course-options').innerHTML = '<p class="course-menu-source">暂无课程</p>';
    }
  }

  const COURSE_HIGHLIGHT_MAP = {
    yellow: '#fff3a3',
    green: '#d3f9d8',
    cyan: '#c5f6fa',
    magenta: '#fcc2d7',
    blue: '#d0ebff',
    red: '#ffc9c9',
    lightgray: '#e9ecef',
    darkgray: '#ced4da',
  };

  function courseRuns(runs = [], pushImg = null) {
    return runs.map((run) => {
      if (run && run.img) {
        if (!pushImg) return '';
        return pushImg(run.img, run.w, run.h);
      }
      const { text = '', bold, italic, underline, color, highlight, vert, href } = run || {};
      let content = esc(text);
      if (bold) content = `<strong>${content}</strong>`;
      if (italic) content = `<em>${content}</em>`;
      if (underline) content = `<u>${content}</u>`;
      if (vert === 'sup') content = `<sup>${content}</sup>`;
      else if (vert === 'sub') content = `<sub>${content}</sub>`;
      const styles = [];
      if (color && /^#[0-9a-f]{6}$/i.test(color)) styles.push(`color:${color}`);
      if (highlight && COURSE_HIGHLIGHT_MAP[highlight]) styles.push(`background:${COURSE_HIGHLIGHT_MAP[highlight]};padding:0 2px;border-radius:2px`);
      if (styles.length) content = `<span style="${styles.join(';')}">${content}</span>`;
      const link = httpUrl(href);
      return link ? `<a href="${esc(link.href)}" target="_blank" rel="noopener noreferrer">${content}</a>` : content;
    }).join('');
  }

  function getCourseActiveSection(course) {
    if (!course?.sections?.length) return null;
    return course.sections.find((s) => s.id === activeCourseSectionId) || course.sections[0];
  }

  function getCourseActiveBlocks(course) {
    const sec = getCourseActiveSection(course);
    return sec ? sec.blocks : (course?.blocks || []);
  }

  function getAllCourseBlocks(course) {
    if (course?.sections?.length) return course.sections.flatMap((s) => s.blocks || []);
    return course?.blocks || [];
  }

  function buildRichBlocksHtml(blocks, titlePrefix, images, editable = false, outlineKeyPrefix = '') {
    const pushInlineImage = (value, w, h, inTable = false) => {
      const url = httpUrl(value)?.href;
      if (!url) return '';
      const caption = `${titlePrefix} · 图片 ${images.length + 1}`;
      const index = images.push({ url, caption }) - 1;
      let wStyle = '';
      if (w && w > 0) {
        if (inTable) {
          let dw = w;
          let dh = h && h > 0 ? h : 0;
          if (dh > 0 && dh <= 36) {
            dw = w * 0.9;
          } else {
            dw = w * 0.72;
            dh = dh > 0 ? dh * 0.72 : 0;
            if (dh > 136) { const r = 136 / dh; dw *= r; dh = 136; }
            if (dw > 240) { const r = 240 / dw; dw = 240; dh *= r; }
          }
          wStyle = ` style="width:${Math.max(16, Math.round(dw))}px"`;
        } else {
          wStyle = ` style="width:${Math.round(w)}px"`;
        }
      }
      return `<button type="button" class="course-image course-inline-img" data-course-image="${index}" aria-label="查看${esc(caption)}"><img alt="${esc(caption)}" decoding="async"${wStyle}></button>`;
    };
    const renderImages = (urls = [], align = '', inTable = false) => {
      if (!urls || !urls.length) return '';
      const alignCls = align === 'center' ? ' align-center' : align === 'right' ? ' align-right' : '';
      const btns = urls.map((value) => pushInlineImage(value, 0, 0, inTable)).filter(Boolean).join('');
      return btns ? `<div class="course-image-row${alignCls}">${btns}</div>` : '';
    };
    const renderParagraph = ({ runs, images: urls, align }, inTable = false) => {
      const alignStyle = align && ['left', 'center', 'right', 'justify'].includes(align)
        ? ` style="text-align:${align}"` : '';
      const hasRuns = Array.isArray(runs) && runs.length > 0;
      const pushFn = (value, w, h) => pushInlineImage(value, w, h, inTable);
      return `
      ${hasRuns ? `<p data-course-search${alignStyle}>${courseRuns(runs, pushFn)}</p>` : ''}
      ${renderImages(urls, align, inTable)}`;
    };
    const renderCell = (bIdx, rIdx, cIdx, { rowspan = 1, colspan = 1, valign, bg, paragraphs, images: urls }) => {
      const rowSpan = parseInt(rowspan, 10);
      const rows = rowSpan >= 0 ? rowSpan : 1;
      const cols = Math.max(1, parseInt(colspan, 10) || 1);
      const vAlign = ['top', 'middle', 'bottom'].includes(valign) ? valign : 'top';
      const bgStyle = bg && /^#[0-9a-f]{6}$/i.test(bg) ? `;background:${bg}` : '';
      const textLen = (paragraphs || []).reduce((sum, p) => sum + (p.runs || []).reduce((s, r) => s + (r.text?.length || 0), 0), 0);
      const wClass = textLen > 40 ? 'cell-w-lg' : textLen > 12 ? 'cell-w-md' : 'cell-w-sm';
      const cellAttr = editable ? ` data-course-cell="${bIdx}:${rIdx}:${cIdx}"` : '';
      return `<td class="${wClass}"${cellAttr} rowspan="${rows}" colspan="${cols}" style="--cell-columns:${cols};vertical-align:${vAlign}${bgStyle}">
        ${(paragraphs || []).map((p) => renderParagraph(p, true)).join('')}${renderImages(urls, '', true)}
      </td>`;
    };

    return (blocks || []).map((block, bIdx) => {
      if (block.type === 'heading') {
        const level = Math.max(1, Math.min(6, parseInt(block.level, 10) || 2));
        const cls = editable ? 'course-heading course-block-editable' : 'course-heading';
        const attr = editable ? ` data-course-block="${bIdx}"` : '';
        return `<h${level} class="${cls}"${attr} data-course-search>${esc(block.text)}</h${level}>`;
      }
      if (block.type === 'paragraph') {
        const cls = editable ? 'course-paragraph course-block-editable' : 'course-paragraph';
        const attr = editable ? ` data-course-block="${bIdx}"` : '';
        return `<div class="${cls}"${attr}>${renderParagraph(block)}</div>`;
      }
      if (block.type === 'table') {
        const colCount = computeCourseTableCols(block.rows);
        const rawW = Array.isArray(block.colWidths) && block.colWidths.length ? block.colWidths : null;
        let colWidths = null;
        if (rawW) {
          const totalCols = Math.max(colCount, rawW.length);
          colWidths = Array.from({ length: totalCols }, (_, i) => Math.max(32, Math.round(rawW[i] || 100)));
        }
        const colgroup = colWidths
          ? `<colgroup>${colWidths.map((w) => `<col style="width:${w}px">`).join('')}</colgroup>`
          : `<colgroup>${Array.from({ length: colCount }, () => '<col>').join('')}</colgroup>`;
        const tblStyle = colWidths
          ? ` style="table-layout:fixed;width:${colWidths.reduce((s, w) => s + w, 0)}px"`
          : '';
        const resizerRow = editable
          ? `<thead class="course-resize-row"><tr>${Array.from({ length: colWidths ? colWidths.length : colCount }, (_, c) =>
              `<th><div class="course-col-resizer" data-bidx="${bIdx}" data-col="${c}" title="拖动调整列宽"></div></th>`
            ).join('')}</tr></thead>`
          : '';
        return `<div class="course-table-wrap" tabindex="0" role="region" aria-label="宽表格">
        <table data-course-table="${bIdx}"${tblStyle}>${colgroup}${resizerRow}<tbody>${block.rows.map((row, rIdx) => `<tr>${row.map((cell, cIdx) => renderCell(bIdx, rIdx, cIdx, cell)).join('')}</tr>`).join('')}</tbody></table>
      </div>`;
      }
      if (block.type === 'outline') {
        const pushFn = (value, w, h) => pushInlineImage(value, w, h, false);
        const outlineKey = `${outlineKeyPrefix || titlePrefix}:${bIdx}`;
        const savedMap = loadJSON(LS_OUTLINE_STATE, {});
        const savedExpanded = Array.isArray(savedMap[outlineKey]) ? new Set(savedMap[outlineKey]) : null;
        const renderNodes = (nodes = [], depth = 0, prefix = '') => (nodes || []).map((n, idx) => {
          const path = prefix ? `${prefix}.${idx}` : String(idx);
          const kids = Array.isArray(n.children) && n.children.length ? n.children : null;
          const isExpanded = kids ? (savedExpanded ? savedExpanded.has(path) : false) : true;
          const noteHtml = Array.isArray(n.note) && n.note.length
            ? `<div class="mubu-note" data-course-search>${courseRuns(n.note, pushFn)}</div>` : '';
          return `<li class="mubu-node${kids ? ' has-children' : ''}${kids && !isExpanded ? ' collapsed' : ''}" data-depth="${depth}" data-npath="${path}">
            <div class="mubu-row">
              ${kids
                ? `<button type="button" class="mubu-toggle" aria-expanded="${isExpanded}" title="折叠/展开">${isExpanded ? '▾' : '▸'}</button>`
                : '<span class="mubu-dot" aria-hidden="true"></span>'}
              <div class="mubu-main">
                <div class="mubu-content" data-course-search>${courseRuns(n.runs || [], pushFn)}</div>
                ${noteHtml}
              </div>
            </div>
            ${kids ? `<ul class="mubu-children">${renderNodes(kids, depth + 1, path)}</ul>` : ''}
          </li>`;
        }).join('');
        return `<div class="mubu-outline" data-outline-block="${bIdx}" data-outline-key="${esc(outlineKey)}">
          <ul class="mubu-list">${renderNodes(block.nodes || [], 0, '')}</ul>
        </div>`;
      }
      return '';
    }).join('');
  }

  function runsToMarkup(runs = []) {
    return (runs || []).map(({ text = '', bold, href }) => {
      const body = bold ? `**${text}**` : text;
      return href ? `[${body}](${href})` : body;
    }).join('');
  }

  function markupToRuns(line) {
    const runs = [];
    const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*/g;
    let last = 0;
    let m;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) runs.push({ text: line.slice(last, m.index) });
      if (m[1] !== undefined) {
        const innerBold = /^\*\*(.+)\*\*$/.exec(m[1]);
        runs.push(innerBold ? { text: innerBold[1], bold: true, href: m[2] } : { text: m[1], href: m[2] });
      } else if (m[3] !== undefined) {
        runs.push({ text: m[3], bold: true });
      }
      last = re.lastIndex;
    }
    if (last < line.length) runs.push({ text: line.slice(last) });
    return runs.length ? runs : (line ? [{ text: line }] : []);
  }

  function computeCourseTableCols(rows = []) {
    const occ = [];
    let maxCols = 1;
    rows.forEach((row, r) => {
      let c = 0;
      (row || []).forEach((cell) => {
        while (occ[r]?.[c]) c++;
        const rs = Math.max(1, parseInt(cell.rowspan, 10) || 1);
        const cs = Math.max(1, parseInt(cell.colspan, 10) || 1);
        for (let dr = 0; dr < rs; dr++) {
          occ[r + dr] = occ[r + dr] || [];
          for (let dc = 0; dc < cs; dc++) occ[r + dr][c + dc] = true;
        }
        c += cs;
        if (c > maxCols) maxCols = c;
      });
    });
    return maxCols;
  }

  function outlineNodesText(nodes = [], out = []) {
    for (const n of nodes || []) {
      const t = (n.runs || []).map((r) => r.text || '').join('').trim();
      const nt = (n.note || []).map((r) => r.text || '').join('').trim();
      if (t) out.push(t);
      if (nt) out.push(nt);
      if (n.children?.length) outlineNodesText(n.children, out);
    }
    return out;
  }

  function courseBlockText(block) {
    const runText = (runs) => (runs || []).map(({ text }) => text).join('');
    if (block.type === 'heading') return block.text || '';
    if (block.type === 'paragraph') return runText(block.runs);
    if (block.type === 'outline') return outlineNodesText(block.nodes).join('\n');
    if (block.type === 'table') return block.rows.flatMap((row) => row.flatMap((cell) =>
      (cell.paragraphs || []).map(({ runs }) => runText(runs))
    )).join('\n');
    return '';
  }

  const MUBU_COLORS = ['', '#d93025', '#1a73e8', '#188038', '#8430ce', '#e37400'];
  const elMubuFloatBar = $('mubu-float-bar');
  const elMubuDockBar = $('mubu-dock-bar');
  let activeInlineOutline = null; // { box, nodeEl, richSecId, bIdx, pathStr, origText, origNote }
  let suppressToggleClickUntil = 0;

  function getVisibleOutlineBoxes() {
    const boxes = [];
    if (activeTabId === 'courses' && !elCourseView.hidden) {
      boxes.push(...elCourseView.querySelectorAll('.mubu-outline'));
    } else if (!elSheetView.hidden) {
      boxes.push(...elSheetView.querySelectorAll('.mubu-outline'));
    }
    return boxes;
  }

  function syncMubuBars() {
    const hasOutline = $('launcher').hidden && getVisibleOutlineBoxes().length > 0;
    const editing = !!activeInlineOutline && canEdit();
    elMubuDockBar.hidden = !editing;
    elMubuFloatBar.hidden = !hasOutline || editing;
    syncMubuDockPosition();
  }

  function syncMubuDockPosition() {
    if (elMubuDockBar.hidden) return;
    const vv = window.visualViewport;
    if (vv) {
      const offset = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
      elMubuDockBar.style.bottom = `${Math.round(offset)}px`;
    } else {
      elMubuDockBar.style.bottom = '0px';
    }
  }
  window.visualViewport?.addEventListener('resize', syncMubuDockPosition);
  window.visualViewport?.addEventListener('scroll', syncMubuDockPosition);

  elMubuDockBar.addEventListener('mousedown', (ev) => ev.preventDefault());
  elMubuDockBar.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-ib-op]');
    if (!btn) return;
    ev.stopPropagation();
    const op = btn.dataset.ibOp;
    if (op === 'done') {
      commitInlineOutline(false);
      const activeEl = document.activeElement;
      deactivateInlineOutline();
      if (activeEl && typeof activeEl.blur === 'function') activeEl.blur();
      window.getSelection?.()?.removeAllRanges();
      return;
    }
    void runInlineOutlineOp(op);
  });

  let outlineSyncTimers = new Map();
  function scheduleOutlineSync(msg, domain) {
    // Immediate local persist without blocking UI/keyboard focus
    if (domain === 'memo') {
      saveJSON(LS_MEMO_DATA, memoData);
      memoPending = true;
      localStorage.setItem(LS_MEMO_PENDING, '1');
    } else if (domain === 'courses') {
      saveJSON(LS_COURSES_DATA, coursesData);
      coursesPending = true;
      localStorage.setItem(LS_COURSES_PENDING, '1');
    } else if (domain === 'interest') {
      saveJSON(LS_INT_DATA, intData);
      intPending = true;
      localStorage.setItem(LS_INT_PENDING, '1');
    } else {
      saveJSON(LS_DATA, entData);
      entPending = true;
      localStorage.setItem(LS_PENDING, '1');
    }
    if (cfg.autoSync === false) {
      setSyncState('pending', '已存本机（自动同步已关，点击同步）');
      return;
    }
    setSyncState('pending', '等待同步…');
    clearTimeout(outlineSyncTimers.get(domain));
    outlineSyncTimers.set(domain, setTimeout(() => {
      outlineSyncTimers.delete(domain);
      void pushCurrentDomain(msg, false, domain, undefined, false);
    }, 1200));
  }

  elMubuFloatBar.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-float-act]');
    if (!btn) return;
    const act = btn.dataset.floatAct;
    const boxes = getVisibleOutlineBoxes();
    if (!boxes.length) return;
    if (act === 'add-root') {
      if (!canEdit()) return;
      const box = boxes[boxes.length - 1];
      if (activeInlineOutline) {
        commitInlineOutline(false);
        deactivateInlineOutline();
      }
      const richBox = box.closest('.rich-doc-box');
      const richSecId = richBox ? (richBox.dataset.richSec || '') : null;
      const bIdx = Number(box.dataset.outlineBlock);
      const target = resolveRichBlockTarget({ richSecId });
      const blk = target?.blocks?.[bIdx];
      if (!blk || blk.type !== 'outline') return;
      snapshotActiveStore(undoLabel('新增大纲节点', target.label));
      blk.nodes ||= [];
      blk.nodes.push({ runs: [{ text: '' }] });
      const newIdx = String(blk.nodes.length - 1);
      target.rerender();
      focusInlineNodeAt(richSecId, bIdx, newIdx);
      scheduleOutlineSync(`新增大纲节点：${target.label}`, target.domain);
      return;
    }
    boxes.forEach((box) => {
      box.querySelectorAll('.mubu-node.has-children').forEach((node) => {
        const depth = Number(node.dataset.depth || 0);
        const collapse = act === 'collapse' || (act === 'level2' && depth >= 1);
        node.classList.toggle('collapsed', collapse);
        const tog = node.querySelector(':scope > .mubu-row > .mubu-toggle');
        if (tog) {
          tog.textContent = collapse ? '▸' : '▾';
          tog.setAttribute('aria-expanded', String(!collapse));
        }
      });
      saveOutlineFoldState(box);
    });
  });

  function saveOutlineFoldState(box) {
    const key = box?.dataset?.outlineKey;
    if (!key) return;
    const expanded = [];
    box.querySelectorAll('.mubu-node.has-children:not(.collapsed)').forEach((n) => {
      if (n.dataset.npath) expanded.push(n.dataset.npath);
    });
    const map = loadJSON(LS_OUTLINE_STATE, {});
    map[key] = expanded;
    saveJSON(LS_OUTLINE_STATE, map);
  }

  function ensureOutlinePathExpanded(outlineKey, pathStr) {
    if (!outlineKey || !pathStr) return;
    const map = loadJSON(LS_OUTLINE_STATE, {});
    const set = new Set(Array.isArray(map[outlineKey]) ? map[outlineKey] : []);
    const parts = pathStr.split('.');
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('.'));
    map[outlineKey] = [...set];
    saveJSON(LS_OUTLINE_STATE, map);
  }

  function locateOutlineNode(nodes, pathStr) {
    const idxs = pathStr.split('.').map(Number);
    let list = nodes;
    let parent = null;
    for (let i = 0; i < idxs.length - 1; i++) {
      parent = list[idxs[i]];
      if (!parent || !Array.isArray(parent.children)) return null;
      list = parent.children;
    }
    const idx = idxs[idxs.length - 1];
    if (!list || idx < 0 || idx >= list.length) return null;
    return { list, idx, node: list[idx], parent, idxs };
  }

  function focusInlineNodeAt(richSecId, bIdx, pathStr, focusNote = false) {
    const scope = richSecId !== null
      ? document.querySelector(`.rich-doc-box[data-rich-sec="${richSecId}"]`)
      : elCourseView;
    const box = scope?.querySelector(`.mubu-outline[data-outline-block="${bIdx}"]`);
    const nodeEl = box?.querySelector(`.mubu-node[data-npath="${pathStr}"]`);
    if (box && nodeEl) activateInlineOutlineNode(box, nodeEl, focusNote);
  }

  function commitInlineOutline(rerender = false) {
    const ctx = activeInlineOutline;
    if (!ctx) return;
    const { nodeEl, richSecId, bIdx, pathStr, origText, origNote } = ctx;
    const contentEl = nodeEl.querySelector(':scope > .mubu-row > .mubu-main > .mubu-content');
    const noteEl = nodeEl.querySelector(':scope > .mubu-row > .mubu-main > .mubu-note');
    const newText = (contentEl?.innerText || '').replace(/\r/g, '').trim();
    const newNote = (noteEl?.innerText || '').replace(/\r/g, '').trim();
    if (newText === origText && newNote === origNote) {
      if (rerender) {
        const target = resolveRichBlockTarget({ richSecId });
        target?.rerender();
      }
      return;
    }
    const target = resolveRichBlockTarget({ richSecId });
    const blk = target?.blocks?.[bIdx];
    const loc = blk ? locateOutlineNode(blk.nodes || [], pathStr) : null;
    if (!loc) return;
    snapshotActiveStore(undoLabel('编辑大纲', target.label));
    const firstRun = (loc.node.runs || [])[0] || {};
    const nextRun = { text: newText };
    if (firstRun.color) nextRun.color = firstRun.color;
    if (firstRun.bold) nextRun.bold = true;
    loc.node.runs = [nextRun];
    if (newNote) loc.node.note = [{ text: newNote }];
    else delete loc.node.note;
    ctx.origText = newText;
    ctx.origNote = newNote;
    if (rerender) target.rerender();
    scheduleOutlineSync(`编辑大纲：${target.label}`, target.domain);
  }

  function deactivateInlineOutline() {
    const ctx = activeInlineOutline;
    if (!ctx) {
      syncMubuBars();
      return;
    }
    activeInlineOutline = null;
    const main = ctx.nodeEl.querySelector(':scope > .mubu-row > .mubu-main');
    const c = main?.querySelector(':scope > .mubu-content');
    const n = main?.querySelector(':scope > .mubu-note');
    if (c) c.contentEditable = 'false';
    if (n) {
      n.contentEditable = 'false';
      if (!n.innerText.trim()) n.remove();
    }
    syncMubuBars();
  }

  async function runInlineOutlineOp(op) {
    const ctx = activeInlineOutline;
    if (!ctx || !canEdit()) return;
    const { box, richSecId, bIdx, pathStr } = ctx;
    const outlineKey = box.dataset.outlineKey || '';
    await commitInlineOutline(false);
    const target = resolveRichBlockTarget({ richSecId });
    const blk = target?.blocks?.[bIdx];
    const loc = blk ? locateOutlineNode(blk.nodes || [], pathStr) : null;
    if (!loc) return;

    if (op === 'note') {
      const main = ctx.nodeEl.querySelector(':scope > .mubu-row > .mubu-main');
      let noteEl = main.querySelector(':scope > .mubu-note');
      if (!noteEl) {
        noteEl = document.createElement('div');
        noteEl.className = 'mubu-note';
        main.appendChild(noteEl);
      }
      noteEl.contentEditable = 'true';
      noteEl.focus();
      return;
    }

    if (op === 'delete') {
      const hasKids = loc.node.children?.length > 0;
      if (hasKids && !confirm('该节点包含子节点，确定一并删除？')) return;
      let prevPath = '';
      if (loc.idx > 0) {
        const p = [...loc.idxs];
        p[p.length - 1] -= 1;
        prevPath = p.join('.');
      } else if (loc.idxs.length > 1) {
        prevPath = loc.idxs.slice(0, -1).join('.');
      } else if (loc.list.length > 1) {
        prevPath = '0';
      }
      snapshotActiveStore(undoLabel('删除大纲节点', target.label));
      loc.list.splice(loc.idx, 1);
      if (loc.parent && !loc.parent.children.length) delete loc.parent.children;
      deactivateInlineOutline();
      target.rerender();
      if (prevPath) focusInlineNodeAt(richSecId, bIdx, prevPath);
      scheduleOutlineSync(`删除大纲节点：${target.label}`, target.domain);
      return;
    }

    snapshotActiveStore(undoLabel('调整大纲', target.label));
    let focusPath = pathStr;

    if (op === 'add-sibling') {
      const fresh = { runs: [{ text: '' }] };
      loc.list.splice(loc.idx + 1, 0, fresh);
      const idxs = [...loc.idxs]; idxs[idxs.length - 1] += 1;
      focusPath = idxs.join('.');
    } else if (op === 'add-child') {
      const fresh = { runs: [{ text: '' }] };
      loc.node.children ||= [];
      loc.node.children.push(fresh);
      ensureOutlinePathExpanded(outlineKey, pathStr);
      focusPath = `${pathStr}.${loc.node.children.length - 1}`;
    } else if (op === 'indent') {
      if (loc.idx === 0) return showToast('上方没有同级节点可降级');
      const prevSib = loc.list[loc.idx - 1];
      loc.list.splice(loc.idx, 1);
      prevSib.children ||= [];
      prevSib.children.push(loc.node);
      const pIdxs = [...loc.idxs]; pIdxs[pIdxs.length - 1] -= 1;
      const pPath = pIdxs.join('.');
      ensureOutlinePathExpanded(outlineKey, pPath);
      focusPath = `${pPath}.${prevSib.children.length - 1}`;
    } else if (op === 'outdent') {
      if (loc.idxs.length <= 1) return showToast('已是顶级节点');
      const parentPath = loc.idxs.slice(0, -1).join('.');
      const pLoc = locateOutlineNode(blk.nodes || [], parentPath);
      if (!pLoc) return;
      loc.list.splice(loc.idx, 1);
      if (!loc.list.length) delete pLoc.node.children;
      pLoc.list.splice(pLoc.idx + 1, 0, loc.node);
      const nIdxs = [...pLoc.idxs]; nIdxs[nIdxs.length - 1] += 1;
      focusPath = nIdxs.join('.');
    } else if (op === 'color') {
      const curColor = (loc.node.runs?.[0]?.color) || '';
      const nextColor = MUBU_COLORS[(MUBU_COLORS.indexOf(curColor) + 1) % MUBU_COLORS.length];
      (loc.node.runs || []).forEach((r) => { if (nextColor) r.color = nextColor; else delete r.color; });
    } else if (op === 'bold') {
      const nextBold = !(loc.node.runs?.[0]?.bold);
      (loc.node.runs || []).forEach((r) => { if (nextBold) r.bold = true; else delete r.bold; });
    }

    deactivateInlineOutline();
    target.rerender();
    focusInlineNodeAt(richSecId, bIdx, focusPath);
    scheduleOutlineSync(`编辑大纲：${target.label}`, target.domain);
  }

  function activateInlineOutlineNode(box, nodeEl, focusNote = false) {
    if (!canEdit()) return;
    if (activeInlineOutline && activeInlineOutline.nodeEl === nodeEl) return;
    if (activeInlineOutline) {
      void commitInlineOutline(false);
      deactivateInlineOutline();
    }
    const richBox = box.closest('.rich-doc-box');
    const richSecId = richBox ? (richBox.dataset.richSec || '') : null;
    const bIdx = Number(box.dataset.outlineBlock);
    const pathStr = nodeEl.dataset.npath;
    const main = nodeEl.querySelector(':scope > .mubu-row > .mubu-main');
    const contentEl = main?.querySelector(':scope > .mubu-content');
    if (!main || !contentEl || !pathStr) return;

    const noteEl = main.querySelector(':scope > .mubu-note');
    const origText = (contentEl.innerText || '').replace(/\r/g, '').trim();
    const origNote = (noteEl?.innerText || '').replace(/\r/g, '').trim();
    contentEl.contentEditable = 'true';
    if (noteEl) noteEl.contentEditable = 'true';

    activeInlineOutline = { box, nodeEl, richSecId, bIdx, pathStr, origText, origNote };
    syncMubuBars();

    const targetEl = (focusNote && noteEl) ? noteEl : contentEl;
    targetEl.focus();
    const sel = window.getSelection();
    if (sel && targetEl.childNodes.length) {
      sel.selectAllChildren(targetEl);
      sel.collapseToEnd();
    }
  }

  // Long-press on left dot/toggle to drag & reorder / nest Mubu outline nodes
  (function initMubuDragReorder() {
    let drag = null;
    function clearDropVisuals() {
      document.querySelectorAll('.mubu-drop-before,.mubu-drop-after,.mubu-drop-child').forEach((el) => {
        el.classList.remove('mubu-drop-before', 'mubu-drop-after', 'mubu-drop-child');
      });
    }
    function startDragHold(e) {
      if (!canEdit()) return;
      const handle = e.target.closest('.mubu-dot, .mubu-toggle');
      if (!handle) return;
      const nodeEl = handle.closest('.mubu-node');
      const box = handle.closest('.mubu-outline');
      if (!nodeEl || !box || !nodeEl.dataset.npath) return;
      const touch = e.type === 'touchstart';
      const pt = touch ? e.touches[0] : e;
      if (!touch && e.button !== 0) return;
      const state = {
        box, nodeEl, srcPath: nodeEl.dataset.npath,
        startX: pt.clientX, startY: pt.clientY,
        active: false, targetNode: null, mode: null, timer: null,
      };
      state.timer = setTimeout(() => {
        state.active = true;
        if (activeInlineOutline) {
          void commitInlineOutline(false);
          deactivateInlineOutline();
        }
        nodeEl.classList.add('mubu-dragging');
        navigator.vibrate?.(15);
      }, 220);
      drag = state;
    }
    function moveDrag(e) {
      if (!drag) return;
      const pt = e.type === 'touchmove' ? e.touches[0] : e;
      if (!pt) return;
      if (!drag.active) {
        if (Math.hypot(pt.clientX - drag.startX, pt.clientY - drag.startY) > 10) {
          clearTimeout(drag.timer);
          drag = null;
        }
        return;
      }
      if (e.cancelable) e.preventDefault();
      clearDropVisuals();
      drag.targetNode = null;
      drag.mode = null;
      const el = document.elementFromPoint(pt.clientX, pt.clientY);
      const row = el?.closest('.mubu-row');
      const cand = row?.closest('.mubu-node');
      if (!cand || cand.closest('.mubu-outline') !== drag.box) return;
      const candPath = cand.dataset.npath || '';
      if (!candPath || candPath === drag.srcPath || candPath.startsWith(`${drag.srcPath}.`)) return;
      const rect = row.getBoundingClientRect();
      const relY = (pt.clientY - rect.top) / Math.max(1, rect.height);
      const dx = pt.clientX - drag.startX;
      let mode;
      if (relY < 0.35) mode = 'before';
      else if (dx >= 28) mode = 'child';
      else mode = 'after';
      drag.targetNode = cand;
      drag.mode = mode;
      cand.classList.add(`mubu-drop-${mode}`);
    }
    async function endDrag() {
      if (!drag) return;
      const st = drag;
      drag = null;
      clearTimeout(st.timer);
      st.nodeEl.classList.remove('mubu-dragging');
      clearDropVisuals();
      if (!st.active) return;
      suppressToggleClickUntil = performance.now() + 350;
      if (!st.targetNode || !st.mode) return;
      const tgtPath = st.targetNode.dataset.npath;
      const richBox = st.box.closest('.rich-doc-box');
      const richSecId = richBox ? (richBox.dataset.richSec || '') : null;
      const bIdx = Number(st.box.dataset.outlineBlock);
      const target = resolveRichBlockTarget({ richSecId });
      const blk = target?.blocks?.[bIdx];
      if (!blk || blk.type !== 'outline') return;
      const srcLoc = locateOutlineNode(blk.nodes || [], st.srcPath);
      const tgtLoc = locateOutlineNode(blk.nodes || [], tgtPath);
      if (!srcLoc || !tgtLoc) return;
      snapshotActiveStore(undoLabel('拖动调整大纲', target.label));
      const [moved] = srcLoc.list.splice(srcLoc.idx, 1);
      if (srcLoc.parent && !srcLoc.parent.children.length) delete srcLoc.parent.children;
      // Re-locate target node object in tree after removal
      const findOwner = (list, targetObj) => {
        const idx = list.indexOf(targetObj);
        if (idx >= 0) return { list, idx };
        for (const n of list) {
          if (n.children?.length) {
            const res = findOwner(n.children, targetObj);
            if (res) return res;
          }
        }
        return null;
      };
      const newTgt = findOwner(blk.nodes || [], tgtLoc.node);
      if (!newTgt) return;
      if (st.mode === 'child') {
        tgtLoc.node.children ||= [];
        tgtLoc.node.children.push(moved);
        // Find path of tgtLoc.node to ensure expanded
        const findPath = (list, obj, pref = '') => {
          for (let i = 0; i < list.length; i++) {
            const p = pref ? `${pref}.${i}` : String(i);
            if (list[i] === obj) return p;
            if (list[i].children?.length) {
              const r = findPath(list[i].children, obj, p);
              if (r) return r;
            }
          }
          return '';
        };
        const p = findPath(blk.nodes || [], tgtLoc.node);
        if (p) ensureOutlinePathExpanded(st.box.dataset.outlineKey || '', p);
      } else if (st.mode === 'before') {
        newTgt.list.splice(newTgt.idx, 0, moved);
      } else {
        newTgt.list.splice(newTgt.idx + 1, 0, moved);
      }
      target.rerender();
      scheduleOutlineSync(`拖动调整大纲：${target.label}`, target.domain);
    }
    document.addEventListener('touchstart', startDragHold, { passive: true });
    document.addEventListener('mousedown', startDragHold);
    window.addEventListener('touchmove', moveDrag, { passive: false });
    window.addEventListener('mousemove', moveDrag);
    window.addEventListener('touchend', endDrag);
    window.addEventListener('touchcancel', endDrag);
    window.addEventListener('mouseup', endDrag);
  })();

  document.addEventListener('keydown', (e) => {
    if (!activeInlineOutline || !canEdit()) return;
    const inContent = e.target.classList?.contains('mubu-content');
    const inNote = e.target.classList?.contains('mubu-note');
    if (!inContent && !inNote) return;
    if (inContent && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void runInlineOutlineOp('add-sibling');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      void runInlineOutlineOp(e.shiftKey ? 'outdent' : 'indent');
    } else if (inContent && e.key === 'Backspace' && !e.target.innerText.trim()) {
      const ctx = activeInlineOutline;
      const target = resolveRichBlockTarget({ richSecId: ctx.richSecId });
      const blk = target?.blocks?.[ctx.bIdx];
      const loc = blk ? locateOutlineNode(blk.nodes || [], ctx.pathStr) : null;
      if (loc && !(loc.node.children?.length)) {
        e.preventDefault();
        void runInlineOutlineOp('delete');
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      void commitInlineOutline(false).then(() => deactivateInlineOutline());
    }
  });

  document.addEventListener('click', async (e) => {
    const toggle = e.target.closest('.mubu-toggle');
    if (toggle) {
      if (performance.now() < suppressToggleClickUntil) return;
      const node = toggle.closest('.mubu-node');
      const box = toggle.closest('.mubu-outline');
      if (!node || !box) return;
      const collapsed = node.classList.toggle('collapsed');
      toggle.textContent = collapsed ? '▸' : '▾';
      toggle.setAttribute('aria-expanded', String(!collapsed));
      saveOutlineFoldState(box);
      return;
    }
    if (e.target.closest('#mubu-dock-bar') || e.target.closest('#mubu-float-bar')) return;
    if (activeInlineOutline && !e.target.closest('.mubu-node[data-npath="' + activeInlineOutline.pathStr + '"] > .mubu-row > .mubu-main')) {
      await commitInlineOutline(false);
      deactivateInlineOutline();
    }
    if (canEdit()) {
      const main = e.target.closest('.mubu-main');
      if (main && !e.target.closest('a')) {
        const nodeEl = main.closest('.mubu-node');
        const box = main.closest('.mubu-outline');
        if (nodeEl && box && nodeEl.dataset.npath) {
          activateInlineOutlineNode(box, nodeEl, !!e.target.closest('.mubu-note'));
        }
      }
    }
  });

  function defaultCourseZoom(course = null) {
    if (window.innerWidth > 768) return 1;
    const c = course || getActiveCourseObj().course;
    if (c) {
      if (c.defaultZoom) return c.defaultZoom;
      const blocks = getCourseActiveBlocks(c);
      if (blocks.length && blocks.every((b) => b.type === 'outline')) return 1;
    }
    return 0.5;
  }

  let renderedCourse;
  let courseImageObserver;
  const courseImageUrls = new Set();
  let courseZoom = defaultCourseZoom();

  function applyCourseZoom(val) {
    courseZoom = Math.max(0.25, Math.min(2.5, Math.round(val * 100) / 100));
    const stage = elCourseView.querySelector('.course-zoom-stage');
    if (stage) stage.style.zoom = String(courseZoom);
    let bar = document.getElementById('course-zoom-bar');
    const baseZoom = defaultCourseZoom();
    if (Math.abs(courseZoom - baseZoom) <= 0.02 || activeTabId !== 'courses') {
      if (bar) bar.hidden = true;
    } else {
      if (!bar) {
        bar = document.createElement('button');
        bar.id = 'course-zoom-bar';
        bar.type = 'button';
        bar.className = 'course-zoom-bar';
        bar.addEventListener('click', () => applyCourseZoom(defaultCourseZoom()));
        document.body.appendChild(bar);
      }
      bar.textContent = `${Math.round(courseZoom * 100)}% · 复位`;
      bar.hidden = false;
    }
  }

  function clearCourseView() {
    courseImageObserver?.disconnect();
    for (const url of courseImageUrls) URL.revokeObjectURL(url);
    courseImageUrls.clear();
    elCourseView.replaceChildren();
    renderedCourse = undefined;
    applyCourseZoom(defaultCourseZoom());
  }

  function getActiveCourseObj() {
    const cat = courseCategories().find(({ id }) => id === activeCourseCategoryId);
    const course = cat?.courses.find(({ id }) => id === activeCourseId);
    return { cat, course };
  }

  function renderCourse(course, force = false) {
    const activeSec = getCourseActiveSection(course);
    const renderKey = course ? `${course.id}:${activeSec?.id || ''}` : null;
    if (!force && renderedCourse === renderKey) return;
    const prevZoom = renderedCourse === renderKey ? courseZoom : defaultCourseZoom();
    clearCourseView();
    renderedCourse = renderKey;
    if (!course) {
      elCourseView.innerHTML = '<p class="sheet-empty">暂无课程资料，可从云端同步、导入 JSON 或切换编辑模式新增课程。</p>';
      return;
    }

    const images = [];
    const blocks = getCourseActiveBlocks(course);
    const isFav = favorites.some((f) => f.tabId === 'courses' && f.groupId === activeCourseCategoryId && f.sheetId === course.id);
    const bodyHtml = buildRichBlocksHtml(blocks, course.name, images, true, `c:${course.id}:${activeSec?.id || ''}`);

    const editBarHtml = `<div class="course-edit-bar">
      <button type="button" class="secondary-btn" data-course-add="heading">+ 小节标题</button>
      <button type="button" class="secondary-btn" data-course-add="paragraph">+ 段落/图片</button>
      <button type="button" class="secondary-btn" data-course-add="table">+ 新建表格</button>
      <button type="button" class="secondary-btn" data-course-fav>${isFav ? '★ 已收藏' : '☆ 收藏课程'}</button>
    </div>`;

    elCourseView.innerHTML = `<div class="course-zoom-stage">${bodyHtml}${editBarHtml}</div>`;
    applyCourseZoom(prevZoom);
    syncMubuBars();

    const location = currentMediaLocation();
    const loadImage = async (button) => {
      const { url } = images[Number(button.dataset.courseImage)];
      const cached = await readCachedMedia(url, 'image', location) || await cacheMedia(url, 'image', location);
      if (!button.isConnected) return;
      const src = cached ? URL.createObjectURL(cached) : url;
      if (cached) courseImageUrls.add(src);
      button.firstElementChild.src = src;
    };
    courseImageObserver = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        void loadImage(entry.target);
      }
    }, { rootMargin: '300px' });
    elCourseView.onclick = (event) => {
      const imgBtn = event.target.closest('[data-course-image]');
      if (imgBtn) {
        const index = Number(imgBtn.dataset.courseImage);
        const { url, caption } = images[index];
        openLightbox(url, caption, images, index);
        return;
      }
      if (!canEdit()) return;
      const addBtn = event.target.closest('[data-course-add]');
      if (addBtn) {
        openCourseBlockModal({ mode: 'new', type: addBtn.dataset.courseAdd });
        return;
      }
      if (event.target.closest('[data-course-fav]')) {
        toggleCurrentCourseFavorite();
        return;
      }
      if (event.target.closest('a, .course-col-resizer')) return;
      const cellEl = event.target.closest('[data-course-cell]');
      if (cellEl) {
        const [bIdx, rIdx, cIdx] = cellEl.dataset.courseCell.split(':').map(Number);
        openCourseBlockModal({ mode: 'cell', bIdx, rIdx, cIdx });
        return;
      }
      const blkEl = event.target.closest('[data-course-block]');
      if (blkEl) {
        openCourseBlockModal({ mode: 'block', bIdx: Number(blkEl.dataset.courseBlock) });
      }
    };
    elCourseView.querySelectorAll('[data-course-image]').forEach((button) => courseImageObserver.observe(button));
  }

  function renderCoursesTab() {
    elSheetView.hidden = elQuotesView.hidden = elFab.hidden = true;
    const categories = courseCategories();
    const category = categories.find(({ id }) => id === activeCourseCategoryId) || categories[0];
    const course = category?.courses.find(({ id }) => id === activeCourseId) || category?.courses[0];
    activeCourseCategoryId = category?.id || '';
    activeCourseId = course?.id || '';
    const sections = course?.sections || [];
    const activeSec = sections.find((s) => s.id === activeCourseSectionId) || sections[0] || null;
    activeCourseSectionId = activeSec?.id || '';
    updateTabHeaderUI();
    updateGroupSwitcherVisibility();
    elActiveGroupTitle.textContent = course?.name || '选课';
    elGroupSwitchBtn.title = course?.name || '切换课程';
    elGroupDropdown.classList.add('is-course-dropdown');
    elGroupDropdownList.hidden = $('btn-add-group').hidden = true;
    $('course-menu').hidden = false;
    elSheetStrip.hidden = !sections.length;
    if (sections.length) {
      elSheetStrip.innerHTML = sections.map((s) =>
        `<button type="button" class="sheet-pill${s.id === activeCourseSectionId ? ' active' : ''}" data-csec="${esc(s.id)}">${esc(s.title)}</button>`
      ).join('') + (isEditMode ? `<button type="button" class="sheet-pill sheet-pill-add" id="btn-add-csec" title="新增子表">+</button>` : '');
      elSheetStrip.querySelectorAll('[data-csec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.dataset.csec;
          if (sid === activeCourseSectionId) {
            if (!canEdit()) return;
            const sec = sections.find((x) => x.id === sid);
            if (!sec) return;
            const nextTitle = prompt('重命名子表（留空删除该子表）：', sec.title);
            if (nextTitle === null) return;
            const trimmed = nextTitle.trim();
            if (!trimmed) {
              if (sections.length <= 1) { showToast('至少保留一个子表'); return; }
              if (!confirm(`确定删除子表「${sec.title}」？`)) return;
              snapshotActiveStore(undoLabel('删除课程子表', sec.title));
              course.sections = sections.filter((x) => x.id !== sid);
              activeCourseSectionId = course.sections[0]?.id || '';
              renderCoursesTab();
              void pushCurrentDomain(`删除课程子表：${course.name}/${sec.title}`, false, 'courses');
              return;
            }
            if (trimmed !== sec.title) {
              snapshotActiveStore(undoLabel('重命名课程子表', trimmed));
              sec.title = trimmed;
              renderCoursesTab();
              void pushCurrentDomain(`重命名课程子表：${course.name}/${trimmed}`, false, 'courses');
            }
            return;
          }
          activeCourseSectionId = sid;
          renderCoursesTab();
          window.scrollTo({ top: 0, behavior: 'instant' });
        });
      });
      $('btn-add-csec')?.addEventListener('click', () => {
        if (!canEdit()) return;
        const title = prompt('新增子表名称：', '');
        if (!title || !title.trim()) return;
        const newSec = { id: `csec-${uid()}`, title: title.trim(), blocks: [] };
        snapshotActiveStore(undoLabel('新增课程子表', newSec.title));
        course.sections.push(newSec);
        activeCourseSectionId = newSec.id;
        renderCoursesTab();
        void pushCurrentDomain(`新增课程子表：${course.name}/${newSec.title}`, false, 'courses');
      });
    }
    renderCourseMenu(activeCourseCategoryId);
    renderCourse(course || null);
    applySearch();
  }

  function growthGroups() {
    return growthData?.groups || [];
  }

  let activeGrowthSheetId = '';
  let vaultSession = null; // { sheetId, key, saltBytes, items }
  let docVaultSession = null; // { sheetId, key, saltBytes, mediaKey, mediaKeyB64, sections }
  const encBlobCache = new Map();
  let vaultEditId = null;
  let vaultFilterText = '';

  function lockVault() {
    vaultSession = null;
    vaultFilterText = '';
  }

  function lockDocVault() {
    docVaultSession = null;
    encBlobCache.clear();
  }

  async function importRawAesKey(rawBytes) {
    return crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async function encryptFileWithMediaKey(file, mediaKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const mimeBytes = new TextEncoder().encode(file.type || 'image/jpeg');
    const rawBuf = new Uint8Array(await file.arrayBuffer());
    const payload = new Uint8Array(1 + mimeBytes.length + rawBuf.length);
    payload[0] = Math.min(255, mimeBytes.length);
    payload.set(mimeBytes.slice(0, 255), 1);
    payload.set(rawBuf, 1 + payload[0]);
    const ctBuf = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, mediaKey, payload));
    const out = new Uint8Array(12 + ctBuf.length);
    out.set(iv, 0);
    out.set(ctBuf, 12);
    return new File([out], `${uid()}.enc`, { type: 'application/octet-stream' });
  }

  async function fetchDecryptedBlob(url, mediaKey) {
    const cleanUrl = url.split('#')[0];
    if (encBlobCache.has(cleanUrl)) return encBlobCache.get(cleanUrl);
    const resp = await fetch(cleanUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const bytes = new Uint8Array(await resp.arrayBuffer());
    const iv = bytes.slice(0, 12);
    const ct = bytes.slice(12);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, mediaKey, ct));
    const mimeLen = plain[0];
    const mime = new TextDecoder().decode(plain.slice(1, 1 + mimeLen)) || 'image/jpeg';
    const blob = new Blob([plain.slice(1 + mimeLen)], { type: mime });
    encBlobCache.set(cleanUrl, blob);
    return blob;
  }

  function defaultDocsSections() {
    const mkRow = (id, cols) => ({
      id,
      isHeader: false,
      cells: cols.map((text, colIdx) => ({ id: `${id}_c${colIdx}`, colIdx, text })),
      note: '',
      videoUrl: '',
    });
    return [
      {
        id: 'pf_doc_cards',
        title: '银行卡',
        table: {
          mode: 'grid',
          colCount: 4,
          minWidth: 700,
          headers: ['银行', '卡号', '开户行', '备注'],
          colWidths: ['16%', '28%', '32%', '24%'],
          rows: [mkRow('dc_1', ['', '', '', ''])],
        },
      },
      {
        id: 'pf_doc_ids',
        title: '证件号',
        table: {
          mode: 'grid',
          colCount: 4,
          minWidth: 700,
          headers: ['证件', '号码', '有效期', '备注'],
          colWidths: ['20%', '34%', '22%', '24%'],
          rows: [
            mkRow('di_1', ['身份证', '', '', '']),
            mkRow('di_2', ['护照', '', '', '']),
            mkRow('di_3', ['港澳通行证', '', '', '']),
            mkRow('di_4', ['台湾通行证', '', '', '']),
          ],
        },
      },
      {
        id: 'pf_doc_photos',
        title: '证件照片',
        table: {
          mode: 'grid',
          colCount: 4,
          minWidth: 700,
          mediaCol: 2,
          headers: ['证件', '说明', '图片', '备注'],
          colWidths: ['22%', '28%', '14%', '36%'],
          rows: [
            mkRow('dp_1', ['学生证', '', '', '']),
            mkRow('dp_2', ['毕业证', '', '', '']),
            mkRow('dp_3', ['学位证', '', '', '']),
            mkRow('dp_4', ['身份证', '', '', '']),
          ],
        },
      },
    ];
  }

  function renderEncryptedSheetView(grp, sheet) {
    if (!window.crypto?.subtle) {
      elGrowthView.hidden = false;
      elSheetView.hidden = true;
      elGrowthView.innerHTML = '<div class="vault-lock-card"><h3>🔒 当前环境不支持加密</h3><p class="vault-lock-hint">需要 HTTPS 安全上下文才能启用本地 AES-256-GCM 加密。</p></div>';
      return;
    }
    if (!sheet.vault) {
      elGrowthView.hidden = false;
      elSheetView.hidden = true;
      elGrowthView.innerHTML = `<div class="vault-lock-card">
        <h3>🔐 初始化加密证件库</h3>
        <p class="vault-lock-hint">银行卡、证件号及上传的证件照片均采用本地 <b>AES-256-GCM</b> 端到端加密（照片加密为乱码后上传云端），请牢记主密码。</p>
        <form class="vault-lock-form" id="doc-vault-init-form">
          <input type="password" id="dv-init-p1" required minlength="4" placeholder="设置主密码（至少 4 位，可与账号相同）" />
          <input type="password" id="dv-init-p2" required minlength="4" placeholder="再次输入确认主密码" />
          <p class="vault-error" id="dv-err" hidden></p>
          <button type="submit" class="primary-btn">创建并解锁证件库</button>
        </form>
      </div>`;
      $('doc-vault-init-form').onsubmit = async (e) => {
        e.preventDefault();
        const p1 = $('dv-init-p1').value;
        const p2 = $('dv-init-p2').value;
        const err = $('dv-err');
        if (p1.length < 4) { err.textContent = '主密码至少 4 位'; err.hidden = false; return; }
        if (p1 !== p2) { err.textContent = '两次输入的密码不一致'; err.hidden = false; return; }
        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const key = await vaultDeriveKey(p1, saltBytes);
        const mediaKeyRaw = crypto.getRandomValues(new Uint8Array(32));
        const mediaKey = await importRawAesKey(mediaKeyRaw);
        const mediaKeyB64 = bytesToB64(mediaKeyRaw);
        docVaultSession = { sheetId: sheet.id, key, saltBytes, mediaKey, mediaKeyB64, sections: defaultDocsSections() };
        await pushCurrentDomain('初始化加密证件库', false, 'growth');
        renderGrowthTab();
        showToast('加密证件库已创建并解锁');
      };
      return;
    }

    if (!docVaultSession || docVaultSession.sheetId !== sheet.id) {
      elGrowthView.hidden = false;
      elSheetView.hidden = true;
      elGrowthView.innerHTML = `<div class="vault-lock-card">
        <h3>🔒 加密证件库已锁定</h3>
        <p class="vault-lock-hint">请输入主密码解锁查看银行卡、证件号与加密证件照片。</p>
        <form class="vault-lock-form" id="doc-vault-unlock-form">
          <input type="password" id="dv-unlock-pw" required placeholder="输入主密码" autocomplete="current-password" />
          <p class="vault-error" id="dv-err" hidden></p>
          <button type="submit" class="primary-btn">解锁</button>
        </form>
      </div>`;
      const pwInput = $('dv-unlock-pw');
      setTimeout(() => pwInput?.focus(), 30);
      $('doc-vault-unlock-form').onsubmit = async (e) => {
        e.preventDefault();
        const err = $('dv-err');
        err.hidden = true;
        try {
          const dec = await vaultDecrypt(sheet.vault, pwInput.value);
          const payload = dec.items || {};
          const mediaKeyRaw = payload.mediaKey ? b64ToBytes(payload.mediaKey) : crypto.getRandomValues(new Uint8Array(32));
          const mediaKey = await importRawAesKey(mediaKeyRaw);
          docVaultSession = {
            sheetId: sheet.id,
            key: dec.key,
            saltBytes: dec.saltBytes,
            mediaKey,
            mediaKeyB64: payload.mediaKey || bytesToB64(mediaKeyRaw),
            sections: Array.isArray(payload.sections) ? payload.sections : defaultDocsSections(),
          };
          renderGrowthTab();
        } catch {
          err.textContent = '主密码错误，请重试';
          err.hidden = false;
          pwInput.select();
        }
      };
      return;
    }

    elGrowthView.hidden = true;
    elSheetView.hidden = false;
    renderSheet(sheet);
  }

  function bytesToB64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function vaultDeriveKey(password, saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  }

  async function vaultEncrypt(items, key, saltBytes) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(items));
    const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
    return { v: 1, salt: bytesToB64(saltBytes), iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ctBuf)) };
  }

  async function vaultDecrypt(vaultObj, password) {
    const saltBytes = b64ToBytes(vaultObj.salt);
    const iv = b64ToBytes(vaultObj.iv);
    const ct = b64ToBytes(vaultObj.ct);
    const key = await vaultDeriveKey(password, saltBytes);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    const items = JSON.parse(new TextDecoder().decode(plainBuf));
    return { key, saltBytes, items: Array.isArray(items) ? items : [] };
  }

  function getActiveGrowthSheet(grp) {
    if (!grp?.sheets?.length) return null;
    return grp.sheets.find((s) => s.id === activeGrowthSheetId) || grp.sheets[0];
  }

  function getActiveGrowthEntries(grp) {
    const sh = getActiveGrowthSheet(grp);
    if (sh) return sh.type === 'vault' ? [] : (sh.entries ||= []);
    return grp ? (grp.entries ||= []) : [];
  }

  async function persistVaultSession(grp, sheet, msg) {
    if (!vaultSession || vaultSession.sheetId !== sheet.id) return;
    sheet.vault = await vaultEncrypt(vaultSession.items, vaultSession.key, vaultSession.saltBytes);
    renderGrowthTab();
    await pushCurrentDomain(msg, false, 'growth');
  }

  function renderVaultView(grp, sheet) {
    if (!window.crypto?.subtle) {
      elGrowthView.innerHTML = '<div class="vault-lock-card"><h3>🔒 当前环境不支持加密</h3><p class="vault-lock-hint">需要 HTTPS 安全上下文才能启用本地 AES-256-GCM 加密。</p></div>';
      return;
    }
    if (!sheet.vault) {
      elGrowthView.innerHTML = `<div class="vault-lock-card">
        <h3>🔐 初始化账号保险箱</h3>
        <p class="vault-lock-hint">采用本地 <b>AES-256-GCM</b> 加密，只有密文会同步到云端，AI 和仓库都无法看到明文密码。请牢记主密码，忘记后无法找回。</p>
        <form class="vault-lock-form" id="vault-init-form">
          <input type="password" id="vault-init-p1" required minlength="4" placeholder="设置主密码（至少 4 位）" />
          <input type="password" id="vault-init-p2" required minlength="4" placeholder="再次输入确认主密码" />
          <p class="vault-error" id="vault-err" hidden></p>
          <button type="submit" class="primary-btn">创建并解锁保险箱</button>
        </form>
      </div>`;
      $('vault-init-form').onsubmit = async (e) => {
        e.preventDefault();
        const p1 = $('vault-init-p1').value;
        const p2 = $('vault-init-p2').value;
        const err = $('vault-err');
        if (p1.length < 4) { err.textContent = '主密码至少 4 位'; err.hidden = false; return; }
        if (p1 !== p2) { err.textContent = '两次输入的密码不一致'; err.hidden = false; return; }
        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const key = await vaultDeriveKey(p1, saltBytes);
        vaultSession = { sheetId: sheet.id, key, saltBytes, items: [] };
        await persistVaultSession(grp, sheet, '初始化账号保险箱');
        showToast('账号保险箱已创建并解锁');
      };
      return;
    }

    if (!vaultSession || vaultSession.sheetId !== sheet.id) {
      elGrowthView.innerHTML = `<div class="vault-lock-card">
        <h3>🔒 账号保险箱已锁定</h3>
        <p class="vault-lock-hint">请输入主密码解锁查看与管理你的账号密码。</p>
        <form class="vault-lock-form" id="vault-unlock-form">
          <input type="password" id="vault-unlock-pw" required placeholder="输入主密码" autocomplete="current-password" />
          <p class="vault-error" id="vault-err" hidden></p>
          <button type="submit" class="primary-btn">解锁</button>
        </form>
      </div>`;
      const pwInput = $('vault-unlock-pw');
      setTimeout(() => pwInput?.focus(), 30);
      $('vault-unlock-form').onsubmit = async (e) => {
        e.preventDefault();
        const err = $('vault-err');
        err.hidden = true;
        try {
          const dec = await vaultDecrypt(sheet.vault, pwInput.value);
          vaultSession = { sheetId: sheet.id, ...dec };
          renderGrowthTab();
        } catch {
          err.textContent = '主密码错误，请重试';
          err.hidden = false;
          pwInput.select();
        }
      };
      return;
    }

    const q = vaultFilterText.trim().toLowerCase();
    const list = q
      ? vaultSession.items.filter((it) => [it.site, it.user, it.note].join(' ').toLowerCase().includes(q))
      : vaultSession.items;

    const cardsHtml = list.length
      ? list.map((it) => `<div class="vault-card" data-vault-id="${esc(it.id)}">
          <div class="vault-card-head">
            <span class="vault-site">${esc(it.site || '未命名平台')}</span>
            <button type="button" class="vault-mini-btn" data-vault-edit="${esc(it.id)}">编辑</button>
          </div>
          ${it.user ? `<div class="vault-field">
            <span class="vault-field-label">账号</span>
            <span class="vault-field-val">${esc(it.user)}</span>
            <button type="button" class="vault-mini-btn" data-vault-copy="${esc(it.user)}">复制</button>
          </div>` : ''}
          ${it.pass ? `<div class="vault-field">
            <span class="vault-field-label">密码</span>
            <span class="vault-field-val" data-vault-pw="${esc(it.pass)}" data-shown="0">••••••••</span>
            <button type="button" class="vault-mini-btn" data-vault-toggle>👁</button>
            <button type="button" class="vault-mini-btn" data-vault-copy="${esc(it.pass)}">复制</button>
          </div>` : ''}
          ${it.note ? `<div class="vault-note">${esc(it.note)}</div>` : ''}
        </div>`).join('')
      : `<p class="sheet-empty">${q ? '没有匹配的账号' : '保险箱已解锁，点击「+ 新增」或「批量导入」添加你的账号密码。'}</p>`;

    elGrowthView.innerHTML = `<div class="vault-toolbar">
      <input type="search" class="vault-filter" id="vault-filter-input" value="${esc(vaultFilterText)}" placeholder="筛选…" />
      <button type="button" class="primary-btn" id="btn-vault-add">+ 新增</button>
      <button type="button" class="secondary-btn" id="btn-vault-import">批量导入</button>
      <button type="button" class="secondary-btn" id="btn-vault-passwd">改密码</button>
    </div>
    <div class="vault-list">${cardsHtml}</div>`;

    $('vault-filter-input').oninput = (e) => {
      vaultFilterText = e.target.value;
      renderGrowthTab();
      const inp = $('vault-filter-input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    };
    $('btn-vault-add').onclick = () => openVaultEntryModal(null);
    $('btn-vault-import').onclick = () => {
      $('vi-text').value = '';
      $('vault-import-modal').hidden = false;
      $('vi-text').focus();
    };
    $('btn-vault-passwd').onclick = () => {
      $('vp-new1').value = '';
      $('vp-new2').value = '';
      $('vault-passwd-modal').hidden = false;
      $('vp-new1').focus();
    };
    elGrowthView.onclick = (e) => {
      const editBtn = e.target.closest('[data-vault-edit]');
      if (editBtn) { openVaultEntryModal(editBtn.dataset.vaultEdit); return; }
      const copyBtn = e.target.closest('[data-vault-copy]');
      if (copyBtn) {
        const val = copyBtn.dataset.vaultCopy;
        navigator.clipboard?.writeText(val).then(() => showToast('已复制到剪贴板')).catch(() => showToast('复制失败'));
        return;
      }
      const togBtn = e.target.closest('[data-vault-toggle]');
      if (togBtn) {
        const span = togBtn.closest('.vault-field')?.querySelector('[data-vault-pw]');
        if (!span) return;
        const show = span.dataset.shown !== '1';
        span.dataset.shown = show ? '1' : '0';
        span.textContent = show ? span.dataset.vaultPw : '••••••••';
        togBtn.textContent = show ? '🙈' : '👁';
      }
    };
  }

  function openVaultEntryModal(entryId) {
    if (!vaultSession) return;
    const item = entryId ? vaultSession.items.find((x) => x.id === entryId) : null;
    vaultEditId = item?.id || null;
    $('ve-modal-title').textContent = item ? '编辑账号' : '新增账号';
    $('ve-site').value = item?.site || '';
    $('ve-user').value = item?.user || '';
    $('ve-pass').value = item?.pass || '';
    $('ve-note').value = item?.note || '';
    $('ve-delete').hidden = !item;
    $('vault-entry-modal').hidden = false;
    $('ve-site').focus();
  }

  $('vault-entry-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    const sheet = getActiveGrowthSheet(grp);
    if (!vaultSession || !sheet || vaultSession.sheetId !== sheet.id) return;
    const site = $('ve-site').value.trim();
    if (!site) return;
    const user = $('ve-user').value.trim();
    const pass = $('ve-pass').value;
    const note = $('ve-note').value.trim();
    const existing = vaultEditId ? vaultSession.items.find((x) => x.id === vaultEditId) : null;
    if (existing) {
      Object.assign(existing, { site, user, pass, note });
    } else {
      vaultSession.items.push({ id: `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, site, user, pass, note });
    }
    closeModal($('vault-entry-modal'));
    await persistVaultSession(grp, sheet, `${existing ? '更新' : '新增'}加密账号`);
    showToast('已加密保存');
  });

  $('ve-delete').addEventListener('click', async () => {
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    const sheet = getActiveGrowthSheet(grp);
    if (!vaultSession || !sheet || !vaultEditId) return;
    if (!confirm('确定删除这条账号记录？')) return;
    vaultSession.items = vaultSession.items.filter((x) => x.id !== vaultEditId);
    closeModal($('vault-entry-modal'));
    await persistVaultSession(grp, sheet, '删除加密账号');
    showToast('已删除');
  });

  $('vault-import-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    const sheet = getActiveGrowthSheet(grp);
    if (!vaultSession || !sheet || vaultSession.sheetId !== sheet.id) return;
    const lines = $('vi-text').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    lines.forEach((line) => {
      let parts;
      if (line.includes('\t')) parts = line.split('\t').map((s) => s.trim());
      else if (line.includes('|')) parts = line.split('|').map((s) => s.trim());
      else if (line.includes(',') || line.includes('，')) parts = line.split(/[,，]/).map((s) => s.trim());
      else parts = line.split(/\s+/);
      const site = parts[0] || '';
      if (!site) return;
      const user = parts[1] || '';
      const pass = parts[2] || '';
      const note = parts.slice(3).join(' ');
      vaultSession.items.push({
        id: `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        site, user, pass, note,
      });
      added++;
    });
    if (!added) { showToast('未解析到有效行'); return; }
    closeModal($('vault-import-modal'));
    await persistVaultSession(grp, sheet, `批量导入 ${added} 条加密账号`);
    showToast(`已加密导入 ${added} 条账号`);
  });

  $('vault-passwd-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    const sheet = getActiveGrowthSheet(grp);
    if (!vaultSession || !sheet || vaultSession.sheetId !== sheet.id) return;
    const p1 = $('vp-new1').value;
    const p2 = $('vp-new2').value;
    if (p1.length < 4) { showToast('主密码至少 4 位'); return; }
    if (p1 !== p2) { showToast('两次输入的密码不一致'); return; }
    const newSalt = crypto.getRandomValues(new Uint8Array(16));
    const newKey = await vaultDeriveKey(p1, newSalt);
    vaultSession.key = newKey;
    vaultSession.saltBytes = newSalt;
    closeModal($('vault-passwd-modal'));
    await persistVaultSession(grp, sheet, '修改账号保险箱主密码');
    showToast('主密码已更新并重新加密');
  });

  function renderGrowthTab() {
    elSheetView.hidden = elQuotesView.hidden = elCourseView.hidden = elFab.hidden = true;
    elGrowthView.hidden = false;
    if (activeInlineOutline) deactivateInlineOutline();
    syncMubuBars();
    if (!growthData) {
      growthData = {
        version: 1,
        updatedAt: '',
        groups: [
          { id: 'grow_reflect', title: '自我反思', entries: [] },
          { id: 'grow_social', title: '社交技巧', entries: [] },
          { id: 'grow_speech', title: '说话技巧', entries: [] },
        ],
      };
    }
    const groups = growthGroups();
    const grp = groups.find((g) => g.id === activeGrowthGroupId) || groups[0];
    activeGrowthGroupId = grp?.id || '';
    updateTabHeaderUI();
    updateGroupSwitcherVisibility();
    elGroupSwitchBtn.title = '切换成长分组';
    renderGroupDropdown({ groups }, grp);

    const activeSheet = getActiveGrowthSheet(grp);
    if (grp?.sheets?.length) {
      activeGrowthSheetId = activeSheet.id;
      elSheetStrip.hidden = false;
      elSheetStrip.innerHTML = grp.sheets.map((s) => `<button type="button" class="sheet-pill${s.id === activeSheet.id ? ' active' : ''}" data-growth-sheet="${esc(s.id)}">${(s.type === 'vault' || s.type === 'encrypted-sheet') ? '🔒 ' : ''}${esc(s.title)}</button>`).join('');
      elSheetStrip.querySelectorAll('[data-growth-sheet]').forEach((btn) => {
        btn.onclick = () => {
          const nextId = btn.dataset.growthSheet;
          if (nextId === activeGrowthSheetId) return;
          if (vaultSession && vaultSession.sheetId !== nextId) lockVault();
          if (docVaultSession && docVaultSession.sheetId !== nextId) lockDocVault();
          activeGrowthSheetId = nextId;
          renderGrowthTab();
        };
      });
    } else {
      activeGrowthSheetId = '';
      elSheetStrip.hidden = true;
      elSheetStrip.innerHTML = '';
      if (vaultSession) lockVault();
      if (docVaultSession) lockDocVault();
    }

    if (activeSheet?.type === 'vault') {
      if (docVaultSession) lockDocVault();
      elSearchStatus.classList.remove('show');
      renderVaultView(grp, activeSheet);
      return;
    }

    if (activeSheet?.type === 'encrypted-sheet') {
      if (vaultSession) lockVault();
      elSearchStatus.classList.remove('show');
      renderEncryptedSheetView(grp, activeSheet);
      return;
    }

    if (activeSheet && Array.isArray(activeSheet.sections)) {
      if (vaultSession) lockVault();
      if (docVaultSession) lockDocVault();
      elGrowthView.hidden = true;
      elSheetView.hidden = false;
      renderSheet(activeSheet);
      return;
    }

    if (vaultSession) lockVault();
    if (docVaultSession) lockDocVault();
    const q = elSearchInput.value.trim().toLowerCase();
    const entries = getActiveGrowthEntries(grp);
    const filtered = q
      ? entries.filter((e) => [e.title, e.content, e.takeaway, (e.tags || []).join(' ')].join(' ').toLowerCase().includes(q))
      : entries;

    elSearchStatus.classList.toggle('show', !!q && searchScope !== 'global');
    if (q && searchScope !== 'global') {
      elSearchStatus.textContent = filtered.length ? `当前分组找到 ${filtered.length} 条记录` : '当前分组无匹配';
    }

    const cardsHtml = filtered.length
      ? filtered.map((entry) => {
          const tags = (entry.tags || []).filter(Boolean);
          return `<article class="growth-card" data-growth-entry="${esc(entry.id)}">
            <div class="growth-card-head">
              <h3 class="growth-card-title">${esc(entry.title || '未命名')}</h3>
              ${entry.date ? `<span class="growth-card-date">${esc(entry.date)}</span>` : ''}
            </div>
            ${tags.length ? `<div class="growth-tags">${tags.map((t) => `<span class="growth-tag">${esc(t)}</span>`).join('')}</div>` : ''}
            ${entry.content ? `<p class="growth-card-body">${esc(entry.content)}</p>` : ''}
            ${entry.takeaway ? `<div class="growth-takeaway">${esc(entry.takeaway)}</div>` : ''}
          </article>`;
        }).join('')
      : `<p class="sheet-empty">${q ? '没有匹配的记录' : '这里还没有记录，切换到「编辑」模式即可新增你的反思或技巧卡片。'}</p>`;

    const isProfile = grp?.id === 'grow_profile';
    const labelTitle = activeSheet ? `${grp.title} · ${activeSheet.title}` : (grp?.title || '成长');
    const toolbarHtml = isProfile
      ? `<div class="growth-toolbar course-edit-only" style="justify-content:flex-end">
          <button type="button" class="primary-btn" id="btn-add-growth-entry">+ 新增条目</button>
        </div>`
      : `<div class="growth-toolbar">
          <span class="growth-count">${esc(labelTitle)} · 共 ${entries.length} 条</span>
          <button type="button" class="primary-btn course-edit-only" id="btn-add-growth-entry">+ 新增笔记</button>
        </div>`;
    elGrowthView.innerHTML = `${toolbarHtml}${cardsHtml}`;

    const addBtn = $('btn-add-growth-entry');
    if (addBtn) addBtn.onclick = () => openGrowthModal(null);
    elGrowthView.onclick = (e) => {
      if (!canEdit()) return;
      const card = e.target.closest('[data-growth-entry]');
      if (card) openGrowthModal(card.dataset.growthEntry);
    };
  }

  let growthEditId = null;
  function openGrowthModal(entryId) {
    if (!canEdit()) return;
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    if (!grp) return;
    const list = getActiveGrowthEntries(grp);
    const entry = entryId ? list.find((e) => e.id === entryId) : null;
    growthEditId = entry?.id || null;
    $('gr-modal-title').textContent = entry ? '编辑笔记' : `新增「${grp.title}」笔记`;
    $('gr-title').value = entry?.title || '';
    $('gr-date').value = entry?.date || new Date().toISOString().slice(0, 10);
    $('gr-tags').value = (entry?.tags || []).join(' ');
    $('gr-content').value = entry?.content || '';
    $('gr-takeaway').value = entry?.takeaway || '';
    $('gr-delete').hidden = !entry;
    $('growth-modal').hidden = false;
    $('gr-title').focus();
  }

  let growthGroupEditId = null;
  function openGrowthGroupModal(groupId = null) {
    if (!canEdit()) return;
    const grp = groupId ? growthGroups().find((g) => g.id === groupId) : null;
    growthGroupEditId = grp?.id || null;
    $('gg-modal-title').textContent = grp ? '编辑成长分组' : '新增成长分组';
    $('gg-title').value = grp?.title || '';
    $('gg-delete').hidden = !grp || growthGroups().length <= 1;
    $('growth-group-modal').hidden = false;
    $('gg-title').focus();
  }

  $('growth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    if (!grp) return;
    const title = $('gr-title').value.trim();
    if (!title) return;
    const date = $('gr-date').value.trim();
    const tags = $('gr-tags').value.split(/[\s,，]+/).map((s) => s.trim()).filter(Boolean);
    const content = $('gr-content').value.trim();
    const takeaway = $('gr-takeaway').value.trim();
    const list = getActiveGrowthEntries(grp);
    const existing = growthEditId ? list.find((item) => item.id === growthEditId) : null;
    snapshotActiveStore(undoLabel(existing ? '编辑成长笔记' : '新增成长笔记', title));
    if (existing) {
      Object.assign(existing, { title, date, tags, content, takeaway });
    } else {
      list.unshift({ id: `gr_${Date.now().toString(36)}`, title, date, tags, content, takeaway });
    }
    closeModal($('growth-modal'));
    renderApp();
    await pushCurrentDomain(`${existing ? '编辑' : '新增'}成长笔记：${title}`, false, 'growth');
  });

  $('gr-delete').addEventListener('click', async () => {
    if (!canEdit() || !growthEditId) return;
    const grp = growthGroups().find((g) => g.id === activeGrowthGroupId);
    const list = getActiveGrowthEntries(grp);
    const entry = list.find((item) => item.id === growthEditId);
    if (!entry || !confirm(`确定删除笔记「${entry.title}」？`)) return;
    snapshotActiveStore(undoLabel('删除成长笔记', entry.title));
    const idx = list.indexOf(entry);
    if (idx >= 0) list.splice(idx, 1);
    closeModal($('growth-modal'));
    renderApp();
    await pushCurrentDomain(`删除成长笔记：${entry.title}`, false, 'growth');
  });

  $('growth-group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const title = $('gg-title').value.trim();
    if (!title) return;
    const grp = growthGroupEditId ? growthGroups().find((g) => g.id === growthGroupEditId) : null;
    snapshotActiveStore(undoLabel(grp ? '编辑成长分组' : '新增成长分组', title));
    if (grp) {
      grp.title = title;
    } else {
      const next = { id: `grow_${Date.now().toString(36)}`, title, entries: [] };
      growthData.groups.push(next);
      activeGrowthGroupId = next.id;
    }
    closeModal($('growth-group-modal'));
    renderApp();
    await pushCurrentDomain(`${grp ? '编辑' : '新增'}成长分组：${title}`, false, 'growth');
  });

  $('gg-delete').addEventListener('click', async () => {
    if (!canEdit() || !growthGroupEditId || growthGroups().length <= 1) return;
    const grp = growthGroups().find((g) => g.id === growthGroupEditId);
    if (!grp || !confirm(`确定删除分组「${grp.title}」及其下 ${grp.entries?.length || 0} 条笔记？`)) return;
    snapshotActiveStore(undoLabel('删除成长分组', grp.title));
    growthData.groups = growthData.groups.filter((g) => g.id !== grp.id);
    activeGrowthGroupId = growthData.groups[0]?.id || '';
    closeModal($('growth-group-modal'));
    renderApp();
    await pushCurrentDomain(`删除成长分组：${grp.title}`, false, 'growth');
  });

  function renderApp() {
    applyEditMode();
    const allTabs = getAllTabs();
    if (activeTabId !== 'courses' && renderedCourse !== undefined) clearCourseView();
    if (activeTabId !== 'growth' && vaultSession) lockVault();
    elCourseView.hidden = true;
    elGrowthView.hidden = true;
    elLedgerView.hidden = true;
    elDatesView.hidden = true;
    elMemoView.hidden = true;
    elMemoDetailBar.hidden = true;
    if (!allTabs.length && !quotesData && !coursesData && !growthData && !ledgerData && !datesData && activeTabId !== 'courses' && activeTabId !== 'growth' && activeTabId !== 'ledger' && activeTabId !== 'dates' && activeTabId !== 'memo') {
      elSetupScreen.hidden = false;
      elSheetView.hidden = true;
      elQuotesView.hidden = true;
      elLedgerView.hidden = true;
      elDatesView.hidden = true;
      elGlobalResults.hidden = true;
      elGroupBar.hidden = true;
      elSheetStrip.hidden = true;
      elSearchRow.hidden = true;
      elFab.hidden = true;
      updateGroupSwitcherVisibility();
      return;
    }

    elSetupScreen.hidden = true;
    elSearchRow.hidden = false;

    if (!allTabs.length && activeTabId !== 'courses' && activeTabId !== 'growth' && activeTabId !== 'ledger' && activeTabId !== 'dates') activeTabId = quotesData ? 'quotes' : 'courses';
    elGroupBar.hidden = activeTabId !== 'quotes';
    if (activeTabId === 'courses') {
      renderCoursesTab();
      return;
    }
    if (activeTabId === 'growth') {
      renderGrowthTab();
      return;
    }
    if (activeTabId === 'ledger') {
      elSheetStrip.hidden = elSheetView.hidden = elQuotesView.hidden = elDatesView.hidden = true;
      updateGroupSwitcherVisibility();
      updateTabHeaderUI();
      if (searchScope === 'global' && elSearchInput.value.trim()) {
        elLedgerView.hidden = true;
        applySearch();
      } else {
        elGlobalResults.hidden = true;
        renderLedgerTab();
      }
      return;
    }
    if (activeTabId === 'dates') {
      elSheetStrip.hidden = elSheetView.hidden = elQuotesView.hidden = elLedgerView.hidden = elMemoView.hidden = true;
      updateGroupSwitcherVisibility();
      updateTabHeaderUI();
      if (searchScope === 'global' && elSearchInput.value.trim()) {
        elDatesView.hidden = true;
        applySearch();
      } else {
        elGlobalResults.hidden = true;
        renderDatesTab();
      }
      return;
    }
    if (activeTabId === 'memo') {
      elSheetStrip.hidden = elQuotesView.hidden = elLedgerView.hidden = elDatesView.hidden = true;
      updateGroupSwitcherVisibility();
      updateTabHeaderUI();
      if (searchScope === 'global' && elSearchInput.value.trim()) {
        elMemoView.hidden = elSheetView.hidden = true;
        applySearch();
      } else {
        elGlobalResults.hidden = true;
        renderMemoTab();
      }
      return;
    }
    elGroupSwitchBtn.title = '切换二级分组';
    if (activeTabId === 'quotes') {
      elSheetStrip.hidden = elSheetView.hidden = true;
      updateGroupSwitcherVisibility();
      updateTabHeaderUI();
      if (searchScope === 'global' && elSearchInput.value.trim()) {
        renderQuoteGroupBar(quotesData ? quotesData.groups || [] : [{ id: 'default', title: '默认' }]);
        elQuotesView.hidden = true;
        applySearch();
      } else {
        elGlobalResults.hidden = true;
        renderQuotesTab();
      }
      return;
    }

    elQuotesView.hidden = true;
    const tab = getActiveTab();
    const grp = getActiveGroup();
    const sheet = getActiveSheet();
    const groupId = grp?.id || '';
    const sheetId = sheet?.id || '';
    if (activeTabId !== tab.id || activeGroupId !== groupId || activeSheetId !== sheetId) activeSectionId = null;
    activeTabId = tab.id;
    activeGroupId = groupId;
    activeSheetId = sheetId;
    updateTabHeaderUI();
    updateGroupSwitcherVisibility();
    renderGroupDropdown(tab, grp);

    // Level 3 sheet strip + trailing + button
    elSheetStrip.hidden = !grp;
    elSheetStrip.innerHTML =
      (grp?.sheets || [])
        .map((s) => {
          const active = s.id === activeSheetId;
          return `<button class="sheet-pill ${active ? 'active' : ''}" data-sh="${esc(s.id)}" ${active && isEditMode ? 'aria-haspopup="dialog" title="子表设置"' : ''}>${esc(s.title)}</button>`;
        })
        .join('') +
      `<button class="sheet-pill add-pill-btn" id="btn-add-sheet" title="新增三级子表">+</button>`;

    elSheetStrip.querySelectorAll('.sheet-pill[data-sh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isStripMoved()) return;
        if (btn.dataset.sh === activeSheetId) {
          openSheetSettings();
          return;
        }
        closeEditModals();
        activeSectionId = null;
        activeSheetId = btn.dataset.sh;
        renderApp();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
    });
    const btnAddSh = $('btn-add-sheet');
    if (btnAddSh) {
      btnAddSh.addEventListener('click', () => openAddSheetModal());
    }

    $('btn-add-l4-bottom').hidden = !sheet;
    elFab.hidden = true;
    if (sheet) {
      renderSheet(sheet);
    } else {
      $('sheet-meta-line').hidden = true;
      elChipsBar.hidden = true;
      $('notes-section').hidden = true;
      $('table-container').hidden = false;
      $('table-container').innerHTML = '<p class="sheet-empty">暂无子表</p>';
    }
    applySearch();
  }

  function renderRichText(raw) {
    const str = normalizeNewlines(raw);
    const formatPlainWithBold = (seg) =>
      esc(seg)
        .replace(/\*\*([^*]+)\*\*/g, '<strong class="emp-bold">$1</strong>')
        .replace(/\n/g, '<br>');
    const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      out += formatPlainWithBold(str.slice(last, m.index));
      out += `<a class="inline-link" href="${esc(m[2])}" target="_blank" rel="noopener noreferrer">${esc(m[1]).replace(/\n/g, '<br>')}</a>`;
      last = m.index + m[0].length;
    }
    out += formatPlainWithBold(str.slice(last));
    return out;
  }

  function renderColGroup(table) {
    const count = tableColumnCount(table);
    const widths = table.colWidths?.length === count
      ? table.colWidths.map((width) => typeof width === 'number' ? `${width}%` : width)
      : (table.mode === 'grid' ? Array(count).fill(100 / count) : defaultColumnWidths(table)).map((width) => `${width}%`);
    if (!widths.length) return '';
    return `<colgroup>${widths.map((w) => `<col style="width:${esc(w)}"/>`).join('')}</colgroup>`;
  }

  function renderAtlasResizeRow(colCount, isWide = false) {
    if (colCount < 2) return '';
    return `<tr class="course-resize-row atlas-resize-row">${Array.from({ length: colCount }, (_, c) =>
      `<th>${(isWide || c < colCount - 1) ? `<div class="course-col-resizer" data-atlas-col="${c}" title="拖动调整列宽"></div>` : ''}</th>`
    ).join('')}</tr>`;
  }

  function formatRegionText(raw) {
    const lines = normalizeNewlines(raw).split('\n').map(esc);
    let html = lines.join('<br>');
    html = html.replace(/(\d+)$/, '<span class="cnt-num">$1</span>');
    return html;
  }

  function formatMainText(raw, row) {
    const lines = normalizeNewlines(raw).split('\n');
    const first = lines[0] || '';
    const rest = lines.slice(1);
    let mainHtml = '';
    if (first.includes('](') || first.includes('**')) {
      mainHtml = `<span class="name">${renderRichText(first)}</span>`;
    } else if (first.includes('—')) {
      const idx = first.indexOf('—');
      mainHtml = `<span class="place">${esc(first.slice(0, idx))}</span><span class="dash">—</span><span class="name">${esc(first.slice(idx + 1))}</span>`;
    } else if (first.includes('-') && !first.includes('—') && first.indexOf('-') <= 8) {
      const idx = first.indexOf('-');
      mainHtml = `<span class="place">${esc(first.slice(0, idx))}</span><span class="dash">·</span><span class="name">${esc(first.slice(idx + 1))}</span>`;
    } else {
      mainHtml = `<span class="name">${esc(first)}</span>`;
    }

    let tags = '';
    if (row.note) tags += '<span class="tag-dot" title="含备注">✎</span>';
    if (tags) mainHtml += `<span class="row-tags">${tags}</span>`;

    if (rest.length) {
      if (first.includes('—') || (first.includes('-') && first.indexOf('-') <= 8)) {
        mainHtml += `<br><span class="sub-note">${rest.map(renderRichText).join('<br>')}</span>`;
      } else {
        mainHtml += '<br>' + rest.map(renderRichText).join('<br>');
      }
    }
    return mainHtml;
  }

  function gridMerges(table, rows) {
    const columns = Array.from({ length: Math.min(3, tableColumnCount(table)) }, () => []);
    const merges = new Map();
    rows.forEach((row, start) => {
      for (const cell of row.cells) {
        const span = cell.rowspan || 1;
        // An explicit rowspan already stores one cell for the entire block.
        if (span > 1 && !row.isHeader) merges.set(cell, { span, cells: [cell] });
        if (cell.colIdx >= columns.length) continue;
        const width = cell.colspan || 1;
        const entry = { start, cell, span, width };
        for (const column of columns.slice(cell.colIdx, cell.colIdx + width)) {
          for (let i = start; i < Math.min(start + span, rows.length); i++) column[i] = entry;
        }
      }
    });

    if (tableColumnCount(table) < 3) return merges;
    columns.forEach((column, colIdx) => {
      const left = columns[colIdx - 1];
      const isPlain = (entry, i) => entry?.start === i && entry.cell.colIdx === colIdx &&
        entry.span === 1 && entry.width === 1 && !entry.cell.images?.length && !rows[i].isHeader;

      for (let start = 0; start < rows.length; start++) {
        const entry = column[start];
        if (!isPlain(entry, start) || !entry.cell.text?.trim() || (left && !left[start])) continue;
        let end = start + 1;
        while (end < rows.length && isPlain(column[end], end) &&
          column[end].cell.text === entry.cell.text && (!left || left[end] === left[start])) end++;
        if (end === start + 1) continue;
        const cells = column.slice(start, end).map(({ cell }) => cell);
        merges.set(entry.cell, { span: end - start, cells });
        for (const cell of cells.slice(1)) merges.set(cell, { span: 0 });
        column.fill(entry, start + 1, end);
        start = end - 1;
      }
    });
    return merges;
  }

  let batchMerge;

  function bindBatchMergeCells(container, sheet, sectionId, resolve) {
    container.querySelectorAll('td[data-merge]').forEach((td) => {
      const open = (e) => {
        if (!canEdit() || e.target.closest('a, .cell-thumb, .media-img-dot, .video-play-dot')) return;
        e.stopPropagation();
        if (e.type === 'keydown') e.preventDefault();
        const { targets, field, firstRowId } = resolve(td);
        activeSectionId = sectionId;
        batchMerge = { sheet, table: getTargetTable(sheet), targets, field, firstRowId };
        $('batch-merge-title').textContent = `编辑合并单元格（共 ${td.rowSpan} 行）`;
        $('bm-save').textContent = `批量更新这 ${td.rowSpan} 行`;
        $('bm-value').value = targets[0][field] ?? '';
        $('batch-merge-modal').hidden = false;
        $('bm-value').focus();
      };
      td.addEventListener('click', open);
      td.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') open(e);
      });
    });
  }

  $('batch-merge-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    if (!batchMerge || activeTabId === 'quotes' || getActiveSheet() !== batchMerge.sheet || getTargetTable() !== batchMerge.table) return;
    const { targets, field, sheet } = batchMerge;
    const value = $('bm-value').value.trim();
    if (!value && targets.length > 1) {
      showToast('合并单元格内容不能为空');
      return;
    }
    snapshotActiveStore(undoLabel('批量编辑', sheet.title));
    for (const target of targets) target[field] = value;
    closeModal($('batch-merge-modal'));
    renderApp();
    await pushCurrentDomain(`批量更新合并单元格：${sheet.title}`);
  });

  $('bm-first').addEventListener('click', () => {
    if (!canEdit()) return;
    if (!batchMerge || activeTabId === 'quotes' || getActiveSheet() !== batchMerge.sheet || getTargetTable() !== batchMerge.table) return;
    const { table, firstRowId } = batchMerge;
    closeModal($('batch-merge-modal'));
    if (table.mode === 'grid') openGridRowModal(firstRowId);
    else openRowModal(firstRowId);
  });

  function renderGridSheet(sheet, table, tblBox, sectionId, useTableAnchors) {
    const rows = table.rows || [];
    const packsNeeded = new Set();
    const anchorChips = [];
    const merges = gridMerges(table, rows);
    const rowCells = gridRowCells(rows);
    const mediaCol = mediaColumn(table);

    const isWide = (table.minWidth || 0) > 0;
    const gridColCount = tableColumnCount(table);
    const gridResizeRow = renderAtlasResizeRow(gridColCount, isWide);
    const gridHeaderRow =
      !table.hideHeader && displayedTableHeaders(table).length
        ? `<tr>${displayedTableHeaders(table).map((h) => `<th>${esc(normalizeNewlines(h)).replace(/\n/g, '<br>')}</th>`).join('')}</tr>`
        : '';
    const thead = (gridResizeRow || gridHeaderRow) ? `<thead>${gridResizeRow}${gridHeaderRow}</thead>` : '';

    const trs = rows.map((row, idx) => {
      const rowCaption = mediaCaption(row, table, rowCells[idx]);
      const searchText = [...row.cells.map((c) => c.text), row.note].join(' ').replace(/\*\*/g, '').toLowerCase();

      // Anchor chips from col 0 non-header cells
      let anchorAttr = '';
      if (useTableAnchors && !row.isHeader && row.cells.length && row.cells[0].colIdx === 0 && row.cells[0].text.trim()) {
        const lbl = row.cells[0].text.split('\n')[0].trim();
        const span = merges.get(row.cells[0])?.span ?? row.cells[0].rowspan;
        if (lbl && span !== 0) {
          const aid = `anc-${sheet.id}-${idx}`;
          anchorAttr = `id="${aid}"`;
          anchorChips.push({ id: aid, label: lbl });
        }
      }

      const tds = row.cells
        .map((c) => {
          const merge = merges.get(c);
          const span = merge?.span ?? (c.rowspan || 1);
          if (span === 0) return '';
          const attrs = [`data-rid="${esc(row.id)}"`, `data-cid="${esc(c.id)}"`];
          if (span > 1) attrs.push(`rowspan="${span}"`);
          if (merge) attrs.push('data-merge');
          if (merge && isEditMode) attrs.push('tabindex="0"');
          if (c.colspan > 1) attrs.push(`colspan="${c.colspan}"`);

          const hasImgs = c.images && c.images.length > 0;
          const cls = [];
          if (!row.isHeader && c.colIdx === 0 && c.colspan < (table.colCount || 4)) cls.push('grid-col0');
          if (hasImgs && !c.text) cls.push('grid-img-cell');
          if (cls.length) attrs.push(`class="${cls.join(' ')}"`);

          let inner = '';
          if (c.text) inner += renderRichText(c.text);
          if (hasImgs) {
            const imgTags = c.images
              .map((ref) => {
                const [packName, imgKey] = ref.split(':');
                const src = gridImageSrc(ref);
                if (src) {
                  return `<img class="cell-thumb" src="${esc(src)}" alt="${esc(rowCaption)}" />`;
                }
                packsNeeded.add(packName);
                return `<div class="cell-img-loading" data-imgpack="${esc(packName)}" data-imgkey="${esc(imgKey)}" data-caption="${esc(rowCaption)}">图</div>`;
              })
              .join('');
            inner += `<div class="cell-img-wrap">${imgTags}</div>`;
          }
          if (c.colIdx <= mediaCol && c.colIdx + (c.colspan || 1) > mediaCol) {
            for (let index = idx; index < Math.min(idx + span, rows.length); index++) {
              const entry = rows[index];
              if (!entry.isHeader) inner += renderMediaTags(entry);
            }
          }
          return `<td ${attrs.join(' ')}>${inner}</td>`;
        })
        .join('');

      return `<tr class="${row.isHeader ? 'grid-header-row' : row.isBanner ? 'banner-row' : 'data-row'}" ${row.isHeader && table.hideHeader ? 'hidden' : ''} data-id="${esc(row.id)}" data-search="${esc(searchText)}" ${anchorAttr}>${tds}</tr>`;
    });

    const styleAttr = isWide ? `style="--tbl-min-w:${table.minWidth}px"` : '';
    tblBox.hidden = false;
    tblBox.innerHTML = `
      <div class="table-wrap mode-grid ${isWide ? 'is-wide-scroll' : ''}" ${styleAttr}>
        <table class="atlas-table" data-atlas-sec="${esc(sectionId || '')}">
          ${renderColGroup(table)}
          ${thead}
          <tbody>${trs.join('')}</tbody>
        </table>
      </div>
    `;

    tblBox.querySelectorAll('.cell-img-wrap').forEach((wrap) => {
      wrap.addEventListener('click', (e) => {
        if (!e.target.matches('.cell-thumb')) return;
        e.stopPropagation();
        openImageSiblings(e.target, wrap, '.cell-thumb');
      });
    });

    tblBox.querySelectorAll('a.inline-link').forEach((a) => {
      a.addEventListener('click', (e) => e.stopPropagation());
    });
    bindRowMedia(tblBox, table, rowCells);
    bindTableRowReorder(tblBox, table, 'tr:not(.grid-header-row)');

    tblBox.querySelectorAll('tbody td:not([data-merge])').forEach((td) => {
      td.addEventListener('click', () => {
        if (!canEdit()) return;
        activeSectionId = sectionId;
        openGridRowModal(td.dataset.rid);
      });
    });
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    bindBatchMergeCells(tblBox, sheet, sectionId, (td) => {
      const row = rowsById.get(td.dataset.rid);
      const cell = row.cells.find((c) => c.id === td.dataset.cid);
      return { targets: merges.get(cell).cells, field: 'text', firstRowId: row.id };
    });

    // Trigger image pack fetches
    packsNeeded.forEach((p) => ensureImagePack(p));
    return anchorChips;
  }

  function httpUrl(value) {
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  function gridImageSrc(ref) {
    if (/^https:\/\//i.test(ref)) return httpUrl(ref)?.href || '';
    const [pack, key] = ref.split(':', 2);
    return imgPackCache[pack]?.[key] || '';
  }

  let imageSelection = 0;

  async function openImageSiblings(selected, container, selector, removeImage) {
    const selection = ++imageSelection;
    const pending = new Set([...container.querySelectorAll('[data-imgpack]')]
      .filter((img) => !img.hasAttribute('src') && !img.dataset.fullUrl)
      .map((img) => img.dataset.imgpack));
    if (pending.size) await Promise.all([...pending].map(ensureImagePack));
    if (selection !== imageSelection || !container.isConnected) return;
    const ready = [...container.querySelectorAll(selector)].filter((img) => img.dataset.fullUrl || img.hasAttribute('src'));
    const index = ready.indexOf(selected);
    if (index < 0) return showToast('图片尚未加载');
    const items = ready.map((img) => ({
      url: img.dataset.fullUrl || img.src, caption: img.alt,
      remove: removeImage ? () => removeImage(img) : null,
    }));
    const { url, caption } = items[index];
    openLightbox(url, caption, items, index);
  }

  function renderGallery(table, box, sectionId) {
    const sheet = getActiveSheet();
    const tabId = activeTabId;
    const packsNeeded = new Set();
    box.hidden = false;
    const cards = (table.items || []).map((item) => {
      const [pack, key] = (item.imgRef || '').split(':', 2);
      const url = httpUrl(item.url);
      const src = (httpUrl(item.thumbUrl) || url)?.href || (pack && key && imgPackCache[pack]?.[key]);
      if (!src && pack && key) packsNeeded.add(pack);
      const packAttrs = !src && pack && key ? `data-imgpack="${esc(pack)}" data-imgkey="${esc(key)}"` : '';
      const search = [item.title, item.note].join(' ').toLowerCase();
      return `
        <article class="gallery-card" data-item="${esc(item.id)}" data-search="${esc(search)}">
          <button type="button" class="gallery-image" aria-label="查看大图：${esc(item.title)}">
            <img data-full-url="${esc(url?.href || '')}" ${src ? `src="${esc(src)}"` : packAttrs} alt="${esc(item.title)}" loading="lazy" decoding="async" draggable="false" />
          </button>
          <div class="gallery-card-actions">
            <button type="button" class="gallery-edit" aria-label="编辑：${esc(item.title)}">✎</button>
            <button type="button" class="gallery-delete" aria-label="删除：${esc(item.title)}">×</button>
          </div>
          ${table.showTitles === true ? `<div class="gallery-card-body">
            <h3 class="gallery-card-title">${esc(item.title)}</h3>
            ${item.note ? `<p>${esc(item.note)}</p>` : ''}
          </div>` : ''}
        </article>`;
    });
    box.innerHTML = cards.length
      ? `<div class="gallery-grid${cards.length <= 1 ? ' single-col' : ''}">${cards.join('')}</div>`
      : '<p class="sheet-empty">暂无图片</p>';
    const removeImage = (element) => deleteGalleryItem(table, element.closest('.gallery-card').dataset.item, sheet, tabId);
    box.querySelectorAll('.gallery-image').forEach((button) => {
      button.addEventListener('click', () => openImageSiblings(button.firstElementChild, box, '.gallery-image img', removeImage));
    });
    box.querySelectorAll('.gallery-delete').forEach((button) => {
      button.addEventListener('click', () => removeImage(button));
    });
    box.querySelectorAll('.gallery-edit').forEach((button) => {
      button.addEventListener('click', () => {
        if (!canEdit()) return;
        activeSectionId = sectionId;
        openGalleryModal(button.closest('.gallery-card').dataset.item);
      });
    });
    if (cards.length > 1) bindGalleryReorder(box.firstElementChild, table);
    packsNeeded.forEach((pack) => ensureImagePack(pack));
  }

  function moveGalleryItem(items, from, to) {
    if (!canEdit()) return;
    if (from < 0 || to < 0 || to >= items.length || from === to) return;
    snapshotActiveStore(undoLabel('调整图片顺序', items[from].title));
    items.splice(to, 0, items.splice(from, 1)[0]);
    renderApp();
    return pushCurrentDomain('调整图片顺序');
  }

  let suppressGalleryClickUntil = 0;

  function bindGalleryReorder(grid, table) {
    let holding = false;
    grid.addEventListener('click', (e) => {
      if (!canEdit() || !e.detail || performance.now() > suppressGalleryClickUntil) return;
      e.stopPropagation();
      e.preventDefault();
    }, true);
    grid.addEventListener('contextmenu', (e) => {
      if (canEdit() && holding) e.preventDefault();
    });

    function start(event) {
      if (!canEdit() || holding || event.target.closest('.gallery-card-actions')) return;
      const card = event.target.closest('.gallery-card');
      const touch = event.changedTouches?.[0];
      if (!card || (touch ? event.touches.length !== 1 : event.button !== 0)) return;
      const origin = touch || event;
      const listeners = new AbortController();
      const { signal } = listeners;
      let dragging = false;
      let target = card;
      holding = true;
      const timer = setTimeout(() => {
        if (!canEdit() || !grid.isConnected) return finish();
        dragging = true;
        card.classList.add('drag-reordering');
        navigator.vibrate?.(25);
      }, 260);

      function updateTarget(point) {
        const next = document.elementFromPoint(point.clientX, point.clientY)?.closest('.gallery-card');
        target.classList.remove('drag-reorder-target');
        target = next?.parentElement === grid ? next : card;
        if (target !== card) target.classList.add('drag-reorder-target');
      }

      function move(e) {
        if (!canEdit() || !grid.isConnected || (touch && e.touches.length !== 1)) return finish();
        const point = touch ? e.touches[0] : e;
        if (!dragging) {
          if (Math.hypot(point.clientX - origin.clientX, point.clientY - origin.clientY) > 8) finish();
          return;
        }
        if (e.cancelable) e.preventDefault();
        updateTarget(point);
      }

      function finish(e) {
        const point = touch ? [...(e?.changedTouches || [])].find((entry) => entry.identifier === touch.identifier) : e;
        if (e?.type === 'touchend' && !point) return;
        clearTimeout(timer);
        listeners.abort();
        holding = false;
        const dropped = canEdit() && point && grid.isConnected && (e.type === 'mouseup' || e.type === 'touchend');
        if (dragging && dropped) updateTarget(point);
        card.classList.remove('drag-reordering');
        target.classList.remove('drag-reorder-target');
        if (!dragging) return;
        suppressGalleryClickUntil = performance.now() + 350;
        if (!dropped) return;
        const indexOf = (element) => table.items.findIndex((item) => item.id === element.dataset.item);
        moveGalleryItem(table.items, indexOf(card), indexOf(target));
      }

      window.addEventListener(touch ? 'touchmove' : 'mousemove', move, { signal, passive: false });
      window.addEventListener(touch ? 'touchend' : 'mouseup', finish, { signal });
      window.addEventListener(touch ? 'touchcancel' : 'blur', finish, { signal });
    }

    grid.addEventListener('touchstart', start, { passive: true });
    grid.addEventListener('mousedown', start);
  }

  let editingGalleryId = '';

  function openGalleryModal(id = '') {
    if (!canEdit()) return;
    const items = getTargetTable().items || [];
    const index = items.findIndex((entry) => entry.id === id);
    const item = items[index];
    editingGalleryId = item?.id || '';
    $('gallery-modal-title').textContent = item ? '编辑图片' : '新增图片';
    $('gallery-title').value = item?.title || '';
    $('gallery-note').value = item?.note || '';
    $('gallery-url').value = item?.url || '';
    $('gallery-edit-actions').hidden = !item;
    updateGalleryMoveButtons(index, items.length);
    galleryUpload.reset();
    $('gallery-modal').hidden = false;
    $('gallery-title').focus();
  }

  function updateGalleryMoveButtons(index, length) {
    $('btn-gallery-prev').disabled = index <= 0;
    $('btn-gallery-next').disabled = index < 0 || index >= length - 1;
  }

  for (const [id, direction] of [['btn-gallery-prev', -1], ['btn-gallery-next', 1]]) {
    $(id).addEventListener('click', () => {
      if (!canEdit()) return;
      const items = getTargetTable().items || [];
      const index = items.findIndex((item) => item.id === editingGalleryId);
      if (moveGalleryItem(items, index, index + direction)) updateGalleryMoveButtons(index + direction, items.length);
    });
  }

  async function deleteGalleryItem(table, id, sheet, tabId, extraUrls = []) {
    if (!canEdit()) return;
    const items = table?.items || [];
    const index = items.findIndex((entry) => entry.id === id);
    if (index < 0 || !confirm('确定删除这张图片及其对应的云端文件吗？')) return;
    snapshotActiveStore(undoLabel('删除图片', items[index].title));
    const [removed] = items.splice(index, 1);
    if (!$('lightbox').hidden) closeLightbox();
    if (!$('gallery-modal').hidden) closeModal($('gallery-modal'));
    renderApp();
    await saveMediaEdit('删除图库：' + sheet.title + ' · ' + removed.title,
      [removed.url, removed.thumbUrl, ...extraUrls], [], tabId);
  }

  $('btn-del-gallery').addEventListener('click', () => {
    if (!canEdit()) return;
    if (!galleryUpload.busy) {
      void deleteGalleryItem(getTargetTable(), editingGalleryId, getActiveSheet(), activeTabId, galleryUpload.uploadedUrls);
    }
  });

  $('gallery-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    if (galleryUpload.busy) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    if (table?.mode !== 'gallery') return;
    const previous = table.items?.find((item) => item.id === editingGalleryId);
    if (editingGalleryId && !previous) return showToast('这张图片已不存在');
    const title = $('gallery-title').value.trim();
    const note = $('gallery-note').value.trim();
    const rawUrl = $('gallery-url').value.trim();
    const url = httpUrl(rawUrl)?.href || '';
    if (!title) return showToast('请输入图片标题');
    if ((rawUrl && !url) || (!url && !previous?.imgRef)) return showToast('请输入有效的 HTTP(S) 图片链接或上传图片');
    const item = { id: previous?.id || uid(), title, note, url, imgRef: url ? '' : previous.imgRef };
    const previousUrls = [previous?.url, previous?.thumbUrl, ...galleryUpload.uploadedUrls];
    snapshotActiveStore(undoLabel(previous ? '编辑图片' : '新增图片', title));
    if (previous && previous.url && httpUrl(previous.url)?.href !== url) delete previous.thumbUrl;
    if (previous) Object.assign(previous, item);
    else (table.items ||= []).push(item);
    closeModal($('gallery-modal'));
    renderApp();
    await saveMediaEdit('更新图库：' + sheet.title + ' · ' + title, previousUrls, [url, previous?.thumbUrl]);
  });

  function plainColumnSpans(rows, groupSpans, field) {
    const spans = new Array(rows.length).fill(1);
    for (let groupStart = 0; groupStart < rows.length; groupStart += groupSpans[groupStart]) {
      const groupEnd = groupStart + groupSpans[groupStart];
      for (let start = groupStart; start < groupEnd;) {
        const value = rows[start][field];
        let end = start + 1;
        if (String(value ?? '').trim()) {
          while (end < groupEnd && rows[end][field] === value &&
                 (field !== 'main' || (!rows[start].videoUrl && !rows[end].videoUrl))) end++;
        }
        spans[start] = end - start;
        spans.fill(0, start + 1, end);
        start = end;
      }
    }
    return spans;
  }

  function renderFieldCell(cssClass, content, field, span, colspan = 1) {
    const spanAttrs = span > 1 ? ` rowspan="${span}" data-merge="${field}"${isEditMode ? ' tabindex="0"' : ''}` : '';
    const colAttr = colspan > 1 ? ` colspan="${colspan}"` : '';
    return `<td class="${cssClass}"${spanAttrs}${colAttr}>${content}</td>`;
  }

  function showsSheetCount(sheet) {
    return sheet.showCount ?? Boolean(sheet.unit || sheet.useRowCount || sheet.countBanners);
  }

  function renderSheet(sheet) {
    const subtitle = (sheet.subtitle || '').trim();
    const count = showsSheetCount(sheet) ? calcSheetCount(sheet) : 0;
    const hasCount = sheet.showCount === true || count > 0;
    const countBadge = $('sheet-count');
    const subtitleText = $('sheet-sub');
    countBadge.textContent = hasCount ? `共 ${count} ${sheet.unit || ''}`.trimEnd() : '';
    countBadge.hidden = !hasCount;
    subtitleText.textContent = subtitle;
    subtitleText.hidden = !subtitle;
    $('sheet-meta-line').hidden = !hasCount && !subtitle;

    const box = $('table-container');
    const sections = getSheetSections(sheet);
    const single = sections.length === 1;
    const hideMemoHead = activeTabId === 'memo' && single;
    const isPureNotes = single && (sections[0]._isVirtual || sheet.pureNotes) && isNotesOnly(sheet, sections[0].table);
    box.hidden = sections.length === 0;
    box.innerHTML = sections.map((sec) => `
        <div class="l4-section" id="sec-${esc(sec.id)}">
          ${hideMemoHead ? '' : `<div class="l4-head">
            ${isEditMode
              ? `<button type="button" class="l4-title l4-edit-title">${esc(sec.title)}</button>`
              : `<div class="l4-title">${esc(sec.title)}</div>`}
            <div class="l4-actions">
              <button type="button" class="mini-btn l4-add" aria-label="&#26032;&#22686;">+</button>
              <button type="button" class="mini-btn l4-cfg" aria-label="模块设置" aria-haspopup="dialog">⚙</button>
            </div>
          </div>`}
          ${sec.note?.trim() ? `<div class="l4-note l4-edit-note"${isEditMode ? ' role="button" tabindex="0"' : ''}>${renderRichText(sec.note)}</div>` : ''}
          <div class="l4-content"></div>
        </div>
    `).join('');
    let chips = [];
    Array.from(box.children).forEach((wrapper, index) => {
      const sec = sections[index];
      const addButton = wrapper.querySelector('.l4-add');
      addButton?.addEventListener('click', () => {
        if (!canEdit()) return;
        activeSectionId = sec.id;
        if (isPureNotes) openNoteModal(null, sheet.notes ||= [], true);
        else openTableAddModal();
      });
      wrapper.querySelector('.l4-cfg')?.addEventListener('click', () => openSectionSettings(sec));
      wrapper.querySelector('.l4-edit-title')?.addEventListener('click', () => openSectionSettings(sec, 'title'));
      wrapper.querySelector('.l4-edit-note')?.addEventListener('click', (event) => {
        if (!event.target.closest('a')) openSectionSettings(sec, 'note');
      });
      wrapper.querySelector('.l4-edit-note')?.addEventListener('keydown', (event) => {
        if (!canEdit() || event.target.closest('a')) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openSectionSettings(sec, 'note'); }
      });
      const content = wrapper.querySelector('.l4-content');
      if (isPureNotes) {
        content.classList.add('notes-grid');
        renderNoteCards(content, sheet.notes || [], (id) => openNoteModal(id, sheet.notes, true), true);
      } else {
        const tableChips = renderSheetTable(sheet, sec.table, content, sec.id, single);
        if (single) chips = tableChips || [];
      }
    });
    if (!single) chips = sections.map((sec) => ({
      id: `sec-${sec.id}`, label: sec.title, sectionId: sec.id,
    }));
    renderAnchorChips(sheet, chips);
    renderNotes(sheet, isPureNotes);
    syncMubuBars();
  }

  function scrollToContent(target, offset = 10) {
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - $('topbar').offsetHeight - offset;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }

  function renderAnchorChips(sheet, chips) {
    if (!sheet?.showAnchors || !Array.isArray(chips) || !chips.length) {
      elChipsBar.hidden = true;
      elChipsBar.innerHTML = '';
      return;
    }
    elChipsBar.hidden = false;
    elChipsBar.innerHTML = chips.map((c) => {
      const secAttr = c.sectionId ? ` data-section="${esc(c.sectionId)}"` : '';
      return `<button type="button" class="chip" data-anchor="${esc(c.id)}"${secAttr}>${esc(c.label)}</button>`;
    }).join('');
    elChipsBar.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.anchor);
        if (target) scrollToContent(target, 12);
      });
    });
  }

  function renderRichDocTable(table, tblBox, titlePrefix, sectionId) {
    tblBox.classList.add('rich-doc-box');
    tblBox.dataset.richSec = sectionId || '';
    const images = [];
    const editBarHtml = `<div class="course-edit-bar">
      <button type="button" class="mini-btn" data-course-add="paragraph">+ 段落/图片</button>
      <button type="button" class="mini-btn" data-course-add="heading">+ 小节标题</button>
      <button type="button" class="mini-btn" data-course-add="table">+ 表格</button>
    </div>`;
    tblBox.innerHTML = buildRichBlocksHtml(table.blocks || [], titlePrefix || '资料', images, true, `s:${activeTabId}:${activeSheetId}:${sectionId || ''}`) + (activeTabId === 'memo' ? '' : editBarHtml);
    const location = currentMediaLocation();
    const loadImg = async (button) => {
      const { url } = images[Number(button.dataset.courseImage)];
      const cached = await readCachedMedia(url, 'image', location) || await cacheMedia(url, 'image', location);
      if (!button.isConnected) return;
      button.firstElementChild.src = cached ? URL.createObjectURL(cached) : url;
    };
    const obs = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        void loadImg(entry.target);
      }
    }, { rootMargin: '300px' });
    tblBox.querySelectorAll('[data-course-image]').forEach((btn) => obs.observe(btn));
    tblBox.onclick = (e) => {
      const btn = e.target.closest('[data-course-image]');
      if (btn) {
        const idx = Number(btn.dataset.courseImage);
        const { url, caption } = images[idx];
        openLightbox(url, caption, images, idx);
        return;
      }
      if (!canEdit()) return;
      const addBtn = e.target.closest('[data-course-add]');
      if (addBtn) {
        openCourseBlockModal({ mode: 'new', type: addBtn.dataset.courseAdd, richSecId: sectionId });
        return;
      }
      if (e.target.closest('a, .course-col-resizer')) return;
      const cellEl = e.target.closest('[data-course-cell]');
      if (cellEl) {
        const [bIdx, rIdx, cIdx] = cellEl.dataset.courseCell.split(':').map(Number);
        openCourseBlockModal({ mode: 'cell', bIdx, rIdx, cIdx, richSecId: sectionId });
        return;
      }
      const blkEl = e.target.closest('[data-course-block]');
      if (blkEl) {
        openCourseBlockModal({ mode: 'block', bIdx: Number(blkEl.dataset.courseBlock), richSecId: sectionId });
      }
    };
    return [];
  }

  function renderSheetTable(sheet, table, tblBox, sectionId, useTableAnchors) {
    if (table.mode === 'rich-doc') return renderRichDocTable(table, tblBox, sheet.title, sectionId);
    if (table.mode === 'gallery') return renderGallery(table, tblBox, sectionId);
    if (table.mode === 'grid') return renderGridSheet(sheet, table, tblBox, sectionId, useTableAnchors);
    if (table.mode === 'notes') {
      tblBox.classList.add('notes-grid');
      const notes = table.items || [];
      renderNoteCards(tblBox, notes, (id) => openNoteModal(id, notes, true), true);
      return;
    }

    const rows = table.rows;
    const mode = table.mode;
    const colCount = tableColumnCount(table);
    const mediaField = tableFields(table)[mediaColumn(table)];

    const g1Span = new Array(rows.length).fill(1);
    const g1Skip = new Array(rows.length).fill(false);
    const g2Span = new Array(rows.length).fill(1);
    const g2Skip = new Array(rows.length).fill(false);
    const groupParity = new Array(rows.length).fill(0);
    const anchorChips = [];

    let gParity = 0;
    let i = 0;
    while (i < rows.length) {
      if (rows[i].isBanner) {
        if (useTableAnchors && rows[i].main.trim()) {
          anchorChips.push({
            id: `anc-${sheet.id}-${i}`,
            label: rows[i].main.replace(/\n/g, ' '),
            rowIdx: i,
          });
        }
        i++;
        continue;
      }
      const g1Val = rows[i].g1 || '';
      let j = i + 1;
      if (g1Val !== '') {
        while (j < rows.length && !rows[j].isBanner && (rows[j].g1 || '') === g1Val) {
          if (mode === 'three-col-left-tree' && Boolean(rows[j].g2) !== Boolean(rows[i].g2)) {
            break;
          }
          j++;
        }
      }
      const span = j - i;
      g1Span[i] = span;
      for (let k = i + 1; k < j; k++) g1Skip[k] = true;
      for (let k = i; k < j; k++) groupParity[k] = gParity;
      if (useTableAnchors && g1Val && !sheet.onlyBannerAnchors) {
        anchorChips.push({
          id: `anc-${sheet.id}-${i}`,
          label: g1Val.replace(/\n/g, ' '),
          rowIdx: i,
        });
      }
      gParity = 1 - gParity;
      i = j;
    }

    if (mode === 'three-col-bookend' || mode === 'three-col-left-tree') {
      let a = 0;
      while (a < rows.length) {
        if (rows[a].isBanner || !rows[a].g2) {
          a++;
          continue;
        }
        const g2Val = rows[a].g2;
        const g1Val = rows[a].g1;
        let b = a + 1;
        while (
          b < rows.length &&
          !rows[b].isBanner &&
          rows[b].g2 === g2Val &&
          (mode === 'three-col-bookend' || rows[b].g1 === g1Val)
        ) {
          b++;
        }
        g2Span[a] = b - a;
        for (let k = a + 1; k < b; k++) g2Skip[k] = true;
        a = b;
      }
    }

    const mainSpans = mode === 'three-col-plain' ? plainColumnSpans(rows, g1Span, 'main') : [];
    const extraSpans = mode === 'three-col-plain' ? plainColumnSpans(rows, g1Span, 'extra') : [];
    function fieldCell(cssClass, content, field, index, span = 1, colspan = 1) {
      if (field === mediaField || (field === 'g1' && colspan > 1 && mediaField === 'g2')) {
        content += rows.slice(index, index + span).map(renderMediaTags).join('');
      }
      return renderFieldCell(cssClass, content, field, span, colspan);
    }
    const anchorRowSet = new Set(anchorChips.map((c) => c.rowIdx));
    const thead = displayedTableHeaders(table).map((h) => `<th>${esc(normalizeNewlines(h)).replace(/\n/g, '<br>')}</th>`).join('');
    const trs = rows.map((row, idx) => {
      const anchorAttr = anchorRowSet.has(idx) ? `id="anc-${sheet.id}-${idx}"` : '';
      const searchText = [row.g1, row.g2, row.main, row.extra, row.note].join(' ').replace(/\*\*/g, '').toLowerCase();

      if (row.isBanner) {
        const banner = esc(normalizeNewlines(row.main)).replace(/\n/g, '<br>');
        return `<tr class="banner-row" data-id="${esc(row.id)}" data-search="${esc(searchText)}" ${anchorAttr}><td colspan="${colCount}">${banner} ${renderMediaTags(row)}</td></tr>`;
      }

      const cls = ['data-row'];
      if (groupParity[idx] === 1) cls.push('grp-alt');
      let tds = g1Skip[idx] ? '' : fieldCell(
        'col-region', formatRegionText(row.g1), 'g1', idx, g1Span[idx],
        mode === 'three-col-left-tree' && !row.g2 ? 2 : 1
      );
      const main = mainSpans[idx] === 0 ? '' : fieldCell('col-main', formatMainText(row.main, row), 'main', idx, mainSpans[idx]);

      if (mode === 'two-col') {
        tds += main;
      } else if (mode === 'three-col-bookend') {
        tds += main;
        if (!g2Skip[idx]) {
          tds += fieldCell('col-sub', esc(normalizeNewlines(row.g2)).replace(/\n/g, '<br>'), 'g2', idx, g2Span[idx]);
        }
      } else if (mode === 'three-col-left-tree') {
        if (row.g2 && !g2Skip[idx]) {
          tds += fieldCell('col-sub', renderRichText(row.g2), 'g2', idx, g2Span[idx]);
        }
        tds += main;
      } else {
        tds += main;
        if (extraSpans[idx] !== 0) {
          tds += fieldCell('col-extra', renderRichText(row.extra), 'extra', idx, extraSpans[idx]);
        }
      }

      return `<tr class="${cls.join(' ')}" data-id="${esc(row.id)}" data-row-index="${idx}" data-search="${esc(searchText)}" ${anchorAttr}>${tds}</tr>`;
    });

    const isWide = (table.minWidth || 0) > 0;
    const styleAttr = isWide ? `style="--tbl-min-w:${table.minWidth}px"` : '';
    const wrapCls = `table-wrap mode-${mode}${isWide ? ' is-wide-scroll' : ''}`;
    const resizeRow = renderAtlasResizeRow(colCount, isWide);
    const headerRow = table.hideHeader ? '' : `<tr>${thead}</tr>`;
    const theadHtml = (resizeRow || headerRow) ? `<thead>${resizeRow}${headerRow}</thead>` : '';
    tblBox.innerHTML = `
      <div class="${wrapCls}" ${styleAttr}>
        <table class="atlas-table" data-atlas-sec="${esc(sectionId || '')}">
          ${renderColGroup(table)}
          ${theadHtml}
          <tbody>${trs.join('')}</tbody>
        </table>
      </div>
    `;
    tblBox.querySelectorAll('a.inline-link').forEach((a) => {
      a.addEventListener('click', (e) => e.stopPropagation());
    });
    bindRowMedia(tblBox, table);
    bindTableRowReorder(tblBox, table, 'tr[data-id]');
    tblBox.querySelectorAll('tbody tr').forEach((tr) => {
      tr.addEventListener('click', () => {
        if (!canEdit()) return;
        activeSectionId = sectionId;
        openRowModal(tr.dataset.id);
      });
    });
    bindBatchMergeCells(tblBox, sheet, sectionId, (td) => {
      const tr = td.closest('tr');
      const start = Number(tr.dataset.rowIndex);
      return { targets: rows.slice(start, start + td.rowSpan), field: td.dataset.merge, firstRowId: tr.dataset.id };
    });
    return anchorChips;
  }

  function renderNotes(sheet, isPureNotes) {
    const notes = sheet.notes || [];
    const notesSec = $('notes-section');
    notesSec.hidden = isPureNotes || notes.length === 0;
    renderNoteCards($('notes-grid'), isPureNotes ? [] : notes, (id) => openNoteModal(id, notes));
  }

  function noteSearchText(note) {
    return [note.title, note.content].join(' ').toLowerCase();
  }

  function renderNoteCards(grid, notes, editNote, contentOnly = false) {
    grid.innerHTML = notes.map((note) => `
      <div class="note-card" data-nid="${esc(note.id)}" data-search="${esc(noteSearchText(note))}">
        ${!contentOnly && note.title?.trim() ? '<div class="note-card-title">' + esc(note.title) + '</div>' : ''}
        <div class="note-card-body">${renderRichText(note.content || (contentOnly ? note.title : ''))}</div>
      </div>
    `).join('');
    grid.querySelectorAll('a.inline-link').forEach((a) => {
      a.addEventListener('click', (e) => e.stopPropagation());
    });
    grid.querySelectorAll('.note-card').forEach((card) => {
      card.addEventListener('click', () => editNote(card.dataset.nid));
    });
  }

  // --- Image Compression & Pack Sync ---
  async function compressImageFile(file) {
    const rawDataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = rawDataUrl;
    });

    const maxDim = 1280;
    const maxBytes = 250 * 1024;
    let { width, height } = img;
    if (file.size <= maxBytes && width <= maxDim && height <= maxDim) {
      return { dataUrl: rawDataUrl, info: `原图 ${(file.size / 1024).toFixed(0)}KB（无需压缩）` };
    }
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    let outUrl;
    for (;;) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      let q = 0.86;
      outUrl = canvas.toDataURL('image/jpeg', q);
      while (outUrl.length * 0.75 > maxBytes && q > 0.46) {
        q -= 0.1;
        outUrl = canvas.toDataURL('image/jpeg', q);
      }
      if (outUrl.length * 0.75 <= maxBytes) break;
      width = Math.max(1, Math.floor(width * 0.8));
      height = Math.max(1, Math.floor(height * 0.8));
    }
    const estKb = Math.round((outUrl.length * 0.75) / 1024);
    return {
      dataUrl: outUrl,
      info: `已自动压缩：${(file.size / 1024).toFixed(0)}KB → ~${estKb}KB`,
    };
  }

  async function addGridImage(file, packName, input, tip, onReady) {
    if (!file || input.disabled) return;
    input.disabled = true;
    tip.textContent = '正在处理图片…';
    try {
      if (mediaCfg.endpoint && mediaCfg.accessKeyId && mediaCfg.secretAccessKey) {
        const ref = await uploadToCloudStorage(file, 'atlas/');
        if (httpUrl(ref)?.protocol !== 'https:') throw new Error('图片公开地址须使用 HTTPS');
        if (onReady(ref, false)) tip.textContent = '已上传原图';
      } else {
        const { dataUrl, info } = await compressImageFile(file);
        await ensureImagePack(packName);
        const pack = imgPackCache[packName] ||= {};
        const key = `u_${uid()}.jpg`;
        pack[key] = dataUrl;
        if (onReady(`${packName}:${key}`, true)) tip.textContent = info;
        else delete pack[key];
      }
    } catch (err) {
      tip.textContent = err.message || '图片处理失败';
    } finally {
      input.disabled = false;
    }
  }

  async function pushImagePack(packName, commitMsg) {
    const pack = imgPackCache[packName];
    if (!pack) return;
    await idbSet(`pack:${packName}`, pack);
    if (!cfg.token) return;
    try {
      await putGitCodeFile(`data/images/${packName}.json`, JSON.stringify(pack), '', commitMsg, true);
    } catch (err) {
      console.error('Image pack push failed:', err);
      showToast('图包上传 GitCode 失败：' + err.message);
    }
  }

  // --- Grid Whole-Row Edit (Text + Images) ---
  let editingImageCells = new Map();
  let editingGridUploads = [];
  let editingImgDirty = false;
  let editingPackName = 'museum';
  let editingImgCellRef = null;

  function renderCellModalImages() {
    const list = $('cf-img-list');
    list.innerHTML = [...editingImageCells.values()].flatMap((images, group) =>
      images.map((ref, idx) => {
        const src = gridImageSrc(ref);
        return `
          <div class="cf-img-item">
            ${src ? `<img src="${esc(src)}" alt="" />` : '<div class="cell-img-loading">图</div>'}
            <span class="cf-img-name">${esc(String(ref).split("/").pop())}</span>
            <button type="button" class="cf-img-rm" data-group="${group}" data-idx="${idx}" title="移除媒体" aria-label="移除媒体">移除媒体</button>
          </div>`;
      })
    ).join('');
    list.querySelectorAll('.cf-img-rm').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!canEdit()) return;
        [...editingImageCells.values()][Number(btn.dataset.group)].splice(Number(btn.dataset.idx), 1);
        renderCellModalImages();
      });
    });
  }

  function openGridRowModal(rowId) {
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    const row = table.rows.find((r) => r.id === rowId);
    if (!row) return;

    const headers = tableHeaders(table);
    const labels = structuralColumnLabels(table);
    $('cf-video').value = rowVideoUrls(row).join('\n');
    cellMediaUpload.reset();
    refreshGridMediaLinks();
    editingPackName = table.imgPack || 'museum';
    editingImgDirty = false;
    $('cf-img-tip').textContent = '';
    $('cf-row-id').value = rowId;
    $('cell-modal-title').textContent = `编辑整行 · ${sheet.title}`;

    // Identify text cells vs image cell
    const textCells = [];
    editingImgCellRef = null;
    editingImageCells = new Map();
    editingGridUploads = [];
    row.cells.forEach((c) => {
      const lbl = headers[c.colIdx] || `列 ${c.colIdx + 1}`;
      const isImgCol = lbl === '图鉴' || (c.images?.length && !c.text);
      if (c.images?.length || isImgCol) editingImageCells.set(c, [...(c.images || [])]);
      if (isImgCol) editingImgCellRef ||= c;
      else textCells.push({ cell: c, label: labels[c.colIdx] || lbl });
    });

    $('grid-edit-fields').innerHTML = textCells
      .map(
        ({ cell, label }) => `
      <label>
        <span>${esc(label)}</span>
        <textarea class="gr-input" data-cid="${esc(cell.id)}" rows="${(cell.text || '').length > 26 || (cell.text || '').includes('\n') ? 3 : 1}">${esc(cell.text || '')}</textarea>
      </label>`
      )
      .join('');

    editingImgCellRef ||= editingImageCells.keys().next().value;
    $('cf-img-section').hidden = !editingImgCellRef;
    const imageCells = editingImageCells;
    const images = [...imageCells.values()].flat();
    renderCellModalImages();
    $('cell-modal').hidden = false;
    const packs = new Set(images.filter((ref) => !/^https:\/\//i.test(ref)).map((ref) => ref.split(':', 1)[0]));
    Promise.all(Array.from(packs, ensureImagePack)).then(() => {
      if (editingImageCells === imageCells && !$('cell-modal').hidden) renderCellModalImages();
    });
  }

  $('btn-add-cell-img').addEventListener('click', () => {
    if (!canEdit()) return;
    $('cf-img-file').value = '';
    $('cf-img-file').click();
  });

  $('cf-img-file').addEventListener('change', (e) => {
    if (!canEdit()) return;
    const input = e.target;
    const imageCells = editingImageCells;
    const images = imageCells.get(editingImgCellRef);
    addGridImage(input.files[0], editingPackName, input, $('cf-img-tip'), (ref, local) => {
      if ($('cell-modal').hidden || editingImageCells !== imageCells) return false;
      images.push(ref);
      if (!local) editingGridUploads.push(ref);
      editingImgDirty ||= local;
      renderCellModalImages();
      return true;
    });
  });

  $('btn-del-grid-row').addEventListener('click', async () => {
    if (!canEdit()) return;
    const rid = $('cf-row-id').value;
    if (!rid || !confirm('确定删除这一整行记录吗？')) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    if ($('cf-img-file').disabled || cellMediaUpload.busy) return;
    const removed = table.rows.find((row) => row.id === rid);
    if (!removed) return;
    const urls = [...rowMediaUrls(removed), ...editingGridUploads, ...cellMediaUpload.uploadedUrls];
    snapshotActiveStore(undoLabel('删除行', removed.cells.find((cell) => String(cell.text ?? '').trim())?.text || sheet.title));
    table.rows = table.rows.filter((r) => r.id !== rid);
    closeModal($('cell-modal'));
    renderApp();
    await saveMediaEdit('删除行：' + sheet.title, urls);
  });

  $('cell-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    if ($('cf-img-file').disabled || cellMediaUpload.busy) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    if (table?.mode !== 'grid') return;
    const row = table.rows.find((r) => r.id === $('cf-row-id').value);
    if (!row) return showToast('这条记录已不存在');
    const links = mediaLinks($('cf-video').value);
    if (!links.every(httpUrl)) return showToast('请输入有效的 HTTP(S) 图片或视频链接，每行一个');
    snapshotActiveStore(undoLabel('编辑行', row.cells.find((cell) => String(cell.text ?? '').trim())?.text || sheet.title));
    const previousUrls = [...rowMediaUrls(row), ...editingGridUploads, ...cellMediaUpload.uploadedUrls];
    const originalVideoUrls = rowVideoUrls(row);
    retainRowVideoSources(row, links, originalVideoUrls);
    $('grid-edit-fields')
      .querySelectorAll('.gr-input')
      .forEach((inp) => {
        const c = row.cells.find((x) => x.id === inp.dataset.cid);
        if (c) c.text = inp.value.trim();
      });
    for (const [cell, images] of editingImageCells) cell.images = [...images];
    const tabId = activeTabId;
    const packName = editingPackName;
    const prepare = editingImgDirty ? () => pushImagePack(packName, `更新图鉴图片：${sheet.title}`) : undefined;
    closeModal($('cell-modal'));
    renderApp();
    await saveMediaEdit('编辑行：' + sheet.title, previousUrls, rowMediaUrls(row), tabId, prepare);
  });

  // --- Quote Add / Edit Modal ---
  function openQuoteModal(qid = null) {
    if (!canEdit()) return;
    const qd = quotesData || { groups: [{ id: 'default', title: '默认' }], entries: [] };
    const entry = qid ? (qd.entries || []).find((x) => x.id === qid) : null;
    $('quote-modal-title').textContent = entry ? '编辑摘抄' : '新增摘抄';
    $('qf-id').value = entry ? entry.id : '';
    $('qf-group').innerHTML = (qd.groups || [])
      .map((g) => `<option value="${esc(g.id)}">${esc(g.title)}</option>`)
      .join('');
    const defaultGroup = qd.groups?.find((group) => group.id === 'default') || qd.groups?.[0];
    $('qf-group').value = entry ? entry.group : activeQuoteGroup !== 'all' ? activeQuoteGroup : defaultGroup?.id || '';
    $('qf-quote').value = entry ? entry.quote || '' : '';
    $('qf-author').value = entry ? entry.author || '' : '';
    $('qf-source').value = entry ? entry.source || '' : '';
    $('qf-tags').value = entry ? (entry.tags || []).join(' ') : '';
    const hasMeta = !!(entry && (entry.author || entry.source || (entry.tags && entry.tags.length)));
    $('qf-more-fields').hidden = !hasMeta;
    $('btn-quote-more').textContent = hasMeta ? '收起' : '更多';
    $('quote-edit-only').hidden = !entry;
    $('quote-modal').hidden = false;
  }

  $('btn-quote-copy').addEventListener('click', () => {
    const entry = (quotesData?.entries || []).find((x) => x.id === $('qf-id').value);
    const quote = entry || { quote: $('qf-quote').value, author: $('qf-author').value, source: $('qf-source').value };
    if (quote.quote.trim()) copyQuote(quote);
  });

  $('btn-quote-more').addEventListener('click', () => {
    const box = $('qf-more-fields');
    box.hidden = !box.hidden;
    $('btn-quote-more').textContent = box.hidden ? '更多' : '收起';
  });

  $('quote-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    quotesData = quotesData || { schemaVersion: 1, groups: [{ id: 'default', title: '默认' }], entries: [] };
    const id = $('qf-id').value;
    const text = $('qf-quote').value.trim();
    if (!text) return showToast('请输入摘抄内容');
    const index = id ? quotesData.entries.findIndex((entry) => entry.id === id) : -1;
    if (id && index < 0) return showToast('这条摘抄已不存在');
    const tags = $('qf-tags')
      .value.split(/[\s,，]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nowIso = new Date().toISOString();

    saveQuoteUndo(undoLabel(id ? '编辑摘抄' : '新增摘抄', text));

    if (id) {
      quotesData.entries[index] = {
        ...quotesData.entries[index],
        quote: text,
        group: $('qf-group').value,
        author: $('qf-author').value.trim(),
        source: $('qf-source').value.trim(),
        tags,
        updatedAt: nowIso,
      };
    } else {
      quotesData.entries.unshift({
        id: uid(),
        quote: text,
        group: $('qf-group').value,
        author: $('qf-author').value.trim(),
        source: $('qf-source').value.trim(),
        tags,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    $('quote-modal').hidden = true;
    renderApp();
    await pushCurrentDomain(`${id ? '更新' : '新增'}摘抄：${text.slice(0, 18)}`);
  });

  $('btn-del-quote').addEventListener('click', async () => {
    if (!canEdit()) return;
    const id = $('qf-id').value;
    const entry = quotesData?.entries.find((item) => item.id === id);
    if (!entry || !confirm('确定删除这条摘抄吗？')) return;
    saveQuoteUndo(undoLabel('删除摘抄', entry.quote));
    quotesData.entries = (quotesData.entries || []).filter((x) => x.id !== id);
    $('quote-modal').hidden = true;
    renderApp();
    await pushCurrentDomain('删除摘抄');
  });

  // --- Grid Row Add Modal (for Museum / Animal etc.) ---
  let gaImages = [];
  let gaImgDirty = false;
  let gaPackName = 'museum';

  function openGridAddModal() {
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    const headers = tableHeaders(table);

    $('ga-video').value = '';
    gridAddMediaUpload.reset();
    refreshGridAddMediaLinks();
    gaPackName = table.imgPack || 'museum';
    gaImages = [];
    gaImgDirty = false;
    $('ga-img-list').innerHTML = '';
    $('ga-img-tip').textContent = '';
    $('grid-add-title').textContent = `新增 · ${sheet.title}`;

    const hasImgCol = headers.at(-1) === '图鉴';
    const labels = structuralColumnLabels(table);
    const textCols = hasImgCol ? labels.slice(0, -1) : labels;
    $('grid-add-fields').innerHTML = textCols
      .map(
        (h) => `
      <label>
        <span>${esc(h)}</span>
        <textarea class="ga-input" rows="2" placeholder="输入${esc(h)}"></textarea>
      </label>`
      )
      .join('');

    const inputs = Array.from($('grid-add-fields').querySelectorAll('.ga-input')).slice(0, 2);
    bindCategoryPicks(inputs, gridCategories(table), tableColumnCount(table) >= 3);
    $('ga-img-wrap').hidden = !hasImgCol;
    $('grid-add-modal').hidden = false;
  }

  $('btn-ga-img').addEventListener('click', () => {
    if (!canEdit()) return;
    $('ga-img-file').value = '';
    $('ga-img-file').click();
  });

  $('ga-img-file').addEventListener('change', (e) => {
    if (!canEdit()) return;
    const input = e.target;
    const images = gaImages;
    addGridImage(input.files[0], gaPackName, input, $('ga-img-tip'), (ref, local) => {
      if ($('grid-add-modal').hidden || gaImages !== images) return false;
      gaImages = [ref];
      gaImgDirty = local;
      $('ga-img-list').innerHTML = `<div class="cf-img-item"><img src="${esc(gridImageSrc(ref))}" alt="" /></div>`;
      return true;
    });
  });

  $('grid-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    if ($('ga-img-file').disabled || gridAddMediaUpload.busy) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    if (table?.mode !== 'grid') return;
    const headers = tableHeaders(table);
    const hasImgCol = headers.at(-1) === '图鉴';
    const links = mediaLinks($('ga-video').value);
    if (!links.every(httpUrl)) return showToast('请输入有效的 HTTP(S) 图片或视频链接，每行一个');
    const inputs = [...$('grid-add-fields').querySelectorAll('.ga-input')];
    const cells = inputs.map((inp, idx) => ({
      id: uid(),
      text: inp.value.trim(),
      rowspan: 1,
      colspan: 1,
      colIdx: idx,
      images: [],
    }));
    if (!links.length && !gaImages.length && !cells.some((cell) => cell.text)) return showToast('请填写至少一列');
    if (hasImgCol) {
      cells.push({
        id: uid(),
        text: '',
        rowspan: 1,
        colspan: 1,
        colIdx: cells.length,
        images: [...gaImages],
      });
    }
    snapshotActiveStore(undoLabel('新增行', cells.find((cell) => cell.text)?.text || sheet.title));
    table.rows.push({ id: uid(), isHeader: false, cells, videoUrl: links.join('\n') });
    const addedMediaUploads = [...gridAddMediaUpload.uploadedUrls];
    const tabId = activeTabId;
    const packName = gaPackName;
    const prepare = gaImgDirty ? () => pushImagePack(packName, `新增图鉴图片：${sheet.title}`) : undefined;
    closeModal($('grid-add-modal'));
    renderApp();
    await saveMediaEdit('新增：' + sheet.title, addedMediaUploads, links, tabId, prepare);
  });

  // --- Search within the current view and across the library ---
  function applySearch() {
    const allTabs = getAllTabs();
    const q = elSearchInput.value.trim().toLowerCase();
    elSearchClear.classList.toggle('show', q.length > 0);

    if (searchScope === 'global' && q) {
      elSheetView.hidden = elQuotesView.hidden = elCourseView.hidden = elGrowthView.hidden = elLedgerView.hidden = elDatesView.hidden = elMemoView.hidden = true;
      elGlobalResults.hidden = false;
      const hits = [];
      for (const category of courseCategories()) {
        for (const course of category.courses) {
          let match;
          for (const block of course.blocks) {
            const content = courseBlockText(block);
            if (!content.toLowerCase().includes(q)) continue;
            match = content;
            break;
          }
          if (!match && !course.name.toLowerCase().includes(q)) continue;
          const index = match ? match.toLowerCase().indexOf(q) : 0;
          const start = Math.max(0, index - 18);
          hits.push({
            tabId: 'courses',
            grpId: category.id,
            sheetId: course.id,
            path: [tabDisplayTitle('courses'), category.source, category.name].filter(Boolean).join(' · '),
            main: course.name,
            sub: match?.slice(start, start + Math.max(80, q.length)).trim(),
          });
        }
      }
      const addNoteHits = (notes, location) => {
        for (const note of notes || []) {
          if (noteSearchText(note).includes(q)) {
            hits.push({
              ...location,
              main: note.title || (note.content || '').slice(0, 70),
              sub: note.title ? (note.content || '').slice(0, 70) : '',
              noteId: note.id,
            });
          }
        }
      };
      for (const tab of allTabs) {
        for (const grp of tab.groups) {
          for (const sh of grp.sheets) {
            const path = `${tabTitles[tab.id] || tab.title || tabDisplayTitle(tab.id)} · ${grp.title} · ${sh.title}`;
            for (const { id, title, table, _isVirtual } of getSheetSections(sh)) {
              const sectionId = _isVirtual ? null : id;
              const location = {
                tabId: tab.id, grpId: grp.id, sheetId: sh.id, sectionId,
                path: sectionId ? `${path} · ${title}` : path,
              };
              if (table.mode === 'gallery') {
                for (const item of table.items || []) {
                  if ([item.title, item.note].join(' ').toLowerCase().includes(q)) {
                    hits.push({
                      ...location,
                      main: item.title,
                      sub: item.note,
                    });
                  }
                }
              } else if (table.mode === 'notes') {
                addNoteHits(table.items, location);
              } else if (table.mode === 'rich-doc') {
                for (const blk of table.blocks || []) {
                  const lines = [];
                  if (blk.type === 'heading' && blk.text) lines.push(blk.text);
                  else if (blk.type === 'paragraph') lines.push((blk.runs || []).map((r) => r.text || '').join(''));
                  else if (blk.type === 'outline') outlineNodesText(blk.nodes, lines);
                  else if (blk.type === 'table') {
                    for (const row of blk.rows || []) {
                      const rowTxt = row.map((c) => (c.paragraphs || []).map((p) => (p.runs || []).map((r) => r.text || '').join('')).join(' ')).filter(Boolean).join(' · ');
                      if (rowTxt) lines.push(rowTxt);
                    }
                  }
                  for (const line of lines) {
                    if (line.toLowerCase().includes(q)) {
                      hits.push({ ...location, main: line.slice(0, 48), sub: line.slice(48, 120) });
                      break;
                    }
                  }
                }
              } else if (table.mode === 'grid') {
                for (const r of table.rows || []) {
                  const hay = [...r.cells.map((c) => c.text), r.note].join(' ');
                  if (hay.toLowerCase().includes(q)) {
                    const parts = r.cells.map((c) => c.text).filter(Boolean);
                    hits.push({
                      ...location,
                      main: parts.slice(0, 2).join(' · '),
                      sub: parts.slice(2).join(' · ').slice(0, 75),
                      rowId: r.id,
                    });
                  }
                }
              } else {
                for (const r of table.rows || []) {
                  const hay = [r.g1, r.g2, r.main, r.extra, r.note].join(' ').toLowerCase();
                  if (hay.includes(q)) {
                    hits.push({
                      ...location,
                      main: r.main,
                      sub: [r.g1, r.g2, r.extra].filter(Boolean).join(' · '),
                      rowId: r.id,
                    });
                  }
                }
              }
            }
            addNoteHits(sh.notes, { tabId: tab.id, grpId: grp.id, sheetId: sh.id, path: `${path} · 补充` });
          }
        }
      }
      if (quotesData && Array.isArray(quotesData.entries)) {
        const gm = {};
        (quotesData.groups || []).forEach((g) => (gm[g.id] = g.title));
        for (const qe of quotesData.entries) {
          const hay = [qe.quote, qe.author, qe.source, (qe.tags || []).join(' ')].join(' ').toLowerCase();
          if (hay.includes(q)) {
            hits.push({
              tabId: 'quotes',
              grpId: qe.group,
              sheetId: '',
              path: `${tabDisplayTitle('quotes')} · ${gm[qe.group] || '默认'}`,
              main: qe.quote,
              sub: [qe.author, qe.source].filter(Boolean).join(' · '),
              rowId: null,
            });
          }
        }
      }
      if (datesData && Array.isArray(datesData.items)) {
        for (const de of datesData.items) {
          const hay = [de.title, de.note, formatDateSubtitle(de)].join(' ').toLowerCase();
          if (hay.includes(q)) {
            hits.push({
              tabId: 'dates',
              grpId: '',
              sheetId: '',
              path: tabDisplayTitle('dates'),
              main: de.title,
              sub: [formatDateSubtitle(de), de.note].filter(Boolean).join(' · '),
              rowId: null,
            });
          }
        }
      }
      if (ledgerData && Array.isArray(ledgerData.entries)) {
        for (const le of ledgerData.entries) {
          const cat = getLedgerCategory(le.type, le.categoryId);
          const hay = [cat.name, le.note, le.date, String(le.amount)].join(' ').toLowerCase();
          if (hay.includes(q)) {
            hits.push({
              tabId: 'ledger',
              grpId: '',
              sheetId: '',
              path: `${tabDisplayTitle('ledger')} · ${le.date || ''}`,
              main: `${cat.icon} ${cat.name}  ${le.type === 'income' ? '+' : '-'}¥${formatMoney(le.amount)}`,
              sub: le.note || '',
              rowId: null,
            });
          }
        }
      }
      if (growthData && Array.isArray(growthData.groups)) {
        for (const grp of growthData.groups) {
          const sources = grp.sheets?.length
            ? grp.sheets.filter((s) => s.type !== 'vault').map((s) => ({ sheetId: s.id, title: `${grp.title} · ${s.title}`, entries: s.entries || [], sections: s.sections }))
            : [{ sheetId: '', title: grp.title, entries: grp.entries || [], sections: null }];
          for (const src of sources) {
            for (const ge of src.entries) {
              const hay = [ge.title, ge.content, ge.takeaway, (ge.tags || []).join(' ')].join(' ').toLowerCase();
              if (hay.includes(q)) {
                hits.push({
                  tabId: 'growth',
                  grpId: grp.id,
                  sheetId: src.sheetId,
                  path: `${tabDisplayTitle('growth')} · ${src.title}`,
                  main: ge.title || '无标题',
                  sub: (ge.takeaway || ge.content || '').slice(0, 80),
                  rowId: null,
                });
              }
            }
            if (Array.isArray(src.sections)) {
              for (const sec of src.sections) {
                const table = sec.table;
                if (!table) continue;
                const loc = { tabId: 'growth', grpId: grp.id, sheetId: src.sheetId, path: `${tabDisplayTitle('growth')} · ${src.title} · ${sec.title}` };
                if (table.mode === 'notes') {
                  for (const item of table.items || []) {
                    if ([item.title, item.content].join(' ').toLowerCase().includes(q)) {
                      hits.push({ ...loc, main: item.title || sec.title, sub: (item.content || '').slice(0, 80), rowId: null });
                    }
                  }
                } else if (table.mode === 'grid') {
                  for (const r of table.rows || []) {
                    const txt = (r.cells || []).map((c) => c.text).filter(Boolean).join(' · ');
                    if (`${txt} ${r.note || ''}`.toLowerCase().includes(q)) {
                      hits.push({ ...loc, main: txt, sub: r.note || '', rowId: r.id });
                    }
                  }
                } else {
                  for (const r of table.rows || []) {
                    const hay = [r.g1, r.g2, r.main, r.extra, r.note].join(' ').toLowerCase();
                    if (hay.includes(q)) {
                      hits.push({ ...loc, main: r.main || r.g1 || '', sub: [r.g1, r.g2, r.extra].filter(Boolean).join(' · '), rowId: r.id });
                    }
                  }
                }
              }
            }
          }
        }
      }
      elSearchStatus.textContent = `全库共找到 ${hits.length} 处匹配`;
      elSearchStatus.classList.add('show');
      elGlobalResults.innerHTML = hits.length
        ? hits
            .slice(0, 80)
            .map(
              (h, idx) => `
          <div class="g-hit" data-idx="${idx}">
            <div class="g-hit-path">${esc(h.path)}</div>
            <div class="g-hit-main">${esc(h.main)}</div>
            ${h.sub ? `<div class="g-hit-sub">${esc(h.sub)}</div>` : ''}
          </div>`
            )
            .join('')
        : '<div style="text-align:center;color:var(--ink-faint);padding:24px 0;font-size:13px;">全库未找到匹配记录</div>';

      elGlobalResults.querySelectorAll('.g-hit').forEach((el) => {
        el.addEventListener('click', () => {
          const h = hits[Number(el.dataset.idx)];
          activeSectionId = null;
          activeTabId = h.tabId;
          if (h.tabId === 'quotes') {
            activeQuoteGroup = h.grpId || 'all';
          } else if (h.tabId === 'courses') {
            activeCourseCategoryId = h.grpId;
            activeCourseId = h.sheetId;
          } else if (h.tabId === 'growth') {
            activeGrowthGroupId = h.grpId;
          } else {
            activeGroupId = h.grpId;
            activeSheetId = h.sheetId;
          }
          searchScope = 'sheet';
          elScopeBtn.textContent = '本表';
          elScopeBtn.classList.remove('global');
          renderApp();
          if (h.tabId === 'courses' || h.tabId === 'growth') return;
          const section = h.sectionId ? document.getElementById(`sec-${h.sectionId}`) : null;
          const box = section || $('table-container');
          const row = h.rowId && Array.from(box.querySelectorAll('tr[data-id]')).find((tr) => tr.dataset.id === h.rowId);
          const note = h.noteId && Array.from((section || $('notes-grid')).querySelectorAll('.note-card'))
            .find((card) => card.dataset.nid === h.noteId);
          scrollToContent(note || row || section, 16);
        });
      });
      return;
    }

    elGlobalResults.hidden = true;
    if (activeTabId === 'courses') {
      elCourseView.hidden = false;
      const matches = [];
      elCourseView.querySelectorAll('[data-course-search]').forEach((element) => {
        const match = !!q && element.textContent.toLowerCase().includes(q);
        element.classList.toggle('course-search-hit', match);
        if (match) matches.push(element);
      });
      elSearchStatus.classList.toggle('show', !!q);
      if (!q) return;
      elSearchStatus.textContent = matches.length ? `当前课程找到 ${matches.length} 处匹配` : '当前课程无匹配';
      const first = matches[0];
      const wrap = first?.closest('.course-table-wrap');
      if (wrap) {
        const left = first.getBoundingClientRect().left - wrap.getBoundingClientRect().left;
        wrap.scrollTo({ left: wrap.scrollLeft + left - 12, behavior: 'smooth' });
      }
      scrollToContent(first, 16);
      return;
    }
    if (activeTabId === 'growth') {
      const sh = getActiveSheet();
      const isRichGrowth = sh && (Array.isArray(sh.sections) || (sh.type === 'encrypted-sheet' && docVaultSession?.sheetId === sh.id));
      if (!isRichGrowth) {
        renderGrowthTab();
        return;
      }
    }
    if (activeTabId === 'quotes') {
      renderQuotesTab();
      return;
    }
    if (activeTabId === 'ledger') {
      renderLedgerTab();
      return;
    }
    if (activeTabId === 'dates') {
      renderDatesTab();
      return;
    }
    if (activeTabId === 'memo' && !activeMemoSheetId) {
      renderMemoTab();
      return;
    }
    if (activeTabId !== 'growth' && !allTabs.length) return;
    elSheetView.hidden = false;
    const trs = $('table-container').querySelectorAll('[data-search]:not([hidden])');
    if (!q) {
      trs.forEach((tr) => tr.classList.remove('search-hit', 'search-dim'));
      elSearchStatus.classList.remove('show');
      return;
    }
    let count = 0;
    let first = null;
    trs.forEach((tr) => {
      const m = (tr.dataset.search || '').includes(q);
      tr.classList.toggle('search-hit', m);
      tr.classList.toggle('search-dim', !m);
      if (m) {
        count++;
        if (!first) first = tr;
      }
    });
    elSearchStatus.textContent = count > 0 ? `当前表找到 ${count} 处匹配` : '当前表无匹配（点右侧切「全库」可跨表搜）';
    elSearchStatus.classList.add('show');
    if (first) {
      const topH = $('topbar').offsetHeight + 16;
      window.scrollTo({ top: first.getBoundingClientRect().top + window.scrollY - topH, behavior: 'smooth' });
    }
  }

  // --- Row Add / Edit Modal ---
  function mediaLinks(value) {
    return normalizeNewlines(value).split('\n').map((line) => line.trim()).filter(Boolean);
  }

  function isEncryptedImageUrl(u) {
    return typeof u === 'string' && (/#enc-image\b/i.test(u) || /\.enc(\?|#|$)/i.test(u));
  }

  function isImageUrl(u) {
    return /\.(png|jpe?g|webp|gif|bmp|avif)(\?.*)?$/i.test(u) || isEncryptedImageUrl(u);
  }

  function mediaSources(value) {
    return mediaLinks(value).flatMap((link, index) => {
      const url = httpUrl(link);
      return url ? [{ index, url: url.href, isImage: isImageUrl(link) || url.hash === '#image' }] : [];
    });
  }

  function renderMediaBadges(row) {
    const sources = mediaSources(row.videoUrl);
    const image = sources.some(({ isImage }) => isImage)
      ? '<button type="button" class="tag-dot media-img-dot" title="查看展示图片" aria-label="查看展示图片">🖼</button>' : '';
    const video = sources.some(({ isImage }) => !isImage)
      ? '<button type="button" class="tag-dot video-play-dot" title="播放展示视频" aria-label="播放展示视频">▶</button>' : '';
    return image + video;
  }

  function openAttachmentImages(sources, selected = sources[0]) {
    const items = sources.map(({ url }) => ({ url, caption: '' }));
    openLightbox(selected.url, '', items, sources.indexOf(selected));
  }

  function gridRowCells(rows) {
    const spanning = new Map();
    return rows.map((row, index) => {
      for (const [column, entry] of spanning) {
        if (entry.end <= index) spanning.delete(column);
      }
      const cells = new Map([...spanning].map(([column, entry]) => [column, entry.cell]));
      for (const cell of row.cells) {
        cells.set(cell.colIdx, cell);
        if (cell.rowspan > 1) spanning.set(cell.colIdx, { cell, end: index + cell.rowspan });
      }
      return [...cells.values()].sort((a, b) => a.colIdx - b.colIdx);
    });
  }

  function mediaCaption(row, table, cells = row.cells) {
    const fields = cells ? cells.map((cell) => cell.text) : tableFields(table).map((field) => row[field]);
    return fields.map((value) => normalizeNewlines(value)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim()).filter(Boolean).join('\n');
  }

  function mediaCaptionTable(row, table, cells) {
    const values = cells
      ? Array.from({ length: tableColumnCount(table) }, (_, index) => cells.find((cell) => cell.colIdx === index)?.text || '')
      : tableFields(table).map((field) => row[field]);
    return `<div class="video-caption-table-wrap"><table class="video-caption-table"><tbody><tr>${values.map((value) => `<td>${esc(normalizeNewlines(value || ''))}</td>`).join('')}</tr></tbody></table></div>`;
  }

  function renderMediaTags(row) {
    const badges = renderMediaBadges(row);
    return badges ? `<span class="row-tags" data-media-row="${esc(row.id)}">${badges}</span>` : '';
  }

  function bindRowMedia(container, table, rowCells) {
    const rowsById = new Map(table.rows.map((row, index) => [row.id, { row, index }]));
    container.querySelectorAll('[data-media-row] button').forEach((button) => {
      const { row, index } = rowsById.get(button.parentElement.dataset.mediaRow);
      const caption = mediaCaption(row, table, rowCells?.[index]);
      if (caption) button.title += ` · ${caption}`;
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        if (button.classList.contains('media-img-dot')) {
          const images = mediaSources(row.videoUrl).filter(({ isImage }) => isImage);
          if (images.length) openAttachmentImages(images);
        } else {
          openVideoLightbox(row.videoUrl, button, mediaCaptionTable(row, table, rowCells?.[index]));
        }
      });
    });
  }

  const mediaPlayerCleanup = new WeakMap();

  function renderMediaPlaylist(sources, box, select, download, autoplay = false) {
    const location = currentMediaLocation();
    select.hidden = sources.length < 2;
    select.innerHTML = sources.map(({ index, isImage }, i) => `<option value="${index}">${isImage ? '图片' : '视频'} ${i + 1}</option>`).join('');
    box.hidden = !sources.length;
    const showSource = async () => {
      mediaPlayerCleanup.get(box)?.();
      box.replaceChildren();
      const source = sources[select.selectedIndex];
      if (!source) return;
      const { url, isImage } = source;
      download.onclick = () => downloadMedia(url, isImage ? 'image' : 'video');
      if (isImage) {
        box.innerHTML = `<button type="button" class="media-preview-image" aria-label="查看大图"><img src="${esc(url)}" alt="展示图片"></button>`;
        box.firstElementChild.addEventListener('click', () => openAttachmentImages(sources.filter((entry) => entry.isImage), source));
        return;
      }

      const player = document.createElement('video');
      player.controls = box.id !== 'video-lightbox-player';
      player.playsInline = true;
      player.autoplay = autoplay;
      player.preload = 'metadata';
      box.append(player);
      if (box.id === 'video-lightbox-player') {
        const controls = $('video-lightbox-controls');
        const seek = $('video-seek');
        const fmt = (seconds) => `${Math.floor((seconds || 0) / 60)}:${String(Math.floor((seconds || 0) % 60)).padStart(2, '0')}`;
        controls.hidden = false;
        const paint = () => {
          if (!Number.isFinite(player.duration)) return;
          $('video-duration').textContent = fmt(player.duration);
          $('video-current-time').textContent = fmt(player.currentTime);
          if (document.activeElement !== seek) seek.value = String(Math.round(player.currentTime / player.duration * 1000));
        };
        player.addEventListener('loadedmetadata', paint);
        player.addEventListener('timeupdate', paint);
        const playButton = $('video-toggle-play');
        playButton.onclick = () => { if (player.paused) void player.play(); else player.pause(); };
        player.addEventListener('play', () => { playButton.textContent = '❚❚'; playButton.setAttribute('aria-label', '暂停视频'); });
        player.addEventListener('pause', () => { playButton.textContent = '▶'; playButton.setAttribute('aria-label', '播放视频'); });
        let pendingSeekTime = null;
        let lastSeekAt = 0;
        let seekTimer = 0;
        const seekTarget = () => Number(seek.value) / 1000 * player.duration;
        const applySeek = (precise = false) => {
          if (!Number.isFinite(player.duration)) return;
          const time = seekTarget();
          pendingSeekTime = time;
          $('video-current-time').textContent = fmt(time);
          if (player.seeking && !precise) return;
          if (!precise && Date.now() - lastSeekAt < 100) {
            clearTimeout(seekTimer);
            seekTimer = setTimeout(() => applySeek(false), 100 - (Date.now() - lastSeekAt));
            return;
          }
          lastSeekAt = Date.now();
          if (!precise && typeof player.fastSeek === 'function') player.fastSeek(time);
          else player.currentTime = time;
        };
        player.addEventListener('seeked', () => {
          if (pendingSeekTime == null) return;
          const target = pendingSeekTime;
          pendingSeekTime = null;
          if (Math.abs(player.currentTime - target) > 0.35) { player.currentTime = target; lastSeekAt = Date.now(); }
        });
        seek.oninput = () => applySeek(false);
        const finishSeek = () => { clearTimeout(seekTimer); applySeek(true); };
        seek.onchange = finishSeek;
        seek.addEventListener('pointerup', finishSeek);
        seek.addEventListener('touchend', finishSeek, { passive: true });
        for (const eventName of ['touchstart', 'touchmove', 'pointerdown', 'pointermove']) {
          seek.addEventListener(eventName, (event) => event.stopPropagation(), { passive: true });
        }
      } else {
        $('video-lightbox-controls').hidden = true;
      }
      let objectUrl;
      const cleanup = () => {
        player.pause();
        player.removeAttribute('src');
        player.load();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        mediaPlayerCleanup.delete(box);
      };
      mediaPlayerCleanup.set(box, cleanup);
      const cached = await readCachedMedia(url, 'video', location);
      if (mediaPlayerCleanup.get(box) !== cleanup) return;
      if (cached) objectUrl = URL.createObjectURL(cached);
      player.addEventListener('error', () => {
        if (mediaPlayerCleanup.get(box) !== cleanup) return;
        cleanup();
        box.innerHTML = `<a class="video-link-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">▶ 在新窗口打开展示视频</a>`;
      });
      player.src = objectUrl || url;
      if (!cached) {
        const downloadVideo = () => { void cacheMedia(url, 'video', location); };
        if (autoplay) downloadVideo();
        else player.addEventListener('play', downloadVideo, { once: true });
      }
    };
    select.onchange = showSource;
    void showSource();
  }

  function renderEditMediaCards(box, input, busy, afterChange) {
    mediaPlayerCleanup.get(box)?.();
    const sources = mediaSources(input.value);
    const location = currentMediaLocation();
    box.replaceChildren();
    box.hidden = !sources.length;
    if (!sources.length) return;
    const objectUrls = [];
    const videos = [];
    let disposed = false;
    const cleanup = () => {
      disposed = true;
      videos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
      if (mediaPlayerCleanup.get(box) === cleanup) mediaPlayerCleanup.delete(box);
    };
    mediaPlayerCleanup.set(box, cleanup);
    sources.forEach((source, order) => {
      const card = document.createElement('div');
      card.className = 'edit-media-card';
      const label = document.createElement('div');
      label.className = 'edit-media-name';
      label.textContent = `${source.isImage ? '图片' : '视频'} ${order + 1} · ${source.url}`;
      const preview = source.isImage ? document.createElement('img') : document.createElement('video');
      if (!source.isImage) {
        preview.controls = true;
        preview.playsInline = true;
        preview.preload = 'none';
        videos.push(preview);
      } else {
        preview.alt = `媒体预览 ${order + 1}`;
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger-btn';
      remove.textContent = '移除媒体';
      remove.addEventListener('click', () => {
        if (!canEdit() || busy?.()) return;
        if (!confirm('移除此媒体？保存后会同时清理对应的云端文件。')) return;
        const links = mediaLinks(input.value);
        links.splice(source.index, 1);
        input.value = links.join('\n');
        if (afterChange) afterChange();
        else input.dispatchEvent(new Event('input'));
      });
      card.append(label, preview, remove);
      box.append(card);
      void (async () => {
        const kind = source.isImage ? 'image' : 'video';
        const cached = await readCachedMedia(source.url, kind, location);
        if (disposed) return;
        if (cached) {
          const objUrl = URL.createObjectURL(cached);
          objectUrls.push(objUrl);
          if (!source.isImage) preview.preload = 'metadata';
          preview.src = objUrl;
        } else {
          preview.src = source.url;
          if (source.isImage) {
            void cacheMedia(source.url, 'image', location);
          } else {
            preview.addEventListener('play', () => { void cacheMedia(source.url, 'video', location); }, { once: true });
          }
        }
      })();
    });
  }

  function renderVideoPreview(value) {
    const box = $('video-preview');
    $('video-preview-select').hidden = true;
    $('video-actions').hidden = true;
    renderEditMediaCards(box, $('f-video'), () => videoUpload.busy, () => renderVideoPreview($('f-video').value));
  }

  let videoLightboxTrigger;

  function openVideoLightbox(value, trigger, caption) {
    const sources = mediaSources(value).filter(({ isImage }) => !isImage);
    if (!sources.length) return showToast('没有有效的视频链接');
    const modal = $('video-lightbox');
    videoLightboxTrigger = trigger;
    const captionLine = $('video-lightbox-caption');
    captionLine.innerHTML = caption || '';
    captionLine.hidden = !caption;
    modal.hidden = false;
    renderMediaPlaylist(sources, $('video-lightbox-player'), $('video-lightbox-select'), $('video-lightbox-download'), true);
    const counter = $('video-lightbox-counter');
    const select = $('video-lightbox-select');
    const updateCounter = () => { counter.textContent = `${select.selectedIndex + 1} / ${sources.length}`; counter.hidden = sources.length < 2; };
    updateCounter();
    select.addEventListener('change', updateCounter);
    let touchX = 0;
    const playerBox = $('video-lightbox-player');
    playerBox.ontouchstart = (event) => { touchX = event.touches[0]?.clientX || 0; };
    playerBox.ontouchend = (event) => {
      const delta = (event.changedTouches[0]?.clientX || touchX) - touchX;
      if (Math.abs(delta) < 55) return;
      select.selectedIndex = (select.selectedIndex + (delta < 0 ? 1 : sources.length - 1)) % sources.length;
      select.dispatchEvent(new Event('change'));
    };
    modal.querySelector('.close-btn').focus();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('launcher').hidden) return;
    else if (!$('video-lightbox').hidden) closeModal($('video-lightbox'));
    else closeHeaderDropdown();
  });

  function bindMediaLinkRemoval(prefix, inputId, busy) {
    const input = $(inputId);
    const select = $(prefix + '-preview-select');
    const actions = $(prefix + '-link-actions');
    let previewBox = $(prefix + '-preview-list');
    if (!previewBox && actions) {
      previewBox = document.createElement('div');
      previewBox.id = prefix + '-preview-list';
      previewBox.className = 'video-preview';
      previewBox.hidden = true;
      actions.after(previewBox);
    }
    const refresh = () => {
      if (actions) actions.hidden = true;
      if (select) select.hidden = true;
      if (!previewBox) return;
      renderEditMediaCards(previewBox, input, busy);
    };
    input.addEventListener('input', refresh);
    return refresh;
  }

  function removeDraftMediaLink(input, select) {
    if (!canEdit()) return;
    const links = mediaLinks(input.value);
    const index = Number(select.value);
    if (!links[index] || !confirm('移除此媒体？保存后会同时清理对应的云端文件。')) return;
    links.splice(index, 1);
    input.value = links.join('\n');
    input.dispatchEvent(new Event('input'));
  }

  $('btn-delete-video').addEventListener('click', () => {
    if (!videoUpload.busy) removeDraftMediaLink($('f-video'), $('video-preview-select'));
  });

  function bindCategoryPicks(inputs, categories, secondColumn) {
    inputs.forEach((input, column) => {
      if (!input || (column === 1 && !secondColumn)) return;
      const picks = document.createElement('div');
      picks.className = 'group-picks';
      input.closest('label').after(picks);
      const render = () => {
        const query = input.value.trim().toLowerCase();
        const first = inputs[0].value.trim().toLowerCase();
        const values = column === 1 && !first ? [] : [...new Set(categories
          .filter((fields) => column === 0 || fields[0].toLowerCase() === first)
          .map((fields) => fields[column])
          .filter((value) => value && value.toLowerCase().includes(query)))];
        picks.hidden = !values.length;
        picks.replaceChildren(...values.map((value) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'qs-btn';
          button.textContent = value;
          button.addEventListener('click', () => {
            input.value = value;
            input.dispatchEvent(new Event('input'));
          });
          return button;
        }));
      };
      input.oninput = render;
      if (column === 1) {
        const renderFirst = inputs[0].oninput;
        inputs[0].oninput = () => {
          renderFirst();
          render();
        };
      }
      render();
    });
  }

  function gridCategories(table) {
    const columnCount = tableColumnCount(table);
    return gridRowCells(table.rows).flatMap((cells, index) => {
      const row = table.rows[index];
      if (row.isHeader || row.isBanner || row.cells.some((cell) => cell.colIdx === 0 && cell.colspan >= columnCount)) return [];
      return [[0, 1].map((column) => cells.find((cell) => cell.colIdx === column)?.text?.trim() || '')];
    });
  }

  function openRowModal(rowId = null) {
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    const mode = table.mode;
    const isEdit = !!rowId;
    const row = isEdit ? table.rows.find((r) => r.id === rowId) : null;
    if (isEdit && !row) return;

    $('row-modal-title').textContent = isEdit ? `编辑 · ${sheet.title}` : `新增 · ${sheet.title}`;
    $('f-id').value = row ? row.id : '';
    $('f-banner').checked = row ? !!row.isBanner : false;

    const fields = tableFields(table);
    const labels = structuralColumnLabels(table);
    const mainLabel = $('f-main').closest('label');
    const groupTwo = $('wrap-g2');
    if (mode === 'three-col-bookend') mainLabel.after(groupTwo);
    else $('f-group-fields').append(groupTwo);

    $('wrap-count').hidden = !sheet.useRowCount;
    $('f-count').disabled = !sheet.useRowCount;
    $('f-count').value = row ? Math.max(1, Number(row.count) || 1) : 1;

    for (const field of ['g1', 'g2', 'main', 'extra']) {
      $('f-' + field).value = row?.[field] || '';
      $('f-' + field).oninput = null;
    }
    fields.forEach((field, index) => { $('lbl-' + field).textContent = labels[index]; });
    $('row-form').querySelectorAll('.group-picks').forEach((picks) => picks.remove());
    bindCategoryPicks(fields.slice(0, 2).map((field) => $('f-' + field)), table.rows
      .filter((entry) => !entry.isBanner)
      .map((entry) => fields.slice(0, 2).map((field) => entry[field]?.trim() || '')), fields.length >= 3);
    $('f-main').required = !row || !!row.main;
    $('f-extra').value = row ? row.extra || '' : '';
    $('f-note').value = row ? row.note || '' : '';
    $('f-video').value = rowVideoUrls(row).join('\n');
    videoUpload.reset();
    renderVideoPreview($('f-video').value);

    $('edit-only-actions').hidden = !isEdit;
    toggleBannerFields();
    $('row-modal').hidden = false;
  }

  function toggleBannerFields() {
    const isB = $('f-banner').checked;
    $('f-group-fields').hidden = isB;
    const table = getTargetTable();
    const fields = tableFields(table);
    $('wrap-g2').hidden = isB || !fields.includes('g2');
    $('wrap-extra').hidden = isB || table.mode !== 'three-col-plain';
    $('lbl-main').textContent = isB ? '跨列小标题' : structuralColumnLabels(table)[fields.indexOf('main')];
    const picks = $('f-main').closest('label').nextElementSibling;
    if (picks?.classList.contains('group-picks')) {
      if (isB) picks.hidden = true;
      else $('f-main').oninput?.();
    }
  }

  $('f-banner').addEventListener('change', toggleBannerFields);
  $('f-video').addEventListener('input', (e) => renderVideoPreview(e.target.value));
  $('row-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    if (videoUpload.busy) return;
    const sheet = getActiveSheet();
    const table = getTargetTable(sheet);
    if (!table || !tableFields(table).length) return;
    const rows = table.rows;
    const id = $('f-id').value;
    const index = id ? rows.findIndex((entry) => entry.id === id) : -1;
    if (id && index < 0) return showToast('这条记录已不存在');
    const previous = rows[index];
    const isBanner = $('f-banner').checked;
    const countVal = sheet.useRowCount ? Math.max(1, parseInt($('f-count').value, 10) || 1) : previous?.count ?? 1;
    const links = mediaLinks($('f-video').value);
    const item = {
      ...previous,
      id: id || uid(),
      isBanner,
      g1: isBanner ? '' : $('f-g1').value.trim(),
      g2: isBanner ? '' : $('f-g2').value.trim(),
      main: $('f-main').value.trim(),
      extra: isBanner ? '' : $('f-extra').value.trim(),
      count: countVal,
      note: $('f-note').value.trim(),
    };

    if (!item.main && (!previous || previous.main || isBanner)) return showToast('请输入' + $('lbl-main').textContent);
    if (!links.every(httpUrl)) return showToast('请输入有效的 HTTP(S) 图片或视频链接，每行一个');

    if (!id && !isBanner) {
      const fields = tableFields(table);
      const duplicate = rows.some((row) => !row.isBanner &&
        fields.every((field) => String(row[field] ?? '').trim() === item[field]));
      if (duplicate) return showToast('已存在完全相同的内容，无法重复添加');
    }

    snapshotActiveStore(undoLabel(id ? '编辑' : '新增', item.main || sheet.title));
    const previousUrls = [...rowMediaUrls(previous), ...videoUpload.uploadedUrls];
    if (previous) retainRowVideoSources(item, links, rowVideoUrls(previous));
    else item.videoUrl = links.join('\n');
    let actionLabel = '更新';
    if (id) {
      rows[index] = item;
    } else {
      actionLabel = '新增';
      let insertAt = rows.length;
      if (!isBanner && item.g1) {
        let lastG1 = -1;
        let lastG1G2 = -1;
        rows.forEach((r, idx) => {
          if (!r.isBanner && r.g1 === item.g1) {
            lastG1 = idx;
            if (item.g2 && r.g2 === item.g2) lastG1G2 = idx;
          }
        });
        if (lastG1G2 >= 0) insertAt = lastG1G2 + 1;
        else if (lastG1 >= 0) insertAt = lastG1 + 1;
      }
      rows.splice(insertAt, 0, item);
    }

    closeModal($('row-modal'));
    renderApp();
    await saveMediaEdit(actionLabel + '：' + sheet.title + ' · ' + item.main.slice(0, 24), previousUrls, rowMediaUrls(item));
  });

  $('btn-del-row').addEventListener('click', async () => {
    if (!canEdit()) return;
    const id = $('f-id').value;
    if (!id || !confirm('确定删除这条记录吗？')) return;
    const sheet = getActiveSheet();
    const rows = getTargetTable(sheet).rows;
    const idx = rows.findIndex((r) => r.id === id);
    if (idx < 0) return;
    if (videoUpload.busy) return;
    snapshotActiveStore(undoLabel('删除', rows[idx].main || sheet.title));
    const [removed] = rows.splice(idx, 1);
    const urls = [...rowMediaUrls(removed), ...videoUpload.uploadedUrls];
    closeModal($('row-modal'));
    renderApp();
    await saveMediaEdit('删除：' + sheet.title + ' · ' + removed.main.slice(0, 24), urls);
  });

  async function moveRow(delta) {
    if (!canEdit()) return;
    const id = $('f-id').value;
    const sheet = getActiveSheet();
    const rows = getTargetTable(sheet).rows;
    const idx = rows.findIndex((r) => r.id === id);
    const next = idx + delta;
    if (idx < 0 || next < 0 || next >= rows.length) return;
    snapshotActiveStore(undoLabel('调整行顺序', rows[idx].main || sheet.title));
    [rows[idx], rows[next]] = [rows[next], rows[idx]];
    renderApp();
    await pushCurrentDomain(`调整顺序：${sheet.title}`);
  }

  $('btn-move-up').addEventListener('click', () => moveRow(-1));
  $('btn-move-down').addEventListener('click', () => moveRow(1));

  // --- Note Card Modal ---
  let noteEditor;

  function openNoteModal(noteId = null, sectionNotes = null, contentOnly = false) {
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    if (!sheet) return;
    const notes = sectionNotes || (sheet.notes ||= []);
    noteEditor = { sheet, notes, tabId: activeTabId, contentOnly };
    const note = notes.find((n) => n.id === noteId);
    $('note-modal-title').textContent = contentOnly ? (note ? '编辑文本' : '新增文本') : (note ? '编辑补充' : '新增补充');
    $('nf-id').value = note?.id || '';
    $('nf-title-wrap').hidden = contentOnly;
    $('nf-title').disabled = contentOnly;
    $('nf-title').required = !contentOnly;
    $('nf-title').value = note?.title || '';
    $('nf-content').value = note?.content || (contentOnly ? note?.title || '' : '');
    $('note-edit-only').hidden = !note;
    $('note-modal').hidden = false;
  }

  $('btn-add-note').addEventListener('click', () => openNoteModal());

  $('note-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    if (!noteEditor || getActiveSheet() !== noteEditor.sheet || activeTabId !== noteEditor.tabId) return;
    const { sheet, notes, tabId, contentOnly } = noteEditor;
    const id = $('nf-id').value;
    const title = $('nf-title').value.trim();
    const content = $('nf-content').value.trim();
    if (!contentOnly && !title) return showToast('请输入笔记标题');
    if (!content) return showToast('请输入笔记内容');
    const note = id ? notes.find((entry) => entry.id === id) : null;
    if (id && !note) return showToast('这条笔记已不存在');
    snapshotActiveStore(undoLabel(note ? '编辑笔记' : '新增笔记', title || content));
    if (note) {
      if (!contentOnly) note.title = title;
      note.content = content;
    } else {
      notes.push({ id: uid(), title: contentOnly ? '' : title, content });
    }
    $('note-modal').hidden = true;
    renderApp();
    await pushCurrentDomain(`更新补充：${sheet.title} · ${title}`, false, tabId);
  });

  $('btn-del-note').addEventListener('click', async () => {
    if (!canEdit()) return;
    const id = $('nf-id').value;
    if (!id || !confirm('确定删除这条补充吗？')) return;
    const { sheet, notes, tabId } = noteEditor;
    const index = notes.findIndex((note) => note.id === id);
    if (index < 0) return;
    snapshotActiveStore(undoLabel('删除笔记', notes[index].title || notes[index].content));
    notes.splice(index, 1);
    $('note-modal').hidden = true;
    renderApp();
    await pushCurrentDomain(`删除补充：${sheet.title}`, false, tabId);
  });

  // --- Setup & Settings ---
  const mediaFields = ['provider', 'endpoint', 'publicBase', 'region', 'accessKeyId', 'secretAccessKey', 'prefix'];

  function mediaConfigured() {
    return mediaCfg.provider === 's3' &&
      ['endpoint', 'region', 'accessKeyId', 'secretAccessKey'].every((field) => mediaCfg[field]);
  }

  function cloudObjectKey(value) {
    const source = httpUrl(value);
    const bases = [mediaCfg.publicBase, mediaCfg.endpoint].filter(Boolean).map((base) => {
      try { return storageBase(base); } catch { return null; }
    }).filter(Boolean);
    const match = source && bases.map((base) => {
      if (source.origin !== base.origin) return null;
      const root = base.pathname.replace(/\/+$/, '');
      if (root && source.pathname !== root && !source.pathname.startsWith(`${root}/`)) return null;
      return source.pathname.slice(root.length).replace(/^\/+/, '');
    }).find(Boolean);
    if (!match) return '';
    try { return match.split('/').map(decodeURIComponent).join('/'); }
    catch { return ''; }
  }

  function rowMediaUrls(row) {
    if (!row) return [];
    const values = [];
    for (const key of ['videoUrl', 'videoUrls', 'videos', 'media']) {
      const value = row[key];
      if (Array.isArray(value)) values.push(...value);
      else values.push(...mediaLinks(value));
    }
    for (const cell of row.cells || []) {
      for (const key of ['images', 'videos', 'media', 'videoUrls']) {
        const value = cell[key];
        if (Array.isArray(value)) values.push(...value);
        else values.push(...mediaLinks(value));
      }
      for (const key of ['videoUrl', 'url']) if (cell[key]) values.push(...mediaLinks(cell[key]));
    }
    return [...new Set(values.filter(Boolean))];
  }

  function rowVideoUrls(row) {
    if (!row) return [];
    const values = [];
    for (const key of ['videoUrl', 'videoUrls', 'videos', 'media']) {
      const value = row[key];
      if (Array.isArray(value)) values.push(...value.filter((item) => typeof item === 'string'));
      else values.push(...mediaLinks(value));
    }
    for (const cell of row.cells || []) {
      for (const key of ['videos', 'media', 'videoUrls']) {
        const value = cell[key];
        if (Array.isArray(value)) values.push(...value.filter((item) => typeof item === 'string'));
        else values.push(...mediaLinks(value));
      }
      for (const key of ['videoUrl', 'url']) if (cell[key]) values.push(...mediaLinks(cell[key]));
    }
    return [...new Set(values.filter(Boolean))];
  }

  function retainRowVideoSources(row, links, originalUrls = rowVideoUrls(row)) {
    const keep = new Set(links);
    const originalRowUrls = rowVideoUrls({ videoUrl: row.videoUrl });
    const retain = (value) => Array.isArray(value) ? value.filter((item) => keep.has(item)) : mediaLinks(value).filter((item) => keep.has(item)).join('\n');
    for (const key of ['videoUrls', 'videos', 'media']) if (row[key] != null) row[key] = retain(row[key]);
    for (const cell of row.cells || []) {
      for (const key of ['videos', 'media', 'videoUrls']) if (cell[key] != null) cell[key] = retain(cell[key]);
      for (const key of ['videoUrl', 'url']) if (cell[key] != null && !keep.has(cell[key])) delete cell[key];
    }
    row.videoUrl = [...originalRowUrls.filter((url) => keep.has(url)), ...links.filter((url) => !originalUrls.includes(url))].join('\n');
  }

  function referencedMediaUrls() {
    const urls = [];
    for (const category of courseCategories()) {
      for (const course of category.courses) {
        for (const block of course.blocks) {
          urls.push(...(block.images || []));
          if (block.type === 'table') {
            for (const row of block.rows) {
              for (const cell of row) {
                urls.push(...(cell.images || []));
                for (const p of cell.paragraphs || []) urls.push(...(p.images || []));
              }
            }
          }
        }
      }
    }
    for (const tab of getAllTabs()) {
      for (const group of tab.groups) {
        for (const sheet of group.sheets) {
          for (const { table } of getSheetSections(sheet)) {
            for (const item of table.items || []) {
              if (table.mode === 'gallery') urls.push(item.url, item.thumbUrl);
            }
            for (const row of table.rows || []) urls.push(...rowMediaUrls(row));
          }
        }
      }
    }
    return urls.filter((url) => httpUrl(url));
  }

  async function saveMediaEdit(message, previous, retained = [], tabId = activeTabId, prepare) {
    const keep = new Set(retained.map(mediaCacheKey));
    const removed = [...new Set(previous.map(mediaCacheKey).filter((url) => url && !keep.has(url)))];
    const synced = await pushCurrentDomain(message, false, tabId, prepare);
    if (!synced || !removed.length) return;
    const referenced = referencedMediaUrls();
    const usedUrls = new Set(referenced.map(mediaCacheKey));
    const usedCloudKeys = new Set(referenced.map(cloudObjectKey).filter(Boolean));
    const cloudKeys = new Set(removed.map(cloudObjectKey).filter((key) => key && !usedCloudKeys.has(key)));
    const cachedUrls = new Set(removed.filter((url) => !usedUrls.has(url)));
    for (const url of Object.keys(loadJSON(LS_MEDIA_CACHE_INDEX, {}))) {
      if (cloudKeys.has(cloudObjectKey(url))) cachedUrls.add(url);
    }
    const [cached, cloud] = await Promise.all([
      Promise.allSettled([...cachedUrls].map(deleteCachedMediaUrl)),
      Promise.allSettled([...cloudKeys].map(deleteFromCloudStorage)),
    ]);
    const failures = [];
    if (cloud.some((result) => result.status === 'rejected')) failures.push('云端删除失败');
    if (cached.some((result) => result.status === 'rejected')) failures.push('本地缓存清理失败');
    if (failures.length) showToast('链接已移除 · ' + failures.join(' · '));
    else if (cloud.length) showToast('已删除云端文件及本地缓存');
    else showToast('链接已移除');
  }

  async function deleteFromCloudStorage(key) {
    if (!mediaCfg.accessKeyId || !mediaCfg.secretAccessKey || !mediaCfg.endpoint || !mediaCfg.region) {
      throw new Error('缺少云存储删除凭据');
    }
    const deleteUrl = storageObjectUrl(mediaCfg.endpoint, key.split('/').map(encodeStorageSegment).join('/'));
    const encoder = new TextEncoder();
    const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const sha256 = async (content) => hex(await crypto.subtle.digest('SHA-256', content));
    const hmac = async (secret, content) => {
      const signingKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return crypto.subtle.sign('HMAC', signingKey, encoder.encode(content));
    };
    const emptyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    const timestamp = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const date = timestamp.slice(0, 8);
    const scope = `${date}/${mediaCfg.region}/s3/aws4_request`;
    const headers = { host: deleteUrl.host, 'x-amz-content-sha256': emptyHash, 'x-amz-date': timestamp };
    const signedHeaders = Object.keys(headers).join(';');
    const canonicalHeaders = Object.entries(headers).map(([name, val]) => `${name}:${val}\n`).join('');
    const canonicalRequest = ['DELETE', deleteUrl.pathname, '', canonicalHeaders, signedHeaders, emptyHash].join('\n');
    const requestHash = await sha256(encoder.encode(canonicalRequest));
    const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, requestHash].join('\n');
    const dateKey = await hmac(encoder.encode(`AWS4${mediaCfg.secretAccessKey}`), date);
    const regionKey = await hmac(dateKey, mediaCfg.region);
    const serviceKey = await hmac(regionKey, 's3');
    const signingKey = await hmac(serviceKey, 'aws4_request');
    const signature = hex(await hmac(signingKey, stringToSign));
    const authorization = `AWS4-HMAC-SHA256 Credential=${mediaCfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const response = await fetch(deleteUrl.href, { method: 'DELETE', headers: { 'x-amz-content-sha256': emptyHash, 'x-amz-date': timestamp, Authorization: authorization } });
    if (!response.ok) throw new Error(`云端删除失败（HTTP ${response.status}）`);
    return true;
  }

  function storageBase(value) {
    const url = httpUrl(value);
    if (!url || url.search || url.hash) throw new Error('存储地址须为不含查询参数或片段的 HTTP(S) 地址');
    return url;
  }

  function encodeStorageSegment(value) {
    return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  }

  function storageObjectUrl(base, key) {
    const url = storageBase(base);
    const path = url.pathname.replace(/\/+$/, '').split('/');
    url.pathname = `${path.map((part) => encodeStorageSegment(decodeURIComponent(part))).join('/')}/${key}`;
    return url;
  }

  async function uploadToCloudStorage(file, folder, onProgress, signal) {
    if (!mediaConfigured()) throw new Error('请先在设置中配置媒体云存储');
    if (!globalThis.crypto?.subtle) throw new Error('请通过 HTTPS 打开应用后上传');
    let uploadFile = file;
    let uploadFolder = folder;
    let isEncryptedImg = false;
    const activeSh = activeTabId === 'growth' ? getActiveSheet() : null;
    if (activeSh?.type === 'encrypted-sheet' && docVaultSession?.sheetId === activeSh.id && docVaultSession.mediaKey && file.type.startsWith('image/')) {
      uploadFile = await encryptFileWithMediaKey(file, docVaultSession.mediaKey);
      uploadFolder = 'docs-enc/';
      isEncryptedImg = true;
    }
    const { endpoint, publicBase, prefix, region, accessKeyId, secretAccessKey } = mediaCfg;
    const keyParts = [prefix, uploadFolder].join('/').split('/').filter(Boolean);
    if (keyParts.some((part) => part === '.' || part === '..')) throw new Error('路径前缀不能包含 . 或 .. 路径段');
    const extension = uploadFile.name.match(/\.[a-z0-9]{1,10}$/i)?.[0].toLowerCase() || (uploadFile.type === 'video/mp4' ? '.mp4' : '');
    const key = [...keyParts, uid() + extension].map(encodeStorageSegment).join('/');
    const uploadUrl = storageObjectUrl(endpoint, key);
    const readUrl = storageObjectUrl(publicBase || endpoint, key);
    if (isEncryptedImg) readUrl.hash = 'enc-image';
    else if (uploadFolder === 'atlas/' && uploadFile.type.startsWith('image/') && !isImageUrl(readUrl.href)) readUrl.hash = 'image';
    const encoder = new TextEncoder();
    const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const sha256 = async (content) => hex(await crypto.subtle.digest('SHA-256', content));
    const hmac = async (secret, content) => {
      const signingKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return crypto.subtle.sign('HMAC', signingKey, encoder.encode(content));
    };

    const hash = await sha256(await uploadFile.arrayBuffer());
    file = uploadFile;
    if (signal?.aborted) throw signal.reason;
    const timestamp = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const date = timestamp.slice(0, 8);
    const scope = `${date}/${region}/s3/aws4_request`;
    const contentType = file.type || 'application/octet-stream';
    const headers = {
      'content-type': contentType,
      host: uploadUrl.host,
      'x-amz-content-sha256': hash,
      'x-amz-date': timestamp,
    };
    const signedHeaders = Object.keys(headers).join(';');
    const canonicalHeaders = Object.entries(headers).map(([name, value]) => `${name}:${value}\n`).join('');
    const canonicalRequest = ['PUT', uploadUrl.pathname, '', canonicalHeaders, signedHeaders, hash].join('\n');
    const requestHash = await sha256(encoder.encode(canonicalRequest));
    const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, requestHash].join('\n');
    const dateKey = await hmac(encoder.encode(`AWS4${secretAccessKey}`), date);
    const regionKey = await hmac(dateKey, region);
    const serviceKey = await hmac(regionKey, 's3');
    const signingKey = await hmac(serviceKey, 'aws4_request');
    const signature = hex(await hmac(signingKey, stringToSign));
    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    if (signal?.aborted) throw signal.reason;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      xhr.open('PUT', uploadUrl.href);
      for (const [name, value] of Object.entries(headers)) {
        if (name !== 'host') xhr.setRequestHeader(name, value);
      }
      xhr.setRequestHeader('Authorization', authorization);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(Math.round(event.loaded * 100 / event.total));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(readUrl.href);
        else {
          const code = xhr.responseText.match(/<Code>([a-z0-9_-]+)<\/Code>/i)?.[1];
          reject(new Error(`上传失败（HTTP ${xhr.status}${code ? ` · ${code}` : ''}）`));
        }
      };
      xhr.onerror = () => reject(new Error('无法上传，请检查网络、上传端点和存储桶 CORS 设置'));
      xhr.onabort = () => reject(new DOMException('上传已取消', 'AbortError'));
      xhr.onloadend = () => signal?.removeEventListener('abort', abort);
      signal?.addEventListener('abort', abort, { once: true });
      xhr.send(file);
    });
  }

  function bindMediaUpload(name, folder, modalId, inputId, multiple = false) {
    const button = $(`${name}-upload`);
    const input = $(`${name}-file`);
    const status = $(`${name}-progress`);
    const url = $(inputId);
    const submit = input.form.querySelector('button[type="submit"]');
    let upload;
    let uploadedUrls = [];

    function reset() {
      upload?.abort();
      upload = null;
      uploadedUrls = [];
      status.textContent = '';
      button.disabled = submit.disabled = url.readOnly = false;
    }

    button.addEventListener('click', () => {
      if (!canEdit()) return;
      if (!mediaConfigured()) return showToast('请先在设置中配置「媒体云存储」，也可直接粘贴链接');
      input.value = '';
      input.click();
    });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!canEdit() || !file || upload || $(modalId).hidden) return;
      const targetFolder = typeof folder === 'function' ? folder(file) : folder;
      const current = new AbortController();
      upload = current;
      button.disabled = submit.disabled = url.readOnly = true;
      status.textContent = '正在准备上传…';
      try {
        const uploadedUrl = await uploadToCloudStorage(file, targetFolder, (percent) => {
          status.textContent = percent === 100 ? '正在确认上传…' : `上传中 ${percent}%`;
        }, current.signal);
        if (current !== upload) return;
        uploadedUrls.push(uploadedUrl);
        url.value = multiple ? [...mediaLinks(url.value), uploadedUrl].join('\n') : uploadedUrl;
        url.dispatchEvent(new Event('input', { bubbles: true }));
        status.textContent = '已上传 100%';
      } catch (err) {
        if (current !== upload) return;
        status.textContent = '上传失败';
        showToast(err.message);
      } finally {
        if (current === upload) {
          upload = null;
          button.disabled = submit.disabled = url.readOnly = false;
        }
      }
    });
    return { reset, get busy() { return !!upload; }, get uploadedUrls() { return uploadedUrls; } };
  }

  const rowMediaFolder = (file) => file.type.startsWith('image/') ? 'atlas/' : 'videos/';
  const videoUpload = bindMediaUpload('video', rowMediaFolder, 'row-modal', 'f-video', true);
  const cellMediaUpload = bindMediaUpload('cf-media', rowMediaFolder, 'cell-modal', 'cf-video', true);
  const gridAddMediaUpload = bindMediaUpload('ga-media', rowMediaFolder, 'grid-add-modal', 'ga-video', true);
  const galleryUpload = bindMediaUpload('gallery', 'maps', 'gallery-modal', 'gallery-url');
  const refreshGridMediaLinks = bindMediaLinkRemoval('cf-media', 'cf-video', () => cellMediaUpload.busy);
  const refreshGridAddMediaLinks = bindMediaLinkRemoval('ga-media', 'ga-video', () => gridAddMediaUpload.busy);

  $('media-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const next = Object.fromEntries(mediaFields.map((field) => [field, $(`media-${field}`).value.trim()]));
    try {
      if (next.endpoint) storageBase(next.endpoint);
      if (next.publicBase) storageBase(next.publicBase);
      saveJSON(LS_MEDIA_CFG, next);
      mediaCfg = next;
      showToast('媒体设置已保存到本机');
    } catch (err) {
      showToast(err.message);
    }
  });

  $('setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (syncIsBusy()) return showToast('同步正在进行，请稍候');
    $('setup-err').hidden = true;
    cfg = {
      ...DEFAULT_CFG,
      owner: $('setup-owner').value.trim(),
      repo: $('setup-repo').value.trim(),
      token: $('setup-token').value.trim(),
    };
    saveJSON(LS_CFG, cfg);
    const ok = await pullAllFromGitCode(false);
    if (!ok) {
      $('setup-err').textContent = '连接失败，请确认用户名、仓库名和访问令牌是否正确且有仓库读写权限。';
      $('setup-err').hidden = false;
    }
  });

  function mediaSizeLabel(bytes) {
    return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + ' MB'
      : (bytes / 1024).toFixed(1) + ' KB';
  }

  function mediaModuleLabel({ l1, l2, l3 }) {
    if (!l3) return '其他缓存';
    if (l1 === 'courses') {
      const category = courseCategories().find(({ id }) => id === l2);
      const course = category?.courses.find(({ id }) => id === l3);
      return [tabDisplayTitle('courses'), category?.source, category?.name || l2, course?.name || l3].join(' / ');
    }
    const tab = getAllTabs().find((entry) => entry.id === l1);
    const group = tab?.groups.find((entry) => entry.id === l2);
    const sheet = group?.sheets.find((entry) => entry.id === l3);
    return [group?.title || l2, sheet?.title || l3].filter(Boolean).join(' / ');
  }

  let cacheManagementRun = 0;
  let cacheManagementBusy = false;

  async function renderMediaCacheManagement() {
    const run = ++cacheManagementRun;
    const list = $('media-cache-modules');
    const summary = $('media-cache-summary');
    const clearAll = $('media-cache-clear-all');
    const clearSelected = $('media-cache-clear-selected');
    list.replaceChildren();
    clearAll.disabled = clearSelected.disabled = true;
    if (!globalThis.caches) {
      summary.textContent = '当前环境无法访问本地媒体缓存';
      return;
    }
    summary.textContent = '正在读取缓存…';
    try {
      const cache = await caches.open(MEDIA_CACHE);
      const keys = await cache.keys();
      const index = loadJSON(LS_MEDIA_CACHE_INDEX, {});
      const revision = mediaCacheRevision;
      const groups = new Map();
      let imageCount = 0;
      let videoCount = 0;
      let totalSize = 0;
      for (const request of keys) {
        let entry = index[request.url];
        if (!entry) {
          const response = await cache.match(request);
          if (!response) continue;
          const blob = await response.blob();
          entry = { kind: blob.type.startsWith('video/') ? 'video' : 'image', size: blob.size };
          if (revision === mediaCacheRevision) {
            recordCachedMedia(request.url, entry.kind, { l1: '', l2: '', l3: '' }, entry.size);
          }
        }
        const groupId = entry.l3 ? JSON.stringify([entry.l1, entry.l2, entry.l3]) : '';
        if (!groups.has(groupId)) groups.set(groupId, { name: mediaModuleLabel(entry), urls: [], images: 0, size: 0 });
        const group = groups.get(groupId);
        const isImage = entry.kind === 'image';
        imageCount += Number(isImage);
        videoCount += Number(!isImage);
        totalSize += entry.size;
        group.urls.push(request.url);
        group.images += Number(isImage);
        group.size += entry.size;
      }
      if (run !== cacheManagementRun) return;
      summary.textContent = '图片 ' + imageCount + ' 张 · 视频 ' + videoCount + ' 个 · ' + mediaSizeLabel(totalSize);
      const selected = new Set();
      for (const [id, group] of groups) {
        const row = document.createElement('div');
        row.className = 'media-cache-module';
        row.innerHTML = `<label class="checkbox-row"><input type="checkbox"><span>${esc(group.name)}<small>图片 ${group.images} 张 · 视频 ${group.urls.length - group.images} 个 · ${mediaSizeLabel(group.size)}</small></span></label><button type="button" class="mini-btn">清除</button>`;
        const checkbox = row.querySelector('input');
        checkbox.onchange = () => {
          if (checkbox.checked) selected.add(id);
          else selected.delete(id);
          clearSelected.disabled = cacheManagementBusy || !selected.size;
        };
        row.querySelector('button').onclick = () => clearMediaCache(group.urls, group.name);
        list.append(row);
      }
      clearAll.disabled = cacheManagementBusy || (!keys.length && !mediaDownloads.size);
      clearAll.onclick = () => clearMediaCache(null, '全部媒体');
      clearSelected.onclick = () => clearMediaCache([...selected].flatMap((id) => groups.get(id).urls), '所选模块');
    } catch (error) {
      if (run === cacheManagementRun) summary.textContent = '读取缓存失败：' + error.message;
    }
  }

  async function clearMediaCache(urls, label) {
    if (cacheManagementBusy || !confirm('清除「' + label + '」的本地媒体缓存？')) return;
    cacheManagementBusy = true;
    const all = urls === null;
    $('media-cache-settings').querySelectorAll('button, input').forEach((control) => { control.disabled = true; });
    try {
      if (!urls) {
        const cache = await caches.open(MEDIA_CACHE);
        const keys = await cache.keys();
        urls = [...new Set([...keys.map((request) => request.url), ...mediaDownloads.keys()])];
      }
      const results = await Promise.allSettled(urls.map(deleteCachedMediaUrl));
      if (results.some((result) => result.status === 'rejected')) throw new Error('部分条目无法删除');
      if (all) {
        const cache = await caches.open(MEDIA_CACHE);
        const remaining = new Set((await cache.keys()).map((request) => request.url));
        const index = loadJSON(LS_MEDIA_CACHE_INDEX, {});
        for (const url of Object.keys(index)) {
          if (!remaining.has(url)) delete index[url];
        }
        saveJSON(LS_MEDIA_CACHE_INDEX, index);
      }
      showToast('已清除媒体缓存');
    } catch (error) {
      showToast('清除缓存失败：' + error.message);
    } finally {
      cacheManagementBusy = false;
      await renderMediaCacheManagement();
    }
  }

  $('media-cache-settings').addEventListener('toggle', (event) => {
    if (event.target.open) void renderMediaCacheManagement();
  });

  function openSettings() {
    $('gitcode-settings').open = false;
    $('media-settings').open = false;
    $('media-cache-settings').open = false;
    $('cfg-owner').value = cfg.owner || 'beau1';
    $('cfg-repo').value = cfg.repo || 'life-guide';
    $('cfg-branch').value = cfg.branch || 'main';
    $('cfg-path').value = cfg.path || 'data/entertainment.json';
    $('cfg-token').value = '';
    $('cfg-autosync').checked = cfg.autoSync !== false;
    mediaFields.forEach((field) => { $(`media-${field}`).value = mediaCfg[field] || (field === 'provider' ? 's3' : ''); });
    const upd = (entData && entData.updatedAt) || '未知';
    $('backup-meta').textContent = `最近更新：${upd} · 娱乐SHA：${entSha ? entSha.slice(0, 7) : '无'} · 兴趣SHA：${intSha ? intSha.slice(0, 7) : '无'}`;
    $('settings-modal').hidden = false;
  }

  $('cfg-autosync').addEventListener('change', () => {
    cfg.autoSync = $('cfg-autosync').checked;
    saveJSON(LS_CFG, cfg);
    showToast(cfg.autoSync ? '已开启自动同步 GitCode' : '已关闭自动同步（仅存本机，点左上角圆点手动同步）');
  });

  $('btn-settings').addEventListener('click', openSettings);

    $('settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (syncIsBusy()) return showToast('同步正在进行，请稍候');
    cfg.owner = $('cfg-owner').value.trim();
    cfg.repo = $('cfg-repo').value.trim();
    cfg.branch = $('cfg-branch').value.trim() || 'main';
    cfg.path = $('cfg-path').value.trim() || 'data/entertainment.json';
    cfg.autoSync = $('cfg-autosync').checked;
    const newTok = $('cfg-token').value.trim();
    if (newTok) cfg.token = newTok;
    saveJSON(LS_CFG, cfg);
    $('settings-modal').hidden = true;
    syncFromPill();
  });

  $('btn-force-pull').addEventListener('click', async () => {
    if (!canStartManualSync()) return;
    if (!confirm('将用 GitCode 云端数据覆盖本机版本，继续吗？')) return;
    closeModal($('settings-modal'));
    await overwriteFromCloud();
  });

  $('btn-force-push').addEventListener('click', async () => {
    if (!canStartManualSync()) return;
    const domains = [entData && 'experience', intData && 'interest', quotesData && 'quotes', coursesData && 'courses', growthData && 'growth', memoData && 'memo', ledgerData && 'ledger', datesData && 'dates'].filter(Boolean);
    if (!domains.length) return showToast('当前没有本机数据可上传');
    if (!confirm('将上传所有已有的本机资料并覆盖 GitCode 对应的云端版本，继续吗？')) return;
    closeModal($('settings-modal'));
    await forcePushDomains(domains);
  });

  $('btn-export-json').addEventListener('click', () => {
    if (!entData && !intData && !coursesData && !ledgerData && !datesData) return showToast('暂无可导出的数据');
    const bundle = { exportedAt: new Date().toISOString(), entertainment: entData, interests: intData, courses: coursesData, growth: growthData, memo: memoData, ledger: ledgerData, dates: datesData };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `人生图鉴_完整备份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下载完整 JSON 备份');
  });

  function triggerImport() {
    if (!canEdit()) return;
    $('file-import').value = '';
    $('file-import').click();
  }

  $('btn-import-json').addEventListener('click', triggerImport);
  $('btn-import-initial').addEventListener('click', triggerImport);

  $('file-import').addEventListener('change', (e) => {
    if (!canEdit()) return;
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (!canEdit()) return;
      try {
        const parsed = JSON.parse(reader.result);
        const nextCourses = parsed.courses != null ? parseCourses(parsed.courses)
          : Array.isArray(parsed.categories) ? parseCourses(parsed) : null;
        if (nextCourses) {
          saveJSON(LS_COURSES_DATA, nextCourses);
          coursesData = nextCourses;
          coursesPending = true;
          localStorage.setItem(LS_COURSES_PENDING, '1');
        }
        if (parsed.dates) {
          datesData = parsed.dates;
          saveJSON(LS_DATES_DATA, datesData);
          datesPending = true;
          localStorage.setItem(LS_DATES_PENDING, '1');
          syncDatesToNative();
        }
        if (parsed.ledger) {
          ledgerData = parsed.ledger;
          saveJSON(LS_LEDGER_DATA, ledgerData);
          ledgerPending = true;
          localStorage.setItem(LS_LEDGER_PENDING, '1');
        }
        if (parsed.entertainment || parsed.interests) {
          if (parsed.entertainment) {
            entData = parsed.entertainment;
            saveJSON(LS_DATA, entData);
            entPending = true;
            localStorage.setItem(LS_PENDING, '1');
          }
          if (parsed.interests) {
            intData = parsed.interests;
            saveJSON(LS_INT_DATA, intData);
            intPending = true;
            localStorage.setItem(LS_INT_PENDING, '1');
          }
        } else if (parsed.tabs) {
          entData = parsed;
          saveJSON(LS_DATA, entData);
          entPending = true;
          localStorage.setItem(LS_PENDING, '1');
        } else if (!nextCourses) {
          throw new Error('JSON 格式不匹配');
        }
        if (parsed.entertainment || parsed.interests || parsed.tabs) globalUndoStack.length = 0;
        closeEditModals();
        setSyncState('pending', '已导入（待同步）');
        $('settings-modal').hidden = true;
        renderApp();
        showToast('已从本地 JSON 恢复图鉴');
      } catch (err) {
        alert('导入失败：' + err.message);
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  // --- Add Level-2 Group & Level-3 Sheet Modals ---
  function createEmptySheet(id, title) {
    return {
      id,
      title,
      subtitle: '',
      unit: '',
      showCount: true,
      sections: [],
      table: { mode: 'two-col', headers: ['分类', '内容'], rows: [] },
      notes: [],
    };
  }

  let addGroupTarget = 'quotes';
  function openAddGroupModal(targetTab) {
    if (!canEdit()) return;
    addGroupTarget = targetTab;
    const isQ = targetTab === 'quotes';
    $('add-group-title').textContent = isQ ? '新增摘抄分组' : `新增二级分组 · ${tabDisplayTitle(targetTab) || ''}`;
    $('ag-title').value = '';
    $('ag-sheet').value = '';
    $('ag-first-sheet-wrap').hidden = isQ;
    $('add-group-modal').hidden = false;
    setTimeout(() => $('ag-title').focus(), 40);
  }

  $('add-group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const title = $('ag-title').value.trim();
    if (!title) return showToast('请输入分组名称');
    if (activeTabId !== addGroupTarget) return;
    if (addGroupTarget === 'quotes') {
      quotesData = quotesData || { schemaVersion: 1, groups: [{ id: 'default', title: '默认' }], entries: [] };
      saveQuoteUndo(undoLabel('新增分组', title));
      const newId = uid();
      quotesData.groups.push({ id: newId, title });
      activeQuoteGroup = newId;
      $('add-group-modal').hidden = true;
      renderQuotesTab();
      elGroupBar.querySelector('.group-btn.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      await pushCurrentDomain(`新增摘抄分组：${title}`);
      return;
    }

    const tab = getActiveTab();
    if (!tab) return;
    snapshotActiveStore(undoLabel('新增分组', title));
    const firstSheetTitle = $('ag-sheet').value.trim() || title;
    const newGrpId = uid();
    const newSheetId = uid();
    const accent = GROUP_ACCENTS[tab.groups.length % GROUP_ACCENTS.length];
    tab.groups.push({
      id: newGrpId,
      title,
      accent,
      sheets: [createEmptySheet(newSheetId, firstSheetTitle)],
    });
    activeSectionId = null;
    activeGroupId = newGrpId;
    activeSheetId = newSheetId;
    $('add-group-modal').hidden = true;
    renderApp();
    await pushCurrentDomain(`新增二级分组：${title}`);
  });

  let groupSettings;

  function openGroupSettings(groupId = activeGroupId) {
    if (!canEdit()) return;
    const isQuotes = activeTabId === 'quotes';
    if (isQuotes && !quotesData) {
      quotesData = { schemaVersion: 1, groups: [{ id: 'default', title: '默认' }], entries: [] };
    }
    const groups = isQuotes ? quotesData.groups : getActiveTab()?.groups;
    const group = groups?.find((g) => g.id === (isQuotes ? activeQuoteGroup : groupId));
    if (!group) return;
    groupSettings = { group, tabId: activeTabId, accent: group.accent };
    $('gs-title').value = group.title;
    $('gs-parent-wrap').hidden = isQuotes;
    if (!isQuotes) {
      $('gs-parent-tab').innerHTML = getAllTabs().map((tab) =>
        `<option value="${esc(tab.id)}">${esc(tabDisplayTitle(tab.id))}</option>`
      ).join('');
      $('gs-parent-tab').value = activeTabId;
    }
    $('gs-accents').hidden = isQuotes;
    $('gs-accents').innerHTML = isQuotes ? '' : GROUP_ACCENTS.map((accent, i) => (
      `<button type="button" class="group-swatch" data-accent="${accent}" style="--swatch:${accent}" aria-label="强调色 ${i + 1}" aria-pressed="${accent === group.accent}"></button>`
    )).join('');
    $('group-settings-modal').hidden = false;
    $('gs-title').focus();
  }

  function groupSettingsList() {
    if (!groupSettings || groupSettings.tabId !== activeTabId) return;
    const groups = activeTabId === 'quotes' ? quotesData?.groups : getActiveTab()?.groups;
    if (groups?.includes(groupSettings.group)) return groups;
  }

  $('gs-accents').addEventListener('click', (e) => {
    const swatch = e.target.closest('.group-swatch');
    if (!swatch) return;
    groupSettings.accent = swatch.dataset.accent;
    $('gs-accents').querySelectorAll('button').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn === swatch);
    });
  });

  $('group-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const title = $('gs-title').value.trim();
    const groups = groupSettingsList();
    if (!title) return showToast('请输入分组名称');
    if (!groups) return;
    const { group, accent, tabId } = groupSettings;
    const target = tabId !== 'quotes' && getAllTabs().find((tab) => tab.id === $('gs-parent-tab').value);
    const moving = target && target.id !== tabId;
    if (moving && groups.length <= 1) return showToast('原栏目至少保留一个分组');
    const crossesStores = moving && (tabId === 'interest' || target.id === 'interest');
    const label = undoLabel(moving ? '移动分组' : '编辑分组', group.title);
    if (crossesStores) pushUndo({ experience: entData, interest: intData }, label);
    else snapshotActiveStore(label);
    group.title = title;
    if (tabId !== 'quotes' && accent) group.accent = accent;
    if (moving) {
      groups.splice(groups.indexOf(group), 1);
      if (target.groups.some((entry) => entry.id === group.id)) group.id = uid();
      target.groups.push(group);
      activeTabId = target.id;
      activeGroupId = group.id;
      activeSectionId = null;
    }
    closeModal($('group-settings-modal'));
    renderApp();
    const message = `更新分组设置：${title}`;
    if (crossesStores) {
      await Promise.all([
        pushCurrentDomain(message, false, target.id),
        pushCurrentDomain(message, false, tabId),
      ]);
    } else {
      await pushCurrentDomain(message);
    }
  });

  $('gs-delete').addEventListener('click', async () => {
    if (!canEdit()) return;
    const groups = groupSettingsList();
    if (!groups) return;
    if (groups.length === 1) {
      showToast('至少保留一个分组');
      return;
    }
    const { group } = groupSettings;
    const index = groups.indexOf(group);
    const next = groups[index + 1] || groups[index - 1];
    const isQuotes = activeTabId === 'quotes';
    const consequence = isQuotes ? `其中的摘抄将移至「${next.title}」。` : '其中的子表和内容将一并删除。';
    if (!confirm(`删除「${group.title}」？${consequence}`)) return;
    snapshotActiveStore(undoLabel('删除分组', group.title));
    groups.splice(index, 1);
    if (isQuotes) {
      for (const entry of quotesData.entries || []) {
        if (entry.group === group.id) entry.group = next.id;
      }
      activeQuoteGroup = next.id;
    } else {
      removeFavorites((entry) => entry.tabId === activeTabId && entry.groupId === group.id);
      if (group.id === activeGroupId) {
        activeSectionId = null;
        activeGroupId = next.id;
        activeSheetId = next.sheets[0]?.id || '';
      }
    }
    closeModal($('group-settings-modal'));
    renderApp();
    await pushCurrentDomain(`删除分组：${group.title}`);
  });

  let addingSectionTo = null;

  const threeColumnLabels = ['大类', '小类', '内容'];

  function addModuleHeaders(mode) {
    if (mode === 'three-col-left-tree') return threeColumnLabels;
    if (mode === 'four-col') return ['分类', '内容', '备注', '补充'];
    if (mode === 'two-col') return ['分类', '内容'];
    return [];
  }

  function syncAddSheetColInputs() {
    const headers = addModuleHeaders($('as-mode').value);
    $('as-cols-wrap').hidden = !addingSectionTo || !headers.length;
    for (let i = 0; i < 4; i++) {
      const input = $(`as-col${i + 1}`);
      input.hidden = i >= headers.length;
      input.value = headers[i] || '';
    }
  }

  $('as-mode').addEventListener('change', syncAddSheetColInputs);

  function openAddSheetModal(sectionSheet = null) {
    if (!canEdit()) return;
    const grp = getActiveGroup();
    if (!grp) return;
    addingSectionTo = sectionSheet;
    $('add-sheet-title').textContent = sectionSheet ? `新增四级模块 · ${sectionSheet.title}` : `新增子表 · ${grp.title}`;
    $('as-name-label').textContent = sectionSheet ? '模块名称' : '子表名称';
    $('as-mode-wrap').hidden = !sectionSheet;
    $('as-title').value = '';
    $('as-mode').value = 'two-col';
    $('as-note-wrap').hidden = !sectionSheet;
    $('as-note').value = '';
    syncAddSheetColInputs();
    $('add-sheet-modal').hidden = false;
    setTimeout(() => $('as-title').focus(), 40);
  }

  $('btn-add-l4-bottom').addEventListener('click', () => {
    const sheet = getActiveSheet();
    if (sheet) openAddSheetModal(sheet);
  });

  $('add-sheet-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const grp = getActiveGroup();
    if (!grp) return;
    const title = $('as-title').value.trim();
    if (!title) return showToast(addingSectionTo ? '请输入模块名称' : '请输入子表名称');
    if (addingSectionTo && addingSectionTo !== getActiveSheet()) return;
    snapshotActiveStore(undoLabel(addingSectionTo ? '新增模块' : '新增子表', title));
    const newId = uid();

    if (addingSectionTo) {
      const sheet = addingSectionTo;
      const mode = $('as-mode').value;
      const headers = addModuleHeaders(mode).map((name, index) => $(`as-col${index + 1}`).value.trim() || name);
      const note = $('as-note').value.trim();
      let table = { mode, headers, rows: [] };
      if (mode === 'four-col') {
        table = { ...table, mode: 'grid', colCount: 4, colWidths: ['20%', '25%', '25%', '30%'] };
      } else if (mode === 'gallery' || mode === 'notes') {
        table = { mode, items: [] };
      } else if (mode === 'outline') {
        table = { mode: 'rich-doc', blocks: [{ type: 'outline', nodes: [{ runs: [{ text: '新节点' }] }] }] };
      }
      const [firstSection] = getSheetSections(sheet);
      if (firstSection?._isVirtual) {
        materializeSection(sheet, firstSection);
        delete sheet.pureNotes;
      }
      const targetSecs = (sheet.type === 'encrypted-sheet' && docVaultSession?.sheetId === sheet.id)
        ? docVaultSession.sections
        : sheet.sections;
      targetSecs.push({ id: newId, title, table, ...(note ? { note } : {}) });
      addingSectionTo = null;
      $('add-sheet-modal').hidden = true;
      renderApp();
      await pushCurrentDomain(`新增四级模块：${title}`);
      return;
    }

    const newSheet = createEmptySheet(newId, title);
    if (activeTabId === 'memo') {
      newSheet.sections = [{
        id: uid(),
        title,
        note: '',
        table: {
          mode: 'rich-doc',
          blocks: [{ type: 'outline', nodes: [{ runs: [{ text: '新节点' }] }] }],
        },
      }];
    }
    grp.sheets.push(newSheet);
    activeSectionId = null;
    activeSheetId = newId;
    $('add-sheet-modal').hidden = true;
    renderApp();
    elSheetStrip.querySelector('.sheet-pill.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    await pushCurrentDomain(`新增子表：${grp.title} · ${title}`);
  });

  // --- Sheet and Module Settings ---
  let sectionColumnWidths = [];
  let sectionTableDraft;

  function tableFields(table) {
    switch (table.mode) {
      case 'two-col': return ['g1', 'main'];
      case 'three-col-bookend': return ['g1', 'main', 'g2'];
      case 'three-col-left-tree': return ['g1', 'g2', 'main'];
      case 'three-col-plain': return ['g1', 'main', 'extra'];
      default: return [];
    }
  }

  function tableColumnCount(table) {
    return table.mode === 'grid' ? Number(table.colCount) || table.headers?.length || 4 : tableFields(table).length;
  }

  function tableHeaders(table) {
    return Array.from({ length: tableColumnCount(table) }, (_, index) => table.headers?.[index] || `第 ${index + 1} 列`);
  }

  function displayedTableHeaders(table) {
    const headers = table.headers || [];
    if (tableColumnCount(table) === 3) {
      if (headers.join('/') === '分类/内容/备注') return threeColumnLabels;
      return threeColumnLabels.map((fallback, index) => headers[index] || fallback);
    }
    return headers;
  }

  function structuralColumnLabels(table) {
    return tableColumnCount(table) === 3 ? displayedTableHeaders(table) : tableHeaders(table);
  }

  function mediaColumn(table) {
    const count = tableColumnCount(table);
    if (Number.isInteger(table.mediaCol) && table.mediaCol >= 0 && table.mediaCol < count) return table.mediaCol;
    if (table.mode !== 'grid') return tableFields(table).indexOf('main');
    const content = table.headers?.findIndex((header) => /内容|名称|作品|正文/.test(header));
    return content >= 0 && content < count ? content : Math.min(1, count - 1);
  }

  function defaultColumnWidths(table) {
    switch (table.mode) {
      case 'two-col': return [25, 75];
      case 'three-col-bookend': return [21, 53, 26];
      case 'three-col-left-tree': return [17, 17, 66];
      case 'three-col-plain': return [22, 38, 40];
      default: return [];
    }
  }

  function initialColumnWidths(table, count) {
    const widths = table.colWidths?.map((width) => Number.parseFloat(width)) || defaultColumnWidths(table);
    const basis = widths.length === count && widths.every((width) => Number.isFinite(width) && width > 0)
      ? widths
      : Array(count).fill(1);
    return normalizeColumnWidths(basis);
  }

  function normalizeColumnWidths(basis) {
    const count = basis.length;
    const total = basis.reduce((sum, width) => sum + width, 0);
    const min = count <= 100 ? 1 : 0;
    let boundary = 0;
    let used = 0;
    return basis.map((width, index) => {
      boundary += width * 100 / total;
      const remaining = count - index - 1;
      const next = Math.max(used + min, Math.min(100 - remaining * min, Math.round(boundary)));
      const percent = next - used;
      used = next;
      return percent;
    });
  }

  function renderColumnRatios(headers) {
    const bar = $('section-ratio-bar');
    const min = Math.min(8, ...sectionColumnWidths);
    bar.replaceChildren();
    const values = headers.map((header, index) => {
      const segment = document.createElement('div');
      segment.className = 'ratio-segment';
      segment.style.setProperty('--ratio-color', GROUP_ACCENTS[index % GROUP_ACCENTS.length]);
      const label = document.createElement('span');
      label.textContent = label.title = header;
      const value = document.createElement('strong');
      segment.append(label, value);
      bar.append(segment);
      return { segment, value };
    });
    const handles = headers.slice(1).map((header, index) => {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'ratio-handle';
      handle.setAttribute('role', 'slider');
      handle.setAttribute('aria-label', `调整 ${headers[index]} 与 ${header} 的列宽`);
      let drag;

      function resize(left, sum) {
        sectionColumnWidths[index] = Math.max(min, Math.min(sum - min, left));
        sectionColumnWidths[index + 1] = sum - sectionColumnWidths[index];
        update();
      }

      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || drag) return;
        handle.setPointerCapture(e.pointerId);
        const left = sectionColumnWidths[index];
        drag = { id: e.pointerId, x: e.clientX, left, sum: left + sectionColumnWidths[index + 1] };
      });
      handle.addEventListener('pointermove', (e) => {
        if (drag?.id !== e.pointerId) return;
        resize(drag.left + Math.round((e.clientX - drag.x) * 100 / bar.clientWidth), drag.sum);
      });
      handle.addEventListener('lostpointercapture', () => { drag = null; });
      handle.addEventListener('keydown', (e) => {
        const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (!direction) return;
        e.preventDefault();
        const left = sectionColumnWidths[index];
        resize(left + direction, left + sectionColumnWidths[index + 1]);
      });
      bar.append(handle);
      return handle;
    });

    function update() {
      let boundary = 0;
      sectionColumnWidths.forEach((width, index) => {
        const { segment, value } = values[index];
        segment.style.flexBasis = `${width}%`;
        value.textContent = `${width}%`;
        boundary += width;
        const handle = handles[index];
        if (!handle) return;
        handle.style.left = `${boundary}%`;
        handle.setAttribute('aria-valuemin', min);
        handle.setAttribute('aria-valuemax', width + sectionColumnWidths[index + 1] - min);
        handle.setAttribute('aria-valuenow', width);
        handle.setAttribute('aria-valuetext', `${width}% / ${sectionColumnWidths[index + 1]}%`);
      });
    }
    update();
  }

  function openSheetSettings() {
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    $('ss-title').value = sheet.title;
    $('ss-parent-grp').innerHTML = getActiveTab().groups.map((group) =>
      `<option value="${esc(group.id)}">${esc(group.title)}</option>`
    ).join('');
    $('ss-parent-grp').value = activeGroupId;
    $('ss-subtitle').value = sheet.subtitle || '';
    $('ss-anchors').checked = !!sheet.showAnchors;
    $('ss-show-count').checked = showsSheetCount(sheet);
    $('ss-favorite').checked = favorites.some((entry) => sameFavorite(entry, currentFavorite()));
    $('sheet-settings-modal').hidden = false;
    $('ss-title').focus();
  }

  $('ss-add-section').addEventListener('click', () => {
    if (!canEdit()) return;
    closeModal($('sheet-settings-modal'));
    openAddSheetModal(getActiveSheet());
  });

  $('sheet-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    const title = $('ss-title').value.trim();
    if (!title) return showToast('请输入子表名称');
    if (!sheet) return;
    snapshotActiveStore(undoLabel('编辑子表', sheet.title));
    sheet.title = title;
    sheet.subtitle = $('ss-subtitle').value.trim();
    sheet.showAnchors = $('ss-anchors').checked;
    delete sheet.hideAnchors;
    const showCount = $('ss-show-count').checked;
    if (showCount !== showsSheetCount(sheet)) sheet.showCount = showCount;
    const current = currentFavorite();
    const isFavorite = favorites.some((entry) => sameFavorite(entry, current));
    if ($('ss-favorite').checked !== isFavorite) {
      if (isFavorite) removeFavorites((entry) => sameFavorite(entry, current));
      else {
        favorites.push(current);
        saveJSON(LS_FAVORITES, favorites);
      }
    }
    const groups = getActiveTab().groups;
    const group = getActiveGroup();
    const target = groups.find((entry) => entry.id === $('ss-parent-grp').value);
    if (target && target !== group) {
      const favorite = favorites.find((entry) => sameFavorite(entry, currentFavorite()));
      group.sheets.splice(group.sheets.indexOf(sheet), 1);
      if (target.sheets.some((entry) => entry.id === sheet.id)) sheet.id = uid();
      target.sheets.push(sheet);
      if (!group.sheets.length && groups.length > 1) groups.splice(groups.indexOf(group), 1);
      activeGroupId = target.id;
      activeSheetId = sheet.id;
      if (favorite) {
        Object.assign(favorite, { groupId: target.id, sheetId: sheet.id });
        saveJSON(LS_FAVORITES, favorites);
      }
    }
    closeModal($('sheet-settings-modal'));
    renderApp();
    await pushCurrentDomain(`更新子表设置：${title}`);
  });

  $('ss-delete').addEventListener('click', async () => {
    if (!canEdit()) return;
    const tab = getActiveTab();
    const group = getActiveGroup();
    const sheet = getActiveSheet();
    const { title } = sheet;
    if (!confirm(`删除「${title}」及其中所有内容？`)) return;
    snapshotActiveStore(undoLabel('删除子表', title));
    removeFavorites((entry) => sameFavorite(entry, currentFavorite()));
    activeSectionId = null;
    const index = group.sheets.indexOf(sheet);
    group.sheets.splice(index, 1);
    if (!group.sheets.length && tab.groups.length > 1) {
      const groupIndex = tab.groups.indexOf(group);
      tab.groups.splice(groupIndex, 1);
      activeGroupId = tab.groups[Math.min(groupIndex, tab.groups.length - 1)].id;
    }
    activeSheetId = group.sheets[Math.min(index, group.sheets.length - 1)]?.id || '';
    closeModal($('sheet-settings-modal'));
    renderApp();
    await pushCurrentDomain(`删除子表：${title}`);
  });

  function updateSectionOrderControls(sections) {
    const index = sections.findIndex((section) => section.id === activeSectionId);
    const multiple = sections.length >= 2;
    $('section-order').hidden = !multiple;
    $('section-delete').hidden = !multiple;
    $('section-up').disabled = index <= 0;
    $('section-down').disabled = index < 0 || index >= sections.length - 1;
  }

  function updateSectionTableControls() {
    const headers = structuralColumnLabels(sectionTableDraft);
    $('column-add').disabled = headers.length >= 4;
    $('column-delete').disabled = headers.length <= 2;
    $('section-ratios').hidden = headers.length < 2;
    if (headers.length >= 2) renderColumnRatios(headers);
    $('section-media-col').innerHTML = headers.map((header, index) =>
      `<option value="${index}">${esc(header)}</option>`
    ).join('');
    $('section-media-col').value = mediaColumn(sectionTableDraft);
  }

  function newGridCell(text, colIdx, colspan = 1) {
    return { id: uid(), text, colIdx, rowspan: 1, colspan, images: [] };
  }

  function changeTableColumns(table, widths, deleteIndex = -1) {
    const headers = tableHeaders(table);
    const oldCount = headers.length;
    const count = oldCount + (deleteIndex < 0 ? 1 : -1);
    const oldMedia = mediaColumn(table);
    const fields = tableFields(table);
    const next = { ...table };
    const ratios = [...widths];
    if (deleteIndex < 0) {
      if (count === 3 && headers.join('/') === '分类/内容') headers.splice(0, oldCount, ...threeColumnLabels);
      else headers.push(count === 3 ? threeColumnLabels[2] : '补充');
      ratios.push(100 / oldCount);
    } else {
      headers.splice(deleteIndex, 1);
      ratios.splice(deleteIndex, 1);
    }
    next.headers = headers;
    next.colWidths = normalizeColumnWidths(ratios).map((width) => `${width}%`);
    next.colCount = count;

    if (table.mode === 'grid') {
      next.rows = table.rows.map((row) => {
        if (deleteIndex < 0) return { ...row, cells: [...row.cells, newGridCell('', oldCount)] };
        const cells = row.cells.flatMap((cell) => {
          const span = cell.colspan || 1;
          if (cell.colIdx > deleteIndex) return [{ ...cell, colIdx: cell.colIdx - 1 }];
          if (cell.colIdx + span <= deleteIndex) return [cell];
          return span > 1 ? [{ ...cell, colspan: span - 1 }] : [];
        });
        return { ...row, cells };
      });
      if (oldCount === 3 && count === 2 && next.rows.every((row) =>
        !row.isHeader && row.cells.every((cell) =>
          !cell.images?.length && !(cell.rowspan > 1) && (row.isBanner || !(cell.colspan > 1))
        )
      )) {
        next.mode = 'two-col';
        next.rows = next.rows.map(({ cells, isHeader, ...row }) => ({
          ...row,
          g1: row.isBanner ? '' : cells.find((cell) => cell.colIdx === 0)?.text || '',
          main: cells.find((cell) => cell.colIdx === (row.isBanner ? 0 : 1))?.text || '',
        }));
      }
    } else if (count === 2) {
      const [groupField, mainField] = fields.filter((_, index) => index !== deleteIndex);
      next.mode = 'two-col';
      next.rows = table.rows.map((row) => ({
        ...row, g1: row.isBanner ? '' : row[groupField] ?? '',
        main: row.isBanner ? row.main : row[mainField] ?? '', g2: '', extra: '',
      }));
    } else if (count === 3) {
      next.mode = 'three-col-plain';
      next.rows = table.rows.map((row) => ({ ...row, extra: '' }));
    } else {
      next.mode = 'grid';
      next.rows = table.rows.map(({ g1, g2, main, extra, ...row }) => {
        const values = { g1, g2, main, extra };
        const cells = row.isBanner
          ? [newGridCell(main, 0, count)]
          : [...fields.map((field, index) => newGridCell(values[field] ?? '', index)), newGridCell('', oldCount)];
        return { ...row, isHeader: false, cells };
      });
    }
    delete next.mediaCol;
    if (deleteIndex !== oldMedia) next.mediaCol = deleteIndex >= 0 && deleteIndex < oldMedia ? oldMedia - 1 : oldMedia;
    return next;
  }

  function adjustSectionColumns(deleteIndex = -1) {
    if (!canEdit()) return;
    sectionTableDraft.mediaCol = Number($('section-media-col').value);
    sectionTableDraft = changeTableColumns(sectionTableDraft, sectionColumnWidths, deleteIndex);
    sectionColumnWidths = sectionTableDraft.colWidths.map(Number.parseFloat);
    updateSectionTableControls();
    if (deleteIndex >= 0) {
      closeModal($('column-picker'));
      ($('column-delete').disabled ? $('column-add') : $('column-delete')).focus();
    }
  }

  $('column-add').addEventListener('click', () => adjustSectionColumns());
  $('column-delete').addEventListener('click', () => {
    if (!canEdit()) return;
    const options = $('column-delete-options');
    options.innerHTML = structuralColumnLabels(sectionTableDraft).map((header, index) =>
      `<label class="checkbox-row"><input type="radio" name="delete-column" value="${index}" required>${esc(header)}</label>`
    ).join('');
    $('column-picker').hidden = false;
  });
  $('column-picker-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const selected = $('column-delete-options').querySelector('input:checked');
    if (selected) adjustSectionColumns(Number(selected.value));
  });

  function openSectionSettings(section, focusField = null) {
    if (!canEdit()) return;
    document.activeElement?.blur();
    const sheet = getActiveSheet();
    const sections = getSheetSections(sheet);
    activeSectionId = section.id;
    const { table } = section;
    const isGallery = table.mode === 'gallery';
    const isRichDoc = table.mode === 'rich-doc';
    const isLegacyNotes = sections.length === 1 && (section._isVirtual || sheet.pureNotes) && isNotesOnly(sheet, table);
    const hasTable = !isGallery && !isRichDoc && table.mode !== 'notes' && !isLegacyNotes;
    $('section-title').value = section.title;
    $('section-note').value = section.note || '';
    $('section-header').checked = !table.hideHeader;
    $('section-show-titles-wrap').hidden = !isGallery;
    $('section-show-titles').checked = !!table.showTitles;
    $('section-table-options').hidden = !hasTable;
    sectionTableDraft = hasTable ? { ...table } : null;
    if (hasTable) {
      sectionColumnWidths = initialColumnWidths(table, tableColumnCount(table));
      updateSectionTableControls();
    }
    updateSectionOrderControls(sections);
    $('section-settings-modal').hidden = false;
    if (focusField) setTimeout(() => {
      const input = $('section-' + focusField);
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input?.focus();
    }, 60);
  }

  $('section-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const sheet = getActiveSheet();
    const section = sheet && getSheetSections(sheet).find((entry) => entry.id === activeSectionId);
    const title = $('section-title').value.trim();
    if (!title) return showToast('请输入模块名称');
    if (!section) return;
    snapshotActiveStore(undoLabel('编辑模块', section.title));
    const { table } = section;
    if (table.mode === 'gallery') table.showTitles = $('section-show-titles').checked;
    if (sectionTableDraft) {
      Object.assign(table, sectionTableDraft, {
        hideHeader: !$('section-header').checked,
        mediaCol: Number($('section-media-col').value),
        colWidths: sectionColumnWidths.map((width) => `${width}%`),
      });
    }
    const note = $('section-note').value.trim();
    if (note) section.note = note;
    else delete section.note;
    if (section._isVirtual && title !== section.title) {
      activeSectionId = materializeSection(sheet, section, title);
    } else if (section._isVirtual) {
      if (note) sheet.tableNote = note;
      else delete sheet.tableNote;
    } else {
      section.title = title;
    }
    closeModal($('section-settings-modal'));
    renderApp();
    await pushCurrentDomain(`更新模块设置：${title}`);
  });

  $('section-delete').addEventListener('click', async () => {
    if (!canEdit()) return;
    const sections = getActiveSheet()?.sections;
    if (!sections || sections.length < 2) return;
    const index = sections.findIndex((section) => section.id === activeSectionId);
    if (index < 0) return;
    const { title } = sections[index];
    if (!confirm(`删除「${title}」及其中所有内容？`)) return;
    snapshotActiveStore(undoLabel('删除模块', title));
    sections.splice(index, 1);
    activeSectionId = null;
    closeModal($('section-settings-modal'));
    renderApp();
    await pushCurrentDomain(`删除模块：${title}`);
  });

  function moveSectionBy(offset) {
    if (!canEdit()) return;
    const sections = getActiveSheet()?.sections;
    if (!sections || sections.length < 2) return;
    const index = sections.findIndex((section) => section.id === activeSectionId);
    const neighbor = sections[index + offset];
    if (index < 0 || !neighbor) return;
    const ids = [activeSectionId, neighbor.id];
    if (offset > 0) ids.reverse();
    reorderItems(sections, ids, '调整四级模块顺序', elChipsBar);
    updateSectionOrderControls(sections);
  }

  $('section-up').addEventListener('click', () => moveSectionBy(-1));
  $('section-down').addEventListener('click', () => moveSectionBy(1));

  function currentFavorite() {
    const tab = getActiveTab();
    const group = getActiveGroup();
    const sheet = getActiveSheet();
    return tab && group && sheet ? { tabId: tab.id, groupId: group.id, sheetId: sheet.id } : null;
  }

  function sameFavorite(entry, target) {
    return !!target && entry.tabId === target.tabId && entry.groupId === target.groupId && entry.sheetId === target.sheetId;
  }

  function removeFavorites(matches) {
    favorites = favorites.filter((entry) => !matches(entry));
    saveJSON(LS_FAVORITES, favorites);
  }

  function renderLauncherShortcuts() {
    const list = $('launcher-shortcuts');
    const tabs = getAllTabs();
    list.replaceChildren();
    for (const entry of favorites) {
      let labelText = '';
      if (entry.tabId === 'courses') {
        const cat = courseCategories().find((c) => c.id === entry.groupId);
        const course = cat?.courses.find((c) => c.id === entry.sheetId);
        if (!course) continue;
        labelText = `${cat.name} · ${course.name}`;
      } else {
        const group = tabs.find((tab) => tab.id === entry.tabId)?.groups.find((group) => group.id === entry.groupId);
        const sheet = group?.sheets.find((sheet) => sheet.id === entry.sheetId);
        if (!sheet) continue;
        labelText = `${group.title} · ${sheet.title}`;
      }
      const item = document.createElement('div');
      item.className = 'launcher-shortcut';
      item.innerHTML = `<button type="button" class="shortcut-open">${esc(labelText)}</button>
        <button type="button" class="shortcut-remove" aria-label="移除快捷方式" title="移除快捷方式">×</button>`;
      const open = item.firstElementChild;
      const remove = item.lastElementChild;
      const removeShortcut = () => {
        if (!canEdit()) return;
        removeFavorites((favorite) => sameFavorite(favorite, entry));
        renderLauncherShortcuts();
      };
      let press;
      const endPress = () => {
        if (!press) return;
        clearTimeout(press.timer);
        press = null;
      };
      open.addEventListener('pointerdown', (e) => {
        if (!canEdit() || press || e.button !== 0 || !e.isPrimary) return;
        open.setPointerCapture(e.pointerId);
        press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
          endPress();
          navigator.vibrate?.(25);
          removeShortcut();
        }, 450) };
      });
      open.addEventListener('pointermove', (e) => {
        if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) endPress();
      });
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) open.addEventListener(event, endPress);
      open.addEventListener('contextmenu', (e) => { if (canEdit()) e.preventDefault(); });
      open.addEventListener('click', () => {
        if (!item.isConnected) return;
        closeLauncher();
        // A shortcut goes straight to its sheet even if a global search was open.
        elSearchInput.value = '';
        elSearchClear.classList.remove('show');
        switchLevel1Tab(entry.tabId, entry);
      });
      remove.addEventListener('click', removeShortcut);
      list.append(item);
    }
    if (!list.childElementCount) list.innerHTML = '<p>暂无收藏的子表</p>';
  }

  function closeLauncher() {
    const launcher = $('launcher');
    if (launcher.hidden) return;
    launcher.hidden = true;
    document.body.classList.remove('launcher-open');
    document.querySelector('.app-shell').inert = false;
    updateGroupSwitcherVisibility();
    syncMubuBars();
    launcherTrigger?.focus({ preventScroll: true });
    launcherTrigger = null;
  }

  window.lifeAtlasShowLauncher = function () {
    const launcher = $('launcher');
    if (!launcher.hidden) return;
    closeHeaderDropdown();
    launcherTrigger = document.activeElement;
    const cards = $('launcher-tabs');
    const mainIds = tabOrder.filter((id) => !TOOL_TABS.has(id));
    const toolIds = tabOrder.filter((id) => TOOL_TABS.has(id));
    const renderCard = (id) =>
      `<button type="button" class="launcher-tab" data-tab="${id}" aria-current="${id === activeTabId}">
        <span aria-hidden="true">${TAB_ICONS[id]}</span><span>${esc(tabDisplayTitle(id))}</span>
      </button>`;
    cards.innerHTML =
      mainIds.map(renderCard).join('') +
      (toolIds.length ? '<div class="launcher-divider" aria-hidden="true"></div>' + toolIds.map(renderCard).join('') : '');
    cards.querySelectorAll('button.launcher-tab').forEach((card) => {
      card.addEventListener('click', () => {
        if (cards._suppressClick) return;
        closeLauncher();
        switchLevel1Tab(card.dataset.tab);
      });
    });
    if (!cards.dataset.dragBound) {
      cards.dataset.dragBound = '1';
      let lDrag = null;
      const onLMove = (ev) => {
        if (!lDrag) return;
        const pt = ev.touches ? ev.touches[0] : ev;
        if (!lDrag.active) {
          if (Math.hypot(pt.clientX - lDrag.x, pt.clientY - lDrag.y) > 8) cancelLDrag(false);
          return;
        }
        if (ev.cancelable) ev.preventDefault();
        const isTool = TOOL_TABS.has(lDrag.card.dataset.tab);
        const peers = [...cards.querySelectorAll('button.launcher-tab')].filter((el) => TOOL_TABS.has(el.dataset.tab) === isTool);
        for (const other of peers) {
          if (other === lDrag.card) continue;
          const r = other.getBoundingClientRect();
          if (pt.clientX >= r.left && pt.clientX <= r.right && pt.clientY >= r.top && pt.clientY <= r.bottom) {
            const ci = peers.indexOf(lDrag.card);
            const oi = peers.indexOf(other);
            if (ci < oi) other.after(lDrag.card);
            else other.before(lDrag.card);
            lDrag.moved = true;
            break;
          }
        }
      };
      const cancelLDrag = (commit) => {
        if (!lDrag) return;
        clearTimeout(lDrag.timer);
        const { card, active, moved } = lDrag;
        lDrag = null;
        window.removeEventListener('touchmove', onLMove);
        window.removeEventListener('touchend', onLEnd);
        window.removeEventListener('touchcancel', onLCancel);
        window.removeEventListener('mousemove', onLMove);
        window.removeEventListener('mouseup', onLEnd);
        if (!active) return;
        card.classList.remove('drag-reordering');
        cards._suppressClick = true;
        setTimeout(() => { cards._suppressClick = false; }, 350);
        if (commit && moved) {
          tabOrder = [...cards.querySelectorAll('button.launcher-tab')].map((el) => el.dataset.tab);
          saveJSON(LS_TAB_ORDER, tabOrder);
          renderTabDropdown();
        }
      };
      const onLEnd = () => cancelLDrag(true);
      const onLCancel = () => cancelLDrag(false);
      const onLStart = (ev) => {
        if (lDrag || (ev.touches ? ev.touches.length !== 1 : ev.button !== 0)) return;
        const card = ev.target.closest('button.launcher-tab');
        if (!card) return;
        const pt = ev.touches ? ev.touches[0] : ev;
        lDrag = {
          card,
          x: pt.clientX,
          y: pt.clientY,
          active: false,
          moved: false,
          timer: setTimeout(() => {
            if (!lDrag) return;
            lDrag.active = true;
            card.classList.add('drag-reordering');
            navigator.vibrate?.(25);
          }, 300),
        };
        if (ev.touches) {
          window.addEventListener('touchmove', onLMove, { passive: false });
          window.addEventListener('touchend', onLEnd);
          window.addEventListener('touchcancel', onLCancel);
        } else {
          window.addEventListener('mousemove', onLMove);
          window.addEventListener('mouseup', onLEnd);
        }
      };
      cards.addEventListener('touchstart', onLStart, { passive: true });
      cards.addEventListener('mousedown', onLStart);
    }
    renderLauncherShortcuts();
    launcher.hidden = false;
    updateGroupSwitcherVisibility();
    if (activeInlineOutline) {
      void commitInlineOutline(false);
      deactivateInlineOutline();
    }
    syncMubuBars();
    document.body.classList.add('launcher-open');
    document.querySelector('.app-shell').inert = true;
    cards.querySelector('button')?.focus({ preventScroll: true });
  };

  // --- Level-1 Tab Switching ---
  function switchLevel1Tab(tabId, destination = null) {
    if (!TAB_TITLES[tabId]) return;
    closeEditModals();
    closeHeaderDropdown(false);
    activeSectionId = null;
    activeTabId = tabId;
    if (activeTabId === 'courses' && destination) {
      activeCourseCategoryId = destination.groupId || activeCourseCategoryId;
      activeCourseId = destination.sheetId || activeCourseId;
    } else if (activeTabId === 'memo') {
      activeMemoSheetId = destination?.sheetId || '';
    } else if (activeTabId !== 'quotes' && activeTabId !== 'courses' && activeTabId !== 'ledger' && activeTabId !== 'dates') {
      const tab = getActiveTab();
      if (tab && tab.groups.length) {
        const group = tab.groups.find((group) => group.id === destination?.groupId) || tab.groups[0];
        activeGroupId = group.id;
        activeSheetId = destination?.sheetId || group.sheets[0]?.id || '';
      }
    }
    renderApp();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  window.lifeAtlasSetTab = switchLevel1Tab;

  function setDropdownOpen(button, dropdown, open) {
    dropdown.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  const headerDropdowns = [
    [elTabSwitchBtn, elTabDropdown],
    [elGroupSwitchBtn, elGroupDropdown],
    [elUndoButton, elUndoDropdown],
  ];

  function closeHeaderDropdown(restoreFocus = true) {
    for (const [button, dropdown] of headerDropdowns) {
      if (dropdown.hidden) continue;
      setDropdownOpen(button, dropdown, false);
      if (restoreFocus) button.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  elTabSwitchBtn.addEventListener('click', () => {
    const open = elTabDropdown.hidden;
    closeHeaderDropdown(false);
    setDropdownOpen(elTabSwitchBtn, elTabDropdown, open);
  });

  elGroupSwitchBtn.addEventListener('click', () => {
    if (elGroupSwitchBtn.hidden) return;
    const open = elGroupDropdown.hidden;
    closeHeaderDropdown(false);
    if (open && activeTabId === 'courses') renderCourseMenu(activeCourseCategoryId, false);
    setDropdownOpen(elGroupSwitchBtn, elGroupDropdown, open);
  });

  $('course-categories').addEventListener('click', (event) => {
    const editBtn = event.target.closest('[data-edit-cat]');
    if (editBtn) {
      if (!canEdit()) return;
      closeHeaderDropdown(false);
      openCourseItemModal('cat', editBtn.dataset.editCat);
      return;
    }
    const button = event.target.closest('[data-category]');
    if (button) renderCourseMenu(button.dataset.category, false);
  });

  $('course-options').addEventListener('click', (event) => {
    const editBtn = event.target.closest('[data-edit-course]');
    if (editBtn) {
      if (!canEdit()) return;
      closeHeaderDropdown(false);
      openCourseItemModal('course', editBtn.dataset.editCourse, browseCourseCategoryId);
      return;
    }
    const button = event.target.closest('[data-course]');
    if (!button) return;
    activeCourseCategoryId = browseCourseCategoryId;
    activeCourseId = button.dataset.course;
    closeHeaderDropdown();
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderApp();
  });

  $('btn-add-course-cat').addEventListener('click', () => {
    if (!canEdit()) return;
    closeHeaderDropdown(false);
    openCourseItemModal('cat', null);
  });

  $('btn-add-course-item').addEventListener('click', () => {
    if (!canEdit()) return;
    closeHeaderDropdown(false);
    openCourseItemModal('course', null, browseCourseCategoryId || activeCourseCategoryId);
  });

  attachTitleReorder($('course-categories'), '.tab-dd-item[data-cat-item]', false, 250, (items) => {
    const cats = courseCategories();
    if (!cats.length) return;
    const ids = items.map((el) => el.dataset.catItem);
    const byId = new Map(cats.map((c) => [c.id, c]));
    const next = ids.map((id) => byId.get(id)).filter(Boolean);
    if (next.length !== cats.length) return;
    snapshotActiveStore('调整课程分类顺序');
    coursesData.categories = next;
    renderCourseMenu(browseCourseCategoryId, true);
    void pushCurrentDomain('调整课程分类顺序', false, 'courses');
  });

  attachTitleReorder($('course-options'), '.tab-dd-item[data-course-item]', false, 250, (items) => {
    const cat = courseCategories().find((c) => c.id === browseCourseCategoryId);
    if (!cat?.courses?.length) return;
    const ids = items.map((el) => el.dataset.courseItem);
    const byId = new Map(cat.courses.map((c) => [c.id, c]));
    const next = ids.map((id) => byId.get(id)).filter(Boolean);
    if (next.length !== cat.courses.length) return;
    snapshotActiveStore(`调整「${cat.name}」课程顺序`);
    cat.courses = next;
    renderCourseMenu(browseCourseCategoryId, false);
    void pushCurrentDomain(`调整「${cat.name}」课程顺序`, false, 'courses');
  });

  // Course Pinch-to-Zoom (mobile two-finger zoom inside course view only)
  let coursePinch = null;
  elCourseView.addEventListener('touchstart', (e) => {
    if (activeTabId !== 'courses' || e.touches.length !== 2) return;
    const [a, b] = e.touches;
    coursePinch = {
      dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
      zoom: courseZoom,
    };
  }, { passive: true });
  elCourseView.addEventListener('touchmove', (e) => {
    if (!coursePinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches;
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
    applyCourseZoom(coursePinch.zoom * (dist / coursePinch.dist));
  }, { passive: false });
  elCourseView.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) coursePinch = null;
  });

  // Global Table Column Border Resize (courses + rich-doc + all atlas-table, mouse + touch)
  let colResizeState = null;
  document.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.course-col-resizer');
    if (!handle || !canEdit()) return;
    if (handle.dataset.atlasCol !== undefined) {
      const tableEl = handle.closest('table.atlas-table');
      if (!tableEl) return;
      e.preventDefault();
      e.stopPropagation();
      const wrapEl = tableEl.closest('.table-wrap');
      const isWide = !!wrapEl?.classList.contains('is-wide-scroll');
      const colIdx = Number(handle.dataset.atlasCol);
      const ths = [...tableEl.querySelectorAll('tr.atlas-resize-row th')];
      const cols = [...tableEl.querySelectorAll('colgroup col')];
      if (colIdx < 0 || colIdx >= (isWide ? cols.length : cols.length - 1)) return;
      const pxWidths = ths.map((th) => Math.max(isWide ? 44 : 20, Math.round(th.getBoundingClientRect().width)));
      const totalW = pxWidths.reduce((s, w) => s + w, 0) || 1;
      const pcts = pxWidths.map((w) => (w / totalW) * 100);
      handle.classList.add('dragging');
      handle.setPointerCapture?.(e.pointerId);
      colResizeState = {
        kind: 'atlas',
        isWide, wrapEl,
        handle, tableEl, cols, pxWidths, pcts, colIdx, totalW,
        secId: tableEl.dataset.atlasSec || '',
        startX: e.clientX,
        startW: pxWidths[colIdx],
        startLeft: pcts[colIdx],
        pairSum: isWide ? 0 : (pcts[colIdx] + pcts[colIdx + 1]),
        moved: false,
      };
      return;
    }
    const richBox = handle.closest('.rich-doc-box');
    const inCourse = !!handle.closest('#course-view');
    if (!richBox && !inCourse) return;
    e.preventDefault();
    e.stopPropagation();
    const zoom = inCourse ? (courseZoom || 1) : 1;
    const bIdx = Number(handle.dataset.bidx);
    const colIdx = Number(handle.dataset.col);
    const tableEl = handle.closest('table');
    const ths = [...tableEl.querySelectorAll('thead.course-resize-row th')];
    const cols = [...tableEl.querySelectorAll('colgroup col')];
    const widths = ths.map((th) => Math.max(44, Math.round(th.getBoundingClientRect().width / zoom)));
    cols.forEach((col, i) => { col.style.width = `${widths[i]}px`; });
    tableEl.style.tableLayout = 'fixed';
    tableEl.style.width = `${widths.reduce((s, w) => s + w, 0)}px`;
    handle.classList.add('dragging');
    handle.setPointerCapture?.(e.pointerId);
    colResizeState = {
      kind: 'rich',
      handle, tableEl, cols, widths, bIdx, colIdx, zoom,
      richSecId: richBox ? (richBox.dataset.richSec || '') : null,
      startX: e.clientX, startW: widths[colIdx], moved: false,
    };
  });
  window.addEventListener('pointermove', (e) => {
    if (!colResizeState) return;
    if (colResizeState.kind === 'atlas') {
      const dx = e.clientX - colResizeState.startX;
      if (Math.abs(dx) > 2) colResizeState.moved = true;
      if (colResizeState.isWide) {
        const nextW = Math.max(44, Math.min(900, Math.round(colResizeState.startW + dx)));
        colResizeState.pxWidths[colResizeState.colIdx] = nextW;
        const nextTotal = colResizeState.pxWidths.reduce((s, w) => s + w, 0) || 1;
        colResizeState.totalW = nextTotal;
        colResizeState.wrapEl?.style.setProperty('--tbl-min-w', `${nextTotal}px`);
        colResizeState.pxWidths.forEach((w, i) => {
          const pct = (w / nextTotal) * 100;
          colResizeState.pcts[i] = pct;
          colResizeState.cols[i].style.width = `${pct.toFixed(2)}%`;
        });
        return;
      }
      const dPct = (dx / colResizeState.totalW) * 100;
      const minPct = 8;
      const nextLeft = Math.max(minPct, Math.min(colResizeState.pairSum - minPct, colResizeState.startLeft + dPct));
      const nextRight = colResizeState.pairSum - nextLeft;
      colResizeState.pcts[colResizeState.colIdx] = nextLeft;
      colResizeState.pcts[colResizeState.colIdx + 1] = nextRight;
      colResizeState.cols[colResizeState.colIdx].style.width = `${nextLeft.toFixed(2)}%`;
      colResizeState.cols[colResizeState.colIdx + 1].style.width = `${nextRight.toFixed(2)}%`;
      return;
    }
    const dx = (e.clientX - colResizeState.startX) / colResizeState.zoom;
    if (Math.abs(dx) > 2) colResizeState.moved = true;
    const nextW = Math.max(44, Math.min(900, Math.round(colResizeState.startW + dx)));
    colResizeState.widths[colResizeState.colIdx] = nextW;
    colResizeState.cols[colResizeState.colIdx].style.width = `${nextW}px`;
    colResizeState.tableEl.style.width = `${colResizeState.widths.reduce((s, w) => s + w, 0)}px`;
  });
  window.addEventListener('pointerup', () => {
    if (!colResizeState) return;
    const st = colResizeState;
    colResizeState = null;
    st.handle.classList.remove('dragging');
    if (!st.moved) return;
    if (st.kind === 'atlas') {
      const sheet = getActiveSheet();
      const sections = sheet ? getSheetSections(sheet) : [];
      const sec = sections.find((s) => s.id === st.secId) || sections[0];
      const table = sec?.table;
      if (!table) return;
      const label = sec?.title || sheet?.title || '表格';
      snapshotActiveStore(undoLabel('调整表格列宽', label));
      if (st.isWide) {
        const nextTotal = Math.max(240, Math.round(st.pxWidths.reduce((s, w) => s + w, 0)));
        table.minWidth = nextTotal;
        table.colWidths = st.pxWidths.map((w) => `${Math.round((w / nextTotal) * 1000) / 10}%`);
      } else {
        const rounded = st.pcts.map((p) => Math.max(8, Math.round(p * 10) / 10));
        const sum = rounded.reduce((s, v) => s + v, 0) || 100;
        table.colWidths = rounded.map((v) => `${Math.round((v / sum) * 1000) / 10}%`);
      }
      void pushCurrentDomain(`调整表格列宽：${label}`, false, activeTabId);
      return;
    }
    const target = resolveRichBlockTarget(st.richSecId !== null ? { richSecId: st.richSecId } : null);
    const blk = target?.blocks?.[st.bIdx];
    if (!blk || blk.type !== 'table') return;
    snapshotActiveStore(undoLabel('调整表格列宽', target.label));
    blk.colWidths = st.widths;
    void pushCurrentDomain(`调整表格列宽：${target.label}`, false, target.domain);
  });

  // Course Favorite Toggle
  function toggleCurrentCourseFavorite() {
    const { cat, course } = getActiveCourseObj();
    if (!cat || !course) return;
    const target = { tabId: 'courses', groupId: cat.id, sheetId: course.id };
    const exists = favorites.some((f) => sameFavorite(f, target));
    if (exists) {
      removeFavorites((f) => sameFavorite(f, target));
      showToast('已取消收藏');
    } else {
      favorites.push(target);
      saveJSON(LS_FAVORITES, favorites);
      showToast('已收藏到「人生」启动页');
    }
    renderCourse(course, true);
  }

  // Course Category / Course Item Modal Logic
  let courseItemCtx = null;

  function populateCourseSubGroupSelect(catId, currentSg = '') {
    const cat = courseCategories().find((c) => c.id === catId);
    const groups = [];
    (cat?.courses || []).forEach((c) => {
      const sg = (c.subGroup || '').trim();
      if (sg && !groups.includes(sg)) groups.push(sg);
    });
    const sel = $('ci-subgroup-select');
    const customInput = $('ci-subgroup-custom');
    const cur = (currentSg || '').trim();
    sel.innerHTML = [
      '<option value="">（无小组）</option>',
      ...groups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`),
      '<option value="__custom__">+ 自定义新小组…</option>',
    ].join('');
    if (!cur) {
      sel.value = '';
      customInput.value = '';
      customInput.hidden = true;
    } else if (groups.includes(cur)) {
      sel.value = cur;
      customInput.value = '';
      customInput.hidden = true;
    } else {
      sel.value = '__custom__';
      customInput.value = cur;
      customInput.hidden = false;
    }
  }

  $('ci-cat').addEventListener('change', () => {
    populateCourseSubGroupSelect($('ci-cat').value, '');
  });
  $('ci-subgroup-select').addEventListener('change', () => {
    const isCustom = $('ci-subgroup-select').value === '__custom__';
    $('ci-subgroup-custom').hidden = !isCustom;
    if (isCustom) $('ci-subgroup-custom').focus();
  });

  function insertCourseBySubGroup(cat, courseObj) {
    const sg = (courseObj.subGroup || '').trim();
    if (sg) {
      let lastIdx = -1;
      cat.courses.forEach((c, idx) => {
        if ((c.subGroup || '').trim() === sg) lastIdx = idx;
      });
      if (lastIdx >= 0) {
        cat.courses.splice(lastIdx + 1, 0, courseObj);
        return;
      }
    }
    cat.courses.push(courseObj);
  }

  function openCourseItemModal(kind, id, catId = '') {
    if (!canEdit()) return;
    if (!coursesData) coursesData = { version: 1, updatedAt: '', categories: [] };
    courseItemCtx = { kind, id, catId };
    const modal = $('course-item-modal');
    const isCat = kind === 'cat';
    const cat = isCat ? courseCategories().find((c) => c.id === id) : courseCategories().find((c) => c.id === catId);
    const course = !isCat && id ? cat?.courses.find((c) => c.id === id) : null;
    $('ci-modal-title').textContent = isCat ? (cat ? '编辑课程分类' : '新增课程分类') : (course ? '编辑课程' : '新增课程');
    $('ci-name-label').textContent = isCat ? '分类名称' : '课程名称';
    $('ci-name').value = isCat ? (cat?.name || '') : (course?.name || '');
    $('ci-cat-wrap').hidden = isCat;
    $('ci-subgroup-wrap').hidden = isCat;
    $('ci-fav-wrap').hidden = isCat || !course;
    if (!isCat) {
      $('ci-cat').innerHTML = courseCategories().map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
      const selectedCatId = cat?.id || courseCategories()[0]?.id || '';
      $('ci-cat').value = selectedCatId;
      populateCourseSubGroupSelect(selectedCatId, course?.subGroup || '');
      if (course) {
        $('ci-fav').checked = favorites.some((f) => f.tabId === 'courses' && f.groupId === cat.id && f.sheetId === course.id);
      }
    }
    $('ci-delete').hidden = !(isCat ? cat : course);
    modal.hidden = false;
    $('ci-name').focus();
  }

  $('course-item-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit() || !courseItemCtx) return;
    const name = $('ci-name').value.trim();
    if (!name) return;
    const { kind, id, catId } = courseItemCtx;
    if (kind === 'cat') {
      const cat = courseCategories().find((c) => c.id === id);
      snapshotActiveStore(undoLabel(cat ? '编辑分类' : '新增分类', name));
      if (cat) {
        cat.name = name;
      } else {
        const newCat = { id: `cat-${Date.now().toString(36)}`, source: name, name, courses: [] };
        coursesData.categories.push(newCat);
        activeCourseCategoryId = newCat.id;
        activeCourseId = '';
      }
      closeModal($('course-item-modal'));
      renderApp();
      await pushCurrentDomain(`${cat ? '重命名' : '新增'}课程分类：${name}`, false, 'courses');
      return;
    }
    const targetCatId = $('ci-cat').value;
    const targetCat = courseCategories().find((c) => c.id === targetCatId);
    if (!targetCat) return;
    const sgVal = $('ci-subgroup-select').value === '__custom__'
      ? $('ci-subgroup-custom').value.trim()
      : $('ci-subgroup-select').value.trim();
    const srcCat = courseCategories().find((c) => c.id === catId);
    const existing = id ? srcCat?.courses.find((c) => c.id === id) : null;
    snapshotActiveStore(undoLabel(existing ? '编辑课程' : '新增课程', name));
    if (existing) {
      const prevSg = (existing.subGroup || '').trim();
      const catChanged = srcCat && srcCat.id !== targetCat.id;
      const sgChanged = prevSg !== sgVal;
      existing.name = name;
      if (sgVal) existing.subGroup = sgVal;
      else delete existing.subGroup;
      if (catChanged) {
        srcCat.courses = srcCat.courses.filter((c) => c.id !== existing.id);
        insertCourseBySubGroup(targetCat, existing);
        favorites.forEach((f) => {
          if (f.tabId === 'courses' && f.groupId === srcCat.id && f.sheetId === existing.id) f.groupId = targetCat.id;
        });
      } else if (sgChanged) {
        targetCat.courses = targetCat.courses.filter((c) => c.id !== existing.id);
        insertCourseBySubGroup(targetCat, existing);
      }
      const favTarget = { tabId: 'courses', groupId: targetCat.id, sheetId: existing.id };
      const wantFav = $('ci-fav').checked;
      const hasFav = favorites.some((f) => sameFavorite(f, favTarget));
      if (wantFav && !hasFav) { favorites.push(favTarget); saveJSON(LS_FAVORITES, favorites); }
      else if (!wantFav && hasFav) removeFavorites((f) => sameFavorite(f, favTarget));
      activeCourseCategoryId = targetCat.id;
      activeCourseId = existing.id;
    } else {
      const newCourse = { id: `course-${Date.now().toString(36)}`, name, blocks: [{ type: 'paragraph', runs: [{ text: '' }] }] };
      if (sgVal) newCourse.subGroup = sgVal;
      insertCourseBySubGroup(targetCat, newCourse);
      activeCourseCategoryId = targetCat.id;
      activeCourseId = newCourse.id;
    }
    renderedCourse = undefined;
    closeModal($('course-item-modal'));
    renderApp();
    await pushCurrentDomain(`${existing ? '编辑' : '新增'}课程：${name}`, false, 'courses');
  });

  $('ci-delete').addEventListener('click', async () => {
    if (!canEdit() || !courseItemCtx) return;
    const { kind, id, catId } = courseItemCtx;
    if (kind === 'cat') {
      const cat = courseCategories().find((c) => c.id === id);
      if (!cat || !confirm(`确定删除分类「${cat.name}」及其下全部 ${cat.courses.length} 门课程？`)) return;
      const prevImgs = [];
      cat.courses.forEach((co) => co.blocks.forEach((b) => {
        if (b.images) prevImgs.push(...b.images);
        if (b.rows) b.rows.forEach((r) => r.forEach((ce) => ce.images && prevImgs.push(...ce.images)));
      }));
      snapshotActiveStore(undoLabel('删除分类', cat.name));
      coursesData.categories = coursesData.categories.filter((c) => c.id !== cat.id);
      removeFavorites((f) => f.tabId === 'courses' && f.groupId === cat.id);
      renderedCourse = undefined;
      closeModal($('course-item-modal'));
      renderApp();
      await saveMediaEdit(`删除课程分类：${cat.name}`, prevImgs, [], 'courses');
      return;
    }
    const cat = courseCategories().find((c) => c.id === catId);
    const course = cat?.courses.find((c) => c.id === id);
    if (!course || !confirm(`确定删除课程「${course.name}」？`)) return;
    const prevImgs = [];
    course.blocks.forEach((b) => {
      if (b.images) prevImgs.push(...b.images);
      if (b.rows) b.rows.forEach((r) => r.forEach((ce) => ce.images && prevImgs.push(...ce.images)));
    });
    snapshotActiveStore(undoLabel('删除课程', course.name));
    cat.courses = cat.courses.filter((c) => c.id !== course.id);
    removeFavorites((f) => f.tabId === 'courses' && f.groupId === cat.id && f.sheetId === course.id);
    renderedCourse = undefined;
    closeModal($('course-item-modal'));
    renderApp();
    await saveMediaEdit(`删除课程：${course.name}`, prevImgs, [], 'courses');
  });

  // Course & Rich-Doc Block / Cell Modal Logic
  const courseImgUpload = bindMediaUpload('course-img', 'courses', 'course-block-modal', 'cb-images', true);
  let courseBlockCtx = null;

  function resolveRichBlockTarget(ctx) {
    if (ctx && ctx.richSecId !== undefined && ctx.richSecId !== null) {
      const sheet = getActiveSheet();
      const sections = sheet ? getSheetSections(sheet) : [];
      const sec = sections.find((s) => s.id === ctx.richSecId) || sections.find((s) => s.id === activeSectionId) || sections[0];
      if (!sec || sec.table?.mode !== 'rich-doc') return null;
      return {
        blocks: sec.table.blocks ||= [],
        label: sec.title || sheet?.title || '资料',
        domain: activeTabId,
        rerender: () => renderApp(),
      };
    }
    const { course } = getActiveCourseObj();
    if (!course) return null;
    return {
      blocks: getCourseActiveBlocks(course),
      label: course.name,
      domain: 'courses',
      rerender: () => renderCourse(course, true),
    };
  }

  function openCourseBlockModal(ctx) {
    if (!canEdit()) return;
    const target = resolveRichBlockTarget(ctx);
    if (!target) return;
    courseBlockCtx = ctx;
    courseImgUpload.reset();

    if (ctx.mode === 'new' && ctx.type === 'table') {
      $('nt-cols').value = '3';
      $('nt-rows').value = '3';
      $('new-table-modal').hidden = false;
      $('nt-cols').focus();
      return;
    }

    const activeBlocks = target.blocks;
    const modal = $('course-block-modal');
    const isCell = ctx.mode === 'cell';
    const isHeading = (ctx.mode === 'new' && ctx.type === 'heading') || (ctx.mode === 'block' && activeBlocks[ctx.bIdx]?.type === 'heading');
    $('cb-modal-title').textContent = isCell ? '编辑单元格' : isHeading ? (ctx.mode === 'new' ? '新增小节标题' : '编辑小节标题') : (ctx.mode === 'new' ? '新增段落/图片' : '编辑段落/图片');
    $('cb-text-label').textContent = isHeading ? '小节标题文字' : '内容（每行一段，支持 **加粗** 和 [文字](链接)）';
    $('cb-align-row').hidden = isHeading;
    $('cb-valign-wrap').hidden = !isCell;
    $('cb-images-wrap').hidden = isHeading;
    $('cb-cell-actions').hidden = !isCell;
    $('cb-block-actions').hidden = ctx.mode !== 'block';

    if (isCell) {
      const cell = activeBlocks[ctx.bIdx]?.rows?.[ctx.rIdx]?.[ctx.cIdx];
      if (!cell) return;
      $('cb-text').value = (cell.paragraphs || []).map((p) => runsToMarkup((p.runs || []).filter((r) => !r.img))).filter(Boolean).join('\n');
      $('cb-align').value = cell.paragraphs?.[0]?.align || 'left';
      $('cb-valign').value = cell.valign || 'top';
      const allCellImgs = [
        ...(cell.paragraphs || []).flatMap((p) => [...(p.runs || []).filter((r) => r.img).map((r) => r.img), ...(p.images || [])]),
        ...(cell.images || []),
      ];
      $('cb-images').value = allCellImgs.join('\n');
      ctx.prevImages = [...allCellImgs];
    } else if (ctx.mode === 'block') {
      const blk = activeBlocks[ctx.bIdx];
      if (!blk) return;
      if (blk.type === 'heading') {
        $('cb-text').value = blk.text || '';
        ctx.prevImages = [];
      } else {
        $('cb-text').value = runsToMarkup((blk.runs || []).filter((r) => !r.img));
        $('cb-align').value = blk.align || 'left';
        const blkImgs = [...(blk.runs || []).filter((r) => r.img).map((r) => r.img), ...(blk.images || [])];
        $('cb-images').value = blkImgs.join('\n');
        ctx.prevImages = [...blkImgs];
      }
    } else {
      $('cb-text').value = '';
      $('cb-align').value = 'left';
      $('cb-valign').value = 'top';
      $('cb-images').value = '';
      ctx.prevImages = [];
    }
    modal.hidden = false;
    $('cb-text').focus();
  }

  $('new-table-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!canEdit() || !courseBlockCtx) return;
    const target = resolveRichBlockTarget(courseBlockCtx);
    if (!target) return;
    const cols = Math.max(1, Math.min(9, parseInt($('nt-cols').value || '3', 10)));
    const rows = Math.max(1, Math.min(20, parseInt($('nt-rows').value || '3', 10)));
    snapshotActiveStore(undoLabel('新增表格', target.label));
    const newRows = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ paragraphs: [] })));
    target.blocks.push({ type: 'table', rows: newRows });
    closeModal($('new-table-modal'));
    target.rerender();
    void pushCurrentDomain(`新增表格：${target.label}`, false, target.domain);
  });

  $('course-block-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit() || !courseBlockCtx) return;
    if (courseImgUpload.isBusy()) { showToast('图片仍在上传中，请稍候'); return; }
    const ctx = courseBlockCtx;
    const target = resolveRichBlockTarget(ctx);
    if (!target) return;
    const rawText = $('cb-text').value;
    const align = $('cb-align').value;
    const valign = $('cb-valign').value;
    const imgs = $('cb-images').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const prevImgs = [...(ctx.prevImages || []), ...courseImgUpload.uploadedUrls];

    const activeBlocks = target.blocks;
    if (ctx.mode === 'cell') {
      const cell = activeBlocks[ctx.bIdx]?.rows?.[ctx.rIdx]?.[ctx.cIdx];
      if (!cell) return;
      snapshotActiveStore(undoLabel('编辑单元格', target.label));
      const lines = rawText.split(/\r?\n/).filter((l, i, arr) => l.length > 0 || arr.length > 1);
      cell.paragraphs = lines.filter((l) => l.length > 0).map((l) => {
        const p = { runs: markupToRuns(l) };
        if (align && align !== 'left') p.align = align;
        return p;
      });
      if (valign && valign !== 'top') cell.valign = valign;
      else delete cell.valign;
      if (imgs.length) cell.images = imgs;
      else delete cell.images;
      courseImgUpload.clearTracked();
      closeModal($('course-block-modal'));
      target.rerender();
      await saveMediaEdit(`编辑单元格：${target.label}`, prevImgs, imgs, target.domain);
      return;
    }

    if (ctx.mode === 'block') {
      const blk = activeBlocks[ctx.bIdx];
      if (!blk) return;
      snapshotActiveStore(undoLabel(blk.type === 'heading' ? '编辑小节标题' : '编辑段落', target.label));
      if (blk.type === 'heading') {
        blk.text = rawText.trim() || '小节';
      } else {
        const runs = markupToRuns(rawText);
        if (runs.length) blk.runs = runs;
        else delete blk.runs;
        if (align && align !== 'left') blk.align = align;
        else delete blk.align;
        if (imgs.length) blk.images = imgs;
        else delete blk.images;
      }
      courseImgUpload.clearTracked();
      closeModal($('course-block-modal'));
      target.rerender();
      await saveMediaEdit(`编辑内容：${target.label}`, prevImgs, imgs, target.domain);
      return;
    }

    if (ctx.mode === 'new') {
      snapshotActiveStore(undoLabel(ctx.type === 'heading' ? '新增小节标题' : '新增段落', target.label));
      if (ctx.type === 'heading') {
        if (!rawText.trim()) return;
        activeBlocks.push({ type: 'heading', level: 4, text: rawText.trim() });
      } else {
        const blk = { type: 'paragraph' };
        const runs = markupToRuns(rawText);
        if (runs.length) blk.runs = runs;
        if (align && align !== 'left') blk.align = align;
        if (imgs.length) blk.images = imgs;
        if (!blk.runs && !blk.images) return;
        activeBlocks.push(blk);
      }
      courseImgUpload.clearTracked();
      closeModal($('course-block-modal'));
      target.rerender();
      await saveMediaEdit(`新增内容：${target.label}`, prevImgs, imgs, target.domain);
    }
  });

  $('course-block-modal').addEventListener('click', async (e) => {
    const opBtn = e.target.closest('[data-cb-op]');
    if (!opBtn || !canEdit() || !courseBlockCtx) return;
    const target = resolveRichBlockTarget(courseBlockCtx);
    if (!target) return;
    const activeBlocks = target.blocks;
    const op = opBtn.dataset.cbOp;
    const { bIdx, rIdx, cIdx } = courseBlockCtx;
    const blk = activeBlocks[bIdx];
    if (!blk) return;

    if (op === 'move-up' && bIdx > 0) {
      snapshotActiveStore('上移内容块');
      [activeBlocks[bIdx - 1], activeBlocks[bIdx]] = [activeBlocks[bIdx], activeBlocks[bIdx - 1]];
      closeModal($('course-block-modal'));
      target.rerender();
      await pushCurrentDomain(`调整内容顺序：${target.label}`, false, target.domain);
    } else if (op === 'move-down' && bIdx < activeBlocks.length - 1) {
      snapshotActiveStore('下移内容块');
      [activeBlocks[bIdx], activeBlocks[bIdx + 1]] = [activeBlocks[bIdx + 1], activeBlocks[bIdx]];
      closeModal($('course-block-modal'));
      target.rerender();
      await pushCurrentDomain(`调整内容顺序：${target.label}`, false, target.domain);
    } else if (op === 'del-block' || op === 'del-table') {
      if (!confirm(op === 'del-table' ? '确定删除整个表格？' : '确定删除此内容块？')) return;
      const prevImgs = [];
      if (blk.images) prevImgs.push(...blk.images);
      if (blk.rows) blk.rows.forEach((r) => r.forEach((ce) => ce.images && prevImgs.push(...ce.images)));
      snapshotActiveStore(op === 'del-table' ? '删除表格' : '删除内容块');
      activeBlocks.splice(bIdx, 1);
      closeModal($('course-block-modal'));
      target.rerender();
      await saveMediaEdit(`删除内容：${target.label}`, prevImgs, [], target.domain);
    } else if (blk.type === 'table') {
      const cols = computeCourseTableCols(blk.rows);
      if (op === 'row-above' || op === 'row-below') {
        snapshotActiveStore('插入表格行');
        const newRow = Array.from({ length: cols }, () => ({ paragraphs: [] }));
        blk.rows.splice(op === 'row-above' ? rIdx : rIdx + 1, 0, newRow);
      } else if (op === 'del-row') {
        if (blk.rows.length <= 1) { showToast('至少保留一行，如需删除请点「删整表」'); return; }
        snapshotActiveStore('删除表格行');
        blk.rows.splice(rIdx, 1);
      } else if (op === 'col-right') {
        snapshotActiveStore('插入表格列');
        blk.rows.forEach((row) => row.splice(Math.min(row.length, cIdx + 1), 0, { paragraphs: [] }));
        if (Array.isArray(blk.colWidths)) blk.colWidths.splice(Math.min(blk.colWidths.length, cIdx + 1), 0, 120);
      } else if (op === 'del-col') {
        if (cols <= 1) { showToast('至少保留一列'); return; }
        snapshotActiveStore('删除表格列');
        blk.rows.forEach((row) => { if (row.length > 1) row.splice(Math.min(row.length - 1, cIdx), 1); });
        if (Array.isArray(blk.colWidths) && blk.colWidths.length > 1) blk.colWidths.splice(Math.min(blk.colWidths.length - 1, cIdx), 1);
      } else {
        return;
      }
      closeModal($('course-block-modal'));
      target.rerender();
      await pushCurrentDomain(`调整表格结构：${target.label}`, false, target.domain);
    }
  });

  elUndoButton.addEventListener('click', () => {
    if (!canEdit() || !globalUndoStack.length) return;
    const open = elUndoDropdown.hidden;
    closeHeaderDropdown(false);
    if (!open) return;
    const [latest, ...older] = globalUndoStack.slice(-8).reverse();
    elUndoDropdown.innerHTML = `
      <div class="undo-caption">上一步</div>
      <button type="button" class="tab-dd-select undo-confirm">${esc(latest.label)}<small>点击撤回上一步</small></button>
      ${older.length ? `<ul class="undo-history">${older.map(({ label }) => `<li>${esc(label)}</li>`).join('')}</ul>` : ''}`;
    setDropdownOpen(elUndoButton, elUndoDropdown, true);
    const confirm = elUndoDropdown.querySelector('.undo-confirm');
    confirm.addEventListener('click', undoLastChange);
    confirm.focus({ preventScroll: true });
  });

  elGroupDropdownList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-group]');
    const button = e.target.closest('button');
    if (!item || !button) return;
    if (activeTabId === 'growth') {
      const grp = growthGroups().find(({ id }) => id === item.dataset.group);
      if (!grp) return;
      if (button.hasAttribute('data-edit-group')) {
        if (!canEdit()) return;
        setDropdownOpen(elGroupSwitchBtn, elGroupDropdown, false);
        openGrowthGroupModal(grp.id);
        return;
      }
      closeHeaderDropdown();
      if (grp.id === activeGrowthGroupId) return;
      activeGrowthGroupId = grp.id;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const groups = getActiveTab()?.groups || [];
    const index = groups.findIndex(({ id }) => id === item.dataset.group);
    const group = groups[index];
    if (!group) return;

    if (button.hasAttribute('data-edit-group')) {
      if (!canEdit()) return;
      setDropdownOpen(elGroupSwitchBtn, elGroupDropdown, false);
      openGroupSettings(group.id);
      return;
    }
    if (button.dataset.step) {
      if (!canEdit()) return;
      const target = index + Number(button.dataset.step);
      if (!groups[target]) return;
      const ids = groups.map(({ id }) => id);
      [ids[index], ids[target]] = [ids[target], ids[index]];
      reorderItems(groups, ids, '调整分组顺序', elGroupDropdownList);
      const row = elGroupDropdownList.children[target];
      (row.querySelector(`[data-step="${button.dataset.step}"]:enabled`) || row.querySelector('.tab-dd-select')).focus();
      return;
    }
    closeHeaderDropdown();
    if (group.id === activeGroupId) return;
    closeEditModals();
    activeSectionId = null;
    activeGroupId = group.id;
    activeSheetId = group.sheets[0]?.id || '';
    renderApp();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  $('btn-add-group').addEventListener('click', () => {
    if (!canEdit()) return;
    setDropdownOpen(elGroupSwitchBtn, elGroupDropdown, false);
    if (activeTabId === 'growth') {
      openGrowthGroupModal(null);
      return;
    }
    openAddGroupModal(activeTabId);
  });

  function renderTabDropdown() {
    elTabDropdown.innerHTML = tabOrder.map((id) => {
      const title = esc(tabDisplayTitle(id));
      return `<div class="tab-dd-item${id === activeTabId ? ' active' : ''}" data-tab="${id}">
        <button type="button" class="tab-dd-select"><span class="tab-dd-icon" aria-hidden="true">${TAB_ICONS[id]}</span><span>${title}</span></button>
        <button type="button" class="tab-dd-edit" aria-label="重命名：${title}" title="重命名" aria-haspopup="dialog">✎</button>
      </div>`;
    }).join('');
  }

  let editingTabId;
  elTabDropdown.addEventListener('click', (e) => {
    const item = e.target.closest('.tab-dd-item');
    if (!item) return;
    e.stopPropagation();
    if (e.target.closest('.tab-dd-edit')) {
      if (!canEdit()) return;
      editingTabId = item.dataset.tab;
      setDropdownOpen(elTabSwitchBtn, elTabDropdown, false);
      $('tt-title').value = tabDisplayTitle(editingTabId);
      $('tab-title-modal').hidden = false;
      $('tt-title').focus();
      return;
    }
    switchLevel1Tab(item.dataset.tab);
  });

  $('tab-title-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const title = $('tt-title').value.trim();
    if (!title || !editingTabId) return;
    tabTitles[editingTabId] = title;
    saveJSON(LS_TAB_TITLES, tabTitles);
    const tab = getAllTabs().find(({ id }) => id === editingTabId);
    if (tab) {
      tab.title = title;
      if (editingTabId === 'interest') saveJSON(LS_INT_DATA, intData);
      else saveJSON(LS_DATA, entData);
    }
    closeModal($('tab-title-modal'));
    renderTabDropdown();
    elActiveTabTitle.textContent = tabDisplayTitle(activeTabId);
    if (searchScope === 'global' && elSearchInput.value.trim()) applySearch();
  });

  document.addEventListener('click', (e) => {
    for (const [button, dropdown] of headerDropdowns) {
      if (!dropdown.hidden && !button.contains(e.target) && !dropdown.contains(e.target)) {
        setDropdownOpen(button, dropdown, false);
      }
    }
  });

  // --- Content Left / Right Swipe Navigation ---
  (() => {
    const mainEl = $('main-content');
    let sx = 0;
    let sy = 0;
    let st = 0;
    let ignore = false;

    const triggerAnim = (el, dir) => {
      el.classList.remove('swipe-in-left', 'swipe-in-right');
      void el.offsetWidth;
      el.classList.add(dir > 0 ? 'swipe-in-left' : 'swipe-in-right');
    };

    mainEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) {
          ignore = true;
          return;
        }
        // Ignore if quote drag-reorder is active, or inside a horizontally scrollable wide table
        if ($('quotes-list')?.classList.contains('quotes-reordering')) {
          ignore = true;
          return;
        }
        const wideWrap = e.target.closest('.table-wrap.is-wide-scroll, .course-table-wrap');
        if (wideWrap && wideWrap.scrollWidth > wideWrap.clientWidth + 4) {
          ignore = true;
          return;
        }
        if (e.target.closest('.quote-bullet')) {
          ignore = true;
          return;
        }
        ignore = false;
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        st = Date.now();
      },
      { passive: true }
    );

    mainEl.addEventListener(
      'touchend',
      (e) => {
        if (ignore || !e.changedTouches.length) return;
        if (searchScope === 'global' && elSearchInput.value.trim()) return;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        const dt = Date.now() - st;
        if (dt > 650 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.6) return;

        const dir = dx < 0 ? 1 : -1;
        if (activeTabId === 'courses') {
          const { course } = getActiveCourseObj();
          const secs = course?.sections || [];
          if (secs.length < 2) return;
          const cur = secs.findIndex((s) => s.id === activeCourseSectionId);
          const next = cur + dir;
          if (next < 0 || next >= secs.length) return;
          activeCourseSectionId = secs[next].id;
          renderCoursesTab();
          elSheetStrip.querySelector('.sheet-pill.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          triggerAnim(elCourseView, dir);
          window.scrollTo({ top: 0, behavior: 'instant' });
          return;
        }
        if (activeTabId === 'growth') {
          const grp = growthGroups().find((g) => g.id === activeGrowthGroupId) || growthGroups()[0];
          const sheets = grp?.sheets || [];
          if (sheets.length < 2) return;
          const cur = sheets.findIndex((s) => s.id === activeGrowthSheetId);
          const next = cur + dir;
          if (next < 0 || next >= sheets.length) return;
          const nextId = sheets[next].id;
          if (vaultSession && vaultSession.sheetId !== nextId) lockVault();
          if (docVaultSession && docVaultSession.sheetId !== nextId) lockDocVault();
          activeGrowthSheetId = nextId;
          renderGrowthTab();
          elSheetStrip.querySelector('.sheet-pill.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          triggerAnim(elSheetView.hidden ? elGrowthView : elSheetView, dir);
          window.scrollTo({ top: 0, behavior: 'instant' });
          return;
        }
        if (activeTabId === 'ledger') {
          shiftLedgerPeriod(dir);
          triggerAnim(elLedgerView, dir);
          return;
        }
        if (activeTabId === 'quotes') {
          const qd = quotesData || { groups: [{ id: 'default', title: '默认' }], entries: [] };
          const ids = ['all', ...(qd.groups || []).map((g) => g.id)];
          const cur = ids.indexOf(activeQuoteGroup);
          const next = cur + dir;
          if (next < 0 || next >= ids.length) return;
          activeQuoteGroup = ids[next];
          renderQuotesTab();
          elGroupBar.querySelector('.group-btn.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          triggerAnim(elQuotesView, dir);
          window.scrollTo({ top: 0, behavior: 'instant' });
        } else {
          const grp = getActiveGroup();
          if (!grp || !grp.sheets.length) return;
          const cur = grp.sheets.findIndex((s) => s.id === activeSheetId);
          const next = cur + dir;
          if (next < 0 || next >= grp.sheets.length) return;
          activeSectionId = null;
          activeSheetId = grp.sheets[next].id;
          renderApp();
          elSheetStrip.querySelector('.sheet-pill.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          triggerAnim(elSheetView, dir);
          window.scrollTo({ top: 0, behavior: 'instant' });
        }
      },
      { passive: true }
    );
  })();

  // --- Wire Global Controls ---
  const syncDomainNames = { experience: '人生体验 / 个人爱好', interest: '通识', quotes: '摘抄', courses: '课程', growth: '个人', memo: '记录', ledger: '记账', dates: '日期' };

  function refreshSyncConflict() {
    const modal = $('sync-conflict-modal');
    if (modal.hidden) return;
    const domains = pendingDomains();
    if (!domains.length) return closeModal(modal);
    $('sync-conflict-domains').textContent = `未同步的本机修改：${domains.map((id) => syncDomainNames[id]).join('、')}`;
    $('sync-use-cloud').disabled = $('sync-use-local').disabled = syncIsBusy();
  }

  function openSyncConflict(status) {
    const modal = $('sync-conflict-modal');
    const reason = $('sync-conflict-reason');
    const wasHidden = modal.hidden;
    $('sync-conflict-title').textContent = status ? 'GitCode 同步冲突' : '有未同步修改';
    reason.textContent = status
      ? `云端版本与本机记录的版本不一致（HTTP ${status}）。请选择要保留的版本。`
      : '请选择要保留的版本。';
    modal.hidden = false;
    refreshSyncConflict();
    if (wasHidden && !modal.hidden) $('sync-cancel').focus({ preventScroll: true });
  }

  function canStartManualSync() {
    if (!cfg.token) {
      showToast('请先在设置中配置 GitCode 令牌');
      return false;
    }
    if (syncIsBusy()) {
      showToast('同步正在进行，请稍候');
      return false;
    }
    return true;
  }

  async function forcePushDomains(domains) {
    isForcePushing = true;
    applyEditMode();
    try {
      for (const id of domains) {
        await pushCurrentDomain('手动同步：强制上传本机数据', true, id);
      }
    } finally {
      isForcePushing = false;
      applyEditMode();
      refreshSyncConflict();
    }
  }

  $('sync-use-cloud').addEventListener('click', async () => {
    if (!canStartManualSync()) return;
    closeModal($('sync-conflict-modal'));
    await overwriteFromCloud();
  });

  $('sync-use-local').addEventListener('click', async () => {
    if (!canStartManualSync()) return;
    closeModal($('sync-conflict-modal'));
    await forcePushDomains(pendingDomains());
  });

  function syncFromPill() {
    if (pendingDomains().length) return openSyncConflict();
    if (!cfg.token) return openSettings();
    if (!syncIsBusy()) pullAllFromGitCode(false);
  }

  elSyncPill.addEventListener('click', syncFromPill);

  $('btn-edit-mode').addEventListener('click', () => {
    isEditMode = !isEditMode;
    if (!isEditMode) closeEditModals();
    renderApp();
  });

  function openTableAddModal() {
    if (!canEdit()) return;
    const table = getTargetTable();
    if (table?.mode === 'gallery') openGalleryModal();
    else if (table?.mode === 'rich-doc') openCourseBlockModal({ mode: 'new', type: 'paragraph', richSecId: activeSectionId });
    else if (table?.mode === 'grid') openGridAddModal();
    else if (table?.mode === 'notes') openNoteModal(null, table.items ||= [], true);
    else if (table) openRowModal();
  }

  elFab.addEventListener('click', () => {
    if (activeTabId === 'ledger') openLedgerModal(null);
    else if (activeTabId === 'dates') openDateModal(null);
    else if (activeTabId === 'memo') openMemoCardModal(null);
    else openQuoteModal(null);
  });

  // ==================== Simple Ledger (记账) ====================
  const DEFAULT_LEDGER_CATS = {
    expense: [
      { id: 'food', name: '餐饮', icon: '🍜' },
      { id: 'transport', name: '交通', icon: '🚇' },
      { id: 'shopping', name: '购物', icon: '🛒' },
      { id: 'housing', name: '居住', icon: '🏠' },
      { id: 'fun', name: '娱乐', icon: '🎮' },
      { id: 'telecom', name: '通讯', icon: '📱' },
      { id: 'medical', name: '医疗', icon: '💊' },
      { id: 'study', name: '学习', icon: '📚' },
      { id: 'travel', name: '旅行', icon: '✈️' },
      { id: 'social', name: '人情', icon: '🎁' },
      { id: 'other_exp', name: '其他', icon: '📦' },
    ],
    income: [
      { id: 'salary', name: '工资', icon: '💼' },
      { id: 'bonus', name: '红包', icon: '🧧' },
      { id: 'invest', name: '理财', icon: '📈' },
      { id: 'parttime', name: '兼职', icon: '💻' },
      { id: 'other_inc', name: '其他', icon: '💰' },
    ],
  };

  function localDateStr(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  let ledgerPeriodMode = 'month'; // 'month' | 'year' | 'all'
  let ledgerYear = new Date().getFullYear();
  let ledgerMonth = new Date().getMonth() + 1;
  let ledgerSubView = 'list'; // 'list' | 'stats'
  let ledgerTypeFilter = 'all'; // 'all' | 'expense' | 'income'
  let ledgerCatFilter = '';
  let ledgerStatsType = 'expense'; // 'expense' | 'income'
  let ledgerFormType = 'expense';
  let ledgerFormCatId = 'food';

  function ensureLedgerData() {
    if (!ledgerData || typeof ledgerData !== 'object') {
      ledgerData = {
        schemaVersion: 1,
        updatedAt: '',
        monthlyBudget: 0,
        categories: JSON.parse(JSON.stringify(DEFAULT_LEDGER_CATS)),
        entries: [],
      };
    }
    if (!ledgerData.categories) ledgerData.categories = JSON.parse(JSON.stringify(DEFAULT_LEDGER_CATS));
    if (!Array.isArray(ledgerData.categories.expense) || !ledgerData.categories.expense.length) {
      ledgerData.categories.expense = JSON.parse(JSON.stringify(DEFAULT_LEDGER_CATS.expense));
    }
    if (!Array.isArray(ledgerData.categories.income) || !ledgerData.categories.income.length) {
      ledgerData.categories.income = JSON.parse(JSON.stringify(DEFAULT_LEDGER_CATS.income));
    }
    if (!Array.isArray(ledgerData.entries)) ledgerData.entries = [];
    return ledgerData;
  }

  function getLedgerCategory(type, catId) {
    const ld = ensureLedgerData();
    const list = type === 'income' ? ld.categories.income : ld.categories.expense;
    return list.find((c) => c.id === catId) || list[list.length - 1] || { id: 'other', name: '其他', icon: '📦' };
  }

  function formatMoney(val) {
    const n = Math.round(Number(val) || 0);
    return n.toLocaleString('zh-CN');
  }

  function formatWeekday(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
    if (!m) return '';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()] || '';
  }

  function ledgerPeriodPrefix() {
    if (ledgerPeriodMode === 'month') return `${ledgerYear}-${String(ledgerMonth).padStart(2, '0')}`;
    if (ledgerPeriodMode === 'year') return `${ledgerYear}`;
    return '';
  }

  function ledgerPeriodTitle() {
    if (ledgerPeriodMode === 'month') return `${ledgerYear}年${ledgerMonth}月`;
    if (ledgerPeriodMode === 'year') return `${ledgerYear}年`;
    return '全部账目';
  }

  function shiftLedgerPeriod(dir) {
    if (ledgerPeriodMode === 'month') {
      ledgerMonth += dir;
      if (ledgerMonth > 12) { ledgerMonth = 1; ledgerYear += 1; }
      if (ledgerMonth < 1) { ledgerMonth = 12; ledgerYear -= 1; }
    } else if (ledgerPeriodMode === 'year') {
      ledgerYear += dir;
    } else {
      return;
    }
    renderLedgerTab();
  }

  function renderLedgerTab() {
    const ld = ensureLedgerData();
    elLedgerView.hidden = false;
    elFab.hidden = false;
    elFab.title = '记一笔';
    elFab.setAttribute('aria-label', '记一笔');

    const prefix = ledgerPeriodPrefix();
    const q = elSearchInput.value.trim().toLowerCase();
    const periodEntries = ld.entries.filter((e) => !prefix || (e.date || '').startsWith(prefix));

    let totalExp = 0;
    let totalInc = 0;
    for (const e of periodEntries) {
      const amt = Number(e.amount) || 0;
      if (e.type === 'income') totalInc += amt;
      else totalExp += amt;
    }

    let bodyHtml = '';
    if (ledgerSubView === 'list') {
      const filtered = periodEntries
        .filter((e) => {
          if (ledgerTypeFilter !== 'all' && e.type !== ledgerTypeFilter) return false;
          if (ledgerCatFilter && e.categoryId !== ledgerCatFilter) return false;
          if (q) {
            const cat = getLedgerCategory(e.type, e.categoryId);
            const hay = [cat.name, e.note, e.date, String(e.amount)].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));

      const activeCatObj = ledgerCatFilter
        ? [...ld.categories.expense, ...ld.categories.income].find((c) => c.id === ledgerCatFilter)
        : null;

      bodyHtml += `
        <div class="ledger-filter-row">
          <div class="ledger-filter-chips">
            <button type="button" class="ledger-chip${ledgerTypeFilter === 'all' ? ' active' : ''}" data-lfilter="all">全部</button>
            <button type="button" class="ledger-chip${ledgerTypeFilter === 'expense' ? ' active' : ''}" data-lfilter="expense">支出</button>
            <button type="button" class="ledger-chip${ledgerTypeFilter === 'income' ? ' active' : ''}" data-lfilter="income">收入</button>
            ${activeCatObj ? `<button type="button" class="ledger-chip active" id="ledger-clear-cat">${esc(activeCatObj.icon)} ${esc(activeCatObj.name)} ×</button>` : ''}
          </div>
          <button type="button" class="ledger-quick-add" id="ledger-btn-add">+ 记一笔</button>
        </div>`;

      if (!filtered.length) {
        bodyHtml += `<div class="ledger-empty">${q || ledgerCatFilter ? '没有符合条件的账目' : '本期还没有记账，点右下角「+」记下第一笔吧'}</div>`;
      } else {
        const dayMap = new Map();
        for (const e of filtered) {
          const d = e.date || '未知日期';
          if (!dayMap.has(d)) dayMap.set(d, []);
          dayMap.get(d).push(e);
        }
        for (const [day, list] of dayMap.entries()) {
          let dayExp = 0;
          let dayInc = 0;
          for (const item of list) {
            if (item.type === 'income') dayInc += Number(item.amount) || 0;
            else dayExp += Number(item.amount) || 0;
          }
          const shortDate = day.length === 10 ? `${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日 ${formatWeekday(day)}` : day;
          const totals = [
            dayExp > 0 ? `支 ¥${formatMoney(dayExp)}` : '',
            dayInc > 0 ? `收 ¥${formatMoney(dayInc)}` : '',
          ].filter(Boolean).map((t) => `<span>${t}</span>`).join('');
          const rowsHtml = list.map((item) => {
            const cat = getLedgerCategory(item.type, item.categoryId);
            const isInc = item.type === 'income';
            return `
              <div class="ledger-row" data-lid="${esc(item.id)}">
                <div class="ledger-row-icon">${esc(cat.icon)}</div>
                <div class="ledger-row-main">
                  <div class="ledger-row-cat">${esc(cat.name)}</div>
                  ${item.note ? `<div class="ledger-row-note">${esc(item.note)}</div>` : ''}
                </div>
                <div class="ledger-row-amount ${isInc ? 'income' : 'expense'}">${isInc ? '+' : '-'}¥${formatMoney(item.amount)}</div>
              </div>`;
          }).join('');
          bodyHtml += `
            <div class="ledger-day-group">
              <div class="ledger-day-head">
                <span>${esc(shortDate)}</span>
                <span class="ledger-day-totals">${totals}</span>
              </div>
              ${rowsHtml}
            </div>`;
        }
      }
    } else {
      // Stats view
      const statEntries = periodEntries.filter((e) => (e.type || 'expense') === ledgerStatsType);
      const statTotal = statEntries.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const byCat = new Map();
      for (const e of statEntries) {
        const key = e.categoryId || 'other_exp';
        const cur = byCat.get(key) || { id: key, sum: 0, count: 0 };
        cur.sum += Number(e.amount) || 0;
        cur.count += 1;
        byCat.set(key, cur);
      }
      const ranked = [...byCat.values()].sort((a, b) => b.sum - a.sum);
      const barsHtml = ranked.length
        ? ranked.map((r) => {
            const cat = getLedgerCategory(ledgerStatsType, r.id);
            const pct = statTotal > 0 ? (r.sum / statTotal) * 100 : 0;
            return `
              <div class="ledger-bar-item" data-stat-cat="${esc(r.id)}" title="点击查看该分类明细">
                <div class="ledger-bar-top">
                  <span class="ledger-bar-left"><span>${esc(cat.icon)} ${esc(cat.name)}</span><span class="ledger-bar-meta">${r.count}笔 · ${pct.toFixed(1)}%</span></span>
                  <span class="ledger-bar-amt">¥${formatMoney(r.sum)}</span>
                </div>
                <div class="ledger-bar-track"><div class="ledger-bar-fill${ledgerStatsType === 'income' ? ' income' : ''}" style="width:${Math.max(2, pct)}%"></div></div>
              </div>`;
          }).join('')
        : '<div class="ledger-empty" style="padding:20px">本期暂无数据</div>';

      // Recent 6 months trend
      const months = [];
      for (let i = 5; i >= 0; i--) {
        let y = ledgerYear;
        let m = ledgerMonth - i;
        while (m <= 0) { m += 12; y -= 1; }
        const pfx = `${y}-${String(m).padStart(2, '0')}`;
        const sum = ld.entries
          .filter((e) => (e.type || 'expense') === ledgerStatsType && (e.date || '').startsWith(pfx))
          .reduce((s, e) => s + (Number(e.amount) || 0), 0);
        months.push({ y, m, sum, active: ledgerPeriodMode === 'month' && y === ledgerYear && m === ledgerMonth });
      }
      const maxM = Math.max(1, ...months.map((x) => x.sum));
      const trendHtml = months.map((x) => {
        const h = x.sum > 0 ? Math.max(6, Math.round((x.sum / maxM) * 66)) : 4;
        const shortVal = x.sum >= 10000 ? `${(x.sum / 10000).toFixed(1)}w` : x.sum > 0 ? String(Math.round(x.sum)) : '';
        return `
          <div class="ledger-trend-col${x.active ? ' active' : ''}" data-trend-y="${x.y}" data-trend-m="${x.m}">
            <span class="ledger-trend-val">${shortVal}</span>
            <div class="ledger-trend-bar" style="height:${h}px"></div>
            <span class="ledger-trend-lbl">${x.m}月</span>
          </div>`;
      }).join('');

      bodyHtml = `
        <div class="ledger-stats-card">
          <div class="ledger-stats-head">
            <span>分类构成（共 ¥${formatMoney(statTotal)}）</span>
            <div class="ledger-mode-tabs">
              <button type="button" class="ledger-mode-btn${ledgerStatsType === 'expense' ? ' active' : ''}" data-lstat="expense">支出</button>
              <button type="button" class="ledger-mode-btn${ledgerStatsType === 'income' ? ' active' : ''}" data-lstat="income">收入</button>
            </div>
          </div>
          ${barsHtml}
        </div>
        <div class="ledger-stats-card">
          <div class="ledger-stats-head">
            <span>近 6 个月${ledgerStatsType === 'income' ? '收入' : '支出'}趋势</span>
            <span class="ledger-bar-meta">点击柱子切换月份</span>
          </div>
          <div class="ledger-trend-grid">${trendHtml}</div>
        </div>`;
    }

    elLedgerView.innerHTML = `
      <div class="ledger-period-bar">
        <div class="ledger-period-nav">
          <button type="button" class="ledger-nav-btn" id="ledger-prev" ${ledgerPeriodMode === 'all' ? 'disabled' : ''} aria-label="上一周期">‹</button>
          <button type="button" class="ledger-period-label" id="ledger-period-toggle" title="点击切换 按月 / 按年 / 全部">${esc(ledgerPeriodTitle())}</button>
          <button type="button" class="ledger-nav-btn" id="ledger-next" ${ledgerPeriodMode === 'all' ? 'disabled' : ''} aria-label="下一周期">›</button>
        </div>
        <div class="ledger-mode-tabs">
          <button type="button" class="ledger-mode-btn${ledgerSubView === 'list' ? ' active' : ''}" data-lsub="list">明细</button>
          <button type="button" class="ledger-mode-btn${ledgerSubView === 'stats' ? ' active' : ''}" data-lsub="stats">统计</button>
        </div>
      </div>
      <div class="ledger-summary-card">
        <div class="ledger-summary-grid">
          <div class="ledger-stat-item">
            <span class="ledger-stat-label">支出</span>
            <span class="ledger-stat-val is-primary">¥${formatMoney(totalExp)}</span>
          </div>
          <div class="ledger-stat-item">
            <span class="ledger-stat-label">收入</span>
            <span class="ledger-stat-val is-primary">¥${formatMoney(totalInc)}</span>
          </div>
        </div>
      </div>
      ${bodyHtml}
    `;

    $('ledger-prev')?.addEventListener('click', () => shiftLedgerPeriod(-1));
    $('ledger-next')?.addEventListener('click', () => shiftLedgerPeriod(1));
    $('ledger-period-toggle')?.addEventListener('click', () => {
      ledgerPeriodMode = ledgerPeriodMode === 'month' ? 'year' : ledgerPeriodMode === 'year' ? 'all' : 'month';
      renderLedgerTab();
    });
    elLedgerView.querySelectorAll('[data-lsub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ledgerSubView = btn.dataset.lsub;
        renderLedgerTab();
      });
    });
    $('ledger-btn-add')?.addEventListener('click', () => openLedgerModal(null));
    $('ledger-clear-cat')?.addEventListener('click', () => {
      ledgerCatFilter = '';
      renderLedgerTab();
    });
    elLedgerView.querySelectorAll('[data-lfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ledgerTypeFilter = btn.dataset.lfilter;
        ledgerCatFilter = '';
        renderLedgerTab();
      });
    });
    elLedgerView.querySelectorAll('.ledger-row[data-lid]').forEach((row) => {
      row.addEventListener('click', () => {
        const entry = ld.entries.find((e) => e.id === row.dataset.lid);
        if (entry) openLedgerModal(entry);
      });
    });
    elLedgerView.querySelectorAll('[data-lstat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ledgerStatsType = btn.dataset.lstat;
        renderLedgerTab();
      });
    });
    elLedgerView.querySelectorAll('[data-stat-cat]').forEach((item) => {
      item.addEventListener('click', () => {
        ledgerTypeFilter = ledgerStatsType;
        ledgerCatFilter = item.dataset.statCat;
        ledgerSubView = 'list';
        renderLedgerTab();
      });
    });
    elLedgerView.querySelectorAll('.ledger-trend-col').forEach((col) => {
      col.addEventListener('click', () => {
        ledgerPeriodMode = 'month';
        ledgerYear = Number(col.dataset.trendY);
        ledgerMonth = Number(col.dataset.trendM);
        renderLedgerTab();
      });
    });
  }

  function renderLedgerCatGrid() {
    const ld = ensureLedgerData();
    const list = ledgerFormType === 'income' ? ld.categories.income : ld.categories.expense;
    if (!list.some((c) => c.id === ledgerFormCatId)) ledgerFormCatId = list[0]?.id || '';
    const grid = $('lf-cat-grid');
    grid.innerHTML =
      list.map((c) => `
        <button type="button" class="ledger-cat-btn${c.id === ledgerFormCatId ? ' active' : ''}" data-lcat="${esc(c.id)}">
          <span class="lcat-ico">${esc(c.icon)}</span>
          <span>${esc(c.name)}</span>
        </button>`).join('') +
      `<button type="button" class="ledger-cat-btn" id="lf-add-cat"><span class="lcat-ico">＋</span><span>自定义</span></button>`;

    grid.querySelectorAll('[data-lcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ledgerFormCatId = btn.dataset.lcat;
        renderLedgerCatGrid();
      });
    });
    $('lf-add-cat')?.addEventListener('click', () => {
      const name = prompt(`新增${ledgerFormType === 'income' ? '收入' : '支出'}分类名称：`);
      if (!name || !name.trim()) return;
      const icon = prompt('分类图标（Emoji，留空默认 🏷️）：', '🏷️') || '🏷️';
      const newCat = { id: 'cat_' + uid(), name: name.trim().slice(0, 8), icon: icon.trim() || '🏷️' };
      list.push(newCat);
      ledgerFormCatId = newCat.id;
      renderLedgerCatGrid();
      pushCurrentDomain(`记账：新增分类「${newCat.name}」`, false, 'ledger', undefined, false);
    });
  }

  function openLedgerModal(entry) {
    ensureLedgerData();
    $('ledger-modal-title').textContent = entry ? '编辑账目' : '记一笔';
    $('lf-id').value = entry?.id || '';
    ledgerFormType = entry?.type || 'expense';
    ledgerFormCatId = entry?.categoryId || (ledgerFormType === 'income' ? 'salary' : 'food');
    $('lf-amount').value = entry ? String(Math.round(Number(entry.amount) || 0)) : '';
    $('lf-date').value = entry?.date || localDateStr(0);
    $('lf-note').value = entry?.note || '';
    $('lf-delete').hidden = !entry;
    $('lf-type-toggle').querySelectorAll('[data-ltype]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ltype === ledgerFormType);
    });
    renderLedgerCatGrid();
    $('ledger-modal').hidden = false;
    setTimeout(() => $('lf-amount').focus(), 60);
  }

  $('lf-type-toggle').querySelectorAll('[data-ltype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ledgerFormType = btn.dataset.ltype;
      $('lf-type-toggle').querySelectorAll('[data-ltype]').forEach((b) => b.classList.toggle('active', b === btn));
      renderLedgerCatGrid();
    });
  });

  $('lf-today').addEventListener('click', () => { $('lf-date').value = localDateStr(0); });
  $('lf-yesterday').addEventListener('click', () => { $('lf-date').value = localDateStr(-1); });

  $('ledger-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const ld = ensureLedgerData();
    const amount = Math.round(Number($('lf-amount').value));
    if (!(amount > 0)) return showToast('请输入大于 0 的金额');
    const date = $('lf-date').value || localDateStr(0);
    const note = $('lf-note').value.trim();
    const id = $('lf-id').value;
    const cat = getLedgerCategory(ledgerFormType, ledgerFormCatId);
    const label = undoLabel(id ? '编辑账目' : '记一笔', `${cat.name} ¥${amount}`);
    pushUndo({ ledger: ld }, label);

    if (id) {
      const idx = ld.entries.findIndex((x) => x.id === id);
      if (idx >= 0) {
        ld.entries[idx] = { ...ld.entries[idx], type: ledgerFormType, amount, categoryId: ledgerFormCatId, date, note };
      }
    } else {
      ld.entries.unshift({
        id: 'lg_' + uid(),
        type: ledgerFormType,
        amount,
        categoryId: ledgerFormCatId,
        date,
        note,
        createdAt: Date.now(),
      });
    }
    if (ledgerPeriodMode === 'month' && date.length === 10) {
      ledgerYear = Number(date.slice(0, 4));
      ledgerMonth = Number(date.slice(5, 7));
    }
    $('ledger-modal').hidden = true;
    renderLedgerTab();
    pushCurrentDomain(label, false, 'ledger');
  });

  $('lf-delete').addEventListener('click', () => {
    const id = $('lf-id').value;
    const ld = ensureLedgerData();
    const entry = ld.entries.find((x) => x.id === id);
    if (!entry) return;
    const cat = getLedgerCategory(entry.type, entry.categoryId);
    const label = undoLabel('删除账目', `${cat.name} ¥${entry.amount}`);
    pushUndo({ ledger: ld }, label);
    ld.entries = ld.entries.filter((x) => x.id !== id);
    $('ledger-modal').hidden = true;
    renderLedgerTab();
    pushCurrentDomain(label, false, 'ledger');
  });

  // ==================== Important Dates & Reminders (日期/纪念日) ====================
  const LUNAR_INFO = [
    0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
    0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
    0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
    0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
    0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
    0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
    0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
    0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
    0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
    0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
    0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
    0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
    0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
    0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
    0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
    0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
    0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
    0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
    0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
    0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
    0x0d520,
  ];
  const LUNAR_MONTHS = ['正月','二月','三月','四月','五月','六月','七月','八月','九月','十月','冬月','腊月'];
  const LUNAR_DAYS = [
    '初一','初二','初三','初四','初五','初六','初七','初八','初九','初十',
    '十一','十二','十三','十四','十五','十六','十七','十八','十九','二十',
    '廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十',
  ];

  function lunarYearDays(y) {
    let sum = 348;
    const info = LUNAR_INFO[y - 1900] || 0;
    for (let mask = 0x8000; mask > 0x8; mask >>= 1) sum += (info & mask) ? 1 : 0;
    return sum + lunarLeapDays(y);
  }
  function lunarLeapMonth(y) {
    return (LUNAR_INFO[y - 1900] || 0) & 0xf;
  }
  function lunarLeapDays(y) {
    if (!lunarLeapMonth(y)) return 0;
    return ((LUNAR_INFO[y - 1900] || 0) & 0x10000) ? 30 : 29;
  }
  function lunarMonthDays(y, m) {
    return ((LUNAR_INFO[y - 1900] || 0) & (0x10000 >> m)) ? 30 : 29;
  }
  function lunarToSolar(y, m, d) {
    if (y < 1900 || y > 2100) return null;
    let offset = 0;
    for (let yr = 1900; yr < y; yr++) offset += lunarYearDays(yr);
    const leap = lunarLeapMonth(y);
    for (let mo = 1; mo < m; mo++) {
      offset += lunarMonthDays(y, mo);
      if (leap > 0 && mo === leap) offset += lunarLeapDays(y);
    }
    const maxDay = lunarMonthDays(y, m);
    offset += Math.min(d, maxDay) - 1;
    const base = Date.UTC(1900, 0, 31);
    const dt = new Date(base + offset * 86400000);
    return new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  }

  function dateYMD(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function todayMidnight() {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }

  function diffDays(a, b) {
    return Math.round((a.getTime() - b.getTime()) / 86400000);
  }

  function ensureDatesData() {
    if (!datesData || typeof datesData !== 'object') {
      datesData = { schemaVersion: 1, updatedAt: '', items: [] };
    }
    if (!Array.isArray(datesData.items)) datesData.items = [];
    return datesData;
  }

  function computeDateInfo(item) {
    const today = todayMidnight();
    const ty = today.getFullYear();
    const isLunar = item.calendar === 'lunar';
    const m = Math.max(1, Math.min(12, Number(item.month) || 1));
    const d = Math.max(1, Math.min(31, Number(item.day) || 1));
    const origYear = Number(item.year) || 0;

    let originDate = null;
    if (origYear >= 1900 && origYear <= 2100) {
      originDate = isLunar ? lunarToSolar(origYear, m, d) : new Date(origYear, m - 1, d);
    }

    if (item.kind === 'countdown') {
      const target = originDate || (isLunar ? lunarToSolar(ty, m, d) : new Date(ty, m - 1, d));
      const daysUntil = target ? diffDays(target, today) : 0;
      return {
        nextDate: target,
        nextYmd: target ? dateYMD(target) : '',
        daysUntil,
        passedDays: target && daysUntil < 0 ? -daysUntil : 0,
        nextAge: 0,
      };
    }

    let nextDate = null;
    let nextYear = ty;
    for (let cand = ty - 1; cand <= ty + 2; cand++) {
      const dt = isLunar ? lunarToSolar(cand, m, d) : new Date(cand, m - 1, Math.min(d, new Date(cand, m, 0).getDate()));
      if (dt && diffDays(dt, today) >= 0) {
        nextDate = dt;
        nextYear = cand;
        break;
      }
    }
    const daysUntil = nextDate ? diffDays(nextDate, today) : 0;
    const passedDays = originDate ? Math.max(0, diffDays(today, originDate)) : 0;
    const nextAge = origYear > 0 ? Math.max(0, nextYear - origYear) : 0;
    return {
      nextDate,
      nextYmd: nextDate ? dateYMD(nextDate) : '',
      daysUntil,
      passedDays,
      nextAge,
    };
  }

  function formatDateSubtitle(item) {
    const m = Number(item.month) || 1;
    const d = Number(item.day) || 1;
    if (item.calendar === 'lunar') {
      const yStr = item.year ? `${item.year}年` : '';
      return `${yStr}${LUNAR_MONTHS[m - 1] || m + '月'}${LUNAR_DAYS[d - 1] || d + '日'}`;
    }
    return item.year ? `${item.year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : `${m}月${d}日`;
  }

  function syncDatesToNative() {
    if (!window.AndroidAtlas || typeof window.AndroidAtlas.syncDateReminders !== 'function') return;
    const dd = ensureDatesData();
    const payload = dd.items
      .filter((it) => it.remindWeek === true || it.remindDay === true)
      .map((it) => {
        const info = computeDateInfo(it);
        if (!info.nextDate) return null;
        const weekBefore = new Date(info.nextDate.getTime() - 7 * 86400000);
        return {
          id: it.id,
          title: it.title || '',
          kind: it.kind || 'birthday',
          targetDate: info.nextYmd,
          weekBeforeDate: dateYMD(weekBefore),
          remindWeek: it.remindWeek === true,
          remindDay: it.remindDay === true,
          sub: formatDateSubtitle(it),
        };
      })
      .filter(Boolean);
    try {
      window.AndroidAtlas.syncDateReminders(JSON.stringify(payload));
    } catch {}
  }

  let dateFilterKind = 'all';
  let dateFormKind = 'birthday';
  let dateFormCal = 'solar';

  function renderDatesTab() {
    const dd = ensureDatesData();
    elDatesView.hidden = false;
    elFab.hidden = false;
    elFab.title = '新增日期';
    elFab.setAttribute('aria-label', '新增日期');
    syncDatesToNative();

    const q = elSearchInput.value.trim().toLowerCase();
    const enriched = dd.items
      .map((item) => ({ item, info: computeDateInfo(item) }))
      .filter(({ item }) => {
        if (dateFilterKind !== 'all' && (item.kind || 'birthday') !== dateFilterKind) return false;
        if (q) {
          const hay = [item.title, item.note, formatDateSubtitle(item)].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = a.info.daysUntil < 0 ? 99999 - a.info.daysUntil : a.info.daysUntil;
        const db = b.info.daysUntil < 0 ? 99999 - b.info.daysUntil : b.info.daysUntil;
        return da - db;
      });

    const kindIcons = { birthday: '🎂', anniversary: '💞', countdown: '⏳' };
    const cardsHtml = enriched.length
      ? enriched.map(({ item, info }) => {
          const ico = kindIcons[item.kind] || '📅';
          const isToday = info.daysUntil === 0;
          const isSoon = info.daysUntil > 0 && info.daysUntil <= 7;
          const hasRemind = item.remindWeek === true || item.remindDay === true;
          let ageTag = '';
          if (item.kind === 'birthday' && info.nextAge > 0) ageTag = `<span class="date-card-age">${info.nextAge}岁</span>`;
          else if (item.kind === 'anniversary' && info.nextAge > 0) ageTag = `<span class="date-card-age">${info.nextAge}周年</span>`;

          let rightHtml = '';
          if (item.kind === 'anniversary' && info.passedDays > 0 && !isToday && !isSoon) {
            rightHtml = `
              <div class="date-days-badge">已过<span class="date-days-num">${info.passedDays}</span>天</div>
              <div class="date-days-sub">距周年 ${info.daysUntil} 天</div>`;
          } else if (isToday) {
            rightHtml = `<div class="date-days-badge is-today">就是今天！</div>`;
          } else if (info.daysUntil < 0) {
            rightHtml = `<div class="date-days-badge is-past">已过<span class="date-days-num">${-info.daysUntil}</span>天</div>`;
          } else {
            rightHtml = `
              <div class="date-days-badge">还有<span class="date-days-num">${info.daysUntil}</span>天</div>
              <div class="date-days-sub">${esc(info.nextYmd)}</div>`;
          }

          const subParts = [formatDateSubtitle(item)];
          if (hasRemind) subParts.push('🔔');

          return `
            <div class="date-card${isToday ? ' is-today' : isSoon ? ' is-soon' : ''}" data-did="${esc(item.id)}">
              <div class="date-card-ico">${ico}</div>
              <div class="date-card-main">
                <div class="date-card-title">${esc(item.title)}${ageTag}</div>
                <div class="date-card-sub">${esc(subParts.join(' · '))}</div>
                ${item.note ? `<div class="date-card-note">${esc(item.note)}</div>` : ''}
              </div>
              <div class="date-card-right">${rightHtml}</div>
            </div>`;
        }).join('')
      : `<div class="ledger-empty">${q ? '没有匹配的日期记录' : '还没有记录生日或纪念日，点右下角「+」添加吧'}</div>`;

    elDatesView.innerHTML = `
      <div class="ledger-filter-row">
        <div class="ledger-filter-chips">
          <button type="button" class="ledger-chip${dateFilterKind === 'all' ? ' active' : ''}" data-dfilter="all">全部</button>
          <button type="button" class="ledger-chip${dateFilterKind === 'birthday' ? ' active' : ''}" data-dfilter="birthday">🎂 生日</button>
          <button type="button" class="ledger-chip${dateFilterKind === 'anniversary' ? ' active' : ''}" data-dfilter="anniversary">💞 纪念日</button>
          <button type="button" class="ledger-chip${dateFilterKind === 'countdown' ? ' active' : ''}" data-dfilter="countdown">⏳ 倒数日</button>
        </div>
      </div>
      ${cardsHtml}
    `;

    elDatesView.querySelectorAll('[data-dfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dateFilterKind = btn.dataset.dfilter;
        renderDatesTab();
      });
    });
    elDatesView.querySelectorAll('.date-card[data-did]').forEach((card) => {
      card.addEventListener('click', () => {
        const it = dd.items.find((x) => x.id === card.dataset.did);
        if (it) openDateModal(it);
      });
    });
  }

  $('df-lunar-month').innerHTML = LUNAR_MONTHS.map((name, idx) => `<option value="${idx + 1}">${name}</option>`).join('');
  $('df-lunar-day').innerHTML = LUNAR_DAYS.map((name, idx) => `<option value="${idx + 1}">${name}</option>`).join('');

  function syncDateFormCalendarUI() {
    $('df-solar-wrap').hidden = dateFormCal !== 'solar';
    $('df-lunar-wrap').hidden = dateFormCal !== 'lunar';
    $('df-cal-toggle').querySelectorAll('[data-dcal]').forEach((b) => b.classList.toggle('active', b.dataset.dcal === dateFormCal));
  }

  function openDateModal(item) {
    ensureDatesData();
    $('date-modal-title').textContent = item ? '编辑日期' : '新增日期';
    $('df-id').value = item?.id || '';
    $('df-title').value = item?.title || '';
    dateFormKind = item?.kind || 'birthday';
    dateFormCal = item?.calendar || 'solar';
    $('df-kind-toggle').querySelectorAll('[data-dkind]').forEach((b) => b.classList.toggle('active', b.dataset.dkind === dateFormKind));
    syncDateFormCalendarUI();

    if (item && dateFormCal === 'solar') {
      const y = item.year || new Date().getFullYear();
      $('df-solar-date').value = `${y}-${String(item.month || 1).padStart(2, '0')}-${String(item.day || 1).padStart(2, '0')}`;
    } else if (!item) {
      $('df-solar-date').value = localDateStr(0);
    }
    $('df-lunar-year').value = item?.year ? String(item.year) : '';
    $('df-lunar-month').value = String(item?.month || 1);
    $('df-lunar-day').value = String(item?.day || 1);
    const remindOn = item ? (item.remindWeek === true || item.remindDay === true) : false;
    $('df-remind-on').checked = remindOn;
    $('df-remind-sub').hidden = !remindOn;
    $('df-remind-week').checked = remindOn ? item.remindWeek === true : true;
    $('df-remind-day').checked = remindOn ? item.remindDay === true : true;
    $('df-note').value = item?.note || '';
    $('df-delete').hidden = !item;
    $('date-modal').hidden = false;
    setTimeout(() => $('df-title').focus(), 60);
  }

  $('df-kind-toggle').querySelectorAll('[data-dkind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dateFormKind = btn.dataset.dkind;
      $('df-kind-toggle').querySelectorAll('[data-dkind]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  $('df-cal-toggle').querySelectorAll('[data-dcal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dateFormCal = btn.dataset.dcal;
      syncDateFormCalendarUI();
    });
  });

  $('df-remind-on').addEventListener('change', () => {
    const on = $('df-remind-on').checked;
    $('df-remind-sub').hidden = !on;
    if (on && !$('df-remind-week').checked && !$('df-remind-day').checked) {
      $('df-remind-week').checked = true;
      $('df-remind-day').checked = true;
    }
  });

  $('date-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const dd = ensureDatesData();
    const title = $('df-title').value.trim();
    if (!title) return showToast('请输入名称');
    let year = 0;
    let month = 1;
    let day = 1;
    if (dateFormCal === 'solar') {
      const val = $('df-solar-date').value;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val || '');
      if (!m) return showToast('请选择日期');
      year = Number(m[1]);
      month = Number(m[2]);
      day = Number(m[3]);
    } else {
      year = Number($('df-lunar-year').value) || 0;
      month = Number($('df-lunar-month').value) || 1;
      day = Number($('df-lunar-day').value) || 1;
    }
    const id = $('df-id').value;
    const entry = {
      id: id || ('dt_' + uid()),
      title,
      kind: dateFormKind,
      calendar: dateFormCal,
      year,
      month,
      day,
      remindWeek: $('df-remind-on').checked && $('df-remind-week').checked,
      remindDay: $('df-remind-on').checked && $('df-remind-day').checked,
      note: $('df-note').value.trim(),
    };
    const label = undoLabel(id ? '编辑日期' : '新增日期', title);
    pushUndo({ dates: dd }, label);
    if (id) {
      const idx = dd.items.findIndex((x) => x.id === id);
      if (idx >= 0) dd.items[idx] = entry;
    } else {
      dd.items.push(entry);
    }
    $('date-modal').hidden = true;
    renderDatesTab();
    pushCurrentDomain(label, false, 'dates');
  });

  $('df-delete').addEventListener('click', () => {
    const id = $('df-id').value;
    const dd = ensureDatesData();
    const target = dd.items.find((x) => x.id === id);
    if (!target) return;
    const label = undoLabel('删除日期', target.title);
    pushUndo({ dates: dd }, label);
    dd.items = dd.items.filter((x) => x.id !== id);
    $('date-modal').hidden = true;
    renderDatesTab();
    pushCurrentDomain(label, false, 'dates');
  });

  // ==================== Memo Flat Cards (清单) ====================
  let activeMemoSheetId = '';
  let memoCardModalType = 'outline';

  function ensureMemoTab() {
    if (!memoData || !memoData.tab) {
      memoData = { version: 1, updatedAt: '', tab: { id: 'memo', title: '清单', groups: [{ id: 'memo_all', title: '清单', sheets: [] }] } };
    }
    if (!Array.isArray(memoData.tab.groups) || !memoData.tab.groups.length) {
      memoData.tab.groups = [{ id: 'memo_all', title: '清单', sheets: [] }];
    }
    return memoData.tab;
  }

  function allMemoEntries() {
    const tab = ensureMemoTab();
    const list = [];
    for (const grp of tab.groups) {
      for (const sh of grp.sheets || []) {
        list.push({ group: grp, sheet: sh });
      }
    }
    return list;
  }

  function memoSheetPreview(sheet) {
    const lines = [];
    for (const sec of getSheetSections(sheet)) {
      const t = sec.table;
      if (!t) continue;
      if (t.mode === 'rich-doc') {
        for (const blk of t.blocks || []) {
          if (blk.type === 'outline') outlineNodesText(blk.nodes, lines);
          else if (blk.type === 'paragraph') {
            const txt = (blk.runs || []).map((r) => r.text || '').join('').trim();
            if (txt) lines.push(txt);
          }
          if (lines.length >= 6) break;
        }
      } else if (t.mode === 'notes') {
        for (const it of t.items || []) {
          const txt = [it.title, it.content].filter(Boolean).join('：').trim();
          if (txt) lines.push(txt);
          if (lines.length >= 6) break;
        }
      }
    }
    const clean = lines.map((l) => l.trim()).filter((l) => l && l !== sheet.title);
    return clean.slice(0, 3).join('\n');
  }

  function memoSheetIcon(sheet) {
    const first = getSheetSections(sheet)[0]?.table;
    return first?.mode === 'notes' ? '📝' : '🌲';
  }

  function renderMemoTab() {
    const entries = allMemoEntries();
    if (activeMemoSheetId) {
      const found = entries.find((e) => e.sheet.id === activeMemoSheetId);
      if (found) {
        activeGroupId = found.group.id;
        activeSheetId = found.sheet.id;
        elMemoView.hidden = true;
        elFab.hidden = true;
        elSheetView.hidden = false;
        elMemoDetailBar.hidden = false;
        $('memo-detail-title').textContent = found.sheet.title;
        $('btn-add-l4-bottom').hidden = false;
        renderSheet(found.sheet);
        return;
      }
      activeMemoSheetId = '';
    }

    elSheetView.hidden = true;
    elMemoDetailBar.hidden = true;
    elMemoView.hidden = false;
    elFab.hidden = false;
    elFab.title = '新建记录';
    elFab.setAttribute('aria-label', '新建记录');
    if (activeInlineOutline) deactivateInlineOutline();
    syncMubuBars();

    const q = elSearchInput.value.trim().toLowerCase();
    const visible = entries.filter(({ group, sheet }) => {
      if (!q) return true;
      const hay = [sheet.title, group.title, memoSheetPreview(sheet)].join(' ').toLowerCase();
      return hay.includes(q);
    });

    if (!visible.length) {
      elMemoView.innerHTML = `<div class="ledger-empty">${q ? '没有匹配的记录' : '还没有记录，点右下角「+」新建吧'}</div>`;
      return;
    }

    elMemoView.innerHTML = `<div class="memo-card-list" id="memo-card-list">${visible.map(({ sheet }) => `
        <div class="memo-card" data-msid="${esc(sheet.id)}">
          <span class="memo-card-title">${esc(sheet.title)}</span>
        </div>`).join('')}</div>`;

    const listEl = $('memo-card-list');
    let suppressMemoClick = false;
    listEl.querySelectorAll('.memo-card[data-msid]').forEach((card) => {
      card.addEventListener('click', () => {
        if (suppressMemoClick) return;
        activeMemoSheetId = card.dataset.msid;
        renderMemoTab();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
    });
    if (!q) {
      let dragState = null;
      const onMove = (ev) => {
        if (!dragState) return;
        const pt = ev.touches ? ev.touches[0] : ev;
        if (!dragState.active) {
          if (Math.hypot(pt.clientX - dragState.x, pt.clientY - dragState.y) > 8) cancelDrag();
          return;
        }
        if (ev.cancelable) ev.preventDefault();
        const cards = [...listEl.querySelectorAll('.memo-card')];
        for (const other of cards) {
          if (other === dragState.card) continue;
          const r = other.getBoundingClientRect();
          if (pt.clientX >= r.left && pt.clientX <= r.right && pt.clientY >= r.top && pt.clientY <= r.bottom) {
            const ci = cards.indexOf(dragState.card);
            const oi = cards.indexOf(other);
            if (ci < oi) other.after(dragState.card);
            else other.before(dragState.card);
            dragState.moved = true;
            break;
          }
        }
      };
      const cancelDrag = (commit = false) => {
        if (!dragState) return;
        clearTimeout(dragState.timer);
        const { card, active, moved } = dragState;
        dragState = null;
        window.removeEventListener('touchmove', onMove);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onCancel);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onEnd);
        if (!active) return;
        card.classList.remove('drag-reordering');
        suppressMemoClick = true;
        setTimeout(() => { suppressMemoClick = false; }, 350);
        if (commit && moved) {
          const ids = [...listEl.querySelectorAll('.memo-card')].map((el) => el.dataset.msid);
          const tab = ensureMemoTab();
          const byId = new Map();
          for (const g of tab.groups) {
            for (const s of g.sheets || []) byId.set(s.id, s);
          }
          const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
          if (ordered.length) {
            pushUndo({ memo: memoData }, '调整清单顺序');
            tab.groups = [{ id: tab.groups[0]?.id || 'memo_all', title: '清单', sheets: ordered }];
            pushCurrentDomain('调整清单顺序', false, 'memo');
          }
        }
      };
      const onEnd = () => cancelDrag(true);
      const onCancel = () => cancelDrag(false);
      const onStart = (ev) => {
        if (dragState || (ev.touches ? ev.touches.length !== 1 : ev.button !== 0)) return;
        if (ev.target.closest('[data-medit]')) return;
        const card = ev.target.closest('.memo-card');
        if (!card) return;
        const pt = ev.touches ? ev.touches[0] : ev;
        dragState = {
          card,
          x: pt.clientX,
          y: pt.clientY,
          active: false,
          moved: false,
          timer: setTimeout(() => {
            if (!dragState) return;
            dragState.active = true;
            card.classList.add('drag-reordering');
            navigator.vibrate?.(25);
          }, 300),
        };
        if (ev.touches) {
          window.addEventListener('touchmove', onMove, { passive: false });
          window.addEventListener('touchend', onEnd);
          window.addEventListener('touchcancel', onCancel);
        } else {
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onEnd);
        }
      };
      listEl.addEventListener('touchstart', onStart, { passive: true });
      listEl.addEventListener('mousedown', onStart);
    }
  }

  $('memo-back-btn').addEventListener('click', () => {
    if (activeInlineOutline) {
      void commitInlineOutline(false);
      deactivateInlineOutline();
    }
    activeMemoSheetId = '';
    renderMemoTab();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  $('memo-detail-edit').addEventListener('click', () => {
    const found = allMemoEntries().find((x) => x.sheet.id === activeMemoSheetId);
    if (found) openMemoCardModal(found.sheet);
  });

  function openMemoCardModal(sheet) {
    $('memo-card-modal-title').textContent = sheet ? '编辑记录' : '新建记录';
    $('mcf-id').value = sheet?.id || '';
    $('mcf-title').value = sheet?.title || '';
    $('mcf-type-wrap').hidden = !!sheet;
    $('mcf-delete').hidden = !sheet;
    memoCardModalType = 'outline';
    $('mcf-type-toggle').querySelectorAll('[data-mctype]').forEach((b) => b.classList.toggle('active', b.dataset.mctype === memoCardModalType));
    $('memo-card-modal').hidden = false;
    setTimeout(() => $('mcf-title').focus(), 60);
  }

  $('mcf-type-toggle').querySelectorAll('[data-mctype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      memoCardModalType = btn.dataset.mctype;
      $('mcf-type-toggle').querySelectorAll('[data-mctype]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  $('memo-card-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('mcf-title').value.trim();
    if (!title) return showToast('请输入清单名称');
    const id = $('mcf-id').value;
    const tab = ensureMemoTab();
    const label = undoLabel(id ? '重命名清单' : '新建清单', title);
    pushUndo({ memo: memoData }, label);
    if (id) {
      const found = allMemoEntries().find((x) => x.sheet.id === id);
      if (found) found.sheet.title = title;
      $('memo-card-modal').hidden = true;
      renderMemoTab();
      pushCurrentDomain(label, false, 'memo');
      return;
    }
    const newId = 'memo_' + uid();
    const secId = 'sec-' + newId;
    const newTable = memoCardModalType === 'notes'
      ? { mode: 'notes', items: [{ id: uid(), title: '', content: '' }] }
      : { mode: 'rich-doc', blocks: [{ type: 'outline', nodes: [{ runs: [{ text: '新建条目' }], children: [] }] }] };
    const newSheet = {
      id: newId,
      title,
      note: '',
      showCount: false,
      showAnchors: false,
      sections: [{ id: secId, title, note: '', table: newTable }],
    };
    tab.groups[0].sheets.unshift(newSheet);
    activeMemoSheetId = newId;
    $('memo-card-modal').hidden = true;
    renderMemoTab();
    pushCurrentDomain(label, false, 'memo');
  });

  $('mcf-delete').addEventListener('click', () => {
    const id = $('mcf-id').value;
    const tab = ensureMemoTab();
    const found = allMemoEntries().find((x) => x.sheet.id === id);
    if (!found) return;
    if (!confirm(`确定删除清单「${found.sheet.title}」吗？`)) return;
    const label = undoLabel('删除清单', found.sheet.title);
    pushUndo({ memo: memoData }, label);
    for (const g of tab.groups) {
      g.sheets = (g.sheets || []).filter((s) => s.id !== id);
    }
    if (activeMemoSheetId === id) activeMemoSheetId = '';
    $('memo-card-modal').hidden = true;
    renderMemoTab();
    pushCurrentDomain(label, false, 'memo');
  });

  const scrollTopButton = $('scroll-top');
  const scrollBottomButton = $('scroll-bottom');

  function updateScrollButtons() {
    const { scrollHeight, clientHeight, scrollTop } = document.scrollingElement;
    const scrollable = scrollHeight > clientHeight * 1.3;
    scrollTopButton.classList.toggle('scroll-button-hidden', !scrollable || scrollTop < 40);
    scrollBottomButton.classList.toggle('scroll-button-hidden', !scrollable || scrollHeight - clientHeight - scrollTop < 40);
  }

  scrollTopButton.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  scrollBottomButton.addEventListener('click', () => window.scrollTo({
    top: document.scrollingElement.scrollHeight, behavior: 'smooth',
  }));
  window.addEventListener('scroll', updateScrollButtons, { passive: true });
  window.addEventListener('resize', updateScrollButtons);
  new ResizeObserver(updateScrollButtons).observe($('main-content'));

  elSearchInput.addEventListener('input', applySearch);
  elSearchClear.addEventListener('click', () => {
    elSearchInput.value = '';
    applySearch();
    elSearchInput.focus();
  });

  elScopeBtn.addEventListener('click', () => {
    searchScope = searchScope === 'sheet' ? 'global' : 'sheet';
    elScopeBtn.textContent = searchScope === 'global' ? '全库' : '本表';
    elScopeBtn.classList.toggle('global', searchScope === 'global');
    applySearch();
  });

  $('btn-wide').addEventListener('click', () => {
    prefs.wide = !prefs.wide;
    saveJSON(LS_PREFS, prefs);
    applyPrefs();
  });

  function closeEditModals() {
    document.querySelectorAll('[data-edit-modal]:not([hidden])').forEach(closeModal);
  }

  function closeModal(modal) {
    if (modal.id === 'row-modal') {
      videoUpload.reset();
      renderVideoPreview('');
    }
    if (modal.id === 'cell-modal') cellMediaUpload.reset();
    if (modal.id === 'grid-add-modal') gridAddMediaUpload.reset();
    if (modal.id === 'section-settings-modal') sectionTableDraft = null;
    if (modal.id === 'gallery-modal') galleryUpload.reset();
    if (modal.id === 'course-block-modal') courseImgUpload.reset();
    if (modal.id === 'video-lightbox') mediaPlayerCleanup.get($('video-lightbox-player'))?.();
    modal.hidden = true;
    if (modal.id === 'video-lightbox') {
      $('video-lightbox-player').replaceChildren();
      videoLightboxTrigger?.focus({ preventScroll: true });
      videoLightboxTrigger = null;
    }
  }

  window.lifeAtlasHandleBack = function () {
    if (!$('lightbox').hidden) {
      closeLightbox();
      return true;
    }

    const video = $('video-lightbox');
    if (!video.hidden) {
      closeModal(video);
      return true;
    }

    const openModals = document.querySelectorAll('.modal-backdrop:not([hidden])');
    if (openModals.length) {
      closeModal(openModals[openModals.length - 1]);
      return true;
    }

    if (closeHeaderDropdown()) return true;

    if (activeTabId === 'memo' && activeMemoSheetId) {
      if (activeInlineOutline) {
        void commitInlineOutline(false);
        deactivateInlineOutline();
      }
      activeMemoSheetId = '';
      renderMemoTab();
      return true;
    }

    if ($('launcher').hidden) {
      window.lifeAtlasShowLauncher();
      return true;
    }

    return false;
  };

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeModal($(btn.dataset.close));
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) closeModal(bg);
    });
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // --- Boot ---
  applyPrefs();
  applyEditMode();
  renderTabDropdown();
  elActiveTabTitle.textContent = tabDisplayTitle(activeTabId);
  const anyPending = pendingDomains().length > 0;
  setSyncState(anyPending ? 'pending' : cfg.token ? 'synced' : '', anyPending ? '有未同步修改' : cfg.token ? '已缓存' : '本地模式');
  renderApp();
  if (cfg.token && !localStorage.getItem(LS_V32_CLOUD_RESET)) {
    localStorage.setItem(LS_V32_CLOUD_RESET, '1');
    clearSyncTracking();
    pullAllFromGitCode(false);
  } else if (cfg.token && !anyPending) {
    pullAllFromGitCode(true);
  }
  syncDatesToNative();
  window.lifeAtlasShowLauncher();
})();
