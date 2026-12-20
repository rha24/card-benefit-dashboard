import * as XLSX from 'xlsx';
import { ensureDecryptedXlsxBytes } from './officeDecryptor.js';

function excelDateToIso(val) {
  if (val == null || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel 1900 epoch serial date
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim().replace(/\./g, '-').replace(/\//g, '-');
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  return str;
}

function excelTimeToStr(val) {
  if (val == null || val === '') return '';
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMin = Math.round(val * 24 * 60);
    const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return String(val).trim().slice(0, 5);
}

/**
 * 뱅크샐러드 엑셀 파일(.xlsx 암호화/비암호화 또는 .zip) 바이트로부터
 * <가계부 내역> 시트만 안전하게 파싱 (<뱅샐현황> 개인 자산/투자/보험 시트는 읽지 않고 즉시 무시)
 */
export async function parseBanksaladWorkbookBytes(fileBytes, password = '') {
  const decryptedBytes = await ensureDecryptedXlsxBytes(fileBytes, password);
  const wb = XLSX.read(decryptedBytes, { type: 'array', cellDates: false });

  // <가계부 내역> 시트 탐색 (없으면 컬럼 헤더에 '결제수단'이 있는 시트 탐색)
  let targetSheetName = wb.SheetNames.find(
    (n) => n.replace(/\s+/g, '') === '가계부내역' || n.includes('가계부')
  );
  if (!targetSheetName) {
    targetSheetName = wb.SheetNames[wb.SheetNames.length - 1];
  }

  const ws = wb.Sheets[targetSheetName];
  if (!ws) {
    throw new Error('엑셀 파일에서 <가계부 내역> 시트를 찾을 수 없습니다.');
  }

  const rawRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (!rawRows.length) {
    throw new Error('<가계부 내역> 시트가 비어 있습니다.');
  }

  // 헤더 행 위치 탐색 (보통 1행: 날짜, 시간, 타입, 대분류, 소분류, 내용, 금액, 화폐, 결제수단, 메모)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(10, rawRows.length); i++) {
    const rowStr = rawRows[i].map((c) => String(c).trim()).join('|');
    if (rowStr.includes('날짜') && rowStr.includes('결제수단') && rowStr.includes('금액')) {
      headerIdx = i;
      break;
    }
  }

  const headers = rawRows[headerIdx].map((h) => String(h).trim());
  const idxDate = headers.indexOf('날짜');
  const idxTime = headers.indexOf('시간');
  const idxType = headers.indexOf('타입');
  const idxMajor = headers.indexOf('대분류');
  const idxMinor = headers.indexOf('소분류');
  const idxMerchant = headers.indexOf('내용');
  const idxAmount = headers.indexOf('금액');
  const idxMethod = headers.indexOf('결제수단');

  if (idxDate === -1 || idxAmount === -1 || idxMethod === -1) {
    throw new Error(
      '뱅크샐러드 표준 컬럼(날짜, 금액, 결제수단)을 찾을 수 없습니다. 뱅크샐러드 [데이터 내보내기] 파일인지 확인해 주세요.'
    );
  }

  const parsed = [];
  for (let r = headerIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!row || row.length === 0) continue;
    const typeStr = idxType !== -1 ? String(row[idxType] || '').trim() : '지출';
    if (typeStr !== '지출') continue; // 수입·이체 제외, 순수 지출/취소 내역만 추출

    const rawAmt = row[idxAmount];
    const numAmt =
      typeof rawAmt === 'number'
        ? Math.round(rawAmt)
        : Math.round(Number(String(rawAmt).replace(/,/g, '')) || 0);
    if (numAmt === 0) continue;

    const dateIso = excelDateToIso(row[idxDate]);
    if (!dateIso) continue;

    parsed.push({
      date: dateIso,
      time: idxTime !== -1 ? excelTimeToStr(row[idxTime]) : '',
      type: '지출',
      major: idxMajor !== -1 ? String(row[idxMajor] || '').trim() : '',
      minor: idxMinor !== -1 ? String(row[idxMinor] || '').trim() : '',
      merchant: idxMerchant !== -1 ? String(row[idxMerchant] || '').trim() : '',
      amount: numAmt,
      method: String(row[idxMethod] || '').trim()
    });
  }

  return {
    sheetName: targetSheetName,
    rows: parsed
  };
}

export function base64ToUint8Array(b64) {
  const clean = b64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}
