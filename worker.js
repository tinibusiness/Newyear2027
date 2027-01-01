const DASHBOARD = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#17102c"><title>Happy 2027 · Private Stats</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:28px 16px;background:radial-gradient(circle at top,#4c2b70,#100b20 65%);color:#fff;font-family:system-ui,sans-serif}.wrap{max-width:760px;margin:8vh auto}.panel{padding:28px;border:1px solid #ffffff30;border-radius:24px;background:#ffffff12;box-shadow:0 20px 70px #0008;backdrop-filter:blur(12px)}h1{margin:0 0 8px;color:#ffdc83}p{color:#e8def8}.login{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}input{flex:1;min-width:190px;padding:14px;border-radius:12px;border:1px solid #ffffff44;background:#160f2a;color:white;font-size:16px}button{padding:14px 20px;border:0;border-radius:12px;background:linear-gradient(120deg,#ffe69a,#f4b83e,#ff8bc9);font-weight:900;color:#241331;cursor:pointer}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:24px 0}.stat{padding:18px;border-radius:16px;background:#ffffff12;border:1px solid #ffffff24}.label{font-size:13px;color:#d8c9ed}.num{font-size:34px;font-weight:900;color:#ffe19a;margin-top:6px}.day{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #ffffff20}.error{color:#ffb5c4;min-height:24px}
</style></head><body><main class="wrap"><section class="panel"><div style="letter-spacing:.15em;font-size:12px;color:#f5ce73;font-weight:800">PRIVATE OWNER DASHBOARD</div><h1>🎉 Happy 2027 Stats</h1><p>Anonymous website activity. No names, phone numbers or message contents are collected.</p>
<div id="login"><div class="login"><input id="password" type="password" placeholder="Dashboard password" autocomplete="current-password"><button id="load">View stats</button></div><div class="error" id="error"></div></div>
<div id="results" hidden><div class="grid"><div class="stat"><div class="label">Total page visits</div><div class="num" id="views">—</div></div><div class="stat"><div class="label">Unique visitors (approx.)</div><div class="num" id="unique">—</div></div><div class="stat"><div class="label">Share button clicks</div><div class="num" id="shares">—</div></div></div><h3>Last 7 days</h3><div id="days"></div><p style="font-size:12px">Unique visitors are estimated per browser per day. A share click does not confirm that a message was forwarded.</p></div></section></main>
<script>
const $=id=>document.getElementById(id);
$('load').addEventListener('click',async()=>{const password=$('password').value;$('error').textContent='Loading…';try{const r=await fetch('/api/stats',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to load stats');$('views').textContent=d.totalViews.toLocaleString();$('unique').textContent=d.totalUnique.toLocaleString();$('shares').textContent=d.totalShares.toLocaleString();$('days').innerHTML=d.days.map(x=>'<div class="day"><span>'+x.date+'</span><b>'+x.views+' visits · '+x.unique+' unique · '+x.shares+' shares</b></div>').join('');$('login').hidden=true;$('results').hidden=false;}catch(e){$('error').textContent=e.message;}});
$('password').addEventListener('keydown',e=>{if(e.key==='Enter')$('load').click()});
</script></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/stats" || url.pathname === "/stats/") {
      return new Response(DASHBOARD, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/track" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return Response.json({ error: "Bad request" }, { status: 400 }); }
      if (!["page_view", "share_click"].includes(body.event)) return Response.json({ error: "Invalid event" }, { status: 400 });
      const visitor = typeof body.visitor === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(body.visitor) ? body.visitor : "unknown";
      const id = env.ANALYTICS.idFromName("happy2027-global");
      const stub = env.ANALYTICS.get(id);
      const response = await stub.fetch("https://analytics.internal/increment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: body.event, visitor, date: new Date().toISOString().slice(0,10) }) });
      return new Response(null, { status: response.ok ? 204 : 503, headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/stats" && request.method === "POST") {
      if (!env.ADMIN_PASSWORD) return Response.json({ error: "Dashboard password is not configured yet. Ask the site owner to finish the Cloudflare secret setup." }, { status: 503 });
      let body;
      try { body = await request.json(); } catch { return Response.json({ error: "Bad request" }, { status: 400 }); }
      if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD) return Response.json({ error: "Incorrect password" }, { status: 401 });
      const id = env.ANALYTICS.idFromName("happy2027-global");
      const stub = env.ANALYTICS.get(id);
      const response = await stub.fetch("https://analytics.internal/stats");
      return new Response(await response.text(), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
    return env.ASSETS.fetch(request);
  }
};

export class AnalyticsStore {
  constructor(state, env) { this.state = state; }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/increment" && request.method === "POST") {
      const { event, visitor, date } = await request.json();
      await this.state.storage.transaction(async txn => {
        const totals = await txn.get("totals") || { views: 0, shares: 0, unique: 0 };
        const daily = await txn.get("day:" + date) || { views: 0, shares: 0, unique: 0 };
        if (event === "page_view") {
          totals.views++; daily.views++;
          const dayKey = "visitor:" + date + ":" + visitor;
          const allTimeKey = "visitor:all:" + visitor;
          if (visitor !== "unknown") {
            if (!(await txn.get(dayKey))) { await txn.put(dayKey, 1); daily.unique++; }
            if (!(await txn.get(allTimeKey))) { await txn.put(allTimeKey, 1); totals.unique++; }
          }
        } else if (event === "share_click") { totals.shares++; daily.shares++; }
        await txn.put("totals", totals); await txn.put("day:" + date, daily);
      });
      return new Response("ok");
    }
    if (url.pathname === "/stats") {
      const totals = await this.state.storage.get("totals") || { views: 0, shares: 0, unique: 0 };
      const days = [];
      for (let i=6;i>=0;i--) {
        const d = new Date(Date.now()-i*86400000).toISOString().slice(0,10);
        const v = await this.state.storage.get("day:" + d) || { views: 0, shares: 0, unique: 0 };
        days.push({ date:d, views:v.views, unique:v.unique, shares:v.shares });
      }
      return Response.json({ totalViews:totals.views, totalUnique:totals.unique, totalShares:totals.shares, days });
    }
    return new Response("Not found", { status:404 });
  }
}
