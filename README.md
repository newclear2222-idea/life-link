# 라이프 링크

전기와 통신이 끊겼을 때 가족과 이웃이 무전으로 만날 채널과 시각을 미리 정해 두는 사이트입니다.

사이트가 직접 전파를 보내지는 않습니다. 실제 교신에는 생활무전기가 필요합니다. 한 번 열어 둔 기기에서는 인터넷 없이도 열리고, 약속 카드는 인쇄할 수 있습니다.

## 사이트 공개하기 (GitHub Pages)

1. 저장소 **Settings > Pages**로 갑니다.
2. Source는 **Deploy from a branch**, Branch는 **main**, 폴더는 **/ (root)** 로 고르고 저장합니다.
3. 잠시 뒤 `https://<계정>.github.io/life-link/`에서 열립니다.

무료 계정에서는 저장소가 공개(Public)여야 합니다.

## 시민 등록 켜기 (Supabase)

1. supabase.com에서 프로젝트를 만듭니다.
2. SQL Editor에 `supabase/schema.sql`을 붙여 넣고 실행합니다.
3. Authentication의 URL 설정에서 Site URL과 Redirect URLs에 사이트 주소를 넣습니다.
4. `config.js`에 프로젝트 주소, 공개용 키(publishable 또는 anon), 운영자 이메일을 넣습니다.
5. 많은 시민에게 알리기 전에 메일 발송(SMTP)을 따로 연결합니다. 기본 메일 발송은 시험용이라 수량이 매우 적습니다.

**secret 또는 service_role 키는 저장소에 올리면 안 됩니다.**

공개 운영 전에 `index.html`의 개인정보 안내를 실제 운영 방식(보관 국가 포함)에 맞게 검토하세요.

## 내 컴퓨터에서 열기

```
python3 -m http.server 8000
```

`http://localhost:8000`을 엽니다.

## 파일

- `app.js`: 무전 약속, 시간표, 오프라인 상태
- `auth.js`: 등록, 로그인, 내 정보, 탈퇴
- `sw.js`: 오프라인 저장. 파일을 추가하면 `FILES`에도 넣습니다.
- `vendor/`: 외부 라이브러리와 글꼴 (각 라이선스 포함)
