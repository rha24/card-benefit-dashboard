/**
 * 카드 실적 판정 · 다중 주기 자동 리셋 · 최적 결제 금액 계산기 엔진
 */

// 상품권 상테크 대표 금액 패턴 (5만원권 46,550/46,500/46,300원 배수 등)
function isLikelyGiftCardTx(tx) {
  const text = `${tx.major} ${tx.minor} ${tx.merchant}`.toLowerCase();
  const explicitGiftKeywords = [
    '상품권', '컬쳐랜드', '도서문화', '해피머니', '북앤라이프', '기프트카드',
    '기프티콘', '선불카드', '포인트리(충전)', '하나머니충전', '온누리충전'
  ];
  if (explicitGiftKeywords.some((k) => text.includes(k.toLowerCase()))) {
    return true;
  }
  // 오픈마켓(스마일페이 G마켓 / 일반결제 G마켓 등)에서 5만원권 상테크 특유 단가 배수 감지
  const absAmt = Math.abs(tx.amount);
  if (
    (text.includes('스마일페이') || text.includes('g마켓') || text.includes('11번가') || text.includes('십일번가')) &&
    absAmt >= 45000
  ) {
    const unitPrices = [46550, 46500, 46400, 46350, 46300, 46250, 46200, 46050, 46000];
    for (const unit of unitPrices) {
      if (absAmt % unit === 0 && absAmt / unit <= 20) {
        return true;
      }
    }
  }
  return false;
}

function classifyTransactionFlags(tx) {
  const text = `${tx.major} ${tx.minor} ${tx.merchant}`.toLowerCase();
  const isGiftCard = isLikelyGiftCardTx(tx);
  const isAptFee =
    tx.minor === '관리비' ||
    text.includes('아파트아이') ||
    text.includes('아파트관리비');
  const isTaxWaterOnly =
    tx.minor === '세금' ||
    ['국세', '지방세', '위택스', '수도요금', '상하수도'].some((k) => text.includes(k));
  const isTaxUtility =
    isTaxWaterOnly ||
    tx.minor === '가스비' ||
    tx.minor === '공과금' ||
    ['도시가스', '삼천리', '전기요금', '건강보험', '국민연금', '고용보험'].some((k) =>
      text.includes(k)
    );
  const isTransit =
    tx.major === '교통' ||
    tx.minor === '대중교통' ||
    tx.minor === '통행료' ||
    ['후불교통', '티머니', '고속도로', '하이플러스'].some((k) => text.includes(k)) ||
    tx.merchant === '버스' ||
    tx.merchant === '지하철';
  const isOverseas = ['aliexpress', 'amazon', 'gbr', 'london', 'usd'].some((k) =>
    text.includes(k)
  );

  return { isGiftCard, isAptFee, isTaxWaterOnly, isTaxUtility, isTransit, isOverseas };
}

/**
 * 단일 거래가 해당 카드의 전월/당월 인정 실적에 포함되는지 판정
 */
export function evaluateTxForCardSpend(tx, card, countGiftOverride) {
  const rules = card.traps?.parserRules || {};
  const flags = classifyTransactionFlags(tx);
  const allowGift =
    typeof countGiftOverride === 'boolean'
      ? countGiftOverride
      : Boolean(card.giftCard?.countGiftCardInParser);

  if (flags.isGiftCard) {
    if (!allowGift) {
      return { included: false, reason: '상품권/선불 실적 제외' };
    }
    return { included: true, reason: '상품권 실적 인정', tag: '상테크/상품권' };
  }
  if (flags.isAptFee && rules.excludeAptFee) {
    return { included: false, reason: '아파트관리비 실적 제외' };
  }
  if (flags.isTaxWaterOnly && rules.excludeTaxWaterOnly) {
    return { included: false, reason: '세금/수도요금 실적·횟수 제외' };
  }
  if (flags.isTaxUtility && rules.excludeTaxUtility) {
    return { included: false, reason: '세금/공과금 실적 제외' };
  }
  if (flags.isTransit && rules.excludeTransit) {
    return { included: false, reason: '대중교통/통행료 실적 제외' };
  }
  if (flags.isOverseas && rules.excludeOverseas) {
    return { included: false, reason: '해외결제 실적 제외' };
  }
  if (Array.isArray(rules.excludeDiscountedKeywords) && rules.excludeDiscountedKeywords.length > 0) {
    const text = `${tx.merchant} ${tx.minor}`.toLowerCase();
    // 쿠팡 롯데카드의 경우 쿠팡 와우 멤버십이 아닌 쿠팡 할인 적용 결제건 제외 (쿠팡 키워드 매칭 시)
    const matchedKw = rules.excludeDiscountedKeywords.find((kw) =>
      text.includes(kw.toLowerCase())
    );
    if (matchedKw && !flags.isGiftCard) {
      return { included: false, reason: `할인/캐시백 적용건 실적 제외 (${matchedKw})` };
    }
  }

  return { included: true, reason: '정상 실적 인정' };
}

