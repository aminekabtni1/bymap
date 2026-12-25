import assert from "node:assert/strict";
const base = "http://127.0.0.1:" + (process.env.WEB_PORT || "4200");
const api = "/api/v1";
async function check(path, status = 200, token, credentials) {
  const response = await fetch(path.startsWith("/") ? base + path : path, {
    signal: AbortSignal.timeout(10000),
    redirect: "error",
    headers: {
      ...(token && { Authorization: "Bearer " + token }),
      ...(credentials && { "Content-Type": "application/json" }),
    },
    method: credentials ? "POST" : "GET",
    body: JSON.stringify(credentials),
  });
  assert.equal(
    response.status,
    status,
    "Unexpected HTTP status for " + path + " (" + response.status + ")",
  );
  return response;
}
for (const origin of [
  "http://127.0.0.1:" + (process.env.PORT || "3000"),
  base,
]) {
  for (const [route, status] of [
    ["health", "ok"],
    ["ready", "ready"],
  ]) {
    const result = await check(origin + api + "/" + route);
    assert.ok(
      (await result.json()).status === status,
      "Invalid " + route + " response",
    );
  }
}
assert.ok(
  (await (await check("/")).text()).includes("<app-root"),
  "Missing Angular application",
);
await check("/ui-preview", 404);
await check(api + "/reports", 401);
for (const username of ["admin", "moderator"]) {
  const password = process.env["SEED_" + username.toUpperCase() + "_PASSWORD"];
  assert.ok(password, "Missing CI password");
  const login = await check(api + "/auth/login", 200, undefined, {
    username,
    password,
  });
  const { role, accessToken } = await login.json();
  assert.ok(
    role === username && typeof accessToken === "string" && accessToken,
    "Invalid login receipt",
  );
  const get = async (path) =>
    (await check(api + path, 200, accessToken)).json();
  const queue = await get("/reports");
  assert.ok(
    queue.items.length && queue.items.every((item) => item.status === "open"),
    "Invalid queue",
  );
  const stats = await get("/stats?from=2025-03-02&to=2025-04-01");
  assert.ok(
    stats.rows.length && stats.totals.received > 0 && stats.totals.handled > 0,
    "Expected March 2025 CI fixture",
  );
  if (role === "admin")
    assert.ok((await get("/audit")).items.length, "Missing audit history");
  else {
    await check(api + "/audit", 403, accessToken);
    await check(api + "/campaigns/000000000000000000000001", 403, accessToken);
  }
  console.log(username, "authenticated checks passed");
}
