/**
 * 보유 카드 15종 공식 상품설명서·약관 교차 검증 마스터 데이터베이스
 * - Q1~Q6 반영: 정확한 에디션 확정, 만료 표시(더모아 01/27), 상품권 3중 구분, 할인건 실적제외 함정, 생활요금 실적 인정 기준
 * - Q7~Q12 반영: 스냅형 목표 구간(tiers)별 한도(limitByTier), 일간/월간/연간 주기, 최적 결제 금액 계산기(calcRule), 뱅크샐러드 가맹점 자동 매칭
 */

export const QUICK_SCENARIOS = [
  { id: 'coupang', label: '쿠팡 결제', query: '쿠팡', sampleAmount: 30000, icon: '📦' },
  { id: 'movie', label: '영화 (CGV/메박/롯시)', query: '영화', sampleAmount: 15000, icon: '🎬' },
  { id: 'oliveyoung', label: '올리브영', query: '올리브영', sampleAmount: 25000, icon: '💄' },
  { id: 'dining', label: '아웃백 / 빕스 외식', query: '아웃백', sampleAmount: 80000, icon: '🥩' },
  { id: 'naver', label: '네이버쇼핑 / N페이', query: '네이버', sampleAmount: 35000, icon: '🟢' },
  { id: 'coffee', label: '스타벅스 / 커피', query: '스타벅스', sampleAmount: 10000, icon: '☕' },
  { id: 'baemin', label: '배달의민족 / 요기요', query: '배달의민족', sampleAmount: 22000, icon: '🛵' },
  { id: 'ev', label: '전기차 충전', query: '전기차', sampleAmount: 15000, icon: '⚡' },
  { id: 'fuel', label: '주유소 (GS칼텍스 등)', query: '주유', sampleAmount: 50000, icon: '⛽' },
  { id: 'tax', label: '국세 · 지방세 납부', query: '지방세', sampleAmount: 100000, icon: '🏛️' },
  { id: 'ott', label: '넷플릭스 / 유튜브 OTT', query: '유튜브', sampleAmount: 14900, icon: '📺' },
  { id: 'small5999', label: '5,999원 분할/소액결제', query: '전가맹점', sampleAmount: 5999, icon: '🪙' }
];

export const CATEGORY_FILTERS = [
  { id: 'all', label: '전체' },
  { id: 'active', label: '🟢 활성(실적충족)' },
  { id: 'gift_ok', label: '상품권 실적 O' },
  { id: 'no_tier', label: '무실적 / 굴비' },
  { id: 'movie', label: '영화 (CGV/메박)' },
  { id: 'dining', label: '아웃백/빕스/외식' },
  { id: 'shopping', label: '쿠팡/네이버/쇼핑' },
  { id: 'coffee_delivery', label: '커피/배달/OTT' },
  { id: 'mobility_telco', label: '통신/전기차/주유' },
  { id: 'tax_utility', label: '세금/관리비/보험' }
];

