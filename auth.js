// 시민 등록과 로그인 (Supabase). 접근 권한은 supabase/schema.sql의 RLS 규칙이 지킵니다.
(() => {
  const $ = (s) => document.querySelector(s);
  const cfg = window.LIFELINK_CONFIG || {};
  const status = (t) => { $("#auth-status").textContent = t; };
  $("#operator").textContent = cfg.operatorEmail ? `문의: ${cfg.operatorEmail}` : "";

  // 운영자 연락처까지 채워야 등록이 열립니다. 개인정보 문의처 없이 회원을 받지 않기 위해서입니다.
  if (!cfg.supabaseUrl || !cfg.supabaseKey || !cfg.operatorEmail || !window.supabase) {
    $("#auth-off").hidden = false;
    $("#privacy").hidden = true;
    return;
  }

  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  const REGIONS = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"];
  const authForm = $("#auth-form"), profile = $("#profile-form"), reset = $("#reset-form");
  for (const r of REGIONS) profile.elements.region.add(new Option(r, r));
  const back = location.origin + location.pathname;
  let mode = "signup", user = null, recovering = false;

  const explain = (error) => {
    if (!navigator.onLine) return "인터넷이 끊겨 있습니다. 연결되면 다시 시도해 주세요.";
    return ({
      invalid_credentials: "이메일이나 비밀번호가 맞지 않습니다.",
      email_not_confirmed: "메일로 받은 확인 링크를 먼저 눌러 주세요.",
      weak_password: "더 긴 비밀번호로 정해 주세요.",
      over_email_send_rate_limit: "메일을 너무 자주 요청했습니다. 잠시 뒤 다시 시도해 주세요.",
      same_password: "지금과 다른 비밀번호로 정해 주세요.",
    })[error.code] || "처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
  };
  // 버튼을 잠그고 실행한 뒤 오류를 화면에 알립니다.
  const run = async (button, job) => {
    button.disabled = true; status("");
    try { await job(); } catch (e) { console.error(e); status(explain(e)); } finally { button.disabled = false; }
  };
  const must = ({ data, error }) => { if (error) throw error; return data; };

  function setMode(m) {
    mode = m;
    const signup = m === "signup";
    document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === m));
    document.querySelectorAll(".signup-only").forEach((e) => { e.hidden = !signup; });
    document.querySelectorAll(".login-only").forEach((e) => { e.hidden = signup; });
    authForm.elements.consent.required = signup;
    authForm.elements.password.autocomplete = signup ? "new-password" : "current-password";
    authForm.querySelector("[type=submit]").textContent = signup ? "등록하기" : "로그인";
    status("");
  }
  document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  async function render() {
    $("#auth-forms").hidden = !!user || recovering;
    reset.hidden = !recovering;
    profile.hidden = !user || recovering;
    $("#nav-join").textContent = user ? "내 정보" : "시민 등록";
    if (!user || recovering) return;
    $("#who").textContent = `로그인한 이메일: ${user.email}`;
    const { data, error } = await db.from("profiles").select("callsign, region, has_radio").eq("id", user.id).maybeSingle();
    if (error) { status(explain(error)); return; }
    profile.elements.callsign.value = data?.callsign || "";
    profile.elements.region.value = data?.region || "";
    profile.elements.has_radio.checked = !!data?.has_radio;
  }

  async function counts() {
    const { data, error } = await db.rpc("region_counts");
    if (error || !data?.length) return;
    const table = document.createElement("table");
    table.innerHTML = "<thead><tr><th scope=col>지역</th><th scope=col>등록 시민</th><th scope=col>무전기 보유</th></tr></thead><tbody></tbody>";
    for (const r of data) {
      const tr = table.tBodies[0].insertRow();
      for (const v of [r.region, `${r.citizens}명`, r.radios == null ? "비공개" : `${r.radios}명`]) tr.insertCell().textContent = v;
    }
    $("#counts").replaceChildren(table);
  }

  authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = authForm.elements.email.value.trim(), password = authForm.elements.password.value;
    run(e.submitter || authForm.querySelector("[type=submit]"), async () => {
      if (mode === "login") { must(await db.auth.signInWithPassword({ email, password })); authForm.reset(); return; }
      const data = must(await db.auth.signUp({ email, password, options: { emailRedirectTo: back } }));
      authForm.reset();
      if (!data.session) status("확인 메일을 보냈습니다. 메일의 링크를 누르면 등록이 끝납니다. 이미 등록한 이메일이라면 로그인해 주세요.");
    });
  });
  $("#forgot").addEventListener("click", (e) => {
    const field = authForm.elements.email;
    if (!field.reportValidity()) return;
    run(e.currentTarget, async () => {
      must(await db.auth.resetPasswordForEmail(field.value.trim(), { redirectTo: back }));
      status("등록된 이메일이라면 재설정 메일이 도착합니다.");
    });
  });
  reset.addEventListener("submit", (e) => {
    e.preventDefault();
    run(reset.querySelector("button"), async () => {
      must(await db.auth.updateUser({ password: reset.elements.password.value }));
      recovering = false; reset.reset(); await render(); status("비밀번호를 바꿨습니다.");
    });
  });
  profile.addEventListener("submit", (e) => {
    e.preventDefault();
    run(profile.querySelector("[type=submit]"), async () => {
      const f = profile.elements;
      must(await db.from("profiles").upsert({ id: user.id, callsign: f.callsign.value.trim(), region: f.region.value, has_radio: f.has_radio.checked }));
      status("내 정보를 저장했습니다."); counts();
    });
  });
  $("#logout").addEventListener("click", (e) => run(e.currentTarget, async () => { must(await db.auth.signOut({ scope: "local" })); }));
  $("#leave").addEventListener("click", () => { $("#leave-confirm").hidden = false; });
  $("#leave-no").addEventListener("click", () => { $("#leave-confirm").hidden = true; });
  $("#leave-yes").addEventListener("click", (e) => run(e.currentTarget, async () => {
    must(await db.rpc("delete_my_account"));
    await db.auth.signOut({ scope: "local" });
    $("#leave-confirm").hidden = true; status("계정과 정보를 삭제했습니다."); counts();
  }));

  db.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") recovering = true;
    if (event === "SIGNED_OUT") { recovering = false; profile.reset(); }
    const changed = user?.id !== session?.user?.id;
    user = session?.user || null;
    // 콜백 안에서 다른 Supabase 호출을 기다리면 멈출 수 있어 다음 순서로 미룹니다.
    if (changed || event === "INITIAL_SESSION" || event === "PASSWORD_RECOVERY") setTimeout(render, 0);
  });
  setMode("signup");
  counts();
})();
