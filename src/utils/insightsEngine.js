import {
  evaluateCardForQueryAndAmount,
  makeTxKey,
  resolveCardIdForMethod
} from './calculatorEngine.js';

/**
 * [2번 기능] 놓친 혜택 · 결제방식(간편결제 PG 경유 등) 교정 코치 리포트 생성
 */
export function generateBenefitCoachInsights(rows, cards, state, analysis) {
  const monthKey = analysis?.monthKey || '';
  const dismissed = new Set(state.dismissedCoachIds || []);
  const insights = [];
  let totalPotentialGain = 0;

  const currentRows = (rows || []).filter(
    (r) => r.type === '지출' && r.amount < 0 && (r.date || '').startsWith(monthKey)
  );

  for (const tx of currentRows) {
    const spend = -tx.amount;
    if (spend < 5000) continue;

    const text = `${tx.merchant} ${tx.minor} ${tx.major}`.toLowerCase();
    // 상품권/관리비/보험 등은 일반 피킹 비교에서 제외
    if (
      text.includes('상품권') ||
      text.includes('컬쳐랜드') ||
      text.includes('포인트리') ||
      tx.minor === '관리비' ||
      (text.includes('스마일페이') && spend >= 45000)
    ) {
      continue;
    }

    const txKey = makeTxKey(tx);
    if (dismissed.has(txKey)) continue;

    const usedCardId = resolveCardIdForMethod(
      tx.method,
      cards,
      state.customMethodMap || {},
      tx,
      state
    );
    const usedCard = cards.find((c) => c.id === usedCardId) || null;
    const isViaSimplePay = (tx.method || '').includes('간편결제');

    // 케이스 1: 하나 JADE Classic + 인앱/토스 PG 결제 (50% 디지털콘텐츠 적립 누락 함정)
    if (
      usedCardId === 'hana-jade-classic' &&
      (text.includes('구글플레이') || text.includes('앱스토어') || text.includes('_toss'))
    ) {
      const gain = Math.round(spend * 0.5) - Math.round(spend * 0.01);
      totalPotentialGain += gain;
      insights.push({
        id: txKey,
        date: tx.date,
        merchant: tx.merchant,
        spend,
        usedLabel: `${usedCard.name} (인앱/간편결제)`,
        severity: 'high',
        gainWon: gain,
        title: '인앱/간편결제 경유로 디지털콘텐츠 고율 적립 제외 주의',
        advice:
          '하나 JADE Classic의 OTT 50% 적립(또는 우체국 개이득 30% 캐시백)은 공식 웹/앱 카드 직접 정기결제만 인정되며, 구글플레이/토스 경유 시 기본 1%만 적립됩니다.'
      });
      continue;
    }

    // 케이스 2: 빕스 / 아웃백 / 올리브영에서 간편결제(카카오페이/네이버페이 등)로 결제한 경우
    if (
      isViaSimplePay &&
      (text.includes('빕스') || text.includes('vips') || text.includes('아웃백') || text.includes('올리브영'))
    ) {
      let currentEst = 0;
      if (usedCard) {
        const curSim = evaluateCardForQueryAndAmount(
          usedCard,
          state.cardStates?.[usedCard.id],
          tx.merchant,
          spend
        );
        currentEst = curSim.estValue || 0;
      }

      // 구 SFC 4 V3, CJ카드(패스-신), NEW우리V 중 최고 직접결제 혜택 찾기
      let bestDirect = null;
      for (const c of cards) {
        const sim = evaluateCardForQueryAndAmount(c, state.cardStates?.[c.id], tx.merchant, spend);
        if (sim.rankGroup === 1 && sim.estValue > 0) {
          if (!bestDirect || sim.estValue > bestDirect.estValue) {
            bestDirect = { card: c, estValue: sim.estValue, benefitTitle: sim.matchedBenefit?.title };
          }
        }
      }

      const diff = Math.max(0, (bestDirect?.estValue || 0) - currentEst);
      if (diff > 0 || isViaSimplePay) {
        totalPotentialGain += diff;
        const usedDesc = usedCard ? `${tx.method} (배정: ${usedCard.name})` : `${tx.method} (카드 미배정)`;
        insights.push({
          id: txKey,
          txKey,
          isSimplePay: isViaSimplePay,
          usedCardId: usedCardId || '',
          date: tx.date,
          merchant: tx.merchant,
          spend,
          usedLabel: usedDesc,
          severity: diff >= 3000 ? 'high' : 'medium',
          gainWon: diff,
          title: !usedCard
            ? `실제 결제한 카드를 선택해 실적을 반영해 주세요 (직접결제 최적: ${bestDirect?.card.name || '제휴카드'})`
            : bestDirect
              ? `${bestDirect.card.name} 실물/직접결제 시 최대 ${bestDirect.estValue.toLocaleString()}원 할인`
              : '간편결제 PG 경유 시 외식/제휴 할인 적용 여부 확인 필요',
          advice: !usedCard
            ? `뱅크샐러드에 [${tx.method}]로만 기록되어 어떤 카드로 결제했는지 미지정 상태입니다. 아래 드롭다운에서 그날 실제 선택한 카드를 지정해 주세요.`
            : usedCard.id === 'kb-nori-old'
              ? `노리체크 선택 기준 건당 최대 1만원(통합한도 차감) 할인 대상이며 카카오페이 PG 코드로 잡힐 경우 환급 누락 여부를 확인하세요. ${bestDirect && diff > 0 ? `(다음엔 [${bestDirect.card.name}] 실물 직접결제 시 통합한도 차감 없이 ${bestDirect.estValue.toLocaleString()}원 할인 가능)` : ''}`
              : `현재 [${usedCard.name}]으로 배정되었습니다. 제휴 외식·올리브영 매장은 간편결제 PG 경유 시 현장/청구할인이 제외될 수 있으니 카드사 혜택 적용 내역을 확인하세요.`
        });
        continue;
      }
    }

    // 케이스 3: 일반 고액/주요 가맹점 결제에서 더 유리한 활성 보유 카드가 있었던 경우 (차액 2,500원 이상만 깔끔하게 표시)
    if (spend >= 10000) {
      let currentEst = 0;
      if (usedCard) {
        const curSim = evaluateCardForQueryAndAmount(
          usedCard,
          state.cardStates?.[usedCard.id],
          tx.merchant,
          spend
        );
        currentEst = curSim.rankGroup === 1 ? curSim.estValue : 0;
      }

      let bestAlt = null;
      for (const c of cards) {
        if (c.id === usedCardId) continue;
        // 더모아는 분할결제 전용이므로 1만원 이상 일반 고액 비교에서는 제외
        if (c.id === 'shinhan-themore' && spend >= 10000) continue;
        const sim = evaluateCardForQueryAndAmount(c, state.cardStates?.[c.id], tx.merchant, spend);
        if (sim.rankGroup === 1 && !sim.isGenericFallback && sim.estValue > currentEst + 2500) {
          if (!bestAlt || sim.estValue > bestAlt.estValue) {
            bestAlt = { card: c, estValue: sim.estValue, benefitTitle: sim.matchedBenefit?.title };
          }
        }
      }

      if (bestAlt) {
        const gain = bestAlt.estValue - currentEst;
        totalPotentialGain += gain;
        insights.push({
          id: txKey,
          txKey,
          isSimplePay: isViaSimplePay,
          usedCardId: usedCardId || '',
          date: tx.date,
          merchant: tx.merchant,
          spend,
          usedLabel: usedCard
            ? `${isViaSimplePay ? `${tx.method} (배정: ${usedCard.name})` : usedCard.name}`
            : `${tx.method} (카드 미배정)`,
          severity: gain >= 4000 ? 'high' : 'low',
          gainWon: gain,
          title: `${bestAlt.card.name} 사용 시 +${gain.toLocaleString()}원 더 유리`,
          advice: `[${bestAlt.benefitTitle}] 잔여 한도가 열려 있어 약 ${bestAlt.estValue.toLocaleString()}원 혜택을 받을 수 있는 가맹점입니다.`
        });
      }
    }
  }

  insights.sort((a, b) => b.gainWon - a.gainWon);
  return {
    monthKey,
    totalPotentialGain,
    insights: insights.slice(0, 15)
  };
}

