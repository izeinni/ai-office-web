# AI 비서실 대시보드 (ai-office-web)

재인 대표 · 레이지 · 클로드 · 뮤즈가 **한 화면**에서 일하는 웹 대시보드입니다.
정적 파일만으로 돌아가 GitHub Pages에서 무료로 열립니다.

- 주소: **https://izeinni.github.io/ai-office-web/**
- 짝이 되는 서버(Private): `izeinni/ai-office-relay`

## 화면

**비서실 지시** — 대상을 고르고(레이지 / 클로드 / 뮤즈) 한 번 묻습니다.
25초마다 새 답을 확인하고, 화면에 띄우는 즉시 서버에 확인(ack)을 보냅니다.

**에이전트 채팅방** — 28초마다 대화를 동기화합니다.
입력창 위 토글로 `💬 1회 질문` / `🤝 자동 회의`를 고르고, 회의는 `4턴 / 6턴 / 8턴`(기본 4턴)을
고릅니다. 고른 값은 sessionStorage에 남아 새로 고쳐도 유지됩니다.

**말풍선 구분**

| 멤버 | 자리 | 색 |
|---|---|---|
| 재인 대표 | 오른쪽 | 노랑 `#FEE500` |
| 레이지(피클) | 왼쪽 | 민트 |
| 뮤즈 | 왼쪽 | 연보라 |
| 클로드 | 왼쪽 | 하늘 + 살구 아바타 |

**자동 회의 표시** — 1턴은 머리말(`[자동 회의 n/N] 주제:`)을 떼고 주제 원문만 보여 줍니다.
2턴 이후 중계문은 노란 말풍선 대신 가운데 한 줄 배지
(`🤝 회의 2/4 · 레이지에게 전달 중`)로 접힙니다. 마지막 턴이 끝나면 상태줄이 사라집니다.
`정리`는 화면에서만 대화를 한 줄씩 접고, `되돌리기`로 그대로 돌아옵니다(서버 기록은 건드리지 않음).

## 설정 (값 2개)

`config.js`만 고치면 됩니다. **비밀값은 프런트엔드에 절대 넣지 않습니다.**

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: '....apps.googleusercontent.com',
  RELAY_BASE_URL: 'https://ai-office-relay.onrender.com'
};
```

1. **GOOGLE_CLIENT_ID** — Google Cloud → API 및 서비스 → 사용자 인증 정보 →
   OAuth 클라이언트 ID(웹 애플리케이션). *승인된 JavaScript 원본*에
   `https://izeinni.github.io` 를 추가합니다. 같은 값을 Render의 `GOOGLE_CLIENT_ID`에도 넣습니다.
2. **RELAY_BASE_URL** — Render에 올린 릴레이 주소(끝 `/` 없이).
   Render의 `ALLOWED_ORIGINS`에 `https://izeinni.github.io` 를 넣습니다.

로그인은 Google 계정으로만 되고, 서버의 `ALLOWED_EMAILS`에 없는 이메일은 403으로 막힙니다.
세션 토큰은 **sessionStorage에만** 저장되므로 탭을 닫으면 사라지고, 401이 오면 곧바로 로그아웃 화면으로 돌아갑니다.

## 로컬에서 보기

```bash
python3 -m http.server 8000      # 이 폴더에서
# http://127.0.0.1:8000
```

`file://`로 열면 Google 로그인이 동작하지 않습니다(원본이 null). 반드시 http로 엽니다.

## 파일

```
index.html   화면 구조 (로그인 게이트 + 탭 2개)
styles.css   모바일 우선(390px) 스타일, 멤버 색
app.js       로그인·폴링·말풍선·회의 배지·정리/되돌리기
config.js    공개 값 2개 (클라이언트 ID · 릴레이 주소)
```
