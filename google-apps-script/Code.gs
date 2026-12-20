/**
 * [방식 B 통합 백엔드] 클라우드 동기화 + Gmail 뱅크샐러드 무인 자동 수신 + 안드로이드 결제 푸시 실시간 웹훅
 *
 * [3분 배포 방법]
 * 1. https://script.google.com 접속 -> [새 프로젝트] 클릭 -> 아래 코드 전체 붙여넣기 후 저장(Ctrl+S)
 * 2. 우측 상단 [배포] -> [새 배포] -> 유형: [웹 앱(Web App)] 선택
 *    - 다음 사용자 인증 정보로 실행: [나 (본인 계정)]
 *    - 액세스 권한이 있는 사용자: [모든 사용자 (Anyone)]
 * 3. 발급된 [웹 앱 URL]을 대시보드 [엑셀/자동화 -> Gmail·클라우드(B)] 및 안드로이드 MacroDroid 웹훅 URL에 입력!
 */

const SECRET_TOKEN = ''; // 선택사항: 개인 보안 토큰 입력 시 대시보드/MacroDroid에도 동일하게 입력
const STATE_FILENAME = 'card_benefit_dashboard_cloud_v1.json';
const PUSH_QUEUE_FILENAME = 'card_benefit_push_queue_v1.json';
const GMAIL_QUERY = '(뱅크샐러드 OR banksalad) has:attachment newer_than:60d';

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function verifyToken(tokenParam) {
  if (!SECRET_TOKEN) return true;
  return String(tokenParam || '') === String(SECRET_TOKEN);
}

function getOrCreateJsonFile(filename, defaultObj) {
  const files = DriveApp.getFilesByName(filename);
  if (files.hasNext()) return files.next();
  return DriveApp.createFile(filename, JSON.stringify(defaultObj), MimeType.PLAIN_TEXT);
}

function readJsonFile(filename, defaultObj) {
  const file = getOrCreateJsonFile(filename, defaultObj);
  try {
    return JSON.parse(file.getBlob().getDataAsString('UTF-8'));
  } catch (e) {
    return defaultObj;
  }
}

function findLatestBanksaladMail(includeBase64, targetMessageId) {
  const threads = GmailApp.search(GMAIL_QUERY, 0, 10);
  let latestMsg = null;
  let latestAtt = null;

  for (let t = 0; t < threads.length; t++) {
    const msgs = threads[t].getMessages();
    for (let m = msgs.length - 1; m >= 0; m--) {
      const msg = msgs[m];
      if (targetMessageId && msg.getId() !== targetMessageId) continue;
      const atts = msg.getAttachments();
      for (let a = 0; a < atts.length; a++) {
        const name = atts[a].getName() || '';
        const lower = name.toLowerCase();
        if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.zip')) {
          if (!latestMsg || msg.getDate().getTime() > latestMsg.getDate().getTime()) {
            latestMsg = msg;
            latestAtt = atts[a];
          }
        }
      }
    }
  }

  if (!latestMsg || !latestAtt) return null;

  const result = {
    messageId: latestMsg.getId(),
    date: Utilities.formatDate(latestMsg.getDate(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
    subject: latestMsg.getSubject(),
    filename: latestAtt.getName()
  };
  if (includeBase64) {
    result.base64 = Utilities.base64Encode(latestAtt.getBytes());
  }
  return result;
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!verifyToken(params.token)) {
      return jsonResponse({ ok: false, error: '보안 토큰(SECRET_TOKEN)이 일치하지 않습니다.' });
    }

    const action = params.action || 'getState';

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        serverTime: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss')
      });
    }

    if (action === 'getState') {
      const parsed = readJsonFile(STATE_FILENAME, { version: 1, updatedAt: null, data: null });
      const pushObj = readJsonFile(PUSH_QUEUE_FILENAME, { items: [] });
      const latestMail = findLatestBanksaladMail(false, '');
      return jsonResponse({
        ok: true,
        updatedAt: parsed.updatedAt || null,
        state: parsed.data || null,
        pushQueue: pushObj.items || [],
        latestMail: latestMail
      });
    }

    if (action === 'fetchLatestAttachment') {
      const mailData = findLatestBanksaladMail(true, params.messageId || '');
      if (!mailData) {
        return jsonResponse({
          ok: false,
          error: '최근 60일 내 Gmail에서 뱅크샐러드 첨부파일(.xlsx/.zip) 메일을 찾지 못했습니다.'
        });
      }
      return jsonResponse(Object.assign({ ok: true }, mailData));
    }

    return jsonResponse({ ok: false, error: '알 수 없는 action 요청입니다: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(10000);
  try {
    const bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(bodyText);

    if (!verifyToken(payload.token)) {
      return jsonResponse({ ok: false, error: '보안 토큰(SECRET_TOKEN)이 일치하지 않습니다.' });
    }

    // 1. 대시보드 클라우드 상태 저장
    if (payload.action === 'saveState') {
      const file = getOrCreateJsonFile(STATE_FILENAME, { version: 1, updatedAt: null, data: null });
      const record = {
        version: 1,
        updatedAt: payload.updatedAt || new Date().toISOString(),
        data: payload.state
      };
      file.setContent(JSON.stringify(record));
      return jsonResponse({ ok: true, updatedAt: record.updatedAt });
    }

    // 2. [5번 기능] 안드로이드 MacroDroid 실시간 카드 결제 푸시 알림 수신
    if (payload.action === 'pushNotification') {
      const qFile = getOrCreateJsonFile(PUSH_QUEUE_FILENAME, { items: [] });
      let qData = { items: [] };
      try {
        qData = JSON.parse(qFile.getBlob().getDataAsString('UTF-8'));
      } catch (err) {
        qData = { items: [] };
      }
      const item = {
        id: 'push-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000),
        receivedAt: new Date().toISOString(),
        app: String(payload.app || ''),
        title: String(payload.title || ''),
        text: String(payload.text || '')
      };
      const items = [item].concat(qData.items || []).slice(0, 300);
      qFile.setContent(JSON.stringify({ items: items }));
      return jsonResponse({ ok: true, queuedId: item.id, count: items.length });
    }

    return jsonResponse({ ok: false, error: '지원하지 않는 POST action입니다.' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}