/**
 * [3번 기능] 신한 더모아(01/27 만료) 졸업 대비 2027.02~ 보유 14종 자동 재배치 플래너
 */
export function generatePostTheMorePlan(rows) {
  const themoreRows = (rows || []).filter(
    (r) =>
      r.type === '지출' &&
      r.amount < 0 &&
      ((r.method || '').includes('The More') || (r.method || '').includes('더모아'))
  );

  // 최근 완료 월(11월 우선, 없으면 전체 평균) 기준 실제 사용 패턴 집계
  const novRows = themoreRows.filter((r) => (r.date || '').startsWith('2026-11'));
  const sampleRows = novRows.length >= 10 ? novRows : themoreRows;
  const sampleLabel = novRows.length >= 10 ? '2026년 11월(1개월 완주 기준)' : '최근 엑셀 누적 기준';

  const buckets = {
    lgu: { label: 'LG U+ 통신요금 분할결제', spend: 0, count: 0, estPoints: 0 },
    liivm: { label: '국민은행 LiivM 알뜰폰 분할결제', spend: 0, count: 0, estPoints: 0 },
    utility: { label: 'KT스카이라이프 · 삼천리 도시가스', spend: 0, count: 0, estPoints: 0 },
    overseas: { label: 'Aliexpress 등 해외 직구', spend: 0, count: 0, estPoints: 0 },
    shoppingEtc: { label: '쿠팡 · 네이버페이 · 병원 · 기타 결제', spend: 0, count: 0, estPoints: 0 }
  };

  for (const r of sampleRows) {
    const s = -r.amount;
    const m = (r.merchant || '').toLowerCase();
    const rem = s >= 5000 ? s % 1000 : 0;

    if (m.includes('lg') && m.includes('u+')) {
      buckets.lgu.spend += s;
      buckets.lgu.count += 1;
      buckets.lgu.estPoints += rem * 2;
    } else if (m.includes('liivm')) {
      buckets.liivm.spend += s;
      buckets.liivm.count += 1;
      buckets.liivm.estPoints += rem * 2;
    } else if (m.includes('스카이라이프') || m.includes('삼천리') || m.includes('도시가스')) {
      buckets.utility.spend += s;
      buckets.utility.count += 1;
      buckets.utility.estPoints += rem;
    } else if (m.includes('aliexpress') || m.includes('amazon')) {
      buckets.overseas.spend += s;
      buckets.overseas.count += 1;
      buckets.overseas.estPoints += rem * 2;
    } else {
      buckets.shoppingEtc.spend += s;
      buckets.shoppingEtc.count += 1;
      const isDouble = m.includes('배달') || m.includes('우아한') || m.includes('요기요') || m.includes('백화점');
      buckets.shoppingEtc.estPoints += rem * (isDouble ? 2 : 1);
    }
  }

  const totalSpend = Object.values(buckets).reduce((a, b) => a + b.spend, 0);
  const totalPoints = Object.values(buckets).reduce((a, b) => a + b.estPoints, 0);

  const migrationRoutes = [
    {
      category: buckets.lgu.label,
      currentStat: `${buckets.lgu.count}회 · ${buckets.lgu.spend.toLocaleString()}원 (약 ${buckets.lgu.estPoints.toLocaleString()}P)`,
      nextCard: 'LG U+ NU우리카드 (1순위) / 카카오뱅크 신한카드(5천원 70회) 보조',
      nextBenefit: '월 10,000원 ~ 20,000원 자동납부 청구할인 + 짭모아 70회(5만원) 횟수 채우기',
      action:
        '2027년 2월 1일부터 더모아 5,999원 결제는 종료하되, LG U+ NU우리카드 자동이체(40만 실적 시 1만원~2만원 할인)를 기본으로 두고 남는 5,000원 즉시결제는 카카오뱅크 신한카드(70회=5만원 캐시백) 횟수 채우기로 활용하세요.'
    },
    {
      category: buckets.liivm.label,
      currentStat: `${buckets.liivm.count}회 · ${buckets.liivm.spend.toLocaleString()}원 (약 ${buckets.liivm.estPoints.toLocaleString()}P)`,
      nextCard: '더나은 체크카드 (실적용) 또는 하나 JADE Classic (1% 적립)',
      nextBenefit: '전월 30만원 실적 자동 기여 + 무실적 1% 적립',
      action:
        '알뜰폰(LiivM)은 통신 3사 전용 프로모션에서 제외되는 경우가 많으므로, 매일 분할결제를 종료하고 더나은 체크(30만 실적 채우기용) 또는 JADE Classic 1% 자동이체로 연결하세요.'
    },
    {
      category: buckets.utility.label,
      currentStat: `${buckets.utility.count}회 · ${buckets.utility.spend.toLocaleString()}원 (약 ${buckets.utility.estPoints.toLocaleString()}P)`,
      nextCard: '더나은 체크카드 (새마을금고) / KB 노리체크(구형)',
      nextBenefit: '공과금·통신성 지출을 전월 30만원 인정 실적으로 100% 전환',
      action:
        '타 카드는 도시가스·공과금이 실적에서 제외되지만 [더나은 체크]와 [구형 노리체크]는 공과금도 전월 실적으로 인정됩니다! 상테크 장수를 줄이는 실적 베이스로 활용하세요.'
    },
    {
      category: buckets.overseas.label,
      currentStat: `${buckets.overseas.count}회 · ${buckets.overseas.spend.toLocaleString()}원 (약 ${buckets.overseas.estPoints.toLocaleString()}P)`,
      nextCard: '삼성카드 SFC 4 V3 (무실적 1%) / 하나 JADE Classic (1~1.5%)',
      nextBenefit: '무실적 해외 1.0% 할인/적립 (50만 충족 시 JADE 1.5%)',
      action:
        '체크카드(더나은·노리·개이득)와 그린카드는 해외결제가 전월 실적에서 제외됩니다. 알리익스프레스 등 해외 결제는 반드시 SFC 4 V3(1%) 또는 JADE Classic(1~1.5%)으로 고정하세요.'
    },
    {
      category: '5천~3만원대 쇼핑·간편결제·OTT 재배치',
      currentStat: `${buckets.shoppingEtc.count}회 · ${buckets.shoppingEtc.spend.toLocaleString()}원`,
      nextCard: '① 더나은 체크(20%·월 1.8만) + ② 우체국 개이득(30%·월 1만)',
      nextBenefit: '월 최대 28,000원 고율 현금 캐시백으로 더모아 공백 방어',
      action:
        '① 더나은 체크로 [간편결제 3만 + 쿠팡/무신사 직접결제 3만 + 커피 3만 = 월 1.8만원 캐시백]을 1순위로 채우고, ② 우체국 개이득 체크(일반결제 10만원 실적만 충족)로 [OTT/쿠팡와우/패션 3.3만 결제 = 월 1만원 캐시백]을 깨우면 더모아 종료 손실을 대부분 만회할 수 있습니다!'
    }
  ];

  return {
    sampleLabel,
    totalSpend,
    totalPoints,
    daysLeftNote: '2027년 1월 31일 유효기간 만료 (2027년 1월 말일까지는 기존 5,999원 루틴 마지막 풀가동 가능)',
    migrationRoutes
  };
}

