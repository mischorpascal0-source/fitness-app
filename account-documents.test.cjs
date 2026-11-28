const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { Readable } = require("node:stream");
const createSupabaseAccounts = require("./supabase-accounts.cjs");

// Nachgebautes Supabase mit Auth und PostgREST-Verhalten für fitness_account_documents.
async function fakeSupabase() {
  const rows = new Map();
  const requests = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push({ method: request.method, path: url.pathname, query: url.searchParams, auth: request.headers.authorization });
    const send = (status, data) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(data)); };
    if (url.pathname === "/auth/v1/user") {
      return request.headers.authorization === "Bearer token-a" ? send(200, { id: "user-a", email: "a@example.com" }) : send(401, {});
    }
    if (url.pathname !== "/rest/v1/fitness_account_documents") return send(404, {});
    const owner = "user-a";
    if (request.method === "GET") {
      const kind = url.searchParams.get("kind").slice(3);
      return send(200, rows.has(kind) ? [rows.get(kind)] : []);
    }
    const input = JSON.parse(body);
    if (request.method === "POST") {
      if (rows.has(input.kind)) return send(409, { code: "23505" });
      rows.set(input.kind, { owner, data: input.data, revision: 1 });
      return send(201, [{ revision: 1 }]);
    }
    if (request.method === "PATCH") {
      const kind = url.searchParams.get("kind").slice(3), revision = Number(url.searchParams.get("revision").slice(3));
      const row = rows.get(kind);
      if (!row || row.revision !== revision) return send(200, []);
      row.data = input.data;
      row.revision++;
      return send(200, [{ revision: row.revision }]);
    }
    send(405, {});
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, rows, requests, url: `http://127.0.0.1:${server.address().port}` };
}

function call(handle, method, path, data, token = "token-a") {
  const body = data === undefined ? [] : [JSON.stringify(data)];
  const request = Readable.from(body.map((value) => Buffer.from(value)));
  request.method = method;
  request.headers = { cookie: `fitness_cloud_access=${token}`, ...(data ? { "content-type": "application/json" } : {}) };
  return new Promise((resolve) => {
    const response = {
      headersSent: false, headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      writeHead(status) { this.status = status; this.headersSent = true; },
      end(text) { resolve({ status: this.status, body: JSON.parse(text) }); },
    };
    handle(request, response, path, (res, status, json) => { res.writeHead(status); res.end(JSON.stringify(json)); }, "http://127.0.0.1:3000");
  });
}

test("Supabase documents are created, updated with revisions and protected against stale overwrites", async (t) => {
  const supabase = await fakeSupabase();
  t.after(() => supabase.server.close());
  const handle = createSupabaseAccounts(supabase.url, "sb_publishable_fixture");

  assert.deepEqual(await call(handle, "GET", "/api/documents/diary"), { status: 200, body: { revision: 0, data: null } });
  assert.deepEqual((await call(handle, "PUT", "/api/documents/diary", { revision: 0, data: { foods: [] } })).body, { revision: 1 });
  assert.equal((await call(handle, "PUT", "/api/documents/diary", { revision: 0, data: { foods: [1] } })).status, 409);
  assert.deepEqual((await call(handle, "PUT", "/api/documents/diary", { revision: 1, data: { foods: [2] } })).body, { revision: 2 });
  assert.equal((await call(handle, "PUT", "/api/documents/diary", { revision: 1, data: { foods: [3] } })).status, 409);
  assert.deepEqual((await call(handle, "GET", "/api/documents/diary")).body, { revision: 2, data: { foods: [2] } });

  const patch = supabase.requests.find(({ method }) => method === "PATCH");
  assert.equal(patch.query.get("owner_id"), "eq.user-a");
  assert.equal(patch.auth, "Bearer token-a");
});

test("invalid document requests are rejected before reaching Supabase", async (t) => {
  const supabase = await fakeSupabase();
  t.after(() => supabase.server.close());
  const handle = createSupabaseAccounts(supabase.url, "sb_publishable_fixture");
  assert.equal((await call(handle, "PUT", "/api/documents/journal", { revision: -1, data: {} })).status, 400);
  assert.equal((await call(handle, "PUT", "/api/documents/journal", { revision: 0, data: [] })).status, 400);
  assert.equal((await call(handle, "GET", "/api/documents/passwords")).status, 404);
  assert.equal((await call(handle, "GET", "/api/documents/diary", undefined, "wrong")).status, 401);
  assert.equal(supabase.rows.size, 0);
});