/**
 * 날짜 키 생성 헬퍼 (로컬 시간 기준)
 */
export function getDateKeys(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const prevDate = new Date(y, now.getMonth() - 1, 1);
  const py = prevDate.getFullYear();
  const pm = String(prevDate.getMonth() + 1).padStart(2, '0');

  return {
    yearKey: `${y}`,
    monthKey: `${y}-${m}`,
    prevMonthKey: `${py}-${pm}`,
    dateKey: `${y}-${m}-${d}`
  };
}

/**
 * 다중 주기(일간/월간/연간) 자동 리셋 처리 (Q9, Q10: 과거 아카이브 없이 깔끔한 초기화)
 */
export function applyPeriodicResets(state, cards, now = new Date()) {
  const { yearKey, monthKey, dateKey } = getDateKeys(now);
  let changed = false;
  const next = structuredClone(state);

  if (!next.cardStates) next.cardStates = {};

  const resetDaily = next.lastDateKey && next.lastDateKey !== dateKey;
  const resetMonthly = next.lastMonthKey && next.lastMonthKey !== monthKey;
  const resetYearly = next.lastYearKey && next.lastYearKey !== yearKey;

  if (resetDaily || resetMonthly || resetYearly) {
    for (const card of cards) {
      const cs = next.cardStates[card.id];
      if (!cs) continue;

      if (resetMonthly) {
        // 당월 실적을 전월 참고 실적으로 넘기고 당월 상태 초기화
        cs.prevRecognizedSpend = cs.currentRecognizedSpend || 0;
        cs.currentRecognizedSpend = 0;
        cs.currentGrossSpend = 0;
        cs.currentExcludedSpend = 0;
        cs.manualSpendDelta = 0;
        cs.graduated = false;
      }

      if (cs.benefitUsage) {
        for (const b of card.benefits || []) {
          if (b.period === 'daily' && (resetDaily || resetMonthly)) {
            cs.benefitUsage[b.id] = 0;
          } else if (b.period === 'monthly' && resetMonthly) {
            cs.benefitUsage[b.id] = 0;
          } else if (b.period === 'yearly' && resetYearly) {
            cs.benefitUsage[b.id] = 0;
          }
        }
      }
    }
    changed = true;
  }

  if (next.lastDateKey !== dateKey) {
    next.lastDateKey = dateKey;
    changed = true;
  }
  if (next.lastMonthKey !== monthKey) {
    next.lastMonthKey = monthKey;
    changed = true;
  }
  if (next.lastYearKey !== yearKey) {
    next.lastYearKey = yearKey;
    changed = true;
  }

  return { state: next, changed, resetFlags: { resetDaily, resetMonthly, resetYearly } };
}

/**
 * 고유 거래 식별키 생성 (새 뱅크샐러드 엑셀을 다시 올려도 건별 카드 지정이 유지되도록 함)
 */
export function makeTxKey(tx) {
  return `${tx.date || ''}|${tx.time || ''}|${(tx.merchant || '').trim()}|${tx.amount || 0}|${(tx.method || '').trim()}`;
}