/**
 * [4번 기능] 월말 상테크(상품권 실적 채우기) 카드별 5만원권 필요 장수 원클릭 계산표
 */
export function generateSangtechPlan(cards, state, analysis, unitPrice = 46550) {
  const price = Math.max(10000, Number(unitPrice || 46550));
  const items = [];
  const issuerCreditGiftTotals = {}; // 카드사별 당월 신용카드 상품권 누적액 + 추가 필요액 (월 100만 한도 체크)

  for (const card of cards) {
    const cs = state.cardStates?.[card.id] || {};
    const targetTier =
      typeof cs.targetTier === 'number' ? cs.targetTier : card.defaultTargetTier;
    const allowGift =
      typeof cs.countGiftCardInParser === 'boolean'
        ? cs.countGiftCardInParser
        : Boolean(card.giftCard?.countGiftCardInParser);

    // 당월 이미 결제한 상품권 금액 집계 (신용카드 월 100만 한도 추적용)
    const curTxs = analysis?.summaryByCard?.[card.id]?.currentTxs || [];
    const currentGiftSpend = curTxs
      .filter((t) => t.tag === '상테크/상품권' || (t.reason || '').includes('상품권'))
      .reduce((acc, t) => acc + t.spend, 0);

    if (!card.isCheckCard && currentGiftSpend > 0) {
      issuerCreditGiftTotals[card.issuer] =
        (issuerCreditGiftTotals[card.issuer] || 0) + currentGiftSpend;
    }

    if (!allowGift || targetTier <= 0) continue;

    const effectiveRecognized =
      Number(cs.currentRecognizedSpend || 0) + Number(cs.manualSpendDelta || 0);
    const shortfall = cs.graduated ? 0 : Math.max(0, targetTier - effectiveRecognized);
    const sheetsNeeded = shortfall > 0 ? Math.ceil(shortfall / price) : 0;
    const purchaseCost = sheetsNeeded * price;
    const faceValue = sheetsNeeded * 50000;

    if (!card.isCheckCard && purchaseCost > 0) {
      issuerCreditGiftTotals[card.issuer] =
        (issuerCreditGiftTotals[card.issuer] || 0) + purchaseCost;
    }

    items.push({
      cardId: card.id,
      cardName: card.name,
      issuer: card.issuer,
      isCheckCard: card.isCheckCard,
      giftStatus: card.giftCard?.status,
      targetTier,
      effectiveRecognized,
      currentGiftSpend,
      shortfall,
      sheetsNeeded,
      purchaseCost,
      faceValue,
      overfillWon: Math.max(0, effectiveRecognized + purchaseCost - targetTier)
    });
  }

  // 부족 금액이 있는 카드 우선 정렬
  items.sort((a, b) => b.shortfall - a.shortfall);

  const totalSheets = items.reduce((a, x) => a + x.sheetsNeeded, 0);
  const totalPurchaseCost = items.reduce((a, x) => a + x.purchaseCost, 0);
  const totalFaceValue = items.reduce((a, x) => a + x.faceValue, 0);
  // 8% 환급 수수료 가정 시 순수 상테크 차익/비용 추정 (50,000 * 0.92 = 46,000원 현금화 기준)
  const estNetCashoutAt92Pct = totalSheets * 46000 - totalPurchaseCost;

  const issuerWarnings = Object.entries(issuerCreditGiftTotals)
    .map(([issuer, sum]) => ({
      issuer,
      totalCreditGiftSpend: sum,
      overLimit: sum > 1000000
    }))
    .sort((a, b) => b.totalCreditGiftSpend - a.totalCreditGiftSpend);

  return {
    unitPrice: price,
    totalSheets,
    totalPurchaseCost,
    totalFaceValue,
    estNetCashoutAt92Pct,
    items,
    issuerWarnings
  };
}
