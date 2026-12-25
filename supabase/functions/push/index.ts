// LIFE LINK 폰 알림 보내기. Supabase Edge Function 이름은 push 이고 Verify JWT는 끕니다.
// 만든 사람(관리자)의 로그인 토큰을 데이터베이스가 확인하므로 다른 사람은 보낼 수 없습니다.
const URL_ = "https://cyrhjkedgdrrvqxmkhts.supabase.co", KEY = "sb_publishable_gHNpzyGKlfz_jwWZwOcBjQ_kTMusm6U";
const SITE = "https://life-link.kr", BATCH = 300;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text = (s: string) => new TextEncoder().encode(s);
const EC = { name: "ECDSA", namedCurve: "P-256" };

async function rpc(name: string, body: unknown) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(), d = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(d?.code === "P0001" ? d.message : "저장소에 연결하지 못했습니다.");
  return d;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { token, alert, after = 0, setup } = await req.json();
    // 관리자인지는 이 함수가 데이터베이스에서 확인합니다.
    let keys = await rpc("push_keys_get", { p_token: token });
    if (!keys) {
      const k = await crypto.subtle.generateKey(EC, true, ["sign", "verify"]);
      await rpc("push_keys_set", { p_token: token, p_public: b64(await crypto.subtle.exportKey("raw", k.publicKey)), p_private: await crypto.subtle.exportKey("jwk", k.privateKey) });
      keys = await rpc("push_keys_get", { p_token: token });
    }
    if (setup) return reply({ ok: true });

    const { danger, subs } = await rpc("push_batch", { p_token: token, p_alert: alert, p_after: after, p_limit: BATCH });
    const key = await crypto.subtle.importKey("jwk", keys.private, EC, false, ["sign"]), auth = new Map<string, string>();
    const sign = async (aud: string) => {
      const head = `${b64(text(JSON.stringify({ typ: "JWT", alg: "ES256" })))}.${b64(text(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })))}`;
      return `vapid t=${head}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(head)))}, k=${keys.public}`;
    };
    for (const s of subs) { const o = new URL(s.endpoint).origin; if (!auth.has(o)) auth.set(o, await sign(o)); }
    let sent = 0; const gone: number[] = [];
    // 내용은 싣지 않습니다. 신호를 받은 폰이 사이트에서 새 알림을 읽어 띄웁니다.
    for (let i = 0; i < subs.length; i += 50) await Promise.all(subs.slice(i, i + 50).map(async (s: { id: number; endpoint: string }) => {
      try {
        const r = await fetch(s.endpoint, { method: "POST", redirect: "manual", headers: { Authorization: auth.get(new URL(s.endpoint).origin)!, TTL: danger ? "3600" : "86400", Urgency: danger ? "high" : "normal", "Content-Length": "0" }, signal: AbortSignal.timeout(10000) });
        if (r.ok) sent++; else if (r.status === 404 || r.status === 410) gone.push(s.id);
        await r.body?.cancel();
      } catch { /* 이번에는 못 보냄 */ }
    }));
    if (gone.length) await rpc("push_gone", { p_token: token, p_ids: gone });
    return reply({ sent, tried: subs.length, next: subs.length < BATCH ? null : subs[subs.length - 1].id });
  } catch (e) { return reply({ error: (e as Error).message }, 400); }
}
Deno.serve(handler);
