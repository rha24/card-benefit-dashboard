import './styles/main.css';
import { INITIAL_CARDS, CATEGORY_FILTERS, QUICK_SCENARIOS } from './data/cardsMaster.js';
import { APPS_SCRIPT_CODE, MACRODROID_BODY_TEMPLATE } from './data/appsScriptTemplate.js';
import {
  applyPeriodicResets,
  analyzeBanksaladTransactions,
  evaluateCardForQueryAndAmount,
  getBenefitMaxLimit,
  getDateKeys
} from './utils/calculatorEngine.js';
import {
  generateBenefitCoachInsights,
  generatePostTheMorePlan,
  generateSangtechPlan
} from './utils/insightsEngine.js';
import { parseKoreanCardNotification } from './utils/pushParser.js';
import { parseBanksaladWorkbookBytes, base64ToUint8Array } from './utils/banksaladParser.js';
import {
  loadLocalState,
  saveLocalState,
  loadCloudConfig,
  saveCloudConfig,
  fetchCloudStateAndMailMeta,
  fetchLatestGmailAttachment,
  pushStateToCloud
} from './utils/cloudSync.js';

// 로컬 전용 시드(.gitignore 처리되어 공개 GitHub Pages에는 절대 포함되지 않음)
const privateSeedMods = import.meta.glob('./data/localSeed.private.js', { eager: true });
const PRIVATE_SEED_ROWS =
  Object.values(privateSeedMods)[0]?.INITIAL_BANKSALAD_ROWS || [];

const PIN_UNLOCK_KEY = 'card_dashboard_pin_unlocked_until';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWon(n) {
  const num = Math.round(Number(n || 0));
  return `${num.toLocaleString('ko-KR')}원`;
}

function formatTierShort(won, hasZeroBenefit = false) {
  if (won === 0) return hasZeroBenefit ? '⚡ 무실적' : '💤 휴면';
  if (won >= 10000) return `${Math.round(won / 10000)}만`;
  return `${won.toLocaleString()}원`;
}

