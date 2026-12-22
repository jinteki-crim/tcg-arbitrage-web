// Ganti panggilan /api/... dengan file JSON statis.
function shardOf(key, n) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % n;
}
const realFetch = window.fetch.bind(window);
const reply = (data) => new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } });
window.fetch = async (input, opts) => {
  const u = new URL(input, "http://x");
  if (typeof input !== "string" || !input.startsWith("/api/")) return realFetch(input, opts);
  if (u.pathname === "/api/status") return reply({ running: false, done: [], log: [] });
  if (u.pathname === "/api/group") {
    const key = u.searchParams.get("key");
    const all = await (await realFetch("api/group/" + shardOf(key, 64) + ".json")).json();
    return reply(all[key] || { listings: [], history: [] });
  }
  return realFetch(u.pathname.slice(1) + ".json");
};
