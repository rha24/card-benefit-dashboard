/**
 * [5번 기능] 안드로이드 카드사/은행 앱 결제 푸시 알림 & SMS 스마트 파서
 * - MacroDroid 등에서 전달된 원본 알림 문자열에서 {카드ID, 승인일시, 금액, 취소여부, 가맹점명} 추출
 * - 카드 별칭(aliases)에 카드번호 뒤 4자리(예: 9815)를 등록해 두면 동일 카드사 다수 카드도 100% 정확 구분!
 */

export function parseKoreanCardNotification(payload, cards, now = new Date()) {
  const app = String(payload?.app || '').trim();
  const title = String(payload?.title || '').trim();
  const text = String(payload?.text || '').trim();
  const full = `${app} ${title} ${text}`.replace(/\s+/g, ' ').trim();

  if (!full) return null;

  // 1. 금액 추출 ('70,260원' 패턴, '누적 123,456원' / '잔액 123,456원' 제외)
  const cleanedForAmt = full
    .replace(/누적[\s:]*[\d,]+원/g, '')
    .replace(/잔액[\s:]*[\d,]+원/g, '')
    .replace(/한도[\s:]*[\d,]+원/g, '');

  const amtMatch = cleanedForAmt.match(/([\d,]{3,})\s*원/);
  if (!amtMatch) return null;
  const rawWon = Number(amtMatch[1].replace(/,/g, ''));
  if (!rawWon || rawWon <= 0) return null;

  const isCancel = /취소/.test(full);
  const signedAmount = isCancel ? rawWon : -rawWon; // 뱅크샐러드 규격과 동일: 지출은 음수(-), 취소는 양수(+)

  // 2. 날짜·시간 추출 (예: 12/20 19:52, 없으면 수신 시각 사용)
  const baseDate = payload?.receivedAt ? new Date(payload.receivedAt) : now;
  const y = baseDate.getFullYear();
  let dateStr = `${y}-${String(baseDate.getMonth() + 1).padStart(2, '0')}-${String(baseDate.getDate()).padStart(2, '0')}`;
  let timeStr = `${String(baseDate.getHours()).padStart(2, '0')}:${String(baseDate.getMinutes()).padStart(2, '0')}`;

  const dtMatch = full.match(/(\d{1,2})[./-](\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (dtMatch) {
    const mm = dtMatch[1].padStart(2, '0');
    const dd = dtMatch[2].padStart(2, '0');
    dateStr = `${y}-${mm}-${dd}`;
    timeStr = `${dtMatch[3].padStart(2, '0')}:${dtMatch[4]}`;
  } else {
    const tmOnly = full.match(/(\d{1,2}):(\d{2})/);
    if (tmOnly) timeStr = `${tmOnly[1].padStart(2, '0')}:${tmOnly[2]}`;
  }

  // 3. 카드 식별 (별칭/뒷자리 4자리 우선 -> 카드사/키워드 추론)
  let matchedCard = null;
  const lower = full.toLowerCase();
  const ambiguousMerchantAliases = new Set(['스타벅스', '쿠팡', '네이버', '갤러리아']);

  for (const c of cards) {
    const issuerKey = (c.issuer || '').replace(/카드|은행|\/제휴/g, '').trim().toLowerCase();
    for (const alias of c.aliases || []) {
      const a = alias.trim().toLowerCase();
      if (a.length < 3 || !lower.includes(a)) continue;
      // '스타벅스' 같은 가맹점명과 동일한 단독 별칭은 알림에 해당 카드사명도 함께 있을 때만 매칭
      if (ambiguousMerchantAliases.has(a) && issuerKey && !lower.includes(issuerKey)) {
        continue;
      }
      matchedCard = c;
      break;
    }
    if (matchedCard) break;
  }

  if (!matchedCard) {
    if (lower.includes('새마을') || lower.includes('mg') || lower.includes('더나은')) {
      matchedCard = cards.find((c) => c.id === 'mg-the-naeun');
    } else if (lower.includes('우체국') || lower.includes('개이득')) {
      matchedCard = cards.find((c) => c.id === 'epost-gaeideuk');
    } else if (lower.includes('카카오뱅크') || lower.includes('카뱅')) {
      matchedCard = cards.find((c) => c.id === 'kakaobank-shinhan');
    } else if (lower.includes('현대')) {
      matchedCard = cards.find((c) => c.id === 'naver-hyundai-ed1');
    } else if (lower.includes('하나') || lower.includes('jade') || lower.includes('제이드')) {
      matchedCard = cards.find((c) => c.id === 'hana-jade-classic');
    } else if (lower.includes('신한')) {
      matchedCard = cards.find((c) => c.id === 'shinhan-themore');
    } else if (lower.includes('삼성')) {
      matchedCard = cards.find((c) => c.id === 'samsung-sfc4-v3');
    } else if (lower.includes('국민') || lower.includes('kb')) {
      if (lower.includes('직장인')) matchedCard = cards.find((c) => c.id === 'kb-worker-bonus');
      else if (lower.includes('체크') || lower.includes('nori') || lower.includes('노리')) {
        matchedCard = cards.find((c) => c.id === 'kb-nori-old');
      } else {
        matchedCard = cards.find((c) => c.id === 'kb-cj-card') || cards.find((c) => c.id === 'kb-nori-old');
      }
    } else if (lower.includes('롯데')) {
      if (lower.includes('전기차') || lower.includes('충전') || lower.includes('그린') || lower.includes('스타벅스')) {
        matchedCard = cards.find((c) => c.id === 'anywhere-green-lotte');
      } else {
        matchedCard = cards.find((c) => c.id === 'coupang-lotte');
      }
    } else if (lower.includes('우리')) {
      if (lower.includes('u+') || lower.includes('통신')) {
        matchedCard = cards.find((c) => c.id === 'lgu-nu-woori');
      } else {
        matchedCard = cards.find((c) => c.id === 'new-woori-v');
      }
    }
  }

  // 4. 가맹점명 정제 추출
  let merchant = text || title;
  merchant = merchant
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\(일시불\)|일시불|\(\d+개월\)|체크카드승인|신용카드승인|승인취소|결제완료|승인/g, ' ')
    .replace(/[가-힣]\*[가-힣]님?/g, ' ')
    .replace(/누적[\s:]*[\d,]+원/g, ' ')
    .replace(/잔액[\s:]*[\d,]+원/g, ' ')
    .replace(/[\d,]{3,}\s*원/g, ' ')
    .replace(/\d{1,2}[./-]\d{1,2}\s+\d{1,2}:\d{2}/g, ' ')
    .replace(/\d{1,2}:\d{2}/g, ' ')
    .replace(/[\/|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!merchant || merchant.length < 2) {
    merchant = '실시간 푸시 결제';
  }

  return {
    pushId: payload?.id || `push-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: dateStr,
    time: timeStr,
    type: '지출',
    major: '실시간푸시',
    minor: isCancel ? '승인취소' : '카드승인',
    merchant,
    amount: signedAmount,
    method: matchedCard ? matchedCard.name : app || '미확인 카드',
    cardId: matchedCard ? matchedCard.id : null,
    fromPush: true,
    rawText: full
  };
}