function simplePinHash(pin) {
  const s = `card-pin-salt::${String(pin).trim()}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

let cloudConfig = loadCloudConfig();
let appState = createOrRestoreState();
let uiState = {
  searchQuery: '',
  selectedCategory: 'all',
  paymentAmount: 0,
  quickFinderOpen: false,
  expandedCards: new Set(),
  txTabByCard: {},
  activeModal: null, // 'sync' | 'coach' | 'sangtech' | 'themore' | 'security' | 'addCard' | 'editCard' | null
  syncTab: 'upload', // 'upload' | 'mapping' | 'diagnostics' | 'cloud' | 'push'
  diagFilter: 'all', // 'all' | 'unmapped' | 'mapped' | 'ignored'
  simplePayFilterMethod: 'ALL',
  simplePayUnassignedOnly: false,
  selectedSimplePayKeys: new Set(),
  sangtechUnitPrice: 46550,
  editingCardId: null,
  syncStatusText: cloudConfig.webAppUrl ? '☁️ 클라우드 연결됨' : '📱 로컬 자동저장',
  syncStatusKind: cloudConfig.webAppUrl ? 'cloud' : '',
  isBusy: false,
  lastAnalysis: null,
  isUnlocked: checkInitialPinUnlocked()
};

let cloudPushTimer = null;
let toastTimer = null;

function checkInitialPinUnlocked() {
  const pinHash = cloudConfig.pinHash || '';
  if (!pinHash) return true;
  const until = Number(localStorage.getItem(PIN_UNLOCK_KEY) || 0);
  return Date.now() < until;
}

function buildDefaultState() {
  const { yearKey, monthKey, dateKey } = getDateKeys(new Date());
  const cardStates = {};
  for (const c of INITIAL_CARDS) {
    cardStates[c.id] = {
      targetTier: c.defaultTargetTier,
      graduated: false,
      currentRecognizedSpend: 0,
      currentGrossSpend: 0,
      currentExcludedSpend: 0,
      prevRecognizedSpend: 0,
      manualSpendDelta: 0,
      countGiftCardInParser: Boolean(c.giftCard?.countGiftCardInParser),
      memo: '',
      benefitUsage: {}
    };
  }
  return {
    version: 5,
    lastYearKey: yearKey,
    lastMonthKey: monthKey,
    lastDateKey: dateKey,
    lastExcelSyncedAt: '',
    lastGmailMessageId: '',
    lastExcelMonthKey: '',
    customCards: [],
    deletedCardIds: [],
    cardOverrides: {},
    // 간편결제(카카오페이/네이버페이/토스/페이코)는 특정 카드 고정 없이 건별로 모든 보유 카드 자유 선택 가능
    customMethodMap: {},
    txCardOverrides: {}, // 개별 거래(txKey)별 실제 결제카드 선택 내역 영구 기억
    realtimePushTxs: [], // 안드로이드 실시간 결제 푸시 내역
    processedPushIds: [],
    dismissedCoachIds: [],
    storedTransactions: PRIVATE_SEED_ROWS,
    cardStates
  };
}

function getAllActiveCards(state = appState) {
  const deleted = new Set(state.deletedCardIds || []);
  const base = INITIAL_CARDS.filter((c) => !deleted.has(c.id)).map((c) => {
    const ov = state.cardOverrides?.[c.id];
    return ov
      ? {
          ...c,
          ...ov,
          giftCard: { ...c.giftCard, ...(ov.giftCard || {}) },
          traps: { ...c.traps, ...(ov.traps || {}) }
        }
      : c;
  });
  return [...base, ...(state.customCards || [])];
}

function createOrRestoreState() {
  let loaded = loadLocalState();
  const isFirstInit = !loaded;
  if (!loaded) {
    loaded = buildDefaultState();
  }

  if (!loaded.customMethodMap) loaded.customMethodMap = {};
  // 이전 버전(v2)에서 자동 고정되었던 '카카오페이 간편결제 -> 노리체크' 강제 매핑 해제 마이그레이션
  if ((loaded.version || 1) < 3 && loaded.customMethodMap['카카오페이 간편결제'] === 'kb-nori-old') {
    delete loaded.customMethodMap['카카오페이 간편결제'];
  }
  if (!loaded.txCardOverrides) loaded.txCardOverrides = {};
  if (!loaded.realtimePushTxs) loaded.realtimePushTxs = [];
  if (!loaded.processedPushIds) loaded.processedPushIds = [];
  if (!loaded.dismissedCoachIds) loaded.dismissedCoachIds = [];

  const cards = getAllActiveCards(loaded);
  if (!loaded.cardStates) loaded.cardStates = {};
  for (const c of cards) {
    if (!loaded.cardStates[c.id]) {
      loaded.cardStates[c.id] = {
        targetTier: c.defaultTargetTier,
        graduated: false,
        currentRecognizedSpend: 0,
        currentGrossSpend: 0,
        currentExcludedSpend: 0,
        prevRecognizedSpend: 0,
        manualSpendDelta: 0,
        countGiftCardInParser: Boolean(c.giftCard?.countGiftCardInParser),
        memo: '',
        benefitUsage: {}
      };
    }
  }
  if (!loaded.storedTransactions?.length && PRIVATE_SEED_ROWS.length) {
    loaded.storedTransactions = PRIVATE_SEED_ROWS;
  }

  const resetRes = applyPeriodicResets(loaded, cards, new Date());
  loaded = resetRes.state;

  // 이전 버전(v3 이하)에서 kakaobank-friends(프렌즈 체크카드)로 저장된 상태를 kakaobank-shinhan(카카오뱅크 신한카드)로 마이그레이션
  if ((loaded.version || 1) < 4) {
    if (loaded.cardStates?.['kakaobank-friends']) {
      delete loaded.cardStates['kakaobank-friends'];
    }
    if (loaded.cardOverrides?.['kakaobank-friends']) {
      delete loaded.cardOverrides['kakaobank-friends'];
    }
    if (loaded.customMethodMap) {
      for (const [k, v] of Object.entries(loaded.customMethodMap)) {
        if (v === 'kakaobank-friends') loaded.customMethodMap[k] = 'kakaobank-shinhan';
      }
    }
    if (loaded.txCardOverrides) {
      for (const [k, v] of Object.entries(loaded.txCardOverrides)) {
        if (v === 'kakaobank-friends') loaded.txCardOverrides[k] = 'kakaobank-shinhan';
      }
    }
  }

  if ((isFirstInit || (loaded.version || 1) < 5) && loaded.storedTransactions?.length) {
    loaded.version = 5;
    const analysis = analyzeBanksaladTransactions(loaded.storedTransactions, cards, loaded);
    applyAnalysisToState(loaded, cards, analysis, 'both');
    if (!loaded.lastExcelSyncedAt) {
      loaded.lastExcelSyncedAt = '첨부 뱅크샐러드 엑셀(10~12월) 반영됨';
    }
  } else {
    loaded.version = 5;
  }

  saveLocalState(loaded);
  return loaded;
}

function applyAnalysisToState(targetState, cards, analysis, mode = 'both') {
  targetState.lastExcelMonthKey = analysis.monthKey;
  for (const card of cards) {
    const cs = targetState.cardStates[card.id];
    const sum = analysis.summaryByCard[card.id];
    if (!cs || !sum) continue;

    cs.currentGrossSpend = sum.currentGrossSpend;
    cs.currentRecognizedSpend = sum.currentRecognizedSpend;
    cs.currentExcludedSpend = sum.currentExcludedSpend;
    cs.prevRecognizedSpend = sum.prevRecognizedSpend;

    const effectiveCurrent = cs.currentRecognizedSpend + Number(cs.manualSpendDelta || 0);
    if (cs.targetTier > 0 && effectiveCurrent >= cs.targetTier) {
      cs.graduated = true;
    }

    if (mode === 'both') {
      if (!cs.benefitUsage) cs.benefitUsage = {};
      for (const b of card.benefits || []) {
        const autoVal = sum.autoBenefitUsage[b.id] || 0;
        if (b.period === 'yearly') {
          cs.benefitUsage[b.id] = Math.max(Number(cs.benefitUsage[b.id] || 0), autoVal);
        } else {
          cs.benefitUsage[b.id] = autoVal;
        }
      }
    }
  }
}

function recomputeStoredTransactions(mode = 'spend_only') {
  const cards = getAllActiveCards();
  const analysis = analyzeBanksaladTransactions(
    appState.storedTransactions || [],
    cards,
    appState
  );
  uiState.lastAnalysis = analysis;
  applyAnalysisToState(appState, cards, analysis, mode);
}

function ingestRawPushItems(rawQueue) {
  if (!Array.isArray(rawQueue) || rawQueue.length === 0) return 0;
  const seen = new Set(appState.processedPushIds || []);
  const cards = getAllActiveCards();
  let added = 0;

  for (const raw of rawQueue) {
    if (!raw?.id || seen.has(raw.id)) continue;
    seen.add(raw.id);
    const parsed = parseKoreanCardNotification(raw, cards);
    if (parsed) {
      appState.realtimePushTxs = [parsed, ...(appState.realtimePushTxs || [])].slice(0, 300);
      added++;
    }
  }
  appState.processedPushIds = Array.from(seen).slice(-500);
  if (added > 0) {
    recomputeStoredTransactions('both');
  }
  return added;
}

function persistState(triggerCloud = true, markLocalEdit = true) {
  if (triggerCloud && markLocalEdit) {
    appState.localUpdatedAt = new Date().toISOString();
  }
  saveLocalState(appState);
  if (triggerCloud && cloudConfig.webAppUrl) {
    uiState.syncStatusText = '☁️ 동기화 중...';
    uiState.syncStatusKind = 'cloud';
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(async () => {
      try {
        const res = await pushStateToCloud(cloudConfig, appState);
        if (res?.updatedAt && !appState.localUpdatedAt) {
          appState.localUpdatedAt = res.updatedAt;
          saveLocalState(appState);
        }
        uiState.syncStatusText = '☁️ Google Drive 동기화됨';
        uiState.syncStatusKind = 'synced';
        updateSyncBadgeDom();
      } catch {
        uiState.syncStatusText = '⚠️ 오프라인(로컬 저장됨)';
        uiState.syncStatusKind = '';
        updateSyncBadgeDom();
      }
    }, 650);
  }
}

function updateSyncBadgeDom() {
  const el = document.getElementById('sync-status-pill');
  if (!el) return;
  el.className = `sync-pill ${uiState.syncStatusKind}`;
  el.textContent = uiState.syncStatusText;
}

function showToast(msg) {
  let toastEl = document.getElementById('app-toast');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'app-toast';
    toastEl.className = 'toast';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.style.display = 'none';
  }, 2900);
}

async function syncWithCloudAndGmail(manualTrigger = false) {
  if (!cloudConfig.webAppUrl) {
    if (manualTrigger) showToast('먼저 Apps Script 웹앱 URL을 입력해 주세요.');
    return;
  }
  uiState.isBusy = true;
  uiState.syncStatusText = '🔄 Drive·Gmail 동기화 중...';
  updateSyncBadgeDom();

  try {
    const res = await fetchCloudStateAndMailMeta(cloudConfig);
    const remoteTime = res.state?.localUpdatedAt || res.updatedAt || '';
    const localTime = appState.localUpdatedAt || '';
    let pulledFromCloud = false;

    // 1. 클라우드(다른 기기: 모바일 또는 PC) 데이터가 로컬보다 최신이거나 새 기기 첫 연결인 경우 안전하게 불러오기
    if (res.state && res.state.cardStates && (!localTime || (remoteTime && remoteTime > localTime))) {
      appState = {
        ...appState,
        ...res.state,
        localUpdatedAt: remoteTime || new Date().toISOString()
      };
      const cards = getAllActiveCards();
      let needRecompute = (appState.version || 1) < 5;
      for (const c of cards) {
        if (!appState.cardStates[c.id]) {
          appState.cardStates[c.id] = {
            targetTier: c.defaultTargetTier,
            graduated: false,
            currentRecognizedSpend: 0,
            currentGrossSpend: 0,
            currentExcludedSpend: 0,
            prevRecognizedSpend: 0,
            manualSpendDelta: 0,
            countGiftCardInParser: Boolean(c.giftCard?.countGiftCardInParser),
            memo: '',
            benefitUsage: {}
          };
          needRecompute = true;
        }
      }
      if (appState.cardStates['kakaobank-friends']) {
        delete appState.cardStates['kakaobank-friends'];
        needRecompute = true;
      }
      appState.version = 5;
      if (needRecompute && appState.storedTransactions?.length) {
        recomputeStoredTransactions('both');
      }
      appState = applyPeriodicResets(appState, cards, new Date()).state;
      pulledFromCloud = true;
    }

    // 2. 안드로이드 실시간 결제 푸시 큐 반영
    const newPushCount = ingestRawPushItems(res.pushQueue || []);

    // 3. Gmail 새 뱅크샐러드 첨부파일 자동 감지 및 복호화
    if (res.latestMail && res.latestMail.messageId) {
      const isNewMail = res.latestMail.messageId !== appState.lastGmailMessageId;
      if (isNewMail) {
        uiState.syncStatusText = `📧 새 뱅샐 메일(${res.latestMail.filename}) 복호화 중...`;
        updateSyncBadgeDom();

        const att = await fetchLatestGmailAttachment(cloudConfig, res.latestMail.messageId);
        const bytes = base64ToUint8Array(att.base64);
        const parsed = await parseBanksaladWorkbookBytes(bytes, cloudConfig.excelPassword || '');
        const cards = getAllActiveCards();
        appState.storedTransactions = parsed.rows;
        const analysis = analyzeBanksaladTransactions(parsed.rows, cards, appState);
        uiState.lastAnalysis = analysis;
        applyAnalysisToState(appState, cards, analysis, cloudConfig.applyMode || 'both');
        appState.lastGmailMessageId = att.messageId;
        appState.lastExcelSyncedAt = `Gmail 자동반영 (${att.date.slice(5, 16)})`;
        persistState(true, true);
        renderApp();
        showToast(`📧 Gmail 뱅크샐러드(${parsed.rows.length}건) 자동 반영 완료!`);
        uiState.isBusy = false;
        return;
      }
    }

    // 4. 로컬에 더 최신 변경분이나 신규 푸시 반영분이 있을 때만 클라우드로 업로드 (빈 새 기기가 기존 데이터를 덮어쓰지 않도록 보호)
    if (newPushCount > 0 || (!pulledFromCloud && (localTime > remoteTime || !res.state))) {
      if (!appState.localUpdatedAt) appState.localUpdatedAt = new Date().toISOString();
      await pushStateToCloud(cloudConfig, appState);
    }

    uiState.syncStatusText = '☁️ PC·모바일 Drive 동기화됨';
    uiState.syncStatusKind = 'synced';
    saveLocalState(appState);
    renderApp();
    if (manualTrigger || newPushCount > 0 || pulledFromCloud) {
      showToast(
        newPushCount > 0
          ? `📲 실시간 푸시 결제 ${newPushCount}건이 자동 반영되었습니다!`
          : pulledFromCloud
            ? '☁️ 다른 기기에서 저장한 최신 데이터를 불러왔습니다!'
            : '☁️ Google Drive 동기화 완료!'
      );
    }
  } catch (err) {
    uiState.syncStatusText = '⚠️ 동기화 오류';
    uiState.syncStatusKind = '';
    updateSyncBadgeDom();
    if (manualTrigger) showToast(`오류: ${err.message}`);
  } finally {
    uiState.isBusy = false;
  }
}

async function handleDirectFileUpload(file, passwordInput, applyMode) {
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    const parsed = await parseBanksaladWorkbookBytes(new Uint8Array(buf), passwordInput);
    if (passwordInput) cloudConfig.excelPassword = passwordInput;
    cloudConfig.applyMode = applyMode;
    saveCloudConfig(cloudConfig);

    const cards = getAllActiveCards();
    appState.storedTransactions = parsed.rows;
    const analysis = analyzeBanksaladTransactions(parsed.rows, cards, appState);
    uiState.lastAnalysis = analysis;
    applyAnalysisToState(appState, cards, analysis, applyMode);

    const now = new Date();
    const stamp = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    appState.lastExcelSyncedAt = `엑셀 업로드 (${stamp})`;
    persistState(true);
    renderApp();
    showToast(`✅ ${file.name} (${parsed.rows.length}건 지출) 반영 완료!`);
  } catch (err) {
    showToast(`❌ ${err.message}`);
  }
}

function getFilteredAndSortedCards(cards) {
  const q = uiState.searchQuery.trim().toLowerCase();
  const cat = uiState.selectedCategory;
  const amt = Number(uiState.paymentAmount || 0);

  const enriched = cards
    .map((card) => {
      const cs = appState.cardStates[card.id] || {};
      const targetTier =
        typeof cs.targetTier === 'number' ? cs.targetTier : card.defaultTargetTier;
      const isDormant = targetTier === 0 && !card.hasZeroTierBenefit;
      const sim = evaluateCardForQueryAndAmount(card, cs, q, amt);
      return { card, cs, targetTier, isDormant, sim };
    })
    .filter(({ card, isDormant, sim }) => {
      if (cat === 'active' && isDormant) return false;
      if (cat === 'gift_ok' && card.giftCard?.status === 'no') return false;
      if (cat === 'no_tier' && !card.hasZeroTierBenefit && !card.isGulbi) return false;
      if (
        !['all', 'active', 'gift_ok', 'no_tier'].includes(cat) &&
        !(card.categories || []).includes(cat)
      ) {
        return false;
      }

      if (!q) return true;
      const fullText = [
        card.name,
        card.issuer,
        card.summary,
        card.giftCard?.badgeText,
        card.giftCard?.spendRecognized,
        card.traps?.utilityTaxDetail,
        ...(card.aliases || []),
        ...(card.benefits || []).map((b) => `${b.title} ${b.desc} ${(b.keywords || []).join(' ')}`)
      ]
        .join(' ')
        .toLowerCase();

      if (fullText.includes(q)) return true;
      if (sim.matchedBenefit && !sim.isGenericFallback) return true;
      return false;
    });

  if (q || amt > 0) {
    enriched.sort((a, b) => {
      if (a.sim.rankGroup !== b.sim.rankGroup) return a.sim.rankGroup - b.sim.rankGroup;
      if (b.sim.estValue !== a.sim.estValue) return b.sim.estValue - a.sim.estValue;
      return 0;
    });
  }
  return enriched;
}

function findTopCardForScenario(cards, scenario) {
  let best = null;
  for (const card of cards) {
    const cs = appState.cardStates[card.id] || {};
    const sim = evaluateCardForQueryAndAmount(card, cs, scenario.query, scenario.sampleAmount);
    if (sim.rankGroup === 1 && sim.estValue > 0) {
      if (!best || sim.estValue > best.estValue) {
        best = { card, estValue: sim.estValue };
      }
    }
  }
  return best;
}

function renderCardHtml(item, idx, isSimActive, allCards) {
  const { card, cs, targetTier, isDormant, sim } = item;
  const isExpanded = uiState.expandedCards.has(card.id);
  const analysis = uiState.lastAnalysis;
  const cardAnalysis = analysis.summaryByCard[card.id] || { currentTxs: [], prevTxs: [] };

  const effectiveRecognized =
    Number(cs.currentRecognizedSpend || 0) + Number(cs.manualSpendDelta || 0);
  const remainToTarget = Math.max(0, targetTier - effectiveRecognized);
  const isTargetMet = targetTier > 0 && (effectiveRecognized >= targetTier || cs.graduated);
  const pct =
    targetTier > 0
      ? cs.graduated
        ? 100
        : Math.min(100, Math.round((effectiveRecognized / targetTier) * 100))
      : 100;

  const giftBadgeClass =
    card.giftCard?.status === 'yes'
      ? 'badge-green'
      : card.giftCard?.status === 'conditional'
        ? 'badge-amber'
        : 'badge-red';

  const discountTrapClass = card.traps?.discountedSpendIncluded ? 'badge-green' : 'badge-red';
  const isTopRank = isSimActive && sim.rankGroup === 1 && sim.estValue > 0 && idx === 0;
  const boxClasses = [
    'card-box',
    isTopRank ? 'rank-top' : '',
    sim.exhausted ? 'is-exhausted' : '',
    isDormant ? 'is-dormant' : ''
  ]
    .filter(Boolean)
    .join(' ');

  let simBannerHtml = '';
  if (isSimActive && sim.matchedBenefit) {
    if (sim.rankGroup === 1 && sim.estValue > 0) {
      const rateTxt =
        uiState.paymentAmount > 0
          ? ` (피킹률 ${((sim.estValue / uiState.paymentAmount) * 100).toFixed(1)}%)`
          : '';
      simBannerHtml = `
        <div class="sim-recommend-banner">
          <span class="sim-left">${idx === 0 ? '🏆 1순위 최적 카드' : `#${idx + 1} 추천`} · ${escapeHtml(sim.matchedBenefit.title)}</span>
          <span class="sim-amt">${uiState.paymentAmount > 0 ? `예상 +${formatWon(sim.estValue)}${rateTxt}` : '즉시 사용 가능'}</span>
        </div>
      `;
    } else if (sim.minPayFailed) {
      simBannerHtml = `
        <div class="sim-recommend-banner" style="background:#fffbeb;border-color:#fde68a;">
          <span class="sim-left" style="color:#92400e;">⚠️ ${escapeHtml(sim.statusLabel)}</span>
          <span class="sim-amt" style="color:#b45309;">조건 미달</span>
        </div>
      `;
    } else if (sim.exhausted) {
      simBannerHtml = `
        <div class="sim-recommend-banner" style="background:#f1f5f9;border-color:#cbd5e1;">
          <span class="sim-left" style="color:#475569;">⚪ ${escapeHtml(sim.statusLabel)}</span>
          <span class="sim-amt" style="color:#64748b;">한도 소진</span>
        </div>
      `;
    }
  }

  const tiers = card.tiers && card.tiers.length ? card.tiers : [0];
  const snapStepsHtml =
    tiers.length > 1
      ? `<div class="snap-steps" style="grid-template-columns: repeat(${tiers.length}, 1fr);">
          ${tiers
            .map((t) => {
              const active = t === targetTier;
              const cls = active
                ? t === 0 && !card.hasZeroTierBenefit
                  ? 'snap-step-btn dormant-active'
                  : 'snap-step-btn active'
                : 'snap-step-btn';
              return `<button type="button" class="${cls}" data-action="set-tier" data-card="${escapeHtml(card.id)}" data-tier="${t}">
                ${escapeHtml(formatTierShort(t, card.hasZeroTierBenefit))}
              </button>`;
            })
            .join('')}
        </div>`
      : `<div style="font-size:0.75rem;color:var(--text-sub);font-weight:700;">⚡ 별도 전월 실적 허들 없이 상시 활성 카드</div>`;

  const spendGaugeHtml =
    targetTier > 0
      ? `
      <div class="spend-gauge-wrap">
        <div class="spend-numbers">
          <span class="cur-spend">당월 인정 실적: ${formatWon(effectiveRecognized)} <span style="font-weight:600;color:var(--text-muted);">/ ${formatWon(targetTier)} (${pct}%)</span></span>
          <span class="remain-spend ${isTargetMet ? 'done' : ''}">
            ${isTargetMet ? '✅ 목표 실적 달성!' : `${formatWon(remainToTarget)} 부족`}
          </span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${isTargetMet ? 'done' : ''}" style="width:${pct}%"></div>
        </div>
        <div class="spend-sub-row">
          <span>전월(${escapeHtml(analysis.prevMonthKey.slice(5))}월) 인정: <strong>${formatWon(cs.prevRecognizedSpend || 0)}</strong>${cs.currentExcludedSpend > 0 ? ` · 당월 제외 ${formatWon(cs.currentExcludedSpend)}` : ''}</span>
          <button type="button" class="text-link-btn" style="font-size:0.72rem;" data-action="adjust-spend" data-card="${escapeHtml(card.id)}">실적 수동보정</button>
        </div>
      </div>`
      : `<div class="spend-sub-row" style="margin-top:6px;">
          <span>당월 사용액: <strong>${formatWon(effectiveRecognized)}</strong> · 전월: ${formatWon(cs.prevRecognizedSpend || 0)}</span>
          <button type="button" class="text-link-btn" style="font-size:0.72rem;" data-action="adjust-spend" data-card="${escapeHtml(card.id)}">금액 보정</button>
        </div>`;

  const benefitsHtml = (card.benefits || [])
    .map((b) => {
      const locked = targetTier < (b.minTier || 0);
      const maxLimit = getBenefitMaxLimit(
        b,
        locked ? card.tiers[card.tiers.length - 1] || 300000 : targetTier
      );
      const used = Number(cs.benefitUsage?.[b.id] || 0);
      const isUnlimited = b.type === 'unlimited';
      const usedUp = !locked && !isUnlimited && maxLimit > 0 && used >= maxLimit;

      const periodLabel =
        b.period === 'daily' ? '오늘 1일1회' : b.period === 'yearly' ? '연간' : '월간';
      const periodCls =
        b.period === 'daily'
          ? 'period-tag daily'
          : b.period === 'yearly'
            ? 'period-tag yearly'
            : 'period-tag';

      let controlsHtml = '';
      if (isUnlimited) {
        controlsHtml = `<span class="badge badge-blue">${locked ? `${formatTierShort(b.minTier)}↑ 활성` : '한도 없음'}</span>`;
      } else if (b.type === 'count') {
        controlsHtml = `
          <div class="counter-controls">
            <button type="button" class="cnt-btn" data-action="benefit-step" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}" data-delta="-1">−</button>
            <span class="cnt-readout">${used} / ${maxLimit}${escapeHtml(b.unit || '회')}</span>
            <button type="button" class="cnt-btn" data-action="benefit-step" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}" data-delta="1">+</button>
          </div>
        `;
      }

      let amountMeterHtml = '';
      if (b.type === 'amount') {
        const bPct = maxLimit > 0 ? Math.min(100, Math.round((used / maxLimit) * 100)) : 0;
        const remainAmt = Math.max(0, maxLimit - used);
        amountMeterHtml = `
          <div class="amount-meter-row">
            <div class="amount-bar-line">
              <span>사용: ${used.toLocaleString()}${escapeHtml(b.unit || '원')} / 한도 ${maxLimit.toLocaleString()}${escapeHtml(b.unit || '원')}</span>
              <span style="color:${usedUp ? 'var(--green)' : 'var(--primary)'};">${usedUp ? '소진 완료 ✓' : `잔여 ${remainAmt.toLocaleString()}${escapeHtml(b.unit || '원')}`}</span>
            </div>
            <div class="progress-track" style="height:6px;">
              <div class="progress-fill ${usedUp ? 'done' : ''}" style="width:${bPct}%"></div>
            </div>
            <div class="amount-quick-btns">
              <button type="button" class="mini-act-btn" data-action="benefit-step" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}" data-delta="1000">+1천</button>
              <button type="button" class="mini-act-btn" data-action="benefit-step" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}" data-delta="5000">+5천</button>
              <button type="button" class="mini-act-btn" data-action="benefit-prompt" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}">직접입력</button>
              <button type="button" class="mini-act-btn done-btn" data-action="benefit-max" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}" data-max="${maxLimit}">완료체크</button>
              ${used > 0 ? `<button type="button" class="mini-act-btn" data-action="benefit-reset" data-card="${escapeHtml(card.id)}" data-benefit="${escapeHtml(b.id)}">0초기화</button>` : ''}
            </div>
          </div>
        `;
      }

      let extraMilestoneHtml = '';
      if (b.id === 'kbsh-count70') {
        const tiers70 = [
          [10, 2000],
          [20, 5000],
          [30, 10000],
          [40, 15000],
          [50, 20000],
          [60, 30000],
          [70, 50000]
        ];
        let curCash = 0;
        let nextTier = null;
        for (const [cnt, won] of tiers70) {
          if (used >= cnt) curCash = won;
          else if (!nextTier) nextTier = [cnt, won];
        }
        extraMilestoneHtml = `<div style="margin-top:4px;font-size:0.72rem;font-weight:700;color:var(--primary);">
          현재 확보 캐시백: <strong>${formatWon(curCash)}</strong>${nextTier ? ` · 다음 구간(${nextTier[0]}회 ${formatWon(nextTier[1])})까지 ${nextTier[0] - used}회 남음` : ' 🎉 월 최대 5만원 달성!'}
        </div>`;
      }

      return `
        <div class="benefit-item ${usedUp ? 'used-up' : ''} ${locked ? 'locked' : ''}">
          <div class="benefit-top">
            <div>
              <div class="benefit-title">
                <span class="${periodCls}">${periodLabel}</span>
                <span class="t-text">${escapeHtml(b.title)}</span>
                ${locked ? `<span class="badge badge-gray">${formatTierShort(b.minTier)} 구간 필요</span>` : ''}
              </div>
              <div class="benefit-desc">${escapeHtml(b.desc)}</div>
              ${extraMilestoneHtml}
            </div>
            ${controlsHtml}
          </div>
          ${amountMeterHtml}
        </div>
      `;
    })
    .join('');

  let detailHtml = '';
  if (isExpanded) {
    const txTab = uiState.txTabByCard[card.id] || 'current';
    const txList = txTab === 'current' ? cardAnalysis.currentTxs : cardAnalysis.prevTxs;

    detailHtml = `
      <div class="detail-panel">
        <div class="detail-box">
          <h4>
            <span>🎁 상품권 · 상테크 3중 검증 상세</span>
            <label class="graduated-toggle" style="font-size:0.71rem;">
              <input type="checkbox" data-action="toggle-gift-parser" data-card="${escapeHtml(card.id)}" ${cs.countGiftCardInParser ? 'checked' : ''} />
              엑셀 상품권 실적산입
            </label>
          </h4>
          <div class="kv-grid">
            <div class="k">① 전월실적 인정</div>
            <div class="v">${escapeHtml(card.giftCard?.spendRecognized || '-')}</div>
            <div class="k">① 구매 할인/적립</div>
            <div class="v">${escapeHtml(card.giftCard?.benefitEligible || '-')}</div>
            <div class="k">② 상품권 vs 선불</div>
            <div class="v">${escapeHtml(card.giftCard?.paperOnlineVsPrepaid || '-')}</div>
            <div class="k">③ 한도·상테크 팁</div>
            <div class="v">${escapeHtml(card.giftCard?.monthlyLimitNote || '-')}</div>
          </div>
          <textarea
            class="memo-input"
            placeholder="개인 상테크/관리 메모 (예: 매월 22일 G마켓 상품권 채우기...)"
            data-action="card-memo"
            data-card="${escapeHtml(card.id)}"
          >${escapeHtml(cs.memo || '')}</textarea>
        </div>

        <div class="detail-box">
          <h4>⚠️ 실적 함정 및 필수 주의사항</h4>
          <ul class="caution-list">
            <li><strong>할인/적립건 실적 포함:</strong> ${escapeHtml(card.traps?.discountedSpendNote || '-')}</li>
            <li><strong>세금·공과금·관리비:</strong> ${escapeHtml(card.traps?.utilityTaxDetail || '-')}</li>
            ${(card.cautions || []).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
          </ul>
        </div>

        <div class="detail-box">
          <h4>
            <span>🧾 매칭 거래 내역 (${txList.length}건)</span>
            <span style="display:flex;gap:4px;">
              <button type="button" class="mini-act-btn ${txTab === 'current' ? 'done-btn' : ''}" data-action="set-tx-tab" data-card="${escapeHtml(card.id)}" data-tab="current">당월(${escapeHtml(analysis.monthKey.slice(5))}월)</button>
              <button type="button" class="mini-act-btn ${txTab === 'prev' ? 'done-btn' : ''}" data-action="set-tx-tab" data-card="${escapeHtml(card.id)}" data-tab="prev">전월(${escapeHtml(analysis.prevMonthKey.slice(5))}월)</button>
            </span>
          </h4>
          ${
            txList.length === 0
              ? `<div style="font-size:0.74rem;color:var(--text-muted);">매칭된 내역이 없습니다. (별칭/뒷번호: ${escapeHtml((card.aliases || []).join(', '))})</div>`
              : `<div class="tx-mini-list">
                  ${txList
                    .map(
                      (tx) => `
                    <div class="tx-row ${tx.included ? '' : 'excluded'}">
                      <div style="min-width:0;flex:1;">
                        <strong>${escapeHtml(tx.date.slice(5))}</strong> ${escapeHtml(tx.merchant)}
                        ${tx.method.includes('간편결제') ? `<span class="badge badge-gray" style="font-size:0.65rem;padding:1px 4px;">${escapeHtml(tx.method.replace(' 간편결제', ''))}</span>` : ''}
                        <span style="color:${tx.included ? 'var(--green)' : 'var(--red)'};font-weight:700;">
                          [${tx.included ? escapeHtml(tx.tag || '실적O') : escapeHtml(tx.reason)}]
                        </span>
                      </div>
                      <div style="display:flex;align-items:center;gap:5px;">
                        <span style="font-weight:800;white-space:nowrap;">${formatWon(tx.spend)}</span>
                        ${
                          tx.method.includes('간편결제')
                            ? `<select class="form-select" style="font-size:0.68rem;padding:2px 4px;max-width:95px;" title="이 간편결제 건의 실제 결제카드 변경" data-action="override-tx-card" data-txkey="${escapeHtml(tx.txKey)}">
                                <option value="__ignore__">제외</option>
                                ${allCards
                                  .map(
                                    (c) =>
                                      `<option value="${escapeHtml(c.id)}" ${c.id === card.id ? 'selected' : ''}>${escapeHtml(c.name.slice(0, 10))}</option>`
                                  )
                                  .join('')}
                              </select>`
                            : ''
                        }
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>

        <div style="display:flex;justify-content:flex-end;gap:6px;">
          <button type="button" class="btn btn-sm" data-action="edit-card" data-card="${escapeHtml(card.id)}">✏️ 카드 편집(별칭/뒷번호)</button>
          <button type="button" class="btn btn-sm" style="color:var(--red);" data-action="delete-card" data-card="${escapeHtml(card.id)}">삭제</button>
        </div>
      </div>
    `;
  }

  return `
    <article class="${boxClasses}" data-card-id="${escapeHtml(card.id)}">
      <div class="card-top-row">
        <div class="card-title-group">
          <span class="card-dot" style="background:${escapeHtml(card.color || '#2563eb')}"></span>
          <h2 class="card-name">${escapeHtml(card.name)}</h2>
          ${card.expiryBadge ? `<span class="badge badge-expiry">⚠️ ${escapeHtml(card.expiryBadge)}</span>` : ''}
        </div>
        <span class="issuer-label">${escapeHtml(card.issuer)}</span>
      </div>

      ${simBannerHtml}

      <div class="badges-row">
        <span class="badge ${giftBadgeClass}">${escapeHtml(card.giftCard?.badgeText || '상품권 확인')}</span>
        <span class="badge ${discountTrapClass}">${escapeHtml(card.traps?.discountBadgeText || '할인건 확인')}</span>
        <span class="badge badge-blue">${escapeHtml(card.traps?.utilityTaxBadge || '생활요금')}</span>
        <span class="badge badge-gray">${escapeHtml(card.statusBadge || '유지')}</span>
      </div>

      <p class="card-summary-text">${escapeHtml(card.summary)}</p>

      <div class="tier-seekbar-box">
        <div class="tier-header-line">
          <span class="tier-label">🎯 내 목표 실적 구간: ${escapeHtml(formatTierShort(targetTier, card.hasZeroTierBenefit))}</span>
          <label class="graduated-toggle">
            <input type="checkbox" data-action="toggle-graduated" data-card="${escapeHtml(card.id)}" ${cs.graduated ? 'checked' : ''} />
            이번 달 실적 졸업
          </label>
        </div>
        ${snapStepsHtml}
        ${spendGaugeHtml}
      </div>

      <div class="benefits-list">
        ${benefitsHtml}
      </div>

      <div class="card-footer-bar">
        <span style="font-size:0.73rem;color:var(--text-muted);">
          ${cs.memo ? `📌 ${escapeHtml(cs.memo.slice(0, 28))}${cs.memo.length > 28 ? '…' : ''}` : '상품권·약관주의·거래내역'}
        </span>
        <button type="button" class="text-link-btn" data-action="toggle-expand" data-card="${escapeHtml(card.id)}">
          ${isExpanded ? '상세 접기 ▲' : '상세 · 내역 보기 ▼'}
        </button>
      </div>

      ${detailHtml}
    </article>
  `;
}

/**
 * 모달 1: 엑셀 업로드 + 간편결제 건별 지정 + Gmail(방식 B) + 안드로이드 푸시(5번)
 */
function renderSyncModalHtml(cards, analysis) {
  const tab = uiState.syncTab;
  let bodyContent = '';

  if (tab === 'upload') {
    bodyContent = `
      <div class="form-field">
        <label>🔐 뱅크샐러드 내보내기 고정 비밀번호 (1회 저장 시 자동 복호화)</label>
        <input
          type="password"
          id="excel-pw-input"
          class="form-input"
          placeholder="비밀번호가 걸린 원본 .xlsx도 바로 풀립니다"
          value="${escapeHtml(cloudConfig.excelPassword || '')}"
        />
      </div>

      <div class="form-field">
        <label>⚙️ 업로드 시 반영 범위</label>
        <select id="excel-apply-mode" class="form-select">
          <option value="both" ${cloudConfig.applyMode === 'both' ? 'selected' : ''}>당월/전월 인정 실적 + 혜택 사용 카운터 모두 자동 반영 (추천)</option>
          <option value="spend_only" ${cloudConfig.applyMode === 'spend_only' ? 'selected' : ''}>인정 실적만 업데이트 (내 수동 혜택 카운터 유지)</option>
        </select>
      </div>

      <label class="upload-dropzone" for="banksalad-file-input">
        <div style="font-size:1.6rem;margin-bottom:6px;">📊</div>
        <div style="font-weight:800;font-size:0.92rem;color:#1e3a8a;">뱅크샐러드 엑셀(.xlsx / .zip) 선택 또는 드래그</div>
        <div style="font-size:0.76rem;color:#475569;margin-top:4px;">
          주 1회 또는 월초(2~3일)·월말(22~25일)에 올리시면 됩니다.<br/>
          ※ 개인 자산 시트(&lt;뱅샐현황&gt;)는 읽거나 저장하지 않고 &lt;가계부 내역&gt;만 분석합니다.
        </div>
        <input type="file" id="banksalad-file-input" accept=".xlsx,.xls,.zip" style="display:none;" />
      </label>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:var(--surface-subtle);padding:10px 12px;border-radius:10px;border:1px solid var(--border);font-size:0.77rem;">
        <span>최근 반영: <strong>${escapeHtml(appState.lastExcelSyncedAt || '없음')}</strong> (${(appState.storedTransactions || []).length}건)</span>
        ${PRIVATE_SEED_ROWS.length ? `<button type="button" class="btn btn-sm btn-soft" data-action="reload-seed">로컬 초기 데이터 재적용</button>` : ''}
      </div>
    `;
  } else if (tab === 'mapping') {
    const unmapped = analysis.unmappedMethods || [];
    const mappedEntries = Object.entries(appState.customMethodMap || {});
    const allSpTxs = analysis.simplePayTxs || [];
    const spMethods = Array.from(new Set(allSpTxs.map((t) => t.method)));
    const activeSpMethod =
      uiState.simplePayFilterMethod === 'ALL' || spMethods.includes(uiState.simplePayFilterMethod)
        ? uiState.simplePayFilterMethod
        : 'ALL';

    const spFiltered = allSpTxs
      .filter((t) => (activeSpMethod === 'ALL' ? true : t.method === activeSpMethod))
      .filter((t) => (uiState.simplePayUnassignedOnly ? !t.resolvedCardId : true))
      .slice(0, 80);

    const unassignedCount = allSpTxs.filter((t) => !t.resolvedCardId).length;
    const selectedCnt = uiState.selectedSimplePayKeys.size;

    bodyContent = `
      <div style="font-size:0.78rem;color:var(--text-sub);background:#eff6ff;border:1px solid #bfdbfe;padding:10px 12px;border-radius:10px;">
        💡 <strong>간편결제 전 카드 자유 배정 (특정 카드 고정 없음):</strong><br/>
        카카오페이·네이버페이·토스·페이코는 결제할 때마다 등록된 여러 카드 중 아무 카드나 선택해 결제하므로 기본 고정 카드를 두지 않습니다.<br/>
        • 아래 목록에서 <strong>건별로 실제 사용한 카드(${cards.length}종 전체 선택 가능)</strong>를 지정하거나, 여러 건을 체크해 원하는 카드로 <strong>일괄 배정</strong>할 수 있습니다.<br/>
        • <strong>[③ 실시간푸시]</strong>를 켜두면 카드사 승인 알림과 시간·금액을 대조해 그날 실제 결제한 카드로 자동 배정됩니다.
      </div>

      ${
        allSpTxs.length > 0
          ? `<div class="detail-box" style="background:#fff;">
              <h4>
                <span>💳 간편결제 내역 카드 자유 배정 (미배정 ${unassignedCount}건 / 개별지정 ${Object.keys(appState.txCardOverrides || {}).length}건)</span>
                <label class="graduated-toggle" style="font-size:0.71rem;">
                  <input type="checkbox" data-action="toggle-sp-unassigned" ${uiState.simplePayUnassignedOnly ? 'checked' : ''} />
                  미배정만 보기
                </label>
              </h4>

              <div class="chip-scroll" style="padding-top:2px;margin-bottom:8px;">
                <button type="button" class="preset-btn ${activeSpMethod === 'ALL' ? 'active' : ''}" data-action="filter-sp-method" data-method="ALL">전체 (${allSpTxs.length})</button>
                ${spMethods
                  .map(
                    (m) =>
                      `<button type="button" class="preset-btn ${m === activeSpMethod ? 'active' : ''}" data-action="filter-sp-method" data-method="${escapeHtml(m)}">${escapeHtml(m)}</button>`
                  )
                  .join('')}
              </div>

              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:var(--surface-subtle);padding:7px 9px;border-radius:8px;border:1px solid var(--border);margin-bottom:8px;">
                <button type="button" class="mini-act-btn" data-action="toggle-select-visible-sp">화면 목록 전체선택</button>
                <span style="font-size:0.73rem;font-weight:700;color:var(--text-sub);">선택 ${selectedCnt}건 →</span>
                <select id="batch-sp-card-select" class="form-select" style="font-size:0.75rem;padding:4px 7px;flex:1;min-width:150px;">
                  <option value="">일괄 배정할 카드 선택 (${cards.length}종 전체)...</option>
                  <option value="__clear__">🔄 미배정(초기화)으로 변경</option>
                  <option value="__ignore__">🚫 포인트/머니/계좌 (실적 제외)</option>
                  ${cards.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.issuer)})</option>`).join('')}
                </select>
                <button type="button" class="btn btn-primary btn-sm" data-action="apply-batch-sp-card">일괄 적용</button>
              </div>

              <div class="tx-mini-list" style="max-height:260px;">
                ${
                  spFiltered.length === 0
                    ? `<div style="padding:14px;text-align:center;font-size:0.76rem;color:var(--green);font-weight:700;">표시할 미배정 간편결제 내역이 없습니다.</div>`
                    : spFiltered
                        .map(
                          (tx) => `
                        <div class="tx-row">
                          <label style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;cursor:pointer;">
                            <input type="checkbox" data-action="check-sp-tx" data-txkey="${escapeHtml(tx.txKey)}" ${uiState.selectedSimplePayKeys.has(tx.txKey) ? 'checked' : ''} />
                            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;">
                              <strong>${escapeHtml(tx.date.slice(5))}</strong>
                              <span class="badge badge-gray" style="font-size:0.63rem;padding:1px 4px;">${escapeHtml(tx.method.replace(' 간편결제', ''))}</span>
                              ${escapeHtml(tx.merchant)}
                            </span>
                          </label>
                          <div style="display:flex;align-items:center;gap:6px;">
                            <strong style="white-space:nowrap;">${formatWon(tx.spend)}</strong>
                            <select class="form-select" style="font-size:0.72rem;padding:3px 5px;max-width:145px;" data-action="override-tx-card" data-txkey="${escapeHtml(tx.txKey)}">
                              <option value="" ${!tx.resolvedCardId && appState.txCardOverrides?.[tx.txKey] !== '__ignore__' ? 'selected' : ''}>미배정 (카드 선택)</option>
                              <option value="__ignore__" ${appState.txCardOverrides?.[tx.txKey] === '__ignore__' ? 'selected' : ''}>🚫 실적 제외</option>
                              ${cards
                                .map(
                                  (c) =>
                                    `<option value="${escapeHtml(c.id)}" ${tx.resolvedCardId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                                )
                                .join('')}
                            </select>
                          </div>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>`
          : ''
      }

      <div class="detail-box">
        <h4>(선택사항) 미배정 결제수단 기본 연결 규칙</h4>
        <div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:6px;">
          특정 간편결제를 한 카드로만 주로 쓰실 때만 선택하세요. 여러 카드를 번갈아 쓰는 간편결제는 <strong>[고정 안 함(건별 직접 선택)]</strong>으로 두시면 됩니다.
        </div>
        ${
          mappedEntries.length > 0
            ? `<div style="margin-bottom:8px;">
                ${mappedEntries
                  .map(([mName, cid]) => {
                    const cName =
                      cid === '__ignore__'
                        ? '실적 제외(무시)'
                        : cards.find((c) => c.id === cid)?.name || cid;
                    return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.77rem;padding:4px 0;border-bottom:1px dashed var(--border);">
                      <span><strong>${escapeHtml(mName)}</strong> → <strong style="color:var(--primary);">${escapeHtml(cName)}</strong></span>
                      <button type="button" class="mini-act-btn" data-action="remove-method-map" data-method="${escapeHtml(mName)}">고정 해제</button>
                    </div>`;
                  })
                  .join('')}
              </div>`
            : ''
        }
        ${unmapped
          .map(
            (u) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:5px 0;">
            <div style="font-size:0.77rem;">
              <strong>${escapeHtml(u.method)}</strong> <span style="color:var(--text-muted);">(${u.count}건 · 당월 ${formatWon(u.currentMonthAmount)})</span>
            </div>
            <select class="form-select" style="font-size:0.75rem;padding:5px 7px;max-width:215px;" data-action="map-method" data-method="${escapeHtml(u.method)}">
              <option value="">고정 안 함 (건별 자유 선택)</option>
              <option value="__ignore__">🚫 계좌/머니/포인트 (전체 제외)</option>
              ${cards.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>`
          )
          .join('')}
      </div>
    `;
  } else if (tab === 'diagnostics') {
    const diagAll = analysis.methodDiagnostics || [];
    const filterKey = uiState.diagFilter || 'all';
    const mappedRows = diagAll.filter((d) => d.status === 'mapped');
    const unmappedRows = diagAll.filter((d) => d.status === 'unmapped' || d.status === 'mixed');
    const ignoredRows = diagAll.filter((d) => d.status === 'ignored');
    const visibleRows =
      filterKey === 'unmapped'
        ? unmappedRows
        : filterKey === 'mapped'
          ? mappedRows
          : filterKey === 'ignored'
            ? ignoredRows
            : diagAll;

    bodyContent = `
      <div class="summary-strip" style="margin-bottom:0;">
        <div class="summary-tile">
          <div class="label">엑셀 결제수단 총계</div>
          <div class="val">${diagAll.length}종</div>
          <div class="sub">지출 총 ${analysis.totalRows.toLocaleString()}건 분석</div>
        </div>
        <div class="summary-tile">
          <div class="label">카드 매핑 완료</div>
          <div class="val" style="color:var(--green);">${mappedRows.length}종</div>
          <div class="sub">당월 ${formatWon(mappedRows.reduce((s, d) => s + d.currentMonthAmount, 0))}</div>
        </div>
        <div class="summary-tile">
          <div class="label">미배정 · 점검 필요</div>
          <div class="val" style="color:${unmappedRows.length > 0 ? 'var(--red)' : 'var(--green)'};">${unmappedRows.length}종</div>
          <div class="sub">통장/머니 제외 ${ignoredRows.length}종</div>
        </div>
      </div>

      <div class="chip-scroll" style="padding:2px 0;">
        <button type="button" class="preset-btn ${filterKey === 'all' ? 'active' : ''}" data-action="set-diag-filter" data-filter="all">전체 (${diagAll.length})</button>
        <button type="button" class="preset-btn ${filterKey === 'unmapped' ? 'active' : ''}" data-action="set-diag-filter" data-filter="unmapped">⚠️ 미배정 (${unmappedRows.length})</button>
        <button type="button" class="preset-btn ${filterKey === 'mapped' ? 'active' : ''}" data-action="set-diag-filter" data-filter="mapped">✅ 매핑됨 (${mappedRows.length})</button>
        <button type="button" class="preset-btn ${filterKey === 'ignored' ? 'active' : ''}" data-action="set-diag-filter" data-filter="ignored">⚪ 통장/제외 (${ignoredRows.length})</button>
      </div>

      <div style="overflow-x:auto;border:1px solid var(--border);border-radius:12px;background:#fff;">
        <table class="sangtech-table" style="font-size:0.75rem;">
          <thead>
            <tr>
              <th>엑셀 원본 결제수단</th>
              <th>매핑 상태 · 연결 카드</th>
              <th style="text-align:right;">당월(${escapeHtml(analysis.monthKey.slice(5))}월)</th>
              <th style="text-align:right;">전월(${escapeHtml(analysis.prevMonthKey.slice(5))}월)</th>
            </tr>
          </thead>
          <tbody>
            ${
              visibleRows.length === 0
                ? `<tr><td colspan="4" style="text-align:center;padding:18px;color:var(--text-muted);">표시할 결제수단이 없습니다.</td></tr>`
                : visibleRows
                    .map((d) => {
                      const cardNames = d.mappedCardIds
                        .map((id) => cards.find((c) => c.id === id)?.name || id)
                        .join(', ');
                      let statusHtml = '';
                      if (d.status === 'mapped') {
                        statusHtml = `<span class="badge badge-green">✅ ${escapeHtml(cardNames)}</span>`;
                      } else if (d.status === 'ignored') {
                        statusHtml = `<span class="badge badge-gray">⚪ 계좌/머니 제외</span>`;
                      } else if (d.status === 'mixed') {
                        statusHtml = `<div><span class="badge badge-amber">⚡ 부분배정 (미배정 ${d.unassignedCount}건)</span><div style="font-size:0.68rem;color:var(--text-muted);margin-top:2px;">${escapeHtml(cardNames)}</div></div>`;
                      } else {
                        statusHtml = `<select class="form-select" style="font-size:0.72rem;padding:3px 5px;max-width:170px;" data-action="map-method" data-method="${escapeHtml(d.method)}">
                          <option value="">⚠️ 미배정 (카드 선택)</option>
                          <option value="__ignore__">🚫 계좌/머니 제외</option>
                          ${cards.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
                        </select>`;
                      }
                      return `
                        <tr>
                          <td>
                            <strong>${escapeHtml(d.method)}</strong>
                            ${d.sampleMerchants.length ? `<div style="font-size:0.67rem;color:var(--text-muted);">${escapeHtml(d.sampleMerchants.join(', '))}</div>` : ''}
                          </td>
                          <td>${statusHtml}</td>
                          <td style="text-align:right;white-space:nowrap;">
                            <strong>${formatWon(d.currentMonthAmount)}</strong>
                            <div style="font-size:0.67rem;color:var(--text-muted);">${d.currentCount}건</div>
                          </td>
                          <td style="text-align:right;white-space:nowrap;">
                            ${formatWon(d.prevMonthAmount)}
                            <div style="font-size:0.67rem;color:var(--text-muted);">${d.prevCount}건</div>
                          </td>
                        </tr>`;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
      <div style="font-size:0.72rem;color:var(--text-muted);">
        💡 특정 카드의 금액·횟수가 실제 카드사 앱과 다를 때, 위 표에서 <strong>원본 결제수단명</strong>과 <strong>당월 건수·합계</strong>를 대조하면 누락 원인을 바로 찾을 수 있습니다.
      </div>
    `;
  } else if (tab === 'cloud') {
    bodyContent = `
      <div style="font-size:0.79rem;color:var(--text-sub);background:var(--green-bg);border:1px solid var(--green-border);padding:10px 12px;border-radius:10px;">
        <strong>☁️ 방식 B 통합 백엔드 (클라우드 동기화 + Gmail 무인 수신 + 안드로이드 푸시 수신)</strong><br/>
        공개 GitHub Pages에는 앱 화면만 올라가고, 모든 개인 카드 실적·내역은 내 Google Drive에만 비공개 저장됩니다.
      </div>

      <div class="form-field">
        <label>🔗 Google Apps Script 웹앱 URL</label>
        <input
          type="url"
          id="cloud-url-input"
          class="form-input"
          placeholder="https://script.google.com/macros/s/.../exec"
          value="${escapeHtml(cloudConfig.webAppUrl || '')}"
        />
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="form-field">
          <label>🔑 보안 토큰 (선택 · Code.gs와 동일)</label>
          <input
            type="password"
            id="cloud-token-input"
            class="form-input"
            placeholder="비워두면 생략"
            value="${escapeHtml(cloudConfig.secretToken || '')}"
          />
        </div>
        <div class="form-field">
          <label>🔐 뱅크샐러드 엑셀 고정 암호</label>
          <input
            type="password"
            id="cloud-pw-input"
            class="form-input"
            placeholder="내보내기 비밀번호"
            value="${escapeHtml(cloudConfig.excelPassword || '')}"
          />
        </div>
      </div>

      <label class="graduated-toggle" style="font-size:0.8rem;">
        <input type="checkbox" id="cloud-auto-gmail" ${cloudConfig.autoCheckGmailOnOpen ? 'checked' : ''} />
        앱을 열 때마다 Gmail 새 뱅크샐러드 엑셀 및 안드로이드 실시간 푸시 자동 반영
      </label>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" data-action="save-cloud-cfg">설정 저장 및 즉시 동기화</button>
        <button type="button" class="btn" data-action="copy-gas-code">📋 통합 Apps Script 코드 복사</button>
        <button type="button" class="btn btn-soft" data-action="copy-mobile-sync-link">📱 다른 기기(모바일) 원클릭 연결링크 복사</button>
      </div>

      <div class="detail-box">
        <h4>최초 1회 Google Apps Script 웹앱 배포 (3분)</h4>
        <ol class="caution-list" style="padding-left:18px;">
          <li>위 <strong>[통합 Apps Script 코드 복사]</strong> 클릭 → <code>script.google.com</code> [새 프로젝트]에 붙여넣고 저장</li>
          <li><strong>[배포 → 새 배포 → 유형: 웹 앱]</strong> (실행 주체: <strong>나</strong>, 액세스 권한: <strong>모든 사용자</strong>)</li>
          <li>발급된 URL을 위 칸에 붙여넣고 저장하면 Gmail 무인 수신 + 안드로이드 푸시 + 기기 동기화가 모두 활성화됩니다!</li>
        </ol>
      </div>
    `;
  } else {
    // tab === 'push' (5번 안드로이드 실시간 푸시 웹훅)
    const recentPushes = (appState.realtimePushTxs || []).slice(0, 15);
    bodyContent = `
      <div style="font-size:0.79rem;color:var(--text-sub);background:#eff6ff;border:1px solid #bfdbfe;padding:10px 12px;border-radius:10px;">
        <strong>📲 주중 실시간 결제 푸시 연동 (Android MacroDroid)</strong><br/>
        주 1회 뱅크샐러드 엑셀을 올리기 전 평일에도 카드 결제 푸시가 뜨는 즉시 실적과 혜택 카운터를 실시간 차감하며, <strong>카카오페이/네이버페이로 결제한 건의 실제 승인 카드까지 자동 역추적</strong>합니다!
      </div>

      <div class="detail-box">
        <h4>1분 테스트: 카드 승인 알림 문구 시뮬레이션</h4>
        <div style="display:flex;gap:6px;">
          <input
            type="text"
            id="sim-push-input"
            class="form-input"
            style="flex:1;font-size:0.78rem;"
            value="[KB국민체크] 유*기님 12/20 22:30 12,500원 스타벅스 승인"
          />
          <button type="button" class="btn btn-primary btn-sm" data-action="test-push-parse">즉시 반영 테스트</button>
        </div>
        <div style="font-size:0.71rem;color:var(--text-muted);margin-top:4px;">
          팁: 카드 편집에서 별칭에 카드번호 뒤 4자리(예: <code>9815</code>)를 추가해 두면 동일 카드사 내 여러 카드도 100% 구분됩니다.
        </div>
      </div>

      <div class="detail-box">
        <h4>
          <span>안드로이드 MacroDroid(무료) 1개 매크로 설정법</span>
          <button type="button" class="mini-act-btn" data-action="copy-macrodroid-body">JSON 본문 복사</button>
        </h4>
        <ol class="caution-list" style="padding-left:18px;">
          <li><strong>트리거:</strong> [알림 수신됨] → 카드사/은행 앱(KB스타알림, 신한SOL페이, 삼성, 롯데, 우리, 현대, 하나, 카뱅, MG, 우체국) 선택, 텍스트 포함: <code>원</code></li>
          <li><strong>액션:</strong> [웹사이트 열기 / HTTP 요청] → 메서드 <code>POST</code>, URL에 <strong>방식 B의 Google Apps Script 웹앱 URL</strong> 입력, 콘텐츠 유형 <code>text/plain</code></li>
          <li><strong>HTTP 본문(Body)에 아래 템플릿 붙여넣기:</strong></li>
        </ol>
        <div class="code-block" style="margin-top:6px;">${escapeHtml(MACRODROID_BODY_TEMPLATE)}</div>
      </div>

      <div class="detail-box">
        <h4>
          <span>최근 수신된 실시간 푸시 내역 (${recentPushes.length}건)</span>
          ${recentPushes.length ? `<button type="button" class="mini-act-btn" data-action="clear-push-txs">내역 비우기</button>` : ''}
        </h4>
        ${
          recentPushes.length === 0
            ? `<div style="font-size:0.74rem;color:var(--text-muted);">아직 수신된 실시간 푸시 내역이 없습니다. 위 테스트 버튼을 눌러 확인해 보세요!</div>`
            : `<div class="tx-mini-list">
                ${recentPushes
                  .map(
                    (p) => `
                  <div class="tx-row">
                    <div><strong>${escapeHtml(p.date.slice(5))} ${escapeHtml(p.time)}</strong> [${escapeHtml(p.method)}] ${escapeHtml(p.merchant)}</div>
                    <div style="font-weight:800;">${formatWon(-p.amount)}</div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;
  }

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>📊 뱅크샐러드 엑셀 · 클라우드 · 실시간 푸시</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">닫기 ✕</button>
        </div>
        <div class="modal-body">
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === 'upload' ? 'active' : ''}" data-action="set-sync-tab" data-tab="upload">① 엑셀업로드</button>
            <button type="button" class="tab-btn ${tab === 'mapping' ? 'active' : ''}" data-action="set-sync-tab" data-tab="mapping">간편결제매핑</button>
            <button type="button" class="tab-btn ${tab === 'diagnostics' ? 'active' : ''}" data-action="set-sync-tab" data-tab="diagnostics">📋 파싱진단</button>
            <button type="button" class="tab-btn ${tab === 'cloud' ? 'active' : ''}" data-action="set-sync-tab" data-tab="cloud">② Gmail(B)</button>
            <button type="button" class="tab-btn ${tab === 'push' ? 'active' : ''}" data-action="set-sync-tab" data-tab="push">③ 실시간푸시</button>
          </div>
          ${bodyContent}
        </div>
      </div>
    </div>
  `;
}

/**
 * 모달 2: [2번 기능] 놓친 혜택 · 결제방식 교정 코치
 */
function renderCoachModalHtml(cards, analysis) {
  const report = generateBenefitCoachInsights(
    appState.storedTransactions || [],
    cards,
    appState,
    analysis
  );

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>💡 당월(${escapeHtml(report.monthKey.slice(5))}월) 놓친 혜택 · 결제방식 교정 코치</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">닫기 ✕</button>
        </div>
        <div class="modal-body">
          <div style="background:linear-gradient(90deg,#eff6ff,#dbeafe);border:1px solid #93c5fd;padding:12px 14px;border-radius:12px;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:0.76rem;color:#1e3a8a;font-weight:700;">결제 경로·카드 교정 시 추가 절약 가능액</div>
              <div style="font-size:1.15rem;font-weight:800;color:#1d4ed8;">+${formatWon(report.totalPotentialGain)}</div>
            </div>
            ${
              (appState.dismissedCoachIds || []).length > 0
                ? `<button type="button" class="btn btn-sm" data-action="restore-coach-dismissed">숨긴 항목 복원</button>`
                : ''
            }
          </div>

          ${
            report.insights.length === 0
              ? `<div style="padding:24px;text-align:center;color:var(--green);font-weight:700;">🎉 현재 내역에서 감지된 혜택 누수나 교정 필요 항목이 없습니다!</div>`
              : report.insights
                  .map(
                    (ins) => `
                <div class="coach-card ${ins.severity}">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                    <div>
                      <span class="badge ${ins.severity === 'high' ? 'badge-red' : 'badge-blue'}">
                        ${ins.gainWon > 0 ? `+${formatWon(ins.gainWon)} 이득 가능` : '결제방식 점검'}
                      </span>
                      <strong style="font-size:0.86rem;margin-left:4px;">${escapeHtml(ins.date.slice(5))} ${escapeHtml(ins.merchant)} (${formatWon(ins.spend)})</strong>
                    </div>
                    <button type="button" class="mini-act-btn" data-action="dismiss-coach" data-id="${escapeHtml(ins.id)}">확인 ✓</button>
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:0.75rem;color:var(--text-muted);">
                    <span>기록된 결제수단: <strong>${escapeHtml(ins.usedLabel)}</strong></span>
                    ${
                      ins.isSimplePay && ins.txKey
                        ? `<select class="form-select" style="font-size:0.72rem;padding:3px 6px;max-width:185px;" data-action="override-tx-card" data-txkey="${escapeHtml(ins.txKey)}">
                            <option value="">이 건 실제 결제카드 선택...</option>
                            <option value="__ignore__">🚫 포인트/머니(실적 제외)</option>
                            ${cards
                              .map(
                                (c) =>
                                  `<option value="${escapeHtml(c.id)}" ${ins.usedCardId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                              )
                              .join('')}
                          </select>`
                        : ''
                    }
                  </div>
                  <div style="font-size:0.82rem;font-weight:800;color:var(--primary);">${escapeHtml(ins.title)}</div>
                  <div style="font-size:0.76rem;color:var(--text-sub);">${escapeHtml(ins.advice)}</div>
                </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    </div>
  `;
}

/**
 * 모달 3: [4번 기능] 월말 상테크 5만원권 필요 장수 원클릭 계산표
 */
function renderSangtechModalHtml(cards, analysis) {
  const plan = generateSangtechPlan(cards, appState, analysis, uiState.sangtechUnitPrice);

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>🎁 월말 상테크 상품권 구매 장수 계산기</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">닫기 ✕</button>
        </div>
        <div class="modal-body">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;background:var(--surface-subtle);padding:10px 12px;border-radius:12px;border:1px solid var(--border);">
            <span style="font-size:0.8rem;font-weight:800;">5만원권 구매 단가 기준:</span>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${[46550, 46500, 46300, 46050]
                .map(
                  (p) =>
                    `<button type="button" class="preset-btn ${plan.unitPrice === p ? 'active' : ''}" data-action="set-sangtech-price" data-price="${p}">${p.toLocaleString()}원</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="summary-strip" style="margin-bottom:0;">
            <div class="summary-tile">
              <div class="label">추가 필요 장수</div>
              <div class="val" style="color:var(--primary);">${plan.totalSheets}장</div>
              <div class="sub">액면가 ${formatWon(plan.totalFaceValue)}</div>
            </div>
            <div class="summary-tile">
              <div class="label">총 결제 필요액</div>
              <div class="val">${formatWon(plan.totalPurchaseCost)}</div>
              <div class="sub">단가 ${formatWon(plan.unitPrice)}</div>
            </div>
            <div class="summary-tile">
              <div class="label">92% 환급 시 손익</div>
              <div class="val" style="color:${plan.estNetCashoutAt92Pct >= 0 ? 'var(--green)' : 'var(--red)'};">
                ${plan.estNetCashoutAt92Pct >= 0 ? '+' : ''}${formatWon(plan.estNetCashoutAt92Pct)}
              </div>
              <div class="sub">8% 수수료 가정 참고치</div>
            </div>
          </div>

          ${
            plan.issuerWarnings.length > 0
              ? `<div class="detail-box">
                  <h4>카드사별 신용카드 상품권 월 100만원 통합한도 점검 (당월 기결제 + 추가분)</h4>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    ${plan.issuerWarnings
                      .map(
                        (w) =>
                          `<span class="badge ${w.overLimit ? 'badge-red' : 'badge-green'}">${escapeHtml(w.issuer)}: ${formatWon(w.totalCreditGiftSpend)} / 100만 ${w.overLimit ? '⚠️ 한도초과 주의' : '✓'}</span>`
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }

          <div style="overflow-x:auto;">
            <table class="sangtech-table">
              <thead>
                <tr>
                  <th>상품권 실적O 카드</th>
                  <th>목표 / 현재인정</th>
                  <th>부족 실적</th>
                  <th>5만원권 구매</th>
                </tr>
              </thead>
              <tbody>
                ${plan.items
                  .map(
                    (it) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(it.cardName)}</strong><br/>
                      <span style="font-size:0.69rem;color:var(--text-muted);">${it.isCheckCard ? '체크(100만 한도 무관)' : escapeHtml(it.issuer)}</span>
                    </td>
                    <td>${formatTierShort(it.targetTier)} / ${formatWon(it.effectiveRecognized)}</td>
                    <td style="font-weight:800;color:${it.shortfall > 0 ? 'var(--red)' : 'var(--green)'};">
                      ${it.shortfall > 0 ? formatWon(it.shortfall) : '달성 완료 ✓'}
                    </td>
                    <td style="font-weight:800;color:var(--primary);">
                      ${it.sheetsNeeded > 0 ? `${it.sheetsNeeded}장 (${formatWon(it.purchaseCost)})` : '-'}
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 모달 4: [3번 기능] 신한 더모아(01/27 만료) 졸업 대비 2027.02~ 자동 재배치 플래너
 */
function renderTheMoreModalHtml() {
  const plan = generatePostTheMorePlan(appState.storedTransactions || []);

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>⏳ 신한 더모아(01/27 만료) 졸업 · 14종 재배치 플랜</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">닫기 ✕</button>
        </div>
        <div class="modal-body">
          <div style="background:#fff1f2;border:1px solid #fecdd3;padding:11px 13px;border-radius:12px;font-size:0.79rem;color:#9f1239;">
            <strong>⚠️ ${escapeHtml(plan.daysLeftNote)}</strong><br/>
            실제 엑셀 분석(${escapeHtml(plan.sampleLabel)}): 월 지출 <strong>${formatWon(plan.totalSpend)}</strong> · 추정 적립 약 <strong>${plan.totalPoints.toLocaleString()}P</strong>
          </div>

          <div style="display:flex;flex-direction:column;gap:9px;">
            ${plan.migrationRoutes
              .map(
                (r) => `
              <div class="coach-card">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px;">
                  <strong style="font-size:0.86rem;">${escapeHtml(r.category)}</strong>
                  <span class="badge badge-gray">현재: ${escapeHtml(r.currentStat)}</span>
                </div>
                <div style="font-size:0.81rem;font-weight:800;color:var(--primary);">
                  ➡️ 대체 1순위: ${escapeHtml(r.nextCard)}
                </div>
                <div style="font-size:0.76rem;font-weight:700;color:var(--green);">
                  예상 방어 혜택: ${escapeHtml(r.nextBenefit)}
                </div>
                <div style="font-size:0.75rem;color:var(--text-sub);">${escapeHtml(r.action)}</div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 모달 5: [1번 기능] PIN 잠금 & GitHub Pages + 방식 B 결합 배포 안내
 */
function renderSecurityModalHtml() {
  const hasPin = Boolean(cloudConfig.pinHash);

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>🔒 모바일 PIN 잠금 & GitHub Pages 배포 가이드</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">닫기 ✕</button>
        </div>
        <div class="modal-body">
          <div class="detail-box" style="background:#fff;">
            <h4>🔐 대시보드 접속 PIN 잠금 (${hasPin ? '🟢 설정됨' : '미설정'})</h4>
            <div style="font-size:0.76rem;color:var(--text-sub);margin-bottom:8px;">
              공개 GitHub Pages 주소(<code>github.io</code>)로 배포하더라도 본인만 화면을 열 수 있도록 PIN 번호로 보호합니다. (내 스마트폰에서는 30일간 자동 잠금해제 유지 가능)
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <input type="password" inputmode="numeric" id="new-pin-input" class="form-input" style="flex:1;" placeholder="4~8자리 숫자 PIN 입력" />
              <button type="button" class="btn btn-primary btn-sm" data-action="save-pin">PIN 설정/변경</button>
              ${hasPin ? `<button type="button" class="btn btn-sm" style="color:var(--red);" data-action="clear-pin">잠금 해제</button>` : ''}
            </div>
          </div>

          <div class="detail-box">
            <h4>🚀 GitHub Pages(무료 앱 호스팅) + 방식 B(Google Drive 비공개 DB) 구조</h4>
            <ul class="caution-list">
              <li><strong>완벽한 개인정보 분리:</strong> 공개 GitHub 저장소에는 카드 약관 마스터 화면만 올라가며(<code>.gitignore</code>로 개인 거래 데이터 커밋 원천 차단), 실제 지출·체크 데이터는 <strong>방식 B(내 Google Drive)</strong>에만 안전하게 저장됩니다.</li>
              <li><strong>자동 배포 워크플로우 내장 완료:</strong> <code>.github/workflows/deploy.yml</code>이 이미 구성되어 있어 GitHub에 새 저장소를 만들고 푸시한 뒤, GitHub 저장소 <strong>Settings → Pages → Source: [GitHub Actions]</strong>만 선택하면 1분 만에 모바일 앱 주소가 발급됩니다.</li>
              <li>발급된 주소를 안드로이드 크롬에서 열고 <strong>[홈 화면에 추가]</strong>를 누르면 전체화면 앱으로 설치됩니다!</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCardEditorModalHtml(cards) {
  const editing = uiState.editingCardId
    ? cards.find((c) => c.id === uiState.editingCardId)
    : null;

  const tiersStr = editing
    ? (editing.tiers || [0, 300000]).map((t) => Math.round(t / 10000)).join(', ')
    : '0, 30';
  const aliasesStr = editing ? (editing.aliases || []).join(', ') : '';
  const giftStatus = editing?.giftCard?.status || 'no';
  const discInc = editing ? editing.traps?.discountedSpendIncluded !== false : true;

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>${editing ? '✏️ 보유 카드 편집' : '➕ 신규 보유 카드 추가'}</h3>
          <button type="button" class="btn btn-sm" data-action="close-modal">닫기 ✕</button>
        </div>
        <form id="card-editor-form" class="modal-body">
          <div style="display:grid;grid-template-columns:2fr 1fr;gap:8px;">
            <div class="form-field">
              <label>카드명 *</label>
              <input type="text" name="name" class="form-input" required value="${escapeHtml(editing?.name || '')}" placeholder="예: 신한 Mr.Life" />
            </div>
            <div class="form-field">
              <label>카드사 *</label>
              <input type="text" name="issuer" class="form-input" required value="${escapeHtml(editing?.issuer || '')}" placeholder="예: 신한카드" />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
            <div class="form-field">
              <label>실적 구간 (만원 단위)</label>
              <input type="text" name="tiers" class="form-input" value="${escapeHtml(tiersStr)}" placeholder="0, 30, 50" />
            </div>
            <div class="form-field">
              <label>만료 표시 배지</label>
              <input type="text" name="expiryBadge" class="form-input" value="${escapeHtml(editing?.expiryBadge || '')}" placeholder="예: 01/27 만료" />
            </div>
            <div class="form-field">
              <label>상태 배지</label>
              <input type="text" name="statusBadge" class="form-input" value="${escapeHtml(editing?.statusBadge || '발급중 (유지)')}" />
            </div>
          </div>

          <div class="form-field">
            <label>뱅크샐러드 결제수단 별칭 & 푸시용 카드 뒷번호 4자리 (쉼표 구분)</label>
            <input type="text" name="aliases" class="form-input" value="${escapeHtml(aliasesStr)}" placeholder="예: 신한카드 Mr.Life, 9815" />
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div class="form-field">
              <label>상품권 전월실적 인정 여부</label>
              <select name="giftStatus" class="form-select">
                <option value="yes" ${giftStatus === 'yes' ? 'selected' : ''}>🟢 상품권 실적 인정 (O)</option>
                <option value="conditional" ${giftStatus === 'conditional' ? 'selected' : ''}>🟡 조건부 인정</option>
                <option value="no" ${giftStatus === 'no' ? 'selected' : ''}>🔴 상품권 실적 제외 (X)</option>
              </select>
            </div>
            <div class="form-field">
              <label>할인/적립 적용건 실적 포함 여부</label>
              <select name="discountedIncluded" class="form-select">
                <option value="yes" ${discInc ? 'selected' : ''}>✅ 할인건 실적포함</option>
                <option value="no" ${!discInc ? 'selected' : ''}>⛔ 할인건 실적제외</option>
              </select>
            </div>
          </div>

          <div class="form-field">
            <label>핵심 혜택 한줄 요약 *</label>
            <input type="text" name="summary" class="form-input" required value="${escapeHtml(editing?.summary || '')}" placeholder="예: 공과금 10%, 마트/주유/병원 10% 할인" />
          </div>

          ${
            !editing
              ? `<div class="detail-box">
                  <h4>대표 추적 혜택 1개 빠른 등록</h4>
                  <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:6px;">
                    <input type="text" name="bTitle" class="form-input" placeholder="혜택명 (예: 공과금 10% 할인)" />
                    <select name="bType" class="form-select">
                      <option value="amount">금액한도(원)</option>
                      <option value="count">횟수한도(회)</option>
                    </select>
                    <input type="number" name="bLimit" class="form-input" placeholder="월 한도 (예: 10000)" />
                  </div>
                  <input type="text" name="bKeywords" class="form-input" style="margin-top:6px;" placeholder="검색/엑셀 매칭 키워드 (쉼표 구분: 전기요금, 도시가스)" />
                </div>`
              : ''
          }

          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn" data-action="close-modal">취소</button>
            <button type="submit" class="btn btn-primary">${editing ? '변경사항 저장' : '카드 추가하기'}</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderPinLockScreenHtml() {
  return `
    <div class="pin-lock-screen">
      <form id="pin-unlock-form" class="pin-card">
        <div style="font-size:2rem;margin-bottom:6px;">🔒</div>
        <h2 style="margin:0 0 6px;font-size:1.15rem;font-weight:800;">내 카드 혜택 대시보드</h2>
        <p style="margin:0 0 16px;font-size:0.8rem;color:var(--text-sub);">설정하신 PIN 번호를 입력해 잠금을 해제하세요.</p>
        <input
          type="password"
          inputmode="numeric"
          id="unlock-pin-input"
          class="form-input"
          style="width:100%;text-align:center;font-size:1.2rem;letter-spacing:0.3em;margin-bottom:10px;"
          placeholder="••••"
          autofocus
        />
        <label class="graduated-toggle" style="justify-content:center;margin-bottom:14px;">
          <input type="checkbox" id="remember-pin-30d" checked />
          이 스마트폰/PC에서 30일간 자동 잠금해제 유지
        </label>
        <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">잠금 해제</button>
      </form>
    </div>
  `;
}

function renderApp() {
  const root = document.getElementById('app');
  if (!root) return;

  if (!uiState.isUnlocked) {
    root.innerHTML = renderPinLockScreenHtml();
    const form = document.getElementById('pin-unlock-form');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('unlock-pin-input')?.value || '';
      if (simplePinHash(val) === cloudConfig.pinHash) {
        uiState.isUnlocked = true;
        const remember = document.getElementById('remember-pin-30d')?.checked;
        localStorage.setItem(
          PIN_UNLOCK_KEY,
          String(Date.now() + (remember ? 30 * 86400 * 1000 : 12 * 3600 * 1000))
        );
        renderApp();
      } else {
        showToast('❌ PIN 번호가 일치하지 않습니다.');
      }
    });
    return;
  }

  const cards = getAllActiveCards();
  const analysis = analyzeBanksaladTransactions(
    appState.storedTransactions || [],
    cards,
    appState
  );
  uiState.lastAnalysis = analysis;

  const coachReport = generateBenefitCoachInsights(
    appState.storedTransactions || [],
    cards,
    appState,
    analysis
  );
  const sangtechPlan = generateSangtechPlan(
    cards,
    appState,
    analysis,
    uiState.sangtechUnitPrice
  );

  const filtered = getFilteredAndSortedCards(cards);
  const isSimActive = Boolean(uiState.searchQuery.trim() || uiState.paymentAmount > 0);
  const allExpanded =
    filtered.length > 0 && filtered.every((item) => uiState.expandedCards.has(item.card.id));

  let activeCardCount = 0;
  let needMoreSpendCount = 0;
  let totalShortfallWon = 0;

  for (const c of cards) {
    const cs = appState.cardStates[c.id] || {};
    const tier = typeof cs.targetTier === 'number' ? cs.targetTier : c.defaultTargetTier;
    if (tier > 0 || c.hasZeroTierBenefit) activeCardCount++;
    if (tier > 0 && !cs.graduated) {
      const eff = Number(cs.currentRecognizedSpend || 0) + Number(cs.manualSpendDelta || 0);
      if (eff < tier) {
        needMoreSpendCount++;
        totalShortfallWon += tier - eff;
      }
    }
  }

  const unassignedSpCurMonth = (analysis.simplePayTxs || []).filter(
    (t) => !t.resolvedCardId && (t.date || '').startsWith(analysis.monthKey)
  );
  const unassignedSpSum = unassignedSpCurMonth.reduce((acc, t) => acc + t.spend, 0);
  const unmappedNonSpCurMonth = (analysis.unmappedMethods || []).filter(
    (u) => !u.method.includes('간편결제') && u.currentMonthAmount !== 0
  );
  const unmappedNonSpSum = unmappedNonSpCurMonth.reduce((acc, u) => acc + u.currentMonthAmount, 0);
  const hasUnassignedBanner = unassignedSpCurMonth.length > 0 || unmappedNonSpCurMonth.length > 0;

  const { monthKey, dateKey } = getDateKeys(new Date());

  root.innerHTML = `
    <div class="app-shell">
      <header class="top-header">
        <div class="brand-group">
          <h1>💳 내 보유 카드 ${cards.length}종 혜택 · 실적</h1>
          <div class="brand-meta">
            <span>기준: ${escapeHtml(monthKey)}월 (오늘 ${escapeHtml(dateKey.slice(5))}) · 공식약관 교차검증</span>
            <span id="sync-status-pill" class="sync-pill ${uiState.syncStatusKind}">${escapeHtml(uiState.syncStatusText)}</span>
          </div>
        </div>
        <div class="header-actions">
          ${cloudConfig.webAppUrl ? `<button type="button" class="btn btn-soft btn-sm" data-action="manual-cloud-sync">🔄 동기화</button>` : ''}
          <button type="button" class="btn btn-primary" data-action="open-sync-modal">📊 엑셀 · 자동화</button>
          <button type="button" class="btn" data-action="open-add-card">＋ 카드</button>
        </div>
      </header>

      <section class="summary-strip">
        <div class="summary-tile">
          <div class="label">이번 달 활성 카드</div>
          <div class="val">${activeCardCount} <span style="font-size:0.78rem;font-weight:600;color:var(--text-muted);">/ ${cards.length}장</span></div>
          <div class="sub">상품권O ${cards.filter((c) => c.giftCard?.status !== 'no').length}장 · 간편결제 자유선택</div>
        </div>
        <div class="summary-tile">
          <div class="label">당월 목표 미달성</div>
          <div class="val" style="color:${needMoreSpendCount > 0 ? 'var(--primary)' : 'var(--green)'};">${needMoreSpendCount === 0 ? '전부 졸업!' : `${needMoreSpendCount}장 남음`}</div>
          <div class="sub">${needMoreSpendCount > 0 ? `합계 ${formatWon(totalShortfallWon)} 부족` : '이번 달 목표 달성 완료'}</div>
        </div>
        <div class="summary-tile" style="cursor:pointer;" data-action="open-sync-modal">
          <div class="label">데이터 · 실시간푸시</div>
          <div class="val" style="font-size:0.86rem;">${appState.lastExcelSyncedAt ? '✅ 반영됨' : appState.realtimePushTxs?.length ? '📲 푸시 연동' : '연동 대기중'}</div>
          <div class="sub">${escapeHtml(appState.lastExcelSyncedAt || (cloudConfig.webAppUrl ? 'Google Drive 연결됨' : '터치하여 Drive/엑셀 연동'))}</div>
        </div>
      </section>

      <section class="strategy-strip">
        <button type="button" class="strategy-btn" data-action="open-modal" data-modal="coach">
          <div class="s-top"><span>💡 혜택 교정 코치</span><span class="badge ${coachReport.insights.length ? 'badge-red' : 'badge-green'}">${coachReport.insights.length}건</span></div>
          <div class="s-sub">${coachReport.totalPotentialGain > 0 ? `+${formatWon(coachReport.totalPotentialGain)} 절약 포인트` : '누수 없음 ✓'}</div>
        </button>
        <button type="button" class="strategy-btn" data-action="open-modal" data-modal="sangtech">
          <div class="s-top"><span>🎁 상테크 계산기</span><span class="badge badge-blue">${sangtechPlan.totalSheets}장</span></div>
          <div class="s-sub">${sangtechPlan.totalSheets > 0 ? `5만원권 ${sangtechPlan.totalSheets}장 필요` : '상테크 카드 졸업 ✓'}</div>
        </button>
        <button type="button" class="strategy-btn" data-action="open-modal" data-modal="themore">
          <div class="s-top"><span>⏳ 더모아 졸업플랜</span><span class="badge badge-amber">01/27</span></div>
          <div class="s-sub">2027.02~ 14종 재배치</div>
        </button>
        <button type="button" class="strategy-btn" data-action="open-modal" data-modal="security">
          <div class="s-top"><span>🔒 PIN · GitHub</span><span class="badge badge-gray">${cloudConfig.pinHash ? '잠금ON' : '배포안내'}</span></div>
          <div class="s-sub">모바일 앱 설치 · 보안</div>
        </button>
      </section>

      <section class="control-panel">
        <div class="search-row">
          <div class="search-input-wrap">
            <span class="icon">🔍</span>
            <input
              type="search"
              id="benefit-search-input"
              class="search-input"
              placeholder="카드명, 쿠팡, CGV, 아웃백, 빕스, 올리브영, 전기차, 상품권, 지방세 검색"
              value="${escapeHtml(uiState.searchQuery)}"
            />
            ${uiState.searchQuery ? `<button type="button" class="clear-btn" data-action="clear-search">✕</button>` : ''}
          </div>
        </div>

        <div class="chip-scroll">
          ${CATEGORY_FILTERS.map(
            (f) => `
            <button
              type="button"
              class="filter-chip ${uiState.selectedCategory === f.id ? 'active' : ''}"
              data-action="select-category"
              data-cat="${escapeHtml(f.id)}"
            >${escapeHtml(f.label)}${f.id === 'all' ? ` ${cards.length}` : ''}</button>`
          ).join('')}
        </div>

        <div class="calc-bar">
          <div class="calc-input-group">
            <span>💰 예상 결제액</span>
            <input
              type="text"
              inputmode="numeric"
              id="payment-amount-input"
              class="calc-input"
              placeholder="금액 입력 시 혜택 1위 자동계산"
              value="${uiState.paymentAmount > 0 ? uiState.paymentAmount.toLocaleString('ko-KR') : ''}"
            />
            <span>원</span>
            ${uiState.paymentAmount > 0 ? `<button type="button" class="mini-act-btn" data-action="set-amount" data-amt="0">✕</button>` : ''}
          </div>
          <div class="calc-presets">
            ${[5999, 15000, 30000, 50000, 100000]
              .map(
                (p) => `
              <button
                type="button"
                class="preset-btn ${uiState.paymentAmount === p ? 'active' : ''}"
                data-action="set-amount"
                data-amt="${p}"
              >${p === 5999 ? '5,999원' : `${p / 10000}만`}</button>`
              )
              .join('')}
          </div>
        </div>
      </section>

      <section class="quick-finder">
        <button type="button" class="quick-finder-header" data-action="toggle-quick-finder">
          <span>⚡ 목적별 지금 쓸 1순위 카드 빠른 찾기 (잔여 한도 실시간 반영)</span>
          <span>${uiState.quickFinderOpen ? '▲' : '▼'}</span>
        </button>
        ${
          uiState.quickFinderOpen
            ? `<div class="quick-grid">
                ${QUICK_SCENARIOS.map((sc) => {
                  const top = findTopCardForScenario(cards, sc);
                  return `
                    <button type="button" class="quick-btn" data-action="apply-scenario" data-query="${escapeHtml(sc.query)}" data-amt="${sc.sampleAmount}">
                      <span class="q-title">${sc.icon} ${escapeHtml(sc.label)}</span>
                      <span class="q-best">${top ? `1순위: ${escapeHtml(top.card.name)}` : '한도 확인 필요'}</span>
                    </button>
                  `;
                }).join('')}
              </div>`
            : ''
        }
      </section>

      ${
        hasUnassignedBanner
          ? `<div style="margin-bottom:10px;padding:9px 12px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:0.77rem;color:#92400e;">
              <span>⚠️ <strong>당월 미배정 내역 발견:</strong>
                ${unassignedSpCurMonth.length > 0 ? ` 간편결제 ${unassignedSpCurMonth.length}건 (${formatWon(unassignedSpSum)})` : ''}
                ${unassignedSpCurMonth.length > 0 && unmappedNonSpCurMonth.length > 0 ? ' · ' : ''}
                ${unmappedNonSpCurMonth.length > 0 ? ` 미매핑 결제수단 ${unmappedNonSpCurMonth.length}종 (${unmappedNonSpCurMonth.map((u) => escapeHtml(u.method)).join(', ')} · ${formatWon(unmappedNonSpSum)})` : ''}
                — 실제 카드를 연결하면 실적·횟수가 정확히 합산됩니다.
              </span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-sm" style="background:#fff;border-color:#f59e0b;color:#b45309;" data-action="open-sp-mapping">카드 배정 →</button>
                <button type="button" class="btn btn-sm" style="background:#fff;border-color:#d97706;color:#92400e;" data-action="open-diagnostics">📋 파싱진단</button>
              </div>
            </div>`
          : ''
      }

      <div class="list-toolbar">
        <span>${isSimActive ? `🎯 실시간 추천순 정렬됨 (${filtered.length}개 카드)` : `전체 ${filtered.length}개 카드`}</span>
        <div style="display:flex;gap:10px;">
          <button type="button" class="text-link-btn" data-action="open-diagnostics" style="color:var(--primary);">📋 파싱진단</button>
          <button type="button" class="text-link-btn" data-action="reset-month-confirm" style="color:var(--text-sub);">월간 체크 초기화</button>
          <button type="button" class="text-link-btn" data-action="toggle-expand-all">
            ${allExpanded ? '모두 접기' : '모두 펼치기'}
          </button>
        </div>
      </div>

      <main class="cards-grid">
        ${
          filtered.length === 0
            ? `<div style="grid-column:1/-1;background:#fff;padding:32px;text-align:center;border-radius:16px;border:1px solid var(--border);color:var(--text-sub);">
                조건에 맞는 카드가 없습니다. 검색어나 필터를 초기화해 보세요.
              </div>`
            : filtered.map((item, idx) => renderCardHtml(item, idx, isSimActive, cards)).join('')
        }
      </main>
    </div>

    ${uiState.activeModal === 'sync' ? renderSyncModalHtml(cards, analysis) : ''}
    ${uiState.activeModal === 'coach' ? renderCoachModalHtml(cards, analysis) : ''}
    ${uiState.activeModal === 'sangtech' ? renderSangtechModalHtml(cards, analysis) : ''}
    ${uiState.activeModal === 'themore' ? renderTheMoreModalHtml() : ''}
    ${uiState.activeModal === 'security' ? renderSecurityModalHtml() : ''}
    ${uiState.activeModal === 'addCard' || uiState.activeModal === 'editCard' ? renderCardEditorModalHtml(cards) : ''}
  `;

  bindDynamicInputs();
}

function bindDynamicInputs() {
  const searchInput = document.getElementById('benefit-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      uiState.searchQuery = e.target.value;
      renderApp();
      const nextEl = document.getElementById('benefit-search-input');
      if (nextEl) {
        nextEl.focus();
        nextEl.setSelectionRange(pos, pos);
      }
    });
  }

  const amtInput = document.getElementById('payment-amount-input');
  if (amtInput) {
    amtInput.addEventListener('input', (e) => {
      const digits = e.target.value.replace(/[^\d]/g, '');
      uiState.paymentAmount = digits ? Number(digits) : 0;
      renderApp();
      const nextEl = document.getElementById('payment-amount-input');
      if (nextEl) {
        nextEl.focus();
        const len = nextEl.value.length;
        nextEl.setSelectionRange(len, len);
      }
    });
  }

  const fileInput = document.getElementById('banksalad-file-input');
  if (fileInput) {
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const pw = document.getElementById('excel-pw-input')?.value || '';
      const mode = document.getElementById('excel-apply-mode')?.value || 'both';
      await handleDirectFileUpload(file, pw, mode);
    });
  }

  const dropzone = document.querySelector('.upload-dropzone');
  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = '#2563eb';
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.style.borderColor = '#93c5fd';
    });
    dropzone.addEventListener('drop', async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const pw = document.getElementById('excel-pw-input')?.value || '';
      const mode = document.getElementById('excel-apply-mode')?.value || 'both';
      await handleDirectFileUpload(file, pw, mode);
    });
  }

  const editorForm = document.getElementById('card-editor-form');
  if (editorForm) {
    editorForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(editorForm);
      const name = String(fd.get('name') || '').trim();
      const issuer = String(fd.get('issuer') || '').trim();
      const summary = String(fd.get('summary') || '').trim();
      const expiryBadge = String(fd.get('expiryBadge') || '').trim();
      const statusBadge = String(fd.get('statusBadge') || '발급중 (유지)').trim();
      const tiersRaw = String(fd.get('tiers') || '0, 30')
        .split(',')
        .map((s) => Math.round(Number(s.trim()) * 10000))
        .filter((n) => !Number.isNaN(n) && n >= 0);
      const tiers = Array.from(new Set([0, ...tiersRaw])).sort((a, b) => a - b);
      const aliases = String(fd.get('aliases') || name)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const giftStatus = String(fd.get('giftStatus') || 'no');
      const discInc = fd.get('discountedIncluded') === 'yes';

      const giftBadgeMap = {
        yes: '상품권 실적 O',
        conditional: '상품권 조건부',
        no: '상품권 실적 X'
      };

      if (uiState.editingCardId) {
        const id = uiState.editingCardId;
        const customIdx = (appState.customCards || []).findIndex((c) => c.id === id);
        const patch = {
          name,
          issuer,
          summary,
          expiryBadge,
          statusBadge,
          tiers,
          aliases,
          giftCard: {
            status: giftStatus,
            badgeText: giftBadgeMap[giftStatus],
            countGiftCardInParser: giftStatus !== 'no'
          },
          traps: {
            discountedSpendIncluded: discInc,
            discountBadgeText: discInc ? '✅ 할인건 실적포함' : '⛔ 할인건 실적제외'
          }
        };

        if (customIdx !== -1) {
          appState.customCards[customIdx] = {
            ...appState.customCards[customIdx],
            ...patch,
            giftCard: { ...appState.customCards[customIdx].giftCard, ...patch.giftCard },
            traps: { ...appState.customCards[customIdx].traps, ...patch.traps }
          };
        } else {
          if (!appState.cardOverrides) appState.cardOverrides = {};
          appState.cardOverrides[id] = patch;
        }
        showToast('카드 정보가 수정되었습니다.');
      } else {
        const newId = `custom-${Date.now()}`;
        const defaultTier = tiers[tiers.length - 1] || 0;
        const benefits = [];
        const bTitle = String(fd.get('bTitle') || '').trim();
        if (bTitle) {
          const bType = String(fd.get('bType') || 'amount');
          const bLimit = Number(fd.get('bLimit') || (bType === 'count' ? 1 : 10000));
          const bKeywords = String(fd.get('bKeywords') || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const limitByTier = {};
          for (const t of tiers) limitByTier[t] = t === 0 && tiers.length > 1 ? 0 : bLimit;
          benefits.push({
            id: `${newId}-b1`,
            title: bTitle,
            desc: '사용자 추가 혜택',
            type: bType,
            period: 'monthly',
            unit: bType === 'count' ? '회' : '원',
            minTier: tiers.length > 1 ? tiers[1] : 0,
            limitByTier,
            keywords: bKeywords,
            calcRule:
              bType === 'count'
                ? { type: 'fixed', amount: 3000, minPayment: 0 }
                : { type: 'percent', rate: 0.1, minPayment: 0 }
          });
        }

        const newCard = {
          id: newId,
          name,
          issuer,
          color: '#3b82f6',
          statusBadge,
          expiryBadge,
          isCheckCard: false,
          isGulbi: false,
          aliases: aliases.length ? aliases : [name],
          categories: giftStatus !== 'no' ? ['gift_ok'] : [],
          tiers,
          defaultTargetTier: defaultTier,
          hasZeroTierBenefit: tiers.length === 1,
          summary,
          giftCard: {
            status: giftStatus,
            badgeText: giftBadgeMap[giftStatus],
            spendRecognized:
              giftStatus === 'yes' ? '인정' : giftStatus === 'conditional' ? '조건부 인정' : '제외',
            benefitEligible: '약관 확인',
            paperOnlineVsPrepaid: '약관 확인',
            monthlyLimitNote: '',
            countGiftCardInParser: giftStatus !== 'no'
          },
          traps: {
            discountedSpendIncluded: discInc,
            discountBadgeText: discInc ? '✅ 할인건 실적포함' : '⛔ 할인건 실적제외',
            discountedSpendNote: discInc ? '할인 적용건 실적 포함' : '할인 적용건 실적 제외 주의',
            utilityTaxBadge: '생활요금 확인',
            utilityTaxDetail: '상품설명서 확인',
            parserRules: { excludeGiftCard: giftStatus === 'no' }
          },
          cautions: [],
          benefits
        };

        appState.customCards = [...(appState.customCards || []), newCard];
        appState.cardStates[newId] = {
          targetTier: defaultTier,
          graduated: false,
          currentRecognizedSpend: 0,
          currentGrossSpend: 0,
          currentExcludedSpend: 0,
          prevRecognizedSpend: 0,
          manualSpendDelta: 0,
          countGiftCardInParser: giftStatus !== 'no',
          memo: '',
          benefitUsage: {}
        };
        showToast(`➕ ${name} 카드가 추가되었습니다!`);
      }

      uiState.activeModal = null;
      uiState.editingCardId = null;
      recomputeStoredTransactions('spend_only');
      persistState(true);
      renderApp();
    });
  }
}

document.addEventListener('click', async (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;

  const action = target.dataset.action;
  const cardId = target.dataset.card;

  if (action === 'close-modal-backdrop' && e.target !== target) return;

  switch (action) {
    case 'close-modal':
    case 'close-modal-backdrop':
      uiState.activeModal = null;
      uiState.editingCardId = null;
      renderApp();
      break;

    case 'open-modal':
      uiState.activeModal = target.dataset.modal;
      renderApp();
      break;

    case 'open-sync-modal':
      uiState.activeModal = 'sync';
      renderApp();
      break;

    case 'open-sp-mapping':
      uiState.activeModal = 'sync';
      uiState.syncTab = 'mapping';
      uiState.simplePayUnassignedOnly = true;
      renderApp();
      break;

    case 'open-diagnostics':
      uiState.activeModal = 'sync';
      uiState.syncTab = 'diagnostics';
      renderApp();
      break;

    case 'set-diag-filter':
      uiState.diagFilter = target.dataset.filter || 'all';
      renderApp();
      break;

    case 'set-sync-tab':
      uiState.syncTab = target.dataset.tab;
      renderApp();
      break;

    case 'filter-sp-method':
      uiState.simplePayFilterMethod = target.dataset.method;
      uiState.selectedSimplePayKeys.clear();
      renderApp();
      break;

    case 'toggle-select-visible-sp': {
      const boxes = Array.from(document.querySelectorAll('input[data-action="check-sp-tx"]'));
      const allChecked = boxes.length > 0 && boxes.every((b) => b.checked);
      for (const b of boxes) {
        const k = b.dataset.txkey;
        if (!k) continue;
        if (allChecked) uiState.selectedSimplePayKeys.delete(k);
        else uiState.selectedSimplePayKeys.add(k);
      }
      renderApp();
      break;
    }

    case 'apply-batch-sp-card': {
      const selCard = document.getElementById('batch-sp-card-select')?.value || '';
      if (!selCard) {
        showToast('일괄 배정할 카드를 먼저 선택해 주세요.');
        break;
      }
      if (uiState.selectedSimplePayKeys.size === 0) {
        showToast('배정할 간편결제 내역을 왼쪽 체크박스로 먼저 선택해 주세요.');
        break;
      }
      if (!appState.txCardOverrides) appState.txCardOverrides = {};
      for (const k of uiState.selectedSimplePayKeys) {
        if (selCard === '__clear__') delete appState.txCardOverrides[k];
        else appState.txCardOverrides[k] = selCard;
      }
      const cnt = uiState.selectedSimplePayKeys.size;
      uiState.selectedSimplePayKeys.clear();
      recomputeStoredTransactions('both');
      persistState(true);
      renderApp();
      showToast(`✅ 선택한 간편결제 ${cnt}건의 카드가 일괄 반영되었습니다!`);
      break;
    }

    case 'set-sangtech-price':
      uiState.sangtechUnitPrice = Number(target.dataset.price || 46550);
      renderApp();
      break;

    case 'dismiss-coach': {
      const id = target.dataset.id;
      if (!appState.dismissedCoachIds) appState.dismissedCoachIds = [];
      if (!appState.dismissedCoachIds.includes(id)) appState.dismissedCoachIds.push(id);
      persistState(true);
      renderApp();
      break;
    }

    case 'restore-coach-dismissed':
      appState.dismissedCoachIds = [];
      persistState(true);
      renderApp();
      break;

    case 'save-pin': {
      const raw = (document.getElementById('new-pin-input')?.value || '').trim();
      if (raw.length < 4) {
        showToast('4자리 이상의 숫자를 입력해 주세요.');
        break;
      }
      cloudConfig.pinHash = simplePinHash(raw);
      saveCloudConfig(cloudConfig);
      localStorage.setItem(PIN_UNLOCK_KEY, String(Date.now() + 30 * 86400 * 1000));
      renderApp();
      showToast('🔒 PIN 잠금이 설정되었습니다!');
      break;
    }

    case 'clear-pin':
      cloudConfig.pinHash = '';
      saveCloudConfig(cloudConfig);
      localStorage.removeItem(PIN_UNLOCK_KEY);
      renderApp();
      showToast('PIN 잠금이 해제되었습니다.');
      break;

    case 'test-push-parse': {
      const raw = document.getElementById('sim-push-input')?.value || '';
      const parsed = parseKoreanCardNotification({ text: raw }, getAllActiveCards());
      if (!parsed) {
        showToast('❌ 금액(OO원)이 포함된 승인 알림 문구를 입력해 주세요.');
        break;
      }
      appState.realtimePushTxs = [parsed, ...(appState.realtimePushTxs || [])];
      recomputeStoredTransactions('both');
      persistState(true);
      renderApp();
      showToast(`📲 [${parsed.method}] ${parsed.merchant} ${formatWon(-parsed.amount)} 실시간 반영!`);
      break;
    }

    case 'clear-push-txs':
      appState.realtimePushTxs = [];
      recomputeStoredTransactions('both');
      persistState(true);
      renderApp();
      showToast('실시간 푸시 임시 내역이 초기화되었습니다.');
      break;

    case 'copy-macrodroid-body':
      await navigator.clipboard.writeText(MACRODROID_BODY_TEMPLATE);
      showToast('📋 MacroDroid JSON 본문이 복사되었습니다!');
      break;

    case 'open-add-card':
      uiState.editingCardId = null;
      uiState.activeModal = 'addCard';
      renderApp();
      break;

    case 'edit-card':
      uiState.editingCardId = cardId;
      uiState.activeModal = 'editCard';
      renderApp();
      break;

    case 'delete-card': {
      const card = getAllActiveCards().find((c) => c.id === cardId);
      if (!card || !confirm(`[${card.name}] 카드를 삭제할까요?`)) break;
      appState.customCards = (appState.customCards || []).filter((c) => c.id !== cardId);
      if (!appState.deletedCardIds) appState.deletedCardIds = [];
      if (!appState.deletedCardIds.includes(cardId)) appState.deletedCardIds.push(cardId);
      persistState(true);
      renderApp();
      showToast('카드가 삭제되었습니다.');
      break;
    }

    case 'clear-search':
      uiState.searchQuery = '';
      renderApp();
      break;

    case 'select-category':
      uiState.selectedCategory = target.dataset.cat;
      renderApp();
      break;

    case 'set-amount':
      uiState.paymentAmount = Number(target.dataset.amt || 0);
      renderApp();
      break;

    case 'toggle-quick-finder':
      uiState.quickFinderOpen = !uiState.quickFinderOpen;
      renderApp();
      break;

    case 'apply-scenario':
      uiState.searchQuery = target.dataset.query || '';
      uiState.paymentAmount = Number(target.dataset.amt || 0);
      uiState.selectedCategory = 'all';
      uiState.quickFinderOpen = false;
      renderApp();
      break;

    case 'toggle-expand':
      if (uiState.expandedCards.has(cardId)) uiState.expandedCards.delete(cardId);
      else uiState.expandedCards.add(cardId);
      renderApp();
      break;

    case 'toggle-expand-all': {
      const cards = getFilteredAndSortedCards(getAllActiveCards());
      const allOpen = cards.every((x) => uiState.expandedCards.has(x.card.id));
      if (allOpen) uiState.expandedCards.clear();
      else cards.forEach((x) => uiState.expandedCards.add(x.card.id));
      renderApp();
      break;
    }

    case 'set-tx-tab':
      uiState.txTabByCard[cardId] = target.dataset.tab;
      renderApp();
      break;

    case 'set-tier': {
      const tierVal = Number(target.dataset.tier || 0);
      if (!appState.cardStates[cardId]) appState.cardStates[cardId] = { benefitUsage: {} };
      appState.cardStates[cardId].targetTier = tierVal;
      persistState(true);
      renderApp();
      break;
    }

    case 'adjust-spend': {
      const cs = appState.cardStates[cardId];
      if (!cs) break;
      const curTotal = Number(cs.currentRecognizedSpend || 0) + Number(cs.manualSpendDelta || 0);
      const ans = prompt(
        `당월 인정 실적을 직접 입력해 주세요 (엑셀 자동계산: ${formatWon(cs.currentRecognizedSpend || 0)})\n원래 엑셀 값으로 되돌리려면 빈칸으로 확인을 누르세요.`,
        String(curTotal)
      );
      if (ans === null) break;
      cs.manualSpendDelta =
        ans.trim() === ''
          ? 0
          : (Number(ans.replace(/[^\d-]/g, '')) || 0) - Number(cs.currentRecognizedSpend || 0);
      persistState(true);
      renderApp();
      break;
    }

    case 'benefit-step': {
      const bId = target.dataset.benefit;
      const delta = Number(target.dataset.delta || 0);
      const card = getAllActiveCards().find((c) => c.id === cardId);
      const cs = appState.cardStates[cardId];
      if (!card || !cs) break;
      if (!cs.benefitUsage) cs.benefitUsage = {};
      const b = card.benefits.find((x) => x.id === bId);
      const maxLim = b
        ? getBenefitMaxLimit(b, cs.targetTier || card.defaultTargetTier || 300000)
        : Infinity;
      const nextVal = Math.max(0, Number(cs.benefitUsage[bId] || 0) + delta);
      cs.benefitUsage[bId] = maxLim > 0 ? Math.min(maxLim, nextVal) : nextVal;
      persistState(true);
      renderApp();
      break;
    }

    case 'benefit-prompt': {
      const bId = target.dataset.benefit;
      const cs = appState.cardStates[cardId];
      if (!cs) break;
      if (!cs.benefitUsage) cs.benefitUsage = {};
      const cur = Number(cs.benefitUsage[bId] || 0);
      const ans = prompt('현재까지 사용한 혜택 금액(또는 포인트)을 입력하세요:', String(cur));
      if (ans === null) break;
      cs.benefitUsage[bId] = Math.max(0, Number(ans.replace(/[^\d]/g, '')) || 0);
      persistState(true);
      renderApp();
      break;
    }

    case 'benefit-max': {
      const bId = target.dataset.benefit;
      const maxVal = Number(target.dataset.max || 0);
      const cs = appState.cardStates[cardId];
      if (!cs) break;
      if (!cs.benefitUsage) cs.benefitUsage = {};
      cs.benefitUsage[bId] = maxVal;
      persistState(true);
      renderApp();
      break;
    }

    case 'benefit-reset': {
      const bId = target.dataset.benefit;
      const cs = appState.cardStates[cardId];
      if (!cs?.benefitUsage) break;
      cs.benefitUsage[bId] = 0;
      persistState(true);
      renderApp();
      break;
    }

    case 'reset-month-confirm': {
      if (!confirm('이번 달 수동 체크한 혜택 카운터와 실적 졸업 표시를 모두 0으로 초기화할까요?'))
        break;
      for (const c of getAllActiveCards()) {
        const cs = appState.cardStates[c.id];
        if (!cs) continue;
        cs.graduated = false;
        cs.manualSpendDelta = 0;
        if (cs.benefitUsage) {
          for (const b of c.benefits || []) {
            if (b.period !== 'yearly') cs.benefitUsage[b.id] = 0;
          }
        }
      }
      persistState(true);
      renderApp();
      showToast('이번 달 혜택 체크 상태가 초기화되었습니다.');
      break;
    }

    case 'reload-seed': {
      if (!PRIVATE_SEED_ROWS.length) break;
      const cards = getAllActiveCards();
      appState.storedTransactions = PRIVATE_SEED_ROWS;
      const analysis = analyzeBanksaladTransactions(PRIVATE_SEED_ROWS, cards, appState);
      uiState.lastAnalysis = analysis;
      applyAnalysisToState(appState, cards, analysis, 'both');
      appState.lastExcelSyncedAt = '로컬 초기 뱅크샐러드 내역 재적용';
      persistState(true);
      renderApp();
      showToast('초기 뱅크샐러드 내역이 재적용되었습니다.');
      break;
    }

    case 'remove-method-map': {
      const m = target.dataset.method;
      if (appState.customMethodMap) delete appState.customMethodMap[m];
      recomputeStoredTransactions('both');
      persistState(true);
      renderApp();
      break;
    }

    case 'copy-gas-code':
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      showToast('📋 통합 Google Apps Script 코드가 복사되었습니다!');
      break;

    case 'copy-mobile-sync-link': {
      const typedUrl = document.getElementById('cloud-url-input')?.value.trim();
      const typedToken = document.getElementById('cloud-token-input')?.value.trim();
      const typedPw = document.getElementById('cloud-pw-input')?.value;

      const finalUrl = typedUrl || cloudConfig.webAppUrl || '';
      if (!finalUrl) {
        showToast('위 칸에 Google Apps Script 웹앱 URL을 먼저 입력해 주세요.');
        document.getElementById('cloud-url-input')?.focus();
        break;
      }
      // 입력 칸에 적어둔 값이 있으면 함께 자동 저장
      cloudConfig = {
        ...cloudConfig,
        webAppUrl: finalUrl,
        secretToken: typedToken !== undefined ? typedToken : cloudConfig.secretToken || '',
        excelPassword: typedPw !== undefined ? typedPw : cloudConfig.excelPassword || ''
      };
      saveCloudConfig(cloudConfig);

      const payload = btoa(
        encodeURIComponent(
          JSON.stringify({
            u: cloudConfig.webAppUrl,
            t: cloudConfig.secretToken || '',
            p: cloudConfig.excelPassword || ''
          })
        )
      );
      const shareUrl = `${location.origin}${location.pathname}#sync=${payload}`;
      await navigator.clipboard.writeText(shareUrl);
      showToast('📱 모바일 원클릭 연결 링크 복사 완료! (카톡 나에게 보내기로 폰에서 여세요)');
      break;
    }

    case 'save-cloud-cfg': {
      const urlVal = document.getElementById('cloud-url-input')?.value.trim() || '';
      const tokenVal = document.getElementById('cloud-token-input')?.value.trim() || '';
      const pwVal = document.getElementById('cloud-pw-input')?.value || '';
      const autoGmail = Boolean(document.getElementById('cloud-auto-gmail')?.checked);

      cloudConfig = {
        ...cloudConfig,
        webAppUrl: urlVal,
        secretToken: tokenVal,
        excelPassword: pwVal,
        autoCheckGmailOnOpen: autoGmail
      };
      saveCloudConfig(cloudConfig);

      if (urlVal) {
        await syncWithCloudAndGmail(true);
      } else {
        uiState.syncStatusText = '📱 로컬 자동저장';
        uiState.syncStatusKind = '';
        renderApp();
        showToast('로컬 모드로 저장되었습니다.');
      }
      break;
    }

    case 'manual-cloud-sync':
      await syncWithCloudAndGmail(true);
      break;
  }
});

document.addEventListener('change', (e) => {
  const target = e.target;
  const action = target.dataset?.action;
  const cardId = target.dataset?.card;

  if (action === 'toggle-graduated') {
    if (!appState.cardStates[cardId]) appState.cardStates[cardId] = { benefitUsage: {} };
    appState.cardStates[cardId].graduated = target.checked;
    persistState(true);
    renderApp();
  } else if (action === 'toggle-gift-parser') {
    if (!appState.cardStates[cardId]) appState.cardStates[cardId] = { benefitUsage: {} };
    appState.cardStates[cardId].countGiftCardInParser = target.checked;
    recomputeStoredTransactions('spend_only');
    persistState(true);
    renderApp();
    showToast(
      target.checked
        ? '상품권 결제를 인정 실적에 합산합니다.'
        : '상품권 결제를 인정 실적에서 제외합니다.'
    );
  } else if (action === 'map-method') {
    const method = target.dataset.method;
    const val = target.value;
    if (!method || !val) return;
    if (!appState.customMethodMap) appState.customMethodMap = {};
    appState.customMethodMap[method] = val;
    recomputeStoredTransactions('both');
    persistState(true);
    renderApp();
    showToast(`[${method}] 기본 연결카드가 반영되었습니다!`);
  } else if (action === 'override-tx-card') {
    const txKey = target.dataset.txkey;
    const val = target.value;
    if (!txKey) return;
    if (!appState.txCardOverrides) appState.txCardOverrides = {};
    if (!val) delete appState.txCardOverrides[txKey];
    else appState.txCardOverrides[txKey] = val;
    recomputeStoredTransactions('both');
    persistState(true);
    renderApp();
    showToast('✅ 선택한 카드로 실적이 반영되었습니다! (영구 기억)');
  } else if (action === 'toggle-sp-unassigned') {
    uiState.simplePayUnassignedOnly = target.checked;
    renderApp();
  } else if (action === 'check-sp-tx') {
    const k = target.dataset.txkey;
    if (k) {
      if (target.checked) uiState.selectedSimplePayKeys.add(k);
      else uiState.selectedSimplePayKeys.delete(k);
      renderApp();
    }
  }
});

let memoSaveTimer = null;
document.addEventListener('input', (e) => {
  const target = e.target;
  if (target.dataset?.action === 'card-memo') {
    const cardId = target.dataset.card;
    if (!appState.cardStates[cardId]) appState.cardStates[cardId] = { benefitUsage: {} };
    appState.cardStates[cardId].memo = target.value;
    clearTimeout(memoSaveTimer);
    memoSaveTimer = setTimeout(() => persistState(true), 450);
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const cards = getAllActiveCards();
    const res = applyPeriodicResets(appState, cards, new Date());
    if (res.changed) {
      appState = res.state;
      persistState(true);
      renderApp();
    } else if (uiState.isUnlocked && cloudConfig.webAppUrl) {
      syncWithCloudAndGmail(false);
    }
  }
});

// 모바일 원클릭 동기화 해시(#sync=...) 자동 감지 및 주소창 즉시 클린 처리
(function consumeSyncHashOnBoot() {
  if (location.hash && location.hash.startsWith('#sync=')) {
    try {
      const encoded = location.hash.slice('#sync='.length);
      const obj = JSON.parse(decodeURIComponent(atob(encoded)));
      if (obj?.u) {
        cloudConfig = {
          ...cloudConfig,
          webAppUrl: obj.u,
          secretToken: obj.t || '',
          excelPassword: obj.p || '',
          autoCheckGmailOnOpen: true
        };
        saveCloudConfig(cloudConfig);
        uiState.syncStatusText = '☁️ Drive 연결됨';
        uiState.syncStatusKind = 'cloud';
      }
    } catch (e) {
      console.warn('동기화 링크 파싱 오류:', e);
    }
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  }
})();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

renderApp();
if (uiState.isUnlocked && cloudConfig.webAppUrl && cloudConfig.autoCheckGmailOnOpen) {
  syncWithCloudAndGmail(false);
}