function timeToMinutes(tStr) {
  const m = String(tStr || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * 결제수단 문자열(및 건별 오버라이드 / 안드로이드 푸시 역추적 로그)을 보유 카드 ID로 매칭
 */
export function resolveCardIdForMethod(methodStr, cards, customMethodMap = {}, tx = null, state = null) {
  // 0. 사용자가 특정 거래 건에 직접 지정한 실제 결제카드 오버라이드 최우선 적용
  if (tx && state?.txCardOverrides) {
    const key = makeTxKey(tx);
    const ov = state.txCardOverrides[key];
    if (ov) return ov === '__ignore__' ? null : ov;
  }

  const clean = (methodStr || '').trim();
  if (!clean) return null;

  // 0-b. 간편결제(카카오페이/네이버페이/토스/페이코) 건인데 안드로이드 카드사 푸시 알림 기록에 동일 날짜·금액(±10분) 승인 내역이 있으면 실제 카드로 자동 역추적!
  const isSimplePayMask = clean.includes('간편결제');
  if (isSimplePayMask && tx && Array.isArray(state?.realtimePushTxs) && state.realtimePushTxs.length > 0) {
    const txMin = timeToMinutes(tx.time);
    const hit = state.realtimePushTxs.find((p) => {
      if (!p.cardId || p.date !== tx.date || Number(p.amount) !== Number(tx.amount)) return false;
      const pMin = timeToMinutes(p.time);
      if (txMin != null && pMin != null) return Math.abs(txMin - pMin) <= 10;
      return true;
    });
    if (hit) return hit.cardId;
  }

  // 1. 사용자 지정 매핑 우선 (예: '카카오페이 간편결제' -> 'kb-nori-old')
  if (customMethodMap[clean]) {
    return customMethodMap[clean] === '__ignore__' ? null : customMethodMap[clean];
  }

  // 2. 카드 별칭(aliases) 정확 매칭 및 정규화 매칭
  const norm = clean.replace(/\s+/g, '').toLowerCase();
  for (const card of cards) {
    if (card.name.replace(/\s+/g, '').toLowerCase() === norm) return card.id;
    for (const alias of card.aliases || []) {
      if (alias.replace(/\s+/g, '').toLowerCase() === norm) return card.id;
    }
  }
  for (const card of cards) {
    for (const alias of card.aliases || []) {
      const aNorm = alias.replace(/\s+/g, '').toLowerCase();
      if (aNorm.length >= 3 && norm.includes(aNorm)) return card.id;
    }
  }
  return null;
}

/**
 * 단일 거래로부터 자동 감지 가능한 세부 혜택 사용량 추정
 */
function estimateBenefitUsageFromTx(tx, card, targetTier, referenceDateKey) {
  const spend = -tx.amount; // 지출은 음수(-15000)이므로 양수(+15000)로 변환, 취소(+15000)는 음수(-15000)
  if (spend === 0) return [];
  const flags = classifyTransactionFlags(tx);
  if (flags.isGiftCard) return []; // 상품권 구매는 모든 카드에서 할인/적립 혜택 제외

  const text = `${tx.merchant} ${tx.minor} ${tx.major}`.toLowerCase();
  const hits = [];

  for (const b of card.benefits || []) {
    if (b.type === 'unlimited') continue;
    if (b.period === 'daily' && tx.date !== referenceDateKey) continue;

    const maxLimit = getBenefitMaxLimit(b, targetTier);
    if (maxLimit <= 0 && b.period !== 'yearly') continue;

    const kwMatch = (b.keywords || []).some((kw) => {
      const k = kw.toLowerCase().trim();
      return k !== '전가맹점' && k !== '영화' && text.includes(k);
    }) || (
      (b.keywords || []).includes('영화') &&
      (tx.minor === '영화' || text.includes('cgv') || text.includes('메가박스') || text.includes('롯데시네마'))
    );

    if (!kwMatch) continue;

    const rule = b.calcRule;
    const absSpend = Math.abs(spend);
    const sign = spend > 0 ? 1 : -1;

    if (rule?.minPayment && absSpend < rule.minPayment) continue;

    if (b.type === 'count') {
      hits.push({ benefitId: b.id, delta: sign * 1 });
      // NEW우리V 영화의 경우 연간 한도 카운터도 함께 연동
      if (card.id === 'new-woori-v' && b.id === 'wooriv-movie') {
        hits.push({ benefitId: 'wooriv-movie-annual', delta: sign * 1 });
      }
      break; // 한 거래당 가장 우선 매칭되는 혜택 1개 적용
    } else if (b.type === 'amount') {
      let val = 0;
      if (rule?.type === 'percent') {
        val = Math.round(absSpend * rule.rate);
        if (rule.maxPerTx) val = Math.min(val, rule.maxPerTx);
      } else if (rule?.type === 'percentByTier') {
        const rate = rule.rateByTier?.[targetTier] || Object.values(rule.rateByTier || {})[0] || 0;
        val = Math.round(absSpend * rate);
      } else if (rule?.type === 'fixed') {
        val = rule.amount || 0;
      }
      if (val > 0) {
        hits.push({ benefitId: b.id, delta: sign * val });
        break;
      }
    }
  }
  return hits;
}

/**
 * 목표 실적 구간에 따른 혜택 최대 한도 조회
 */
export function getBenefitMaxLimit(benefit, targetTier) {
  if (!benefit.limitByTier) return 0;
  if (Object.prototype.hasOwnProperty.call(benefit.limitByTier, targetTier)) {
    return benefit.limitByTier[targetTier];
  }
  // 가장 가까운 하위 충족 구간 탐색
  const tiers = Object.keys(benefit.limitByTier)
    .map(Number)
    .sort((a, b) => a - b);
  let matched = 0;
  for (const t of tiers) {
    if (targetTier >= t) matched = benefit.limitByTier[t];
  }
  return matched;
}

/**
 * 뱅크샐러드 거래 배열을 분석하여 15종 카드의 전월/당월 인정 실적 및 혜택 사용량을 일괄 계산
 */
export function analyzeBanksaladTransactions(rows, cards, state, refDate = null) {
  // 엑셀 최신 시점 이후에 들어온 안드로이드 실시간 푸시 거래 병합 (중복 방지)
  let latestExcelStamp = '';
  for (const r of rows) {
    const st = `${r.date || ''} ${r.time || '00:00'}`;
    if (st > latestExcelStamp) latestExcelStamp = st;
  }
  const extraPushRows = (state.realtimePushTxs || []).filter((p) => {
    const st = `${p.date || ''} ${p.time || '23:59'}`;
    return !latestExcelStamp || st > latestExcelStamp;
  });
  const combinedRows = extraPushRows.length > 0 ? [...extraPushRows, ...rows] : rows;

  // 데이터 내 최신 날짜 또는 현재 날짜 기준으로 기준월/오늘 결정
  let latestDateStr = '';
  for (const r of combinedRows) {
    if (r.date && r.date > latestDateStr) latestDateStr = r.date;
  }
  const baseDate = refDate
    ? new Date(refDate)
    : latestDateStr
      ? new Date(`${latestDateStr}T12:00:00`)
      : new Date();

  const { monthKey, prevMonthKey, dateKey, yearKey } = getDateKeys(baseDate);
  const customMethodMap = state.customMethodMap || {};

  const summaryByCard = {};
  const unmappedMethods = {};
  const methodStats = {};

  for (const card of cards) {
    summaryByCard[card.id] = {
      cardId: card.id,
      currentGrossSpend: 0,
      currentRecognizedSpend: 0,
      currentExcludedSpend: 0,
      prevGrossSpend: 0,
      prevRecognizedSpend: 0,
      prevExcludedSpend: 0,
      autoBenefitUsage: {},
      currentTxs: [],
      prevTxs: []
    };
  }

  // 계좌/포인트/머니류 기본 제외 목록
  const defaultIgnoredMethods = new Set([
    '월급통장', '입출금통장', '생활통장', '토스뱅크 통장', '저금통', '플러스박스',
    'KB 樂 Star통장-저축예금', '신한 SOL LINK (쏠편한 입출금)', 'WON 통장', 'WINGO 통장',
    'OK짠테크통장II', 'SOL모임통장', '보통예금(IBK W통장)', '웰빙우대저축예금',
    '애큐온모바일자유예금', '저축예금', 'NH주거래우대통장(비대면실명확인)',
    '네이버페이 간편결제(포인트)', '네이버페이 간편결제(머니)', '카카오페이 머니', '페이코포인트'
  ]);

  const simplePayTxs = [];

  for (const row of combinedRows) {
    if (row.type !== '지출') continue;
    const amt = Number(row.amount || 0);
    if (!amt) continue;

    const ym = (row.date || '').slice(0, 7);
    const yr = (row.date || '').slice(0, 4);
    const cardId = resolveCardIdForMethod(row.method, cards, customMethodMap, row, state);
    const txKey = makeTxKey(row);
    const rawMethod = (row.method || '').trim() || '(결제수단 없음)';
    const isIgnoredMethod = defaultIgnoredMethods.has(rawMethod) || customMethodMap[rawMethod] === '__ignore__';

    if (!methodStats[rawMethod]) {
      methodStats[rawMethod] = {
        method: rawMethod,
        totalCount: 0,
        currentCount: 0,
        prevCount: 0,
        currentMonthAmount: 0,
        prevMonthAmount: 0,
        mappedCardIds: new Set(),
        unassignedCount: 0,
        isIgnored: isIgnoredMethod,
        sampleMerchants: []
      };
    }
    const ms = methodStats[rawMethod];
    ms.totalCount += 1;
    if (ym === monthKey) {
      ms.currentCount += 1;
      ms.currentMonthAmount += -amt;
    } else if (ym === prevMonthKey) {
      ms.prevCount += 1;
      ms.prevMonthAmount += -amt;
    }
    if (cardId) {
      ms.mappedCardIds.add(cardId);
    } else if (!isIgnoredMethod) {
      ms.unassignedCount += 1;
    }
    if (ms.sampleMerchants.length < 3 && row.merchant && !ms.sampleMerchants.includes(row.merchant)) {
      ms.sampleMerchants.push(row.merchant);
    }

    if ((row.method || '').includes('간편결제') && !defaultIgnoredMethods.has((row.method || '').trim())) {
      if (ym === monthKey || ym === prevMonthKey) {
        simplePayTxs.push({
          ...row,
          txKey,
          spend: -amt,
          resolvedCardId: cardId,
          hasManualOverride: Boolean(state.txCardOverrides?.[txKey])
        });
      }
    }

    if (!cardId) {
      const m = (row.method || '').trim();
      if (m && !defaultIgnoredMethods.has(m) && customMethodMap[m] !== '__ignore__') {
        if (!unmappedMethods[m]) {
          unmappedMethods[m] = { method: m, count: 0, currentMonthAmount: 0, prevMonthAmount: 0, sampleMerchants: [] };
        }
        unmappedMethods[m].count += 1;
        if (ym === monthKey) unmappedMethods[m].currentMonthAmount += -amt;
        if (ym === prevMonthKey) unmappedMethods[m].prevMonthAmount += -amt;
        if (unmappedMethods[m].sampleMerchants.length < 3 && row.merchant) {
          unmappedMethods[m].sampleMerchants.push(row.merchant);
        }
      }
      continue;
    }

    const card = cards.find((c) => c.id === cardId);
    if (!card) continue;
    const cardState = state.cardStates?.[cardId] || {};
    const targetTier =
      typeof cardState.targetTier === 'number' ? cardState.targetTier : card.defaultTargetTier;
    const countGiftOverride = cardState.countGiftCardInParser;

    const spend = -amt; // 지출 -10000 -> +10000원, 취소 +10000 -> -10000원
    const evalRes = evaluateTxForCardSpend(row, card, countGiftOverride);
    const bucket = summaryByCard[cardId];

    if (ym === monthKey) {
      bucket.currentGrossSpend += spend;
      if (evalRes.included) {
        bucket.currentRecognizedSpend += spend;
      } else {
        bucket.currentExcludedSpend += spend;
      }
      bucket.currentTxs.push({
        ...row,
        txKey,
        spend,
        included: evalRes.included,
        reason: evalRes.reason,
        tag: row.fromPush ? '📲 실시간푸시' : evalRes.tag || ''
      });

      // 당월/일간 혜택 자동 카운트
      const hits = estimateBenefitUsageFromTx(row, card, targetTier || card.tiers[card.tiers.length - 1] || 300000, dateKey);
      for (const h of hits) {
        bucket.autoBenefitUsage[h.benefitId] = Math.max(
          0,
          (bucket.autoBenefitUsage[h.benefitId] || 0) + h.delta
        );
      }
    } else if (ym === prevMonthKey) {
      bucket.prevGrossSpend += spend;
      if (evalRes.included) {
        bucket.prevRecognizedSpend += spend;
      } else {
        bucket.prevExcludedSpend += spend;
      }
      bucket.prevTxs.push({
        ...row,
        txKey,
        spend,
        included: evalRes.included,
        reason: evalRes.reason
      });

      // 연간 한도 혜택(같은 연도 내) 누적
      if (yr === yearKey) {
        const hits = estimateBenefitUsageFromTx(row, card, targetTier || 300000, dateKey);
        for (const h of hits) {
          const bObj = card.benefits.find((x) => x.id === h.benefitId);
          if (bObj?.period === 'yearly') {
            bucket.autoBenefitUsage[h.benefitId] = Math.max(
              0,
              (bucket.autoBenefitUsage[h.benefitId] || 0) + h.delta
            );
          }
        }
      }
    }
  }

  // 카카오뱅크 신한카드(짭모아): 5,000원 이상 국내 유효 결제 건을 (날짜+가맹점)별 순지출 합산 후 취소건 상계 및 동일 가맹점 1일 1회 중복 제거하여 자동 카운트 (최대 70회)
  const kbshBucket = summaryByCard['kakaobank-shinhan'];
  if (kbshBucket) {
    const netByDayMerchant = new Map();
    for (const tx of kbshBucket.currentTxs) {
      if (!tx.included) continue;
      const normMerchant = (tx.merchant || '')
        .replace(/\(주\)|주식회사|\s+/g, '')
        .toLowerCase();
      const key = `${tx.date}|${normMerchant}`;
      netByDayMerchant.set(key, (netByDayMerchant.get(key) || 0) + tx.spend);
    }
    let validCount = 0;
    for (const netSpend of netByDayMerchant.values()) {
      if (netSpend >= 5000) validCount += 1;
    }
    kbshBucket.autoBenefitUsage['kbsh-count70'] = Math.min(70, validCount);
  }

  // 스타벅스 신한카드: 당월 누적 스타벅스/일반 가맹점 이용액 기준 별 리워드 자동 산정
  const sbuxBucket = summaryByCard['starbucks-shinhan'];
  if (sbuxBucket) {
    const sbuxState = state.cardStates?.['starbucks-shinhan'] || {};
    const sbuxTier = typeof sbuxState.targetTier === 'number' ? sbuxState.targetTier : 500000;
    let sbuxStoreSpend = 0;
    let sbuxGeneralSpend = 0;
    for (const tx of sbuxBucket.currentTxs) {
      if (!tx.included) continue;
      const mText = `${tx.merchant || ''} ${tx.minor || ''}`.toLowerCase();
      if (mText.includes('스타벅스') || mText.includes('starbucks')) {
        sbuxStoreSpend += tx.spend;
      } else {
        sbuxGeneralSpend += tx.spend;
      }
    }
    if (sbuxTier >= 500000) {
      sbuxBucket.autoBenefitUsage['sbux-store-star'] = Math.min(30, Math.max(0, Math.floor(sbuxStoreSpend / 10000) * 5));
      sbuxBucket.autoBenefitUsage['sbux-general-star'] = Math.min(70, Math.max(0, Math.floor(sbuxGeneralSpend / 30000)));
    } else if (sbuxTier >= 200000) {
      sbuxBucket.autoBenefitUsage['sbux-store-star'] = Math.min(4, Math.max(0, Math.floor(sbuxStoreSpend / 10000)));
      sbuxBucket.autoBenefitUsage['sbux-general-star'] = Math.min(4, Math.max(0, Math.floor(sbuxGeneralSpend / 50000)));
    } else {
      sbuxBucket.autoBenefitUsage['sbux-store-star'] = 0;
      sbuxBucket.autoBenefitUsage['sbux-general-star'] = 0;
    }
  }

  // 한도 상한 클램핑
  for (const card of cards) {
    const bucket = summaryByCard[card.id];
    const cardState = state.cardStates?.[card.id] || {};
    const targetTier =
      typeof cardState.targetTier === 'number' ? cardState.targetTier : card.defaultTargetTier;
    const refTier = targetTier > 0 ? targetTier : card.tiers[card.tiers.length - 1] || 300000;

    for (const b of card.benefits || []) {
      if (bucket.autoBenefitUsage[b.id] != null) {
        const cap = getBenefitMaxLimit(b, refTier);
        if (cap > 0) {
          bucket.autoBenefitUsage[b.id] = Math.min(bucket.autoBenefitUsage[b.id], cap);
        }
      }
    }
  }

  const methodDiagnostics = Object.values(methodStats)
    .map((ms) => {
      const mappedIds = Array.from(ms.mappedCardIds);
      let status = 'unmapped';
      if (ms.isIgnored) status = 'ignored';
      else if (mappedIds.length > 0 && ms.unassignedCount === 0) status = 'mapped';
      else if (mappedIds.length > 0 && ms.unassignedCount > 0) status = 'mixed';
      return {
        method: ms.method,
        totalCount: ms.totalCount,
        currentCount: ms.currentCount,
        prevCount: ms.prevCount,
        currentMonthAmount: ms.currentMonthAmount,
        prevMonthAmount: ms.prevMonthAmount,
        mappedCardIds: mappedIds,
        unassignedCount: ms.unassignedCount,
        status,
        sampleMerchants: ms.sampleMerchants
      };
    })
    .sort((a, b) => {
      const order = { unmapped: 0, mixed: 1, mapped: 2, ignored: 3 };
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return Math.abs(b.currentMonthAmount) + Math.abs(b.prevMonthAmount) - (Math.abs(a.currentMonthAmount) + Math.abs(a.prevMonthAmount));
    });

  return {
    monthKey,
    prevMonthKey,
    dateKey,
    totalRows: combinedRows.length,
    realtimeMergedCount: extraPushRows.length,
    summaryByCard,
    simplePayTxs,
    methodDiagnostics,
    unmappedMethods: Object.values(unmappedMethods).sort(
      (a, b) => b.currentMonthAmount + b.prevMonthAmount - (a.currentMonthAmount + a.prevMonthAmount)
    )
  };
}

/**
 * 예상 결제 금액 & 검색 키워드에 따른 카드별 실질 예상 혜택 시뮬레이터 (Q11, Q12)
 */
export function evaluateCardForQueryAndAmount(card, cardState, queryStr, paymentAmount) {
  const q = (queryStr || '').trim().toLowerCase();
  const amt = Number(paymentAmount || 0);
  const targetTier =
    typeof cardState?.targetTier === 'number' ? cardState.targetTier : card.defaultTargetTier;
  const isDormant = targetTier === 0 && !card.hasZeroTierBenefit;

  // 통합할인한도 잔여 체크 (KB 노리, KB 직장인보너스 등)
  let sharedRemaining = Infinity;
  if (card.sharedCapByTier) {
    const sharedCap = card.sharedCapByTier[targetTier] ?? 0;
    const poolBenefit = (card.benefits || []).find((b) => b.id.endsWith('-pool'));
    const poolUsed = poolBenefit ? Number(cardState?.benefitUsage?.[poolBenefit.id] || 0) : 0;
    if (targetTier > 0) {
      sharedRemaining = Math.max(0, sharedCap - poolUsed);
    }
  }

  let bestActiveBenefit = null;
  let bestExhaustedBenefit = null;
  let bestDormantBenefit = null;

  for (const b of card.benefits || []) {
    if (!b.calcRule) continue;

    // 검색어가 있을 때 해당 혜택과 관련 있는지 확인
    if (q) {
      const hay = `${b.title} ${b.desc} ${(b.keywords || []).join(' ')} ${card.name} ${card.summary}`.toLowerCase();
      const kwMatched =
        (b.keywords || []).some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase())) ||
        `${b.title} ${b.desc}`.toLowerCase().includes(q);
      const isGeneric = (b.keywords || []).includes('전가맹점');
      if (!kwMatched && !isGeneric) continue;
      // 특정 가맹점 검색 시 전가맹점 기본할인은 직접 매칭 혜택보다 후순위로 계산되도록 표시
      b._isGenericFallback = !kwMatched && isGeneric;
    } else {
      b._isGenericFallback = false;
    }

    // 활성 여부 및 잔여 한도 확인
    const tierEligible = targetTier >= (b.minTier || 0);
    const maxLimit = getBenefitMaxLimit(b, tierEligible ? targetTier : card.tiers[card.tiers.length - 1] || 300000);
    const used = Number(cardState?.benefitUsage?.[b.id] || 0);
    const isUnlimited = b.type === 'unlimited';
    const remainingQuota = isUnlimited ? Infinity : Math.max(0, maxLimit - used);
    const quotaExhausted = !isUnlimited && remainingQuota <= 0;

    // 예상 혜택 금액 계산
    const simTier = tierEligible ? targetTier : card.tiers[card.tiers.length - 1] || 300000;
    let estValue = 0;
    let minPayFailed = false;

    if (amt > 0) {
      const rule = b.calcRule;
      if (rule.minPayment && amt < rule.minPayment) {
        minPayFailed = true;
      } else if (rule.type === 'percent') {
        estValue = Math.round(amt * rule.rate);
        if (rule.maxPerTx) estValue = Math.min(estValue, rule.maxPerTx);
      } else if (rule.type === 'percentByTier') {
        const rate = rule.rateByTier?.[simTier] ?? Object.values(rule.rateByTier || {})[0] ?? 0;
        estValue = Math.round(amt * rate);
      } else if (rule.type === 'fixed') {
        estValue = Math.min(amt, rule.amount || 0);
      } else if (rule.type === 'fixedByTier') {
        const fixedAmt = rule.amountByTier?.[simTier] ?? rule.amountByTier?.[0] ?? 0;
        estValue = Math.min(amt, fixedAmt);
      } else if (rule.type === 'themore') {
        if (amt >= 5000) {
          const rem = amt % 1000;
          estValue = rem * (rule.double ? 2 : 1);
        }
      }

      if (!isUnlimited && b.type === 'amount') {
        const capToApply = tierEligible ? remainingQuota : maxLimit;
        estValue = Math.min(estValue, capToApply);
      }
      if (tierEligible && sharedRemaining < Infinity) {
        estValue = Math.min(estValue, sharedRemaining);
      }
    } else {
      // 금액 미입력 시 대표 기대치 점수화 (정렬용)
      const rule = b.calcRule;
      if (rule.type === 'fixed') estValue = rule.amount || 0;
      else if (rule.type === 'fixedByTier') estValue = rule.amountByTier?.[simTier] || 3000;
      else if (rule.type === 'percent') estValue = Math.round(30000 * rule.rate);
      else if (rule.type === 'percentByTier') {
        const rate = rule.rateByTier?.[simTier] || 0.2;
        estValue = Math.round(30000 * rate);
      } else if (rule.type === 'themore') estValue = rule.double ? 1998 : 999;
      if (b._isGenericFallback) estValue = Math.round(estValue * 0.25);
    }

    const candidate = {
      benefit: b,
      estValue,
      minPayFailed,
      minPayment: b.calcRule?.minPayment || 0,
      remainingQuota,
      isGenericFallback: b._isGenericFallback
    };

    if (!tierEligible || isDormant) {
      if (!bestDormantBenefit || candidate.estValue > bestDormantBenefit.estValue) {
        bestDormantBenefit = candidate;
      }
    } else if (quotaExhausted || sharedRemaining <= 0) {
      if (!bestExhaustedBenefit || candidate.estValue > bestExhaustedBenefit.estValue) {
        bestExhaustedBenefit = candidate;
      }
    } else {
      if (
        !bestActiveBenefit ||
        candidate.estValue > bestActiveBenefit.estValue ||
        (candidate.estValue === bestActiveBenefit.estValue && !candidate.isGenericFallback)
      ) {
        bestActiveBenefit = candidate;
      }
    }
  }

  // 카드 전체의 남은 핵심 혜택 비율 파악
  const trackableBenefits = (card.benefits || []).filter(
    (b) => b.type !== 'unlimited' && targetTier >= (b.minTier || 0)
  );
  const allTrackableExhausted =
    trackableBenefits.length > 0 &&
    trackableBenefits.every((b) => {
      const lim = getBenefitMaxLimit(b, targetTier);
      const used = Number(cardState?.benefitUsage?.[b.id] || 0);
      return lim > 0 && used >= lim;
    });

  // 특정 검색어(예: CGV)에 직접 매칭되는 전용 혜택이 모두 한도 소진된 경우, 전가맹점 기본할인(0.2~1%)으로 덮어쓰지 않고 '한도 소진 완료'로 명확히 안내
  if (
    q &&
    bestExhaustedBenefit &&
    !bestExhaustedBenefit.isGenericFallback &&
    (!bestActiveBenefit || bestActiveBenefit.isGenericFallback)
  ) {
    return {
      rankGroup: 3,
      statusLabel: '이번 달/오늘 한도 소진 완료',
      estValue: 0,
      matchedBenefit: bestExhaustedBenefit.benefit,
      exhausted: true
    };
  }

  if (bestActiveBenefit && (!bestActiveBenefit.minPayFailed || amt === 0)) {
    return {
      rankGroup: 1, // 활성 + 한도 남음 (최상단 추천)
      statusLabel: '추천 가능',
      estValue: bestActiveBenefit.estValue,
      matchedBenefit: bestActiveBenefit.benefit,
      isGenericFallback: bestActiveBenefit.isGenericFallback,
      minPayFailed: false
    };
  }
  if (bestActiveBenefit && bestActiveBenefit.minPayFailed) {
    return {
      rankGroup: 2,
      statusLabel: `최소 ${bestActiveBenefit.minPayment.toLocaleString()}원 이상 결제 조건`,
      estValue: 0,
      matchedBenefit: bestActiveBenefit.benefit,
      minPayFailed: true
    };
  }
  if (bestExhaustedBenefit || allTrackableExhausted) {
    return {
      rankGroup: 3, // 이번 달/오늘 한도 소진 완료 (흐리게 하단)
      statusLabel: '이번 달/오늘 한도 소진 완료',
      estValue: 0,
      matchedBenefit: bestExhaustedBenefit?.benefit || null,
      exhausted: true
    };
  }
  if (isDormant || bestDormantBenefit) {
    return {
      rankGroup: 4, // 휴면(실적 미달 설정)
      statusLabel: '휴면 설정됨',
      estValue: bestDormantBenefit?.estValue || 0,
      matchedBenefit: bestDormantBenefit?.benefit || null,
      dormant: true
    };
  }

  return {
    rankGroup: 2,
    statusLabel: '활성',
    estValue: 0,
    matchedBenefit: null
  };
}
