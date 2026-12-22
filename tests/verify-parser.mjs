import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import officeCrypto from 'officecrypto-tool';
import {
  configure as configureZip,
  ZipWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter
} from '@zip.js/zip.js';
import { INITIAL_CARDS } from '../src/data/cardsMaster.js';

configureZip({ useWebWorkers: false });
import { parseBanksaladWorkbookBytes } from '../src/utils/banksaladParser.js';
import {
  analyzeBanksaladTransactions,
  applyPeriodicResets,
  evaluateCardForQueryAndAmount,
  makeTxKey
} from '../src/utils/calculatorEngine.js';
import {
  generateBenefitCoachInsights,
  generatePostTheMorePlan,
  generateSangtechPlan
} from '../src/utils/insightsEngine.js';
import { parseKoreanCardNotification } from '../src/utils/pushParser.js';

const REAL_XLSX_PATH =
  process.env.BANKSALAD_XLSX_PATH ||
  path.join(
    os.homedir(),
    '.gemini',
    'antigravity',
    'brain',
    '911868b0-5477-48dc-a447-32ed3b1e9836',
    '.user_uploaded',
    'media_1797771602627_1878a72f.xlsx'
  );

async function runVerification() {
  console.log('1. 보유 카드 16종 & 구 삼성 SFC 4 V3 · 카카오뱅크 신한카드 · 스타벅스 신한카드 검증...');
  assert.equal(INITIAL_CARDS.length, 16);
  const kbsh = INITIAL_CARDS.find((c) => c.id === 'kakaobank-shinhan');
  assert.ok(kbsh && kbsh.issuer === '신한카드', '카카오뱅크 신한카드(신한카드 발급)로 교체되어야 함');
  const sfc = INITIAL_CARDS.find((c) => c.id === 'samsung-sfc4-v3');
  const sfcVips = evaluateCardForQueryAndAmount(
    sfc,
    { targetTier: 300000, benefitUsage: {} },
    '빕스',
    70260
  );
  assert.equal(sfcVips.estValue, 14052, '구 SFC 4 V3 빕스 20% 예상 혜택 14,052원 확인');

  console.log('2. 실제 뱅크샐러드 엑셀 파싱 & 암호화(.xlsx 및 암호화 .zip) 복호화 검증...');
  const rawBuf = await fs.readFile(REAL_XLSX_PATH);
  const encryptedBuf = await officeCrypto.encrypt(rawBuf, { password: '861014' });
  const decParsed = await parseBanksaladWorkbookBytes(new Uint8Array(encryptedBuf), '861014');
  assert.ok(decParsed.rows.length > 700);

  // 2-b. 뱅크샐러드 Gmail 방식: ZipCrypto 암호화 .zip 및 AES-256 암호화 .zip 모두 해제 검증
  for (const mode of [
    { name: 'ZipCrypto .zip', opts: { password: '861014', zipCrypto: true } },
    { name: 'AES-256 .zip', opts: { password: '861014', encryptionStrength: 3 } }
  ]) {
    const zw = new ZipWriter(new Uint8ArrayWriter());
    await zw.add('banksalad_export.xlsx', new Uint8ArrayReader(new Uint8Array(rawBuf)), mode.opts);
    const encZipBytes = await zw.close();

    const zipParsed = await parseBanksaladWorkbookBytes(encZipBytes, '861014');
    assert.equal(zipParsed.rows.length, decParsed.rows.length, `${mode.name} 해제 후 행 수 일치 확인`);

    let wrongCaught = false;
    try {
      await parseBanksaladWorkbookBytes(encZipBytes, '000000');
    } catch (e) {
      wrongCaught = e.code === 'WRONG_PASSWORD';
    }
    assert.equal(wrongCaught, true, `${mode.name} 오암호 시 WRONG_PASSWORD 예외 확인`);
    console.log(`   -> ${mode.name} 암호 해제 및 파싱 통과!`);
  }

  console.log('3. 간편결제 특정 카드 고정 없음(기본 미배정) & 15종 전 카드 건별 자유 선택 배정 검증...');
  const mockState = {
    cardStates: Object.fromEntries(
      INITIAL_CARDS.map((c) => [
        c.id,
        {
          targetTier: c.defaultTargetTier,
          countGiftCardInParser: c.giftCard.countGiftCardInParser,
          benefitUsage: {}
        }
      ])
    ),
    customMethodMap: {}, // 어떠한 간편결제도 특정 카드에 강제 고정하지 않음
    txCardOverrides: {},
    realtimePushTxs: []
  };

  const analysis1 = analyzeBanksaladTransactions(
    decParsed.rows,
    INITIAL_CARDS,
    mockState,
    '2026-12-20T21:00:00+09:00'
  );
  // 카카오뱅크 신한카드(짭모아) 5천원 이상 동일가맹점 1일 1회 자동 카운트 검증
  const kbshCount = analysis1.summaryByCard['kakaobank-shinhan'].autoBenefitUsage['kbsh-count70'];
  assert.ok(kbshCount >= 15 && kbshCount <= 70, `카카오뱅크 신한카드 12월 5천원↑ 1일1회 자동 카운트 확인 (${kbshCount}회)`);
  console.log(`   -> 카카오뱅크 신한카드 12월 5천원↑ 1일1회 유효 결제 횟수: ${kbshCount} / 70회`);

  // 기본 상태에서 카카오페이 간편결제가 노리체크에 강제 합산되지 않아야 함 (12월 노리 직접 결제분 100,000원만 집계)
  const noriBase = analysis1.summaryByCard['kb-nori-old'].currentRecognizedSpend;
  assert.equal(
    noriBase,
    100000,
    `카카오페이가 노리체크에 고정되지 않아야 함 (기대 100,000 / 실제 ${noriBase})`
  );

  // 카카오페이 거래들을 서로 다른 여러 카드(노리체크, 더나은체크, 구 SFC 4 V3)로 각각 자유 배정 시 모두 정확히 반영되는지 확인
  const kakaoTx1 = decParsed.rows.find(
    (r) => r.method === '카카오페이 간편결제' && r.date === '2026-12-19' && r.merchant.includes('텐퍼센트커피')
  );
  const kakaoTx2 = decParsed.rows.find(
    (r) => r.method === '카카오페이 간편결제' && r.date === '2026-12-14' && r.merchant.includes('빕스')
  );
  const kakaoTx3 = decParsed.rows.find(
    (r) => r.method === '카카오페이 간편결제' && r.date === '2026-12-19' && r.merchant.includes('배스킨라빈스')
  );
  assert.ok(kakaoTx1 && kakaoTx2 && kakaoTx3, '샘플 카카오페이 거래 3건 존재 확인');

  mockState.txCardOverrides[makeTxKey(kakaoTx1)] = 'mg-the-naeun'; // 7,700원 -> 더나은 체크
  mockState.txCardOverrides[makeTxKey(kakaoTx2)] = 'kb-nori-old'; // 70,260원 -> 노리 체크
  mockState.txCardOverrides[makeTxKey(kakaoTx3)] = 'samsung-sfc4-v3'; // 5,600원 -> 삼성 SFC 4 V3

  const analysis2 = analyzeBanksaladTransactions(
    decParsed.rows,
    INITIAL_CARDS,
    mockState,
    '2026-12-20T21:00:00+09:00'
  );
  assert.equal(
    analysis2.summaryByCard['mg-the-naeun'].currentRecognizedSpend,
    analysis1.summaryByCard['mg-the-naeun'].currentRecognizedSpend + 7700,
    '카카오페이 건별 선택 1: 더나은 체크에 7,700원 반영'
  );
  assert.equal(
    analysis2.summaryByCard['kb-nori-old'].currentRecognizedSpend,
    noriBase + 70260,
    '카카오페이 건별 선택 2: 노리 체크에 70,260원 반영'
  );
  assert.equal(
    analysis2.summaryByCard['samsung-sfc4-v3'].currentRecognizedSpend,
    analysis1.summaryByCard['samsung-sfc4-v3'].currentRecognizedSpend + 5600,
    '카카오페이 건별 선택 3: 삼성 SFC 4 V3에 5,600원 반영'
  );

  console.log('4. 혜택 누수 · 결제방식 교정 코치(2번) 검증...');
  const coach = generateBenefitCoachInsights(decParsed.rows, INITIAL_CARDS, mockState, analysis2);
  assert.ok(
    coach.insights.some((x) => x.merchant.includes('구글플레이')),
    'JADE Classic 구글플레이_TOSS 인앱/간편결제 함정이 감지되어야 함'
  );
  assert.ok(
    coach.insights.some((x) => x.merchant.includes('빕스')),
    '빕스 아주대점 카카오페이->노리체크(1만원 한도) 대비 구 SFC 4 V3/CJ카드(14,052원) 추가 절약 안내가 감지되어야 함'
  );
  console.log(`   -> 코치 감지 ${coach.insights.length}건, 추가 절약 가능액 +${coach.totalPotentialGain.toLocaleString()}원`);

  console.log('5. 신한 더모아(01/27 만료) 졸업 재배치 플래너(3번) & 상테크 계산기(4번) 검증...');
  const themorePlan = generatePostTheMorePlan(decParsed.rows);
  assert.equal(themorePlan.migrationRoutes.length, 5);
  assert.ok(themorePlan.totalSpend > 800000, '11월 더모아 지출 분석 확인');

  const sangtech = generateSangtechPlan(INITIAL_CARDS, mockState, analysis2, 46550);
  assert.ok(sangtech.items.length >= 5, '상품권 실적 인정 카드 목록 생성 확인');

  console.log('6. 안드로이드 실시간 결제 푸시 파서(5번) 검증...');
  const p1 = parseKoreanCardNotification(
    {
      app: 'KB스타알림',
      text: '[KB국민체크] 유*기님 12/21 12:35 14,500원 스타벅스 승인 누적 512,000원'
    },
    INITIAL_CARDS
  );
  assert.equal(p1.cardId, 'kb-nori-old');
  assert.equal(p1.amount, -14500);
  assert.ok(p1.merchant.includes('스타벅스'));

  const p2 = parseKoreanCardNotification(
    {
      app: '새마을금고',
      text: '체크카드승인 18,500원 일시불 12/21 14:10 쿠팡 주식회사'
    },
    INITIAL_CARDS
  );
  assert.equal(p2.cardId, 'mg-the-naeun');
  assert.equal(p2.amount, -18500);

  console.log('7. 다중 주기(일간/월간/연간) 자동 리셋 검증...');
  mockState.lastDateKey = '2026-12-20';
  mockState.lastMonthKey = '2026-12';
  mockState.lastYearKey = '2026';
  const resetRes = applyPeriodicResets(
    mockState,
    INITIAL_CARDS,
    new Date('2027-01-01T00:01:00')
  );
  assert.equal(resetRes.resetFlags.resetMonthly, true);
  assert.equal(resetRes.resetFlags.resetYearly, true);

  console.log('8. 스타벅스 신한카드 · 갤러리아프렌즈 별칭 · 결제수단 파싱진단 검증...');
  assert.equal(INITIAL_CARDS.length, 16, '보유 카드 16종 확인');
  const sbuxSample = [
    { date: '2026-12-10', time: '10:00', type: '지출', major: '카페', minor: '커피', merchant: '스타벅스 강남점', amount: -25000, method: '스타벅스' },
    { date: '2026-12-11', time: '11:00', type: '지출', major: '식비', minor: '식당', merchant: '일반식당', amount: -65000, method: '스타벅스' },
    { date: '2026-12-12', time: '12:00', type: '지출', major: '쇼핑', minor: '백화점', merchant: '갤러리아 광교', amount: -100000, method: '삼성프랜즈클럽(신용)' }
  ];
  const diagAnalysis = analyzeBanksaladTransactions(sbuxSample, INITIAL_CARDS, mockState);
  assert.equal(diagAnalysis.summaryByCard['starbucks-shinhan'].currentRecognizedSpend, 90000, '스타벅스 결제수단이 스타벅스 신한카드로 자동 매핑');
  assert.equal(diagAnalysis.summaryByCard['starbucks-shinhan'].autoBenefitUsage['sbux-store-star'], 10, '50만 구간 스타벅스 25,000원 -> 별 10개(1만원당 5개)');
  assert.equal(diagAnalysis.summaryByCard['starbucks-shinhan'].autoBenefitUsage['sbux-general-star'], 2, '50만 구간 일반 65,000원 -> 별 2개(3만원당 1개)');
  assert.equal(diagAnalysis.summaryByCard['galleria-friends'].currentRecognizedSpend, 100000, '삼성프랜즈클럽(신용) -> 갤러리아프렌즈 자동 매핑');
  assert.ok(diagAnalysis.methodDiagnostics.length >= 2, '결제수단 파싱 진단 목록 생성 확인');

  console.log('\n✅ 전체 8대 핵심 기능 자동 검증 테스트 100% 통과!');
}

runVerification().catch((err) => {
  console.error('검증 실패:', err);
  process.exit(1);
});
