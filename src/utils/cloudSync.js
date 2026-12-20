/**
 * 로컬 저장소(LocalStorage) + 클라우드 실시간 동기화 & Gmail 무인 자동 수신 브릿지 (방식 B)
 * - Google Apps Script Web App은 CORS preflight(OPTIONS)를 차단하므로
 *   POST 요청 시 반드시 Content-Type: text/plain;charset=utf-8 로 JSON 문자열을 전송합니다.
 */

const STORAGE_KEY = 'card_benefit_dashboard_v1';
const CLOUD_CONFIG_KEY = 'card_benefit_cloud_cfg_v1';

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('로컬 저장 용량 초과 또는 오류:', e);
  }
}

export function loadCloudConfig() {
  try {
    const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
    return raw
      ? JSON.parse(raw)
      : {
          webAppUrl: '',
          secretToken: '',
          excelPassword: '',
          autoCheckGmailOnOpen: true,
          applyMode: 'both' // 'both' (실적+혜택 자동 반영) | 'spend_only' (인정 실적만 업데이트)
        };
  } catch {
    return {
      webAppUrl: '',
      secretToken: '',
      excelPassword: '',
      autoCheckGmailOnOpen: true,
      applyMode: 'both'
    };
  }
}

export function saveCloudConfig(cfg) {
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(cfg));
}

function buildUrl(webAppUrl, params = {}) {
  const url = new URL(webAppUrl.trim());
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== '') url.searchParams.set(k, v);
  }
  return url.toString();
}

/**
 * 클라우드 상태 조회 + 최신 Gmail 뱅크샐러드 첨부파일 도착 여부 확인
 */
export async function fetchCloudStateAndMailMeta(cfg) {
  if (!cfg?.webAppUrl) throw new Error('Apps Script 웹앱 URL이 설정되지 않았습니다.');
  const url = buildUrl(cfg.webAppUrl, {
    action: 'getState',
    token: cfg.secretToken || '',
    _t: Date.now()
  });

  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  if (!res.ok) throw new Error(`클라우드 응답 오류 (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || '클라우드 조회 실패');
  return data; // { ok: true, state, latestMail: { messageId, date, subject, filename } | null }
}

/**
 * Gmail에서 가장 최근 수신된 뱅크샐러드 내보내기 첨부파일(.xlsx / .zip) Base64 다운로드
 */
export async function fetchLatestGmailAttachment(cfg, messageId = '') {
  if (!cfg?.webAppUrl) throw new Error('Apps Script 웹앱 URL이 설정되지 않았습니다.');
  const url = buildUrl(cfg.webAppUrl, {
    action: 'fetchLatestAttachment',
    token: cfg.secretToken || '',
    messageId,
    _t: Date.now()
  });

  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  if (!res.ok) throw new Error(`Gmail 첨부파일 조회 실패 (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || '첨부파일을 가져오지 못했습니다.');
  return data; // { ok: true, messageId, date, filename, base64 }
}

/**
 * 클라우드(Google Drive JSON DB + 요약 시트)에 현재 대시보드 상태 저장
 */
export async function pushStateToCloud(cfg, statePayload) {
  if (!cfg?.webAppUrl) return null;
  const res = await fetch(cfg.webAppUrl.trim(), {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify({
      action: 'saveState',
      token: cfg.secretToken || '',
      updatedAt: new Date().toISOString(),
      state: statePayload
    })
  });
  if (!res.ok) throw new Error(`클라우드 저장 오류 (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || '클라우드 저장 실패');
  return data;
}
