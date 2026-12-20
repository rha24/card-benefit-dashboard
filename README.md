# 내 보유 카드 혜택 · 실적 관리 대시보드

보유 카드 15종(+향후 추가 가능) 공식 약관 교차 검증, 상품권·실적 함정 관리, **간편결제 기본/건별 카드 지정**, **혜택 교정 코치**, **월말 상테크 장수 계산기**, **신한 더모아(`01/27 만료`) 졸업 재배치 플래너**, 그리고 **GitHub Pages + 방식 B(Google Drive 동기화 · Gmail 무인 수신 · 안드로이드 결제 푸시 웹훅)**를 통합한 모바일 퍼스트 PWA 대시보드입니다.

---

## 1. GitHub Pages 무료 배포 방법 (안드로이드 앱 설치용)

공개 GitHub 저장소에는 개인 거래 내역이 절대 올라가지 않도록 `.gitignore`에서 `src/data/localSeed.private.js`를 원천 차단했습니다.

1. GitHub(`https://github.com/new`)에서 새 저장소(예: `card-benefit-dashboard`, Public)를 생성합니다.
2. 터미널에서 아래 명령어로 푸시합니다:
   ```powershell
   cd C:\Users\rhavk\.gemini\antigravity\scratch\card-benefit-dashboard
   git init -b main
   git add .
   git commit -m "feat: card benefit dashboard PWA"
   git remote add origin https://github.com/<본인GitHub아이디>/card-benefit-dashboard.git
   git push -u origin main
   ```
3. GitHub 저장소의 **Settings → Pages → Build and deployment → Source**를 **`GitHub Actions`**로 변경하면 약 1분 뒤 `https://<본인GitHub아이디>.github.io/card-benefit-dashboard/` 주소로 배포됩니다.
4. 안드로이드 스마트폰 크롬에서 해당 주소를 열고 **메뉴(`⋮`) → [홈 화면에 추가(앱 설치)]**를 누른 뒤, 대시보드의 **[🔒 PIN · GitHub]** 버튼에서 개인 PIN 잠금을 설정하세요.

---

## 2. 방식 B 통합 백엔드 연결 (Gmail 무인 수신 + 클라우드 동기화 + 안드로이드 푸시)

1. 대시보드 우측 상단 **[📊 엑셀 · 자동화 → ② Gmail(B)]** 탭에서 **[📋 통합 Apps Script 코드 복사]** 클릭 (또는 `google-apps-script/Code.gs` 복사)
2. `https://script.google.com` → **[새 프로젝트]**에 붙여넣고 저장
3. **[배포 → 새 배포 → 유형: 웹 앱]** (실행 주체: `나`, 액세스 권한: `모든 사용자`) 배포
4. 발급된 `https://script.google.com/macros/s/.../exec` 주소를 대시보드 **[② Gmail(B)]** 탭에 붙여넣고 저장하면 끝!
5. 안드로이드 실시간 결제 푸시 연동은 **[③ 실시간푸시]** 탭의 MacroDroid JSON 본문을 복사해 동일한 웹앱 URL로 POST 전송만 걸어두면 평일 결제 즉시 실적과 간편결제 실제 승인 카드가 자동 반영됩니다.