export const INITIAL_CARDS = [
  {
    id: 'coupang-lotte',
    name: '쿠팡 롯데카드',
    issuer: '롯데카드',
    color: '#e11d48',
    statusBadge: '단종 (유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['쿠팡 롯데카드'],
    categories: ['gift_ok', 'shopping', 'movie'],
    tiers: [0, 300000, 500000, 700000],
    defaultTargetTier: 700000,
    hasZeroTierBenefit: false,
    summary: '쿠팡 15% 결제일할인(구간별 월 1만/2만/4만원), 롯데시네마 현장 1,500원 할인',
    giftCard: {
      status: 'yes',
      badgeText: '상품권 실적 O',
      spendRecognized: '인정 (전월실적 제외 항목에 상품권/선불충전 미포함)',
      benefitEligible: '제외 (쿠팡 기프트카드·상품권 구매분은 15% 할인 미적용)',
      paperOnlineVsPrepaid: '온라인/지류 상품권 실적 O · 선불전자지급수단 충전 실적 O',
      monthlyLimitNote: '롯데카드 신용 통합 상품권 월 100만원 한도 적용',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: false,
      discountBadgeText: '⛔ 할인건 실적제외',
      discountedSpendNote: '전월에 쿠팡 15% 할인이 적용된 매출 건 전체가 전월 실적에서 제외됩니다. (실적 30/50/70만은 반드시 상품권이나 쿠팡 외 결제로 채워야 함)',
      utilityTaxBadge: '생활요금 실적 O',
      utilityTaxDetail: '단기/장기카드대출·연회비·수수료·할인적용건만 실적 제외 (상품권 상테크로 실적 충족 최적)',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: ['쿠팡']
      }
    },
    cautions: [
      '기존 알려진 20만원 구간이 아닌 공식 약관 30만(1만) / 50만(2만) / 70만(4만) 구간 적용',
      '쿠팡에서 15% 할인받은 결제 건 원금 전체가 전월 실적에서 빠지므로 상품권 등으로 별도 실적 확보 필수',
      '쿠팡 기프트카드/쿠페이 머니 충전/상품권 카테고리는 15% 할인 제외'
    ],
    benefits: [
      {
        id: 'coupang-15',
        title: '쿠팡 15% 결제일할인',
        desc: '쿠팡(로켓와우/쿠페이 포함) 일반 상품 결제 시 15% 청구할인',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 10000, 500000: 20000, 700000: 40000 },
        keywords: ['쿠팡', '쿠페이', '로켓배송', '와우'],
        calcRule: { type: 'percent', rate: 0.15, minPayment: 100 }
      },
      {
        id: 'lotte-cinema',
        title: '롯데시네마 현장 1,500원 할인',
        desc: '롯데시네마 현장 매표소 결제 시 1,500원 할인 (일 1회, 월 5회, 연 12회)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 5, 500000: 5, 700000: 5 },
        keywords: ['롯데시네마', '영화'],
        calcRule: { type: 'fixed', amount: 1500, minPayment: 10000 }
      }
    ]
  },
  {
    id: 'lgu-nu-woori',
    name: 'LG U+ NU우리카드',
    issuer: '우리카드',
    color: '#0284c7',
    statusBadge: '단종 (유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['LG U+ NU우리카드', 'LG U+ 우리카드'],
    categories: ['mobility_telco'],
    tiers: [0, 400000, 800000, 1200000],
    defaultTargetTier: 400000,
    hasZeroTierBenefit: false,
    summary: 'LG U+ 통신요금 자동납부(또는 장기할부) 월 1만~2만원 청구할인',
    giftCard: {
      status: 'no',
      badgeText: '상품권 약관제외',
      spendRecognized: '약관상 제외 (단, 오픈마켓 일반PG 코드 매입 여부는 카드사 실적조회 확인 필요)',
      benefitEligible: '제외 (통신요금 자동납부 전용 할인 카드)',
      paperOnlineVsPrepaid: '모바일/지류 상품권 업종 실적 X · 기프트/선불카드·교통카드 충전 실적 X',
      monthlyLimitNote: '오픈마켓(스마일페이 일반결제 등) 상테크 시 아래 [엑셀 상품권/오픈마켓 실적 산입] 스위치로 대시보드 계산 방식 조절 가능',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 할인건 실적포함',
      discountedSpendNote: '통신요금 자동납부 할인 건 자체는 전월 실적에 포함되나, 무이자할부 이용 건은 전월 실적에서 제외됩니다.',
      utilityTaxBadge: '⛔ 세금·관리비·교통 제외',
      utilityTaxDetail: '국세·지방세·공과금·아파트관리비·임대료·대학등록금·후불/선불교통·고속버스·무이자할부 전월실적 제외',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: true,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '반드시 LG U+ 통신요금 자동납부(카드 자동이체)로 연결되어야 월 청구할인 적용 (즉시결제만 하면 자동납부 할인 미적용 주의)',
      '약관상 상품권·선불카드·아파트관리비·세금·공과금·교통카드 이용금액은 전월 실적 제외 명시'
    ],
    benefits: [
      {
        id: 'lgu-auto-bill',
        title: 'LG U+ 통신요금 자동납부 청구할인',
        desc: '40만 이상 1만원 / 80만 이상 1.5만원 / 120만 이상 2만원 청구할인 (여러 건 합산)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 400000,
        limitByTier: { 0: 0, 400000: 10000, 800000: 15000, 1200000: 20000 },
        keywords: ['LG U+', '유플러스', '통신요금자동이체', '휴대폰'],
        calcRule: { type: 'fixed', amount: 10000, minPayment: 10000 }
      }
    ]
  },
  {
    id: 'samsung-sfc4-v3',
    name: '삼성카드 SFC 4 V3',
    issuer: '삼성카드',
    color: '#1d4ed8',
    statusBadge: '단종 (구 SFC 유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['삼성카드 SFC 4 V3', '삼성카드 4 V3'],
    categories: ['gift_ok', 'no_tier', 'movie', 'dining', 'shopping', 'mobility_telco'],
    tiers: [0, 300000],
    defaultTargetTier: 300000,
    hasZeroTierBenefit: true,
    summary: 'CGV/메가박스/롯데시네마 5,000원, 아웃백 10%, 빕스 20%(구 SFC 우대), 무실적 마트/주유/온라인 1.5% · 음식점/병원 1%',
    giftCard: {
      status: 'conditional',
      badgeText: '상품권 조건부 O',
      spendRecognized: '온라인 상품권 실적 O (공식 상품설명서상 명시적 실적 제외 핵심은 아파트관리비)',
      benefitEligible: '제외 (상품권·선불카드 구매분은 청구할인 대상 제외)',
      paperOnlineVsPrepaid: '온라인 쇼핑몰 상품권(G마켓 등) 실적 O · 기프트/선불카드 충전 주의',
      monthlyLimitNote: '삼성카드 신용 상품권 월 100만원 한도 (할인점 내 상품권 구매는 할인 제외)',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 할인건 실적포함',
      discountedSpendNote: '할인받은 매출 건도 전월 이용금액(30만원)에 정상 포함됩니다. (단, 무이자할부·다이어트할부는 할인 제외)',
      utilityTaxBadge: '⛔ 아파트관리비 실적제외',
      utilityTaxDetail: '아파트관리비는 전월 실적에서 명시적 제외. 세금·공과금·4대보험·대중교통·택시는 할인 대상 제외',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: true,
        excludeTransit: true,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '구 SFC(Samsung Family Club) 제휴 우대 혜택: 아웃백 10% · 빕스 20% 할인은 타 제휴카드/통신사 할인과 중복 불가하며, 간편결제(카카오페이/네이버페이 등) 대신 실물카드(또는 삼성카드 직접결제) 권장, 백화점·마트 내 임대 입점매장 제외 주의',
      '영화 5,000원 할인은 티켓 12,000원 이상 결제 시(현장 또는 CGV/롯데시네마/메가박스 공식 앱·웹) 통합 월 1회 제공',
      '나의 선택할인(통신·커피·편의점·제과 택1, 월 2,000원)은 삼성카드 앱에서 선택 업종 확인 가능'
    ],
    benefits: [
      {
        id: 'sfc4-movie',
        title: 'CGV·롯데시네마·메가박스 5,000원 할인',
        desc: '12,000원 이상 현장 또는 공식 홈페이지·앱 예매 시 통합 월 1회 결제일할인',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['CGV', '롯데시네마', '메가박스', '영화'],
        calcRule: { type: 'fixed', amount: 5000, minPayment: 12000 }
      },
      {
        id: 'sfc4-outback',
        title: '[구 SFC 우대] 아웃백 스테이크하우스 10% 할인',
        desc: '전월(또는 직전 3개월 평균) 30만원 이상 · 일 1회, 월 1회(연 6회), 결제액 20만원 한도 (실물/직접결제 권장)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['아웃백'],
        calcRule: { type: 'percent', rate: 0.1, maxPerTx: 20000, minPayment: 10000 }
      },
      {
        id: 'sfc4-vips',
        title: '[구 SFC 우대] 빕스(VIPS) 20% 할인',
        desc: '전월(또는 직전 3개월 평균) 30만원 이상 · 일 1회, 월 1회 기준 추적 (타 쿠폰/간편결제 경유 주의)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['빕스', 'VIPS'],
        calcRule: { type: 'percent', rate: 0.2, maxPerTx: 40000, minPayment: 10000 }
      },
      {
        id: 'sfc4-choice',
        title: '나의 선택할인 2,000원 (통신/커피/편의점/제과 택1)',
        desc: '전월 30만원 이상 시 선택한 1개 영역에서 월 1회 2,000원 결제일할인',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['선택할인', '편의점', '커피', '제과'],
        calcRule: { type: 'fixed', amount: 2000, minPayment: 10000 }
      },
      {
        id: 'sfc4-15pct',
        title: '할인점·주유·온라인쇼핑몰 1.5% 무제한 할인',
        desc: '무실적·한도 없음 (이마트/트레이더스/홈플러스/롯데마트, 전 주유소/LPG, G마켓/옥션/11번가/쿠팡/삼성카드쇼핑)',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 0,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['이마트', '트레이더스', '홈플러스', '롯데마트', '주유', 'G마켓', '옥션', '11번가', '삼성카드 쇼핑'],
        calcRule: { type: 'percent', rate: 0.015, minPayment: 100 }
      },
      {
        id: 'sfc4-1pct',
        title: '오프라인 음식점·병원·약국·해외 1% / 전가맹점 0.5%',
        desc: '무실적·한도 없음 (음식점/병의원/약국은 오프라인 일반결제 기준 1%, 그 외 0.5%)',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 0,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['음식점', '병원', '약국', '치과', '해외', 'Aliexpress', '전가맹점'],
        calcRule: { type: 'percent', rate: 0.01, minPayment: 100 }
      }
    ]
  },
  {
    id: 'shinhan-themore',
    name: '신한은행 The More (더모아)',
    issuer: '신한카드',
    color: '#2563eb',
    statusBadge: '단종 (유지)',
    expiryBadge: '01/27 만료',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['신한은행 The More', '신한 더모아', 'The More'],
    categories: ['shopping', 'coffee_delivery', 'mobility_telco'],
    tiers: [0, 300000],
    defaultTargetTier: 300000,
    hasZeroTierBenefit: false,
    summary: '5천원 이상 결제 시 1천원 미만 잔돈 무제한 적립, 배달앱/OTT/통신/백화점/해외/할부 2배 적립',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적·적립 X',
      spendRecognized: '제외 (상품권·기프트·선불전자지급수단 구매 및 충전 모두 실적 제외)',
      benefitEligible: '제외 (2024.04 약관 개정으로 선불/상품권성 적립 적발 시 부당이득 포인트 사후 회수 주의)',
      paperOnlineVsPrepaid: '지류/온라인 상품권 X · 선불카드/선불전자지급수단 충전 X (절대 금지)',
      monthlyLimitNote: '유효기간 2027년 1월 만료 예정 — 상품권·선불 충전 거래 주의',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 적립건 실적포함',
      discountedSpendNote: '잔돈 및 더블 적립을 받은 일반 결제 건도 전월 실적 30만원에 정상 합산됩니다. (무이자/슬림할부 제외)',
      utilityTaxBadge: '⛔ 세금·관리비·4대보험 제외',
      utilityTaxDetail: '국세·지방세·4대보험·공과금·아파트관리비·대학등록금·기프트/선불충전 전월실적 및 적립 제외',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '⚠️ 2027년 1월 유효기간 만료 예정 (단종 카드로 재발급·갱신 불가)',
      '동일 가맹점(신한카드 가맹점 번호 기준) 1일 1회만 적립 — 네이버페이/토스페이 등 공용 PG 번호 중복 시 하루 1건만 인정되므로 주의',
      '5,999원 결제 시 기본 최대 999P(약 16.6%), 특별가맹점(통신/배달/OTT/백화점/해외) 최대 1,998P(약 33.3%) 적립'
    ],
    benefits: [
      {
        id: 'themore-daily-lgu',
        title: '[오늘 1일1회] LG U+ 통신 즉시결제 (2배 적립)',
        desc: '이동통신 특별적립 5,999원 결제 시 1,998P (매일 자정 자동 리셋)',
        type: 'count',
        period: 'daily',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['LG  U+통신요금', 'LG U+', '통신'],
        calcRule: { type: 'themore', double: true }
      },
      {
        id: 'themore-daily-liivm',
        title: '[오늘 1일1회] 국민은행 LiivM 통신 (2배/기본)',
        desc: 'LiivM 5,999원 분할결제 일 1회 체크 (매일 자정 자동 리셋)',
        type: 'count',
        period: 'daily',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['국민은행LiivM', 'LiivM', '리브엠'],
        calcRule: { type: 'themore', double: true }
      },
      {
        id: 'themore-daily-skylife',
        title: '[오늘 1일1회] KT스카이라이프 / 도시가스',
        desc: '5,999원 분할결제 동일 가맹점 일 1회 체크 (매일 자정 자동 리셋)',
        type: 'count',
        period: 'daily',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['KT스카이라이프', '삼천리 도시가스'],
        calcRule: { type: 'themore', double: false }
      },
      {
        id: 'themore-double',
        title: '배달앱·OTT·백화점·통신·해외 2배 잔돈 적립',
        desc: '5,000원 이상 결제 시 1,000원 미만 금액 2배 적립 (배민/요기요, 넷플릭스/유튜브/멜론, 롯데/현대/신세계백화점, 해외 Aliexpress 등)',
        type: 'unlimited',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['배달의민족', '우아한형제들', '요기요', '넷플릭스', '유튜브', '멜론', '백화점', '해외', 'aliexpress'],
        calcRule: { type: 'themore', double: true }
      },
      {
        id: 'themore-basic',
        title: '전 가맹점 5천원 이상 1천원 미만 잔돈 적립',
        desc: '월 한도 제한 없음 (동일 가맹점 1일 1회, 5,000원 이상 결제 시 최대 999P)',
        type: 'unlimited',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['전가맹점', '더모아', '잔돈'],
        calcRule: { type: 'themore', double: false }
      }
    ]
  },
  {
    id: 'kakaobank-shinhan',
    name: '카카오뱅크 신한카드',
    issuer: '신한카드',
    color: '#eab308',
    statusBadge: '단종 (짭모아)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['카카오뱅크', '카카오뱅크 신한카드', '카뱅 신한카드', '신한 카카오뱅크'],
    categories: ['no_tier', 'coffee_delivery', 'mobility_telco'],
    tiers: [0, 400000],
    defaultTargetTier: 0,
    hasZeroTierBenefit: true,
    summary: '[무실적] 5천원 이상 10회당 캐시백(10회 2천 ~ 70회 월 최대 5만원) + [전월 40만↑] 배민·요기요·카카오T 5천원↑ 3,000원(각 월 2회)',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적·횟수 X',
      spendRecognized: '제외 (상품권·기프트카드·선불카드·선불전자지급수단 구매 및 충전은 전월실적 40만 및 70회 횟수 카운트 모두 제외)',
      benefitEligible: '제외 (유가증권 및 선불 충전은 횟수 카운트·캐시백 모두 제외)',
      paperOnlineVsPrepaid: '상품권/기프트카드 X · 선불카드/선불전자지급수단 충전 X',
      monthlyLimitNote: '기본 70회 캐시백(5천원×70회=35만원 사용 시 5만원 캐시백, 피킹률 14.3%)은 전월 실적 무관!',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 캐시백건 실적포함',
      discountedSpendNote: '5,000원 이상 기본 횟수 카운트 결제 건도 생활 영역(배달앱·카카오T) 전월 실적 40만원에 정상 합산됩니다.',
      utilityTaxBadge: '⛔ 세금·수도·하이패스·해외 횟수제외',
      utilityTaxDetail: '10번마다 캐시백 횟수 제외: 동일가맹점 1일 2회 이상(하루 1회만 인정), 상품권·선불충전, 국세·지방세·수도요금, 후불대중교통·하이패스, 무승인, 해외결제, 취소건',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxWaterOnly: true,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: true,
        excludeOverseas: true,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '구간별 캐시백(5,000원 이상 국내결제): 10회 2천 / 20회 5천 / 30회 1만 / 40회 1.5만 / 50회 2만 / 60회 3만 / 70회 5만원',
      '1일(0시~24시) 기준 동일 가맹점에서 2회 이상 결제해도 1회만 카운트됨 (네이버페이/스마일페이 등 공용 PG 가맹점 번호 중복 주의!)',
      '배달의민족·요기요 및 카카오T 3,000원 캐시백(각 월 2회, 건당 5,000원 이상)은 전월 이용금액 40만원 이상 시에만 제공'
    ],
    benefits: [
      {
        id: 'kbsh-count70',
        title: '5천원 이상 10번마다 캐시백 (월 최대 70회 = 5만원)',
        desc: '전월 실적 무관 · 10회(2천)/20회(5천)/30회(1만)/40회(1.5만)/50회(2만)/60회(3만)/70회(5만) · 동일 가맹점 1일 1회',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 0,
        limitByTier: { 0: 70, 400000: 70 },
        keywords: ['전가맹점', '5천원', '짭모아'],
        calcRule: { type: 'fixed', amount: 714, minPayment: 5000 }
      },
      {
        id: 'kbsh-delivery',
        title: '배달의민족·요기요 5천원 이상 3,000원 캐시백',
        desc: '전월 40만원 이상 · 통합 월 2회 (월 최대 6,000원, 공식앱 직접결제 권장)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 400000,
        limitByTier: { 0: 0, 400000: 2 },
        keywords: ['배달의민족', '우아한형제들', '요기요'],
        calcRule: { type: 'fixed', amount: 3000, minPayment: 5000 }
      },
      {
        id: 'kbsh-kakaot',
        title: '카카오 T (택시·대리·주차·바이크) 5천원 이상 3,000원 캐시백',
        desc: '전월 40만원 이상 · 월 2회 (월 최대 6,000원)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 400000,
        limitByTier: { 0: 0, 400000: 2 },
        keywords: ['카카오T', '카카오모빌리티', '택시'],
        calcRule: { type: 'fixed', amount: 3000, minPayment: 5000 }
      }
    ]
  },
  {
    id: 'anywhere-green-lotte',
    name: '어디로든 그린카드 (롯데)',
    issuer: '롯데카드',
    color: '#16a34a',
    statusBadge: '발급중 (유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['어디로든그린카드', '어디로든 그린카드'],
    categories: ['mobility_telco', 'coffee_delivery'],
    tiers: [0, 300000, 600000],
    defaultTargetTier: 300000,
    sharedCapByTier: { 0: 0, 300000: 30000, 600000: 40000 },
    hasZeroTierBenefit: false,
    summary: '전기차·수소차 충전 20~40%(월 2만P), 대중교통/고속버스/커피/공유모빌리티 각 10%(월 5천P) · 통합 3만~4만P',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적·적립 X',
      spendRecognized: '제외 (모바일 포함 상품권, 기프트·선불카드, 포인트/사이버머니 충전 모두 실적 제외)',
      benefitEligible: '제외',
      paperOnlineVsPrepaid: '지류/모바일 상품권 실적 X · 기프트/선불카드·사이버머니 충전 실적 X',
      monthlyLimitNote: '실적 30만원은 학원비·일반 쇼핑·전기차 충전(일시불) 등 순수 국내 가맹점 결제로 충족 필요',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 적립건 실적포함',
      discountedSpendNote: '전기차 충전·커피 등 적립받은 국내 일시불 매출은 전월 실적에 포함되나, 후불교통·해외결제·무이자할부는 실적에서 제외됩니다!',
      utilityTaxBadge: '⛔ 세금·관리비·후불교통·초중고 제외',
      utilityTaxDetail: '국세·지방세·전기/가스/수도·아파트관리비·4대보험·초중고/대학 납입금·후불교통·해외거래·무이자할부 모두 전월실적 제외',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: true,
        excludeOverseas: true,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '롯데카드 발급분 확정 약관: 전월 30만 이상 통합 3만P(전기차 20%), 60만 이상 통합 4만P(전기차 40%) 한도 적용',
      '후불교통(버스/지하철)과 해외 결제(Aliexpress 등)는 10% 적립을 받더라도 다음 달 전월 실적 산정에서는 제외됨!',
      '아파트 관리비에 합산 청구되는 전기차 충전 요금 및 백화점/마트 입점 커피매장·선불충전은 적립 제외'
    ],
    benefits: [
      {
        id: 'green-ev',
        title: '전기차·수소차 충전 20%~40% 에코머니 적립',
        desc: '30만 구간 20% / 60만 구간 40% 적립 (두 구간 모두 월 최대 20,000P 한도)',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 20000, 600000: 20000 },
        keywords: ['전기차', '전기차충전', '전기차충전빌링', '플러그링크', '수소차'],
        calcRule: { type: 'percentByTier', rateByTier: { 300000: 0.2, 600000: 0.4 }, minPayment: 100 }
      },
      {
        id: 'green-coffee',
        title: '스타벅스·폴바셋·이디야 10% 적립',
        desc: '현장 및 공식 앱 결제 시 10% 적립 (월 최대 5,000P, 입점매장·상품권/충전 제외)',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 5000, 600000: 5000 },
        keywords: ['스타벅스', '폴바셋', '이디야'],
        calcRule: { type: 'percent', rate: 0.1, minPayment: 100 }
      },
      {
        id: 'green-transit',
        title: '대중교통(버스/지하철) 10% 적립',
        desc: '후불교통 월 최대 5,000P 적립 (단, 후불교통 이용액 자체는 전월 실적에서 제외)',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 5000, 600000: 5000 },
        keywords: ['대중교통', '버스', '지하철'],
        calcRule: { type: 'percent', rate: 0.1, minPayment: 100 }
      },
      {
        id: 'green-bus-sharing',
        title: '고속버스 10%(월 5천P) / 공유모빌리티 10%(월 5천P)',
        desc: '고속버스(매표소/공식앱) 월 5,000P · 쏘카/그린카/따릉이 등 공유모빌리티 월 5,000P',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 5000, 600000: 5000 },
        keywords: ['고속버스', '쏘카', '그린카', '투루카', '따릉이'],
        calcRule: { type: 'percent', rate: 0.1, minPayment: 100 }
      }
    ]
  },
  {
    id: 'new-woori-v',
    name: '카드의정석 NEW우리V카드',
    issuer: '우리카드',
    color: '#0369a1',
    statusBadge: '단종 (유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['카드의정석 NEW우리V카드', 'NEW우리V카드'],
    categories: ['gift_ok', 'movie', 'dining', 'coffee_delivery', 'mobility_telco'],
    tiers: [0, 300000, 500000, 1000000],
    defaultTargetTier: 300000,
    hasZeroTierBenefit: false,
    summary: '아웃백·애슐리·TGIF 25%, 영화 6,000원, 스벅·탐탐 20%, 5대업종(마트/백화점/주유/병원/학원) 5% 할인',
    giftCard: {
      status: 'yes',
      badgeText: '상품권 실적 O',
      spendRecognized: '인정 (공식 약관상 전월실적 제외가 단기/장기카드대출·수수료·이자·연회비뿐인 구형 약관)',
      benefitEligible: '제외 (커피 선불카드·상품권 구입 등 할인 제외)',
      paperOnlineVsPrepaid: '온라인/지류 상품권 실적 O · 선불충전 실적 O',
      monthlyLimitNote: '우리카드 신용 통합 상품권 월 100만원 한도 적용 (월 30만원 상테크 효율 최상)',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 할인건 실적포함',
      discountedSpendNote: '할인받은 영화·외식·5대업종 결제 금액도 전월 실적 30만원에 정상 포함됩니다.',
      utilityTaxBadge: '🟢 생활요금 실적 관대',
      utilityTaxDetail: '현금서비스·카드론·연회비·수수료 외 별도 세금/관리비 실적 제외 조항이 없는 관대한 구형 약관',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '아웃백·애슐리·TGIF·매드포갈릭·피자헛(매장) 25% 할인은 백화점/대형마트 입점 매장 제외 (건당 최대 25,000원 할인)',
      '영화 6,000원 할인은 10,000원 이상 현장 또는 공식 웹/앱 예매 시 월 1회 · 연 6회 제공 (예매대행 사이트 제외)',
      '5대 업종 5% 할인은 마트/백화점 온라인몰·SSM·약국·LPG 제외, 학원은 방문 결제만 인정 (통합 일 1회, 월 3회)'
    ],
    benefits: [
      {
        id: 'wooriv-movie',
        title: 'CGV·롯데시네마·메가박스 1만원 이상 6,000원 할인',
        desc: '통합 월 1회 (연 6회 한도, 공식 앱/웹 및 현장 결제 한정)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1, 500000: 1, 1000000: 1 },
        keywords: ['CGV', '롯데시네마', '메가박스', '영화'],
        calcRule: { type: 'fixed', amount: 6000, minPayment: 10000 }
      },
      {
        id: 'wooriv-movie-annual',
        title: '[연간한도] 영화 6,000원 할인 (연 6회 추적)',
        desc: '1월~12월 기준 연간 총 6회 한도 추적 (매년 1월 1일 자동 리셋)',
        type: 'count',
        period: 'yearly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 6, 500000: 6, 1000000: 6 },
        keywords: ['영화연간'],
        calcRule: null
      },
      {
        id: 'wooriv-dining',
        title: '아웃백·애슐리·TGIF·매드포갈릭·피자헛 25% 청구할인',
        desc: '건당 최대 25,000원 할인 (온더보더는 20% 최대 2만원, 백화점/마트 입점매장 제외)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 2, 500000: 2, 1000000: 2 },
        keywords: ['아웃백', '애슐리', 'TGIF', '매드포갈릭', '피자헛', '온더보더'],
        calcRule: { type: 'percent', rate: 0.25, maxPerTx: 25000, minPayment: 10000 }
      },
      {
        id: 'wooriv-coffee',
        title: '스타벅스·탐앤탐스 20% 청구할인 (월 최대 5천원)',
        desc: '통합 일 1회, 월 2회, 월 최대 5,000원 할인 (선불카드/상품권 제외)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 2, 500000: 2, 1000000: 2 },
        keywords: ['스타벅스', '탐앤탐스'],
        calcRule: { type: 'percent', rate: 0.2, maxPerTx: 5000, minPayment: 1000 }
      },
      {
        id: 'wooriv-5major',
        title: '5대 업종(백화점·대형마트·주유·병의원·학원) 5% 할인',
        desc: '통합 일 1회·월 3회, 구간별 월 5,000원 / 7,000원 / 10,000원 한도 (오프라인 매장 기준)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 5000, 500000: 7000, 1000000: 10000 },
        keywords: ['백화점', '이마트', '롯데마트', '홈플러스', '주유', '병원', '의원', '치과', '소아과', '학원'],
        calcRule: { type: 'percent', rate: 0.05, minPayment: 1000 }
      }
    ]
  },
  {
    id: 'naver-hyundai-ed1',
    name: '네이버 현대카드 (구형 Ed.1)',
    issuer: '현대카드',
    color: '#10b981',
    statusBadge: '단종 (구형 Ed.1)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['네이버 현대카드'],
    categories: ['shopping'],
    tiers: [0, 300000],
    defaultTargetTier: 300000,
    hasZeroTierBenefit: false,
    summary: '전월 30만원 충족 시 네이버플러스 멤버십 무료(월 4,900원) + 멤버십 대상 5% 적립(월 1만P) + 그 외 1% 무제한',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적·적립 X',
      spendRecognized: '제외 (상품권 등 현금성 유가증권 구매 및 선불카드 충전금액 전월실적 제외)',
      benefitEligible: '제외 (네이버페이 결제 페이지에 +5% 아이콘이 떠도 상품권·기프티콘·외식상품권은 5% 적립 제외)',
      paperOnlineVsPrepaid: '상품권/기프티콘/유가증권 실적 X · 선불카드 충전 실적 X',
      monthlyLimitNote: '뱅크샐러드에서 [네이버페이 간편결제]로 잡히는 일반 쇼핑 건을 이 카드로 매핑하면 실적이 정확히 집계됩니다',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 적립건 실적포함 (무이자제외)',
      discountedSpendNote: '네이버페이 포인트 적립을 받은 일반 결제 건은 전월 실적에 포함되나, 무이자할부 및 현대카드 자체 할인 적용 건은 실적에서 제외됩니다.',
      utilityTaxBadge: '⛔ 세금·관리비·통행료 제외',
      utilityTaxDetail: '국세·지방세·4대보험·전기/도시가스/아파트관리비·초중고/대학등록금·고속도로 통행료·무이자할부 실적 제외',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '구형 Edition 1 확정: 전월 30만원 단일 구간으로 네이버플러스 멤버십 무료 이용권 + 월 20만원 결제분까지 5%(최대 1만P) 적립',
      '네이버페이로 도서문화상품권/컬쳐랜드/배민상품권 등을 결제한 금액은 실적 30만원과 5% 적립 모두 제외됨'
    ],
    benefits: [
      {
        id: 'naver-membership',
        title: '네이버플러스 멤버십 무료 이용권 (4,900원 상당)',
        desc: '전월 30만원 이상 시 매월 멤버십 정기결제 무료 자동 적용',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 1 },
        keywords: ['네이버플러스', '멤버십'],
        calcRule: { type: 'fixed', amount: 4900, minPayment: 4900 }
      },
      {
        id: 'naver-5pct',
        title: '네이버플러스 멤버십 대상 5% 적립 (월 최대 1만P)',
        desc: '멤버십 적립 대상 네이버쇼핑 결제 시 5% 추가 적립 (월 이용금액 20만원 한도)',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 10000 },
        keywords: ['네이버', '네이버쇼핑', '네이버페이', '스마트스토어'],
        calcRule: { type: 'percent', rate: 0.05, minPayment: 100 }
      },
      {
        id: 'naver-1pct',
        title: '그 외 국내외 전 가맹점 1% 무제한 적립',
        desc: '전월 30만원 이상 시 적립 한도 제한 없이 1% 네이버페이 포인트 적립',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['전가맹점', 'SSG', '코스트코', '오프라인'],
        calcRule: { type: 'percent', rate: 0.01, minPayment: 100 }
      }
    ]
  },
  {
    id: 'kb-cj-card',
    name: 'CJ카드(패스-신) 국민카드',
    issuer: 'KB국민카드',
    color: '#f97316',
    statusBadge: '단종 (KB굴비)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: true,
    aliases: ['CJ카드(패스-신)', 'The CJ KB국민카드', 'CJ KB국민카드'],
    categories: ['no_tier', 'movie', 'dining', 'shopping'],
    tiers: [0, 300000],
    defaultTargetTier: 0,
    hasZeroTierBenefit: true,
    summary: '[KB굴비·무실적] 올리브영 10% 현장할인+1% 적립, 빕스 20%, 뚜레쥬르 10%, CGV 2,000~6,000원 할인',
    giftCard: {
      status: 'yes',
      badgeText: 'KB굴비 통합실적 공유',
      spendRecognized: '굴비카드 (본 카드 단독 실적 불필요 — 노리체크/직장인보너스 등 본인 KB국민카드 합산 실적 공유)',
      benefitEligible: '제외 (올리브영 기프트카드·백화점/문화상품권 구매 시 할인 제외)',
      paperOnlineVsPrepaid: '단독 상테크 불필요 (올리브영·빕스·뚜레쥬르는 무실적 상시 현장할인)',
      monthlyLimitNote: 'CGV 6,000원 할인만 직전 3개월 KB국민 합산 월평균 30만원 이상 기준 (미달 시에도 2,000~3,000원 할인)',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ KB굴비·무실적',
      discountedSpendNote: '본 카드를 평소 안 써도 올리브영 10%·빕스 20%·뚜레쥬르 10% 현장할인이 즉시 적용됩니다.',
      utilityTaxBadge: '🟢 단독 실적 불필요',
      utilityTaxDetail: '백화점·대형마트·쇼핑몰·철도역사 내 임대 입점 매장과 타 간편결제(네이버/카카오페이 PG) 경유 시 할인 제외 주의',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '올리브영/빕스/뚜레쥬르 결제 시 네이버페이·카카오페이 등 간편결제 PG를 거치면 업종 코드 불일치로 현장할인이 누락될 수 있으니 실물카드 또는 KB Pay 직접 결제 권장',
      '백화점·대형마트·역사 입점 올리브영/뚜레쥬르 매장은 현장할인 제외'
    ],
    benefits: [
      {
        id: 'cj-oliveyoung',
        title: '올리브영 10% 현장할인 + 1% CJ ONE 적립',
        desc: '전월 실적 무관 상시 제공 (단독 매장 실물/KB Pay 결제 권장, 상품권·입점매장 제외)',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 0,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['올리브영', 'CJ올리브영'],
        calcRule: { type: 'percent', rate: 0.11, minPayment: 1000 }
      },
      {
        id: 'cj-vips-tlj',
        title: '빕스(VIPS) 20% · 뚜레쥬르 10% 현장할인',
        desc: '전월 실적 무관 (빕스 일 1회 결제액 20만원 한도, 타 제휴할인 중복 불가)',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 0,
        limitByTier: { 0: 0, 300000: 0 },
        keywords: ['빕스', 'VIPS', '뚜레쥬르', 'CJ온스타일'],
        calcRule: { type: 'percent', rate: 0.2, maxPerTx: 40000, minPayment: 1000 }
      },
      {
        id: 'cj-cgv',
        title: 'CGV 영화 2,000원 ~ 6,000원 청구할인',
        desc: '일 1회(연 12회), 직전 3개월 KB 평균 30만 이상 시 6,000원 / 미만 시 2,000~3,000원 할인',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 0,
        limitByTier: { 0: 2, 300000: 2 },
        keywords: ['CGV', '영화'],
        calcRule: { type: 'fixedByTier', amountByTier: { 0: 3000, 300000: 6000 }, minPayment: 8500 }
      }
    ]
  },
  {
    id: 'kb-nori-old',
    name: 'KB국민 nori 체크카드 (구형)',
    issuer: 'KB국민카드',
    color: '#ca8a04',
    statusBadge: '체크 (구형 nori)',
    expiryBadge: '',
    isCheckCard: true,
    isGulbi: false,
    aliases: ['KB국민 nori 체크카드(RF)', 'KB국민 nori 체크카드', '노리체크카드'],
    categories: ['gift_ok', 'movie', 'dining', 'coffee_delivery', 'mobility_telco'],
    tiers: [0, 200000, 300000, 500000, 1000000],
    defaultTargetTier: 200000,
    sharedCapByTier: { 0: 0, 200000: 10000, 300000: 20000, 500000: 30000, 1000000: 50000 },
    hasZeroTierBenefit: false,
    summary: '구간별 월 통합할인한도 1만~5만원 · CGV 35%, 아웃백/빕스 20%, 스벅 20%, 대중교통 10%(30만↑), 통신 2,500원(30만↑)',
    giftCard: {
      status: 'yes',
      badgeText: '상품권·충전 실적 O',
      spendRecognized: '인정 (제외 대상이 후불교통·무승인·정부지원금·해외뿐이라 상품권·포인트리 충전 등이 전월실적 인정)',
      benefitEligible: '제외 (상품권/충전 건 자체는 할인 미적용)',
      paperOnlineVsPrepaid: '상품권 구매 실적 O · 포인트리/선불 충전 실적 O',
      monthlyLimitNote: '20만원 실적만 채워도 월 통합할인한도 1만원(CGV 35% + 스벅/외식) 활성화, KB 굴비 실적에도 합산됨!',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 할인건 실적포함',
      discountedSpendNote: '할인받은 영화·외식·커피 결제액도 전월 실적에 포함됩니다. (단, 후불 대중교통 이용금액은 실적 제외!)',
      utilityTaxBadge: '🟢 세금·관리비 실적 O (교통제외)',
      utilityTaxDetail: '후불교통·무승인(통행료/자판기)·정부지원금·해외결제만 전월 실적 제외',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: true,
        excludeOverseas: true,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '구형 nori 확정: 기본 할인(CGV·외식·스벅·GS25·서점)은 전월 20만원 이상부터, 대중교통(10%)과 이동통신(2,500원)은 전월 30만원 이상일 때만 적용',
      '모든 할인은 구간별 월간 통합할인한도(20만: 1만 / 30만: 2만 / 50만: 3만 / 100만: 5만원) 내에서 차감'
    ],
    benefits: [
      {
        id: 'nori-pool',
        title: '월간 통합할인한도 사용 현황',
        desc: '20만(1만원) / 30만(2만원) / 50만(3만원) / 100만(5만원) 통합 한도 공유',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 10000, 300000: 20000, 500000: 30000, 1000000: 50000 },
        keywords: ['노리통합한도'],
        calcRule: null
      },
      {
        id: 'nori-cgv',
        title: 'CGV 건당 1만원 이상 35% 환급할인',
        desc: '건당 이용금액 2만원까지 (건당 최대 7,000원 할인, 전월 20만원 이상)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 2, 300000: 3, 500000: 4, 1000000: 5 },
        keywords: ['CGV', '영화'],
        calcRule: { type: 'percent', rate: 0.35, maxPerTx: 7000, minPayment: 10000 }
      },
      {
        id: 'nori-dining',
        title: '아웃백·빕스 건당 3만원 이상 20% 환급할인',
        desc: '건당 이용금액 5만원까지 (건당 최대 10,000원 할인, 전월 20만원 이상)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 1, 300000: 2, 500000: 3, 1000000: 5 },
        keywords: ['아웃백', '빕스', 'VIPS'],
        calcRule: { type: 'percent', rate: 0.2, maxPerTx: 10000, minPayment: 30000 }
      },
      {
        id: 'nori-starbucks',
        title: '스타벅스 건당 1만원 이상 20% 환급할인',
        desc: '건당 이용금액 2만원까지 (건당 최대 4,000원 할인, 전월 20만원 이상, 선불충전 제외)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 2, 300000: 3, 500000: 4, 1000000: 5 },
        keywords: ['스타벅스'],
        calcRule: { type: 'percent', rate: 0.2, maxPerTx: 4000, minPayment: 10000 }
      },
      {
        id: 'nori-transit-telco',
        title: '대중교통 10%(월 2천원) / 통신 자동이체 5만↑ 2,500원',
        desc: '전월 30만원 이상 달성 시에만 제공 (이동통신 월 1회, 대중교통 월 2,000원 한도)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 300000,
        limitByTier: { 0: 0, 200000: 0, 300000: 4500, 500000: 4500, 1000000: 4500 },
        keywords: ['대중교통', '버스', '지하철', '통신'],
        calcRule: { type: 'percent', rate: 0.1, maxPerTx: 2000, minPayment: 1000 }
      }
    ]
  },
  {
    id: 'mg-the-naeun',
    name: '더나은 체크카드 (새마을금고)',
    issuer: 'MG새마을금고',
    color: '#0ea5e9',
    statusBadge: '단종 (체크 유지)',
    expiryBadge: '',
    isCheckCard: true,
    isGulbi: false,
    aliases: ['더나은(VISA_비교통)', '더나은 체크카드', '더나은'],
    categories: ['gift_ok', 'shopping', 'coffee_delivery'],
    tiers: [0, 300000],
    defaultTargetTier: 300000,
    hasZeroTierBenefit: false,
    summary: '전월 30만원 · 간편결제(N페이/카페이/페이코) 20%(6천) + 쇼핑(쿠팡/무신사 등) 20%(6천) + 커피 20%(6천) = 월 최대 1.8만원',
    giftCard: {
      status: 'yes',
      badgeText: '상품권·세금 실적 O',
      spendRecognized: '인정 (전월실적 제외 대상이 해외결제·소액신용 후불교통 단 2개뿐! 상품권·세금·관리비 모두 실적 포함)',
      benefitEligible: '제외 (상품권·포인트/적립금 충전·선불카드 구매는 20% 캐시백 대상에서 제외)',
      paperOnlineVsPrepaid: '온라인/지류 상품권 전월실적 O · 선불/포인트 충전 전월실적 O (캐시백만 X)',
      monthlyLimitNote: '체크카드라 신용 상품권 100만 한도와도 무관하며 부족 실적 채우기 가장 쉬운 핵심 카드',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 캐시백건 실적포함',
      discountedSpendNote: '20% 캐시백을 받은 쿠팡·간편결제·커피 결제액(예: 9만원 사용)도 전월 실적 30만원에 그대로 포함됩니다!',
      utilityTaxBadge: '🟢 세금·공과금·관리비 실적 O',
      utilityTaxDetail: '해외가맹점 및 후불교통 이용액만 실적 제외 (국세·지방세·관리비·공과금도 실적 인정, 단 캐시백은 제외)',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: true,
        excludeOverseas: true,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '쿠팡/무신사에서 네이버페이·카카오페이·페이코로 결제하면 [온라인쇼핑]이 아니라 [간편결제 6,000원] 한도가 소진됨! 쇼핑은 반드시 쿠페이/카드 직접결제로 분리할 것',
      '커피(스타벅스/투썸/메가/빽다방/컴포즈) 역시 간편결제 없이 실물카드 또는 브랜드 공식앱 직접결제 시 [커피 6,000원] 한도로 적용 (MD상품·선불충전 제외)',
      '건당 최소결제금액 주의: 간편결제·온라인쇼핑은 건당 10,000원 이상, 커피는 건당 5,000원 이상 결제 시에만 20% 캐시백!'
    ],
    benefits: [
      {
        id: 'naeun-simplepay',
        title: '간편결제(네이버페이·카카오페이·페이코) 20% 캐시백',
        desc: '건당 1만원 이상 결제 시 20% (월 최대 6,000원 = 월 3만원 결제 시 한도 채움, 상품권/세금/교통 제외)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 6000 },
        keywords: ['네이버페이', '카카오페이', '페이코', '간편결제'],
        calcRule: { type: 'percent', rate: 0.2, minPayment: 10000 }
      },
      {
        id: 'naeun-shopping',
        title: '온라인쇼핑(쿠팡·무신사·지그재그·W컨셉·에이블리) 20% 캐시백',
        desc: '건당 1만원 이상 직접결제(쿠페이 등) 시 20% (월 최대 6,000원 = 월 3만원 결제 시 한도 채움)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 6000 },
        keywords: ['쿠팡', '무신사', '지그재그', 'W컨셉', '더블유컨셉', '에이블리'],
        calcRule: { type: 'percent', rate: 0.2, minPayment: 10000 }
      },
      {
        id: 'naeun-coffee',
        title: '커피(스타벅스·투썸·커피빈·메가·빽다방·컴포즈) 20% 캐시백',
        desc: '건당 5천원 이상 직접결제 시 20% (월 최대 6,000원 = 월 3만원 결제 시 한도 채움, MD/선불충전 제외)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 300000,
        limitByTier: { 0: 0, 300000: 6000 },
        keywords: ['스타벅스', '투썸플레이스', '커피빈', '메가MGC커피', '메가엠지씨커피', '빽다방', '컴포즈'],
        calcRule: { type: 'percent', rate: 0.2, minPayment: 5000 }
      }
    ]
  },
  {
    id: 'kb-worker-bonus',
    name: 'KB국민 직장인 보너스 체크카드(신한계좌전용)',
    issuer: 'KB국민카드',
    color: '#d97706',
    statusBadge: '체크 (신한계좌)',
    expiryBadge: '',
    isCheckCard: true,
    isGulbi: false,
    aliases: ['KB국민 직장인 보너스 체크카드', '직장인 보너스 체크카드', '직장인보너스체크'],
    categories: ['gift_ok', 'tax_utility', 'mobility_telco', 'dining'],
    tiers: [0, 200000, 300000, 500000, 1000000],
    defaultTargetTier: 0,
    sharedCapByTier: { 0: 0, 200000: 5000, 300000: 10000, 500000: 20000, 1000000: 50000 },
    hasZeroTierBenefit: false,
    summary: '국세·지방세 10만↑ 7,000원 할인(30만↑), 보험료 10만↑ 2,000원(30만↑), GS칼텍스 L당 50~60원, 아웃백 10% · 통합 5천~5만',
    giftCard: {
      status: 'yes',
      badgeText: '상품권·세금 실적 O',
      spendRecognized: '인정 (후불교통·무승인·정부지원금·해외만 실적 제외되어 상품권·세금 결제액도 전월 실적 포함)',
      benefitEligible: '제외 (상품권 할인 없음 / 국세·지방세는 직접 7,000원 환급할인 대상!)',
      paperOnlineVsPrepaid: '상품권/포인트리 충전 실적 O (재산세·자동차세 납부 전월에만 30만원 상테크로 깨우는 전략 추천)',
      monthlyLimitNote: '세금 납부 달(1/6/7/9/12월 등) 직전 달에 30만원 실적을 채워 국세/지방세 7,000원 + 보험 2,000원 챙기기 최적',
      countGiftCardInParser: true
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 할인건 실적포함',
      discountedSpendNote: '할인받은 세금·보험·주유 결제액 모두 전월 실적 및 KB 굴비 통합실적에 합산됩니다.',
      utilityTaxBadge: '🟢 국세·지방세 할인+실적 O',
      utilityTaxDetail: '후불교통·무승인·정부지원금·해외이용액만 실적 제외',
      parserRules: {
        excludeGiftCard: false,
        excludeTaxUtility: false,
        excludeAptFee: false,
        excludeTransit: true,
        excludeOverseas: true,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '국세·지방세(7,000원)와 보험료(2,000원), 통신/대중교통 할인은 전월 실적 30만원 이상 시에만 적용 (20만 구간에서는 주유·아웃백·백화점만 가능)',
      '신한은행 연결계좌 잔액 범위 내 체크 승인 (온라인 세금 납부 시 체크카드 납부대행 수수료 약 0.5% 차감 후에도 10만원 기준 약 6,500원 순이득)'
    ],
    benefits: [
      {
        id: 'bonus-pool',
        title: '월간 통합할인한도 사용 현황',
        desc: '20만(5천원) / 30만(1만원) / 50만(2만원) / 100만(5만원) 통합 한도',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 5000, 300000: 10000, 500000: 20000, 1000000: 50000 },
        keywords: ['직장인보너스통합'],
        calcRule: null
      },
      {
        id: 'bonus-tax',
        title: '국세·지방세 건당 10만원 이상 7,000원 환급할인',
        desc: '전월 30만원 이상 · 월 1회 (자동차세, 재산세, 종합소득세 등 10만원 이상 납부 시)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 200000: 0, 300000: 1, 500000: 1, 1000000: 1 },
        keywords: ['국세', '지방세', '세금', '재산세', '자동차세', '위택스'],
        calcRule: { type: 'fixed', amount: 7000, minPayment: 100000 }
      },
      {
        id: 'bonus-insurance',
        title: '보험료(생명/손해보험) 건당 10만원 이상 2,000원 할인',
        desc: '전월 30만원 이상 · 월 1회',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 300000,
        limitByTier: { 0: 0, 200000: 0, 300000: 1, 500000: 1, 1000000: 1 },
        keywords: ['보험', '손해보험', '생명보험', '자동차보험'],
        calcRule: { type: 'fixed', amount: 2000, minPayment: 100000 }
      },
      {
        id: 'bonus-fuel-outback',
        title: 'GS칼텍스 L당 50~60원 / 아웃백 3만↑ 10% 환급할인',
        desc: '전월 20만원 이상 · GS칼텍스 주중 50원/주말 60원(LPG 제외), 아웃백 건당 3~10만원 결제분 10%',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 5000, 300000: 10000, 500000: 20000, 1000000: 50000 },
        keywords: ['GS칼텍스', '주유', '아웃백'],
        calcRule: { type: 'percent', rate: 0.04, maxPerTx: 10000, minPayment: 30000 }
      }
    ]
  },
  {
    id: 'epost-gaeideuk',
    name: '우체국 개이득 체크카드',
    issuer: '우체국예금',
    color: '#dc2626',
    statusBadge: '체크 (저실적 10만)',
    expiryBadge: '',
    isCheckCard: true,
    isGulbi: false,
    aliases: ['우체국 개이득 체크카드', '개이득 체크카드'],
    categories: ['no_tier', 'shopping', 'coffee_delivery'],
    tiers: [0, 100000],
    defaultTargetTier: 0,
    hasZeroTierBenefit: true,
    summary: '무실적 전 가맹점 0.3% 무제한 + 전월 10만원 충족 시 OTT·패션·멤버십(네이버/쿠팡와우) 30% 캐시백(월 통합 1만원)',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적·캐시백 X',
      spendRecognized: '제외 (상품권 구입 및 선불카드/선불전자지급수단 충전액 전월실적 제외)',
      benefitEligible: '제외',
      paperOnlineVsPrepaid: '상품권 실적 X · 선불전자지급수단 충전 실적 X',
      monthlyLimitNote: '전월 실적 허들이 10만원으로 매우 낮으나, 30% 캐시백 받은 원매출은 실적에서 제외되므로 일반 0.3% 결제로 10만원 채울 것',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: false,
      discountBadgeText: '⛔ 30%캐시백건 실적제외',
      discountedSpendNote: 'OTT·패션·멤버십 30% 추가 캐시백을 받은 원매출 금액 전체가 전월 실적(10만원)에서 제외됩니다! (0.3% 기본 가맹점 결제분은 실적 포함)',
      utilityTaxBadge: '⛔ 제세공과금·관리비 제외',
      utilityTaxDetail: '제세공과금(국세·지방세·아파트관리비 등)·대학등록금·상품권·선불충전·선불교통·해외결제·30%할인적용건 전월실적 제외',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: true,
        excludeOverseas: true,
        excludeDiscountedKeywords: ['넷플릭스', '유튜브', '웨이브', '티빙', '디즈니', '무신사', '지그재그', 'W컨셉', '와우 멤버십']
      }
    },
    cautions: [
      '30% 캐시백(OTT·패션·멤버십)은 건당 7,000원 이상 결제 시 적용됨 (예: 쿠팡 와우 7,890원은 적용 O, 4,900원 네이버멤버십 단독은 7천원 미달 주의!)',
      '30% 캐시백을 받은 결제 건은 다음 달 10만원 실적에서 빠지므로 일반 마트/식당 0.3% 결제로 10만원을 채워야 함'
    ],
    benefits: [
      {
        id: 'epost-30pct',
        title: 'OTT·패션·멤버십 30% 캐시백 (월 통합 1만원 한도)',
        desc: '전월 10만원 이상 · 건당 7,000원 이상 결제 시 30% (넷플릭스/유튜브/티빙/디즈니+, 무신사/지그재그/W컨셉, 쿠팡와우 등)',
        type: 'amount',
        period: 'monthly',
        unit: '원',
        minTier: 100000,
        limitByTier: { 0: 0, 100000: 10000 },
        keywords: ['넷플릭스', '유튜브', '티빙', '웨이브', '디즈니', '무신사', '지그재그', 'W컨셉', '쿠팡와우', 'OTT'],
        calcRule: { type: 'percent', rate: 0.3, minPayment: 7000 }
      },
      {
        id: 'epost-basic',
        title: '국내 전 가맹점 0.3% 무제한 캐시백',
        desc: '전월 실적 및 한도 제한 없음 (0.3% 적용 결제 건은 전월 실적 10만원에 정상 포함)',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 0,
        limitByTier: { 0: 0, 100000: 0 },
        keywords: ['전가맹점'],
        calcRule: { type: 'percent', rate: 0.003, minPayment: 100 }
      }
    ]
  },
  {
    id: 'hana-jade-classic',
    name: '하나 JADE Classic',
    issuer: '하나카드',
    color: '#0f766e',
    statusBadge: '프리미엄 (유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['JADE Classic', '하나 JADE Classic', '제이드 클래식'],
    categories: ['no_tier', 'coffee_delivery', 'mobility_telco'],
    tiers: [0, 500000],
    defaultTargetTier: 0,
    hasZeroTierBenefit: true,
    summary: '연 1회 10만원 바우처(신세계/배민/주유/9만머니) + 무실적 1% 무제한 + 50만 충족 시 OTT/스벅/택시 50% 적립 & 라운지 연 3회',
    giftCard: {
      status: 'no',
      badgeText: '상품권·충전 실적 X',
      spendRecognized: '제외 (상품권·기프트카드 구매 및 하나머니 등 선불전자지급수단 충전 전월실적 제외)',
      benefitEligible: '제외',
      paperOnlineVsPrepaid: '상품권/기프트카드 실적 X · 선불카드/하나머니 충전 실적 X',
      monthlyLimitNote: '2차년도 이후 바우처 수령 조건은 연간 600만원(월평균 50만원) 이상 이용 기준',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 적립건 실적포함 (무이자제외)',
      discountedSpendNote: '50% 적립 및 1% 기본적립을 받은 일시불/유이자할부 매출은 전월 실적 50만원에 포함되나, 무이자할부는 실적·적립 모두 제외됩니다.',
      utilityTaxBadge: '⛔ 세금·관리비·초중고·임대료 제외',
      utilityTaxDetail: '국세·지방세·수도/전기/도시가스·아파트관리비·4대보험·초중고 학교납입금·대학등록금·부동산임대료·무이자할부 모두 실적 제외',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '디지털 콘텐츠(넷플릭스/유튜브프리미엄/디즈니+/티빙/멜론 등) 50% 적립은 공식 홈페이지/앱 직접 정기결제만 인정! 구글플레이/앱스토어 인앱결제(_TOSS 등) 및 간편결제 경유 시 50% 적립 제외 주의',
      '스타벅스 50% 적립은 백화점/마트 입점 매장 및 상품권/선불충전 제외 (사이렌오더 공식앱 카드 직접결제 가능)'
    ],
    benefits: [
      {
        id: 'jade-voucher',
        title: '[연간 바우처] 10만원 바우처 (신세계/배민/SK주유/다이닝) 또는 9만 하나머니',
        desc: '연 1회 신청·수령 체크 (1차년도 50만↑ / 2차년도 이후 직전 1년 600만↑, 미사용 소멸 주의)',
        type: 'count',
        period: 'yearly',
        unit: '회',
        minTier: 0,
        limitByTier: { 0: 1, 500000: 1 },
        keywords: ['바우처', '신세계상품권', '하나머니'],
        calcRule: null
      },
      {
        id: 'jade-lounge',
        title: '[연간 한도] 전 세계 공항라운지 무료 이용 (연 3회)',
        desc: '전월 50만원 이상 시 본인/가족/동반자 통합 연 3회 (더라운지 앱)',
        type: 'count',
        period: 'yearly',
        unit: '회',
        minTier: 500000,
        limitByTier: { 0: 0, 500000: 3 },
        keywords: ['공항라운지', '라운지'],
        calcRule: null
      },
      {
        id: 'jade-ott',
        title: '디지털 콘텐츠(넷플릭스·유튜브·디즈니+·티빙·멜론) 50% 적립',
        desc: '전월 50만원 이상 · 월 최대 10,000 하나머니 (공식 홈페이지/앱 직접 정기결제 한정, 인앱결제 제외)',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 500000,
        limitByTier: { 0: 0, 500000: 10000 },
        keywords: ['넷플릭스', '유튜브', '디즈니', '티빙', '웨이브', '멜론', '스포티파이', 'OTT'],
        calcRule: { type: 'percent', rate: 0.5, minPayment: 100 }
      },
      {
        id: 'jade-starbucks',
        title: '스타벅스 50% 적립 (월 최대 5,000P)',
        desc: '전월 50만원 이상 · 월 이용금액 1만원까지 50% 적립 (한도 초과분은 기본 1% 적립)',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 500000,
        limitByTier: { 0: 0, 500000: 5000 },
        keywords: ['스타벅스', '사이렌오더'],
        calcRule: { type: 'percent', rate: 0.5, minPayment: 100 }
      },
      {
        id: 'jade-taxi',
        title: '택시(카카오T·UT·일반택시) 50% 적립 (월 최대 5,000P)',
        desc: '전월 50만원 이상 · 월 최대 5,000 하나머니 적립',
        type: 'amount',
        period: 'monthly',
        unit: 'P',
        minTier: 500000,
        limitByTier: { 0: 0, 500000: 5000 },
        keywords: ['택시', '카카오T', '카카오모빌리티', 'UT'],
        calcRule: { type: 'percent', rate: 0.5, minPayment: 100 }
      },
      {
        id: 'jade-basic',
        title: '국내외 전 가맹점 1.0% 무제한 (해외·항공·면세 1.5%)',
        desc: '기본 1.0%는 무실적·무제한 적립 / 해외·항공·면세·여행 1.5%는 전월 50만↑ 시 월 10만P 한도',
        type: 'unlimited',
        period: 'monthly',
        unit: '%',
        minTier: 0,
        limitByTier: { 0: 0, 500000: 0 },
        keywords: ['전가맹점', '학원', '해외', '항공', '면세점'],
        calcRule: { type: 'percent', rate: 0.01, minPayment: 100 }
      }
    ]
  },
  {
    id: 'galleria-friends',
    name: '갤러리아프렌즈 (갤러리아 백화점)',
    issuer: '갤러리아/제휴',
    color: '#7c3aed',
    statusBadge: '백화점 전용',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['갤러리아프렌즈', '갤러리아 삼성프렌즈클럽', '갤러리아카드', '삼성프랜즈클럽(신용)', '삼성프랜즈클럽', '갤러리아 삼성프랜즈클럽'],
    categories: ['no_tier', 'shopping'],
    tiers: [0],
    defaultTargetTier: 0,
    hasZeroTierBenefit: true,
    summary: '갤러리아백화점·갤러리아몰 정상상품 5% 현장할인(월 3회, 직전 3개월 갤러리아 구매실적 기준) + 앱 무료주차권 월 2매',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적·할인 X',
      spendRecognized: '제외 (백화점 상품권 및 G캐시 구매·결제분은 구매실적 및 사은행사에서 제외)',
      benefitEligible: '제외',
      paperOnlineVsPrepaid: '백화점 상품권/G캐시 실적 및 5% 할인 X',
      monthlyLimitNote: '일반 전월 30만원 허들 대신 직전 3개월 내 갤러리아백화점 1건 이상 구매 실적만 유지하면 5% 할인 활성',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 백화점 구매실적 인정',
      discountedSpendNote: '갤러리아 내 5% 할인 구매 건도 직전 3개월 갤러리아 이용 실적에 포함됩니다.',
      utilityTaxBadge: '백화점 전용 하우스카드',
      utilityTaxDetail: '명품·식품관(일부)·가전·임대매장·세일상품은 5% 할인 제외 (갤러리아 앱 차량번호 등록 시 무료주차권 지급)',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '뱅크샐러드에서 백화점 자체카드는 결제일 출금(`갤러리아2611` 등)으로만 찍힐 수 있으므로 백화점 방문 시 쿠폰/주차권 수동 체크 활용',
      '갤러리아 APP에 차량번호 사전 등록 시 매월 모바일 무료주차권(2시간권 × 2매, 지점별 정책 상이) 사용 가능'
    ],
    benefits: [
      {
        id: 'galleria-5pct',
        title: '갤러리아백화점·갤러리아몰 정상상품 5% 할인',
        desc: '직전 3개월 갤러리아 구매 실적 보유 시 월 3회 (명품/가전/식품 일부/세일 제외)',
        type: 'count',
        period: 'monthly',
        unit: '회',
        minTier: 0,
        limitByTier: { 0: 3 },
        keywords: ['갤러리아', '갤러리아백화점', '갤러리아몰'],
        calcRule: { type: 'percent', rate: 0.05, minPayment: 1000 }
      },
      {
        id: 'galleria-parking',
        title: '갤러리아 APP 무료주차권 (2시간권)',
        desc: '매월 모바일 무료주차권 2매 체크 (광교점·타임월드 등 앱 차량번호 등록 기준)',
        type: 'count',
        period: 'monthly',
        unit: '매',
        minTier: 0,
        limitByTier: { 0: 2 },
        keywords: ['갤러리아주차', '백화점주차'],
        calcRule: null
      }
    ]
  },
  {
    id: 'starbucks-shinhan',
    name: '스타벅스 신한카드',
    issuer: '신한카드',
    color: '#00704a',
    statusBadge: '발급중 (유지)',
    expiryBadge: '',
    isCheckCard: false,
    isGulbi: false,
    aliases: ['스타벅스', '스타벅스 신한카드', '신한 스타벅스', '스타벅스신한카드', '스타벅스카드'],
    categories: ['coffee_delivery', 'shopping'],
    tiers: [0, 200000, 500000],
    defaultTargetTier: 500000,
    hasZeroTierBenefit: false,
    summary: '전월 50만↑ 시 스타벅스 1만원당 별 5개(월 30개), 일반가맹점 3만원당 별 1개(월 70개), 구독 5천원↑ 건당 별 1개(월 9개) · 연회비 3만원',
    giftCard: {
      status: 'no',
      badgeText: '상품권 실적 X',
      spendRecognized: '제외 (상품권·기프트카드·선불전자지급수단 구매 및 충전금액 전월실적 제외)',
      benefitEligible: '제외 (타사 상품권 및 스타벅스 매장 별 적립 시 스타벅스 선불카드 충전·버디패스·임대매장 제외)',
      paperOnlineVsPrepaid: '상품권·선불충전 전월실적 X (스타벅스 앱 충전도 실적 제외 주의)',
      monthlyLimitNote: '전월 20만~50만 구간(별 최대 8개) 대비 전월 50만↑ 구간(별 최대 109개) 효율 차이가 매우 큼',
      countGiftCardInParser: false
    },
    traps: {
      discountedSpendIncluded: true,
      discountBadgeText: '✅ 별 적립건 실적포함',
      discountedSpendNote: '스타벅스 매장/사이렌오더·일반 가맹점·구독 서비스에서 별 적립을 받은 정상 결제 건은 전월 실적에 포함됩니다.',
      utilityTaxBadge: '⛔ 세금·관리비·무이자 제외',
      utilityTaxDetail: '국세·지방세·4대보험·아파트관리비·도시가스/전기/수도·초중고/대학등록금·무이자할부·상품권/선불충전 실적 제외',
      parserRules: {
        excludeGiftCard: true,
        excludeTaxUtility: true,
        excludeAptFee: true,
        excludeTransit: false,
        excludeOverseas: false,
        excludeDiscountedKeywords: []
      }
    },
    cautions: [
      '연회비 국내전용/Mastercard 30,000원 (가족카드 불가, 후불교통 기본 탑재)',
      '전월 20만~50만 미만: 스타벅스 1만원당 별 1개(월 4개) + 일반 5만원당 별 1개(월 4개) / 구독 적립 미제공',
      '전월 50만 이상: 스타벅스 1만원당 별 5개(월 30개, 6만원 한도) + 일반 3만원당 별 1개(월 70개) + 구독 5천원↑ 건당 별 1개(월 9개)',
      '구독 서비스는 네이버페이·카카오페이 등 간편결제 PG 경유 시 누락될 수 있어 공식 앱/웹 카드 직접 정기결제 필수'
    ],
    benefits: [
      {
        id: 'sbux-store-star',
        title: '스타벅스 매장·사이렌오더 별 적립 (월 4개 / 30개)',
        desc: '전월 20만↑ 1만원당 별 1개(최대 4개) · 전월 50만↑ 1만원당 별 5개(최대 30개, 6만원 결제 시 풀적립)',
        type: 'count',
        period: 'monthly',
        unit: '개',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 4, 500000: 30 },
        keywords: ['스타벅스', '사이렌오더', '커피'],
        calcRule: { type: 'percentByTier', rateByTier: { 200000: 0.045, 500000: 0.225 }, minPayment: 10000 }
      },
      {
        id: 'sbux-sub-star',
        title: '구독 서비스 5천원↑ 건당 별 1개 (월 최대 9개)',
        desc: '전월 50만↑ 전용 · 버디패스·멜론·쿠팡와우·OTT 등 구독 가맹점 5천원 이상 직접 결제 시 건당 별 1개',
        type: 'count',
        period: 'monthly',
        unit: '개',
        minTier: 500000,
        limitByTier: { 0: 0, 200000: 0, 500000: 9 },
        keywords: ['버디패스', '멜론', '쿠팡와우', '넷플릭스', '유튜브', '티빙', '구독', 'OTT'],
        calcRule: { type: 'fixed', amount: 450, minPayment: 5000 }
      },
      {
        id: 'sbux-general-star',
        title: '국내외 일반 가맹점 별 적립 (월 4개 / 70개)',
        desc: '전월 20만↑ 5만원당 별 1개(최대 4개) · 전월 50만↑ 3만원당 별 1개(최대 70개)',
        type: 'count',
        period: 'monthly',
        unit: '개',
        minTier: 200000,
        limitByTier: { 0: 0, 200000: 4, 500000: 70 },
        keywords: ['전가맹점'],
        calcRule: { type: 'percentByTier', rateByTier: { 200000: 0.009, 500000: 0.015 }, minPayment: 1000 }
      }
    ]
  }
];
