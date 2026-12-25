import { it, expect } from "vitest";
import request from "supertest";
import { pino } from "pino";
import { createApp } from "../src/app.js";

const origin = "http://localhost:4200";
const client = (ready = async () => true) =>
  request(createApp(origin, pino({ enabled: false }), ready));
it("keeps liveness independent of MongoDB", async () => {
  await client(async () => false)
    .get("/api/v1/health")
    .expect(200, { status: "ok" })
    .expect("X-Content-Type-Options", "nosniff");
});
it("reports readiness", async () => {
  await client()
    .get("/api/v1/ready")
    .set("Origin", origin)
    .expect("Access-Control-Allow-Origin", origin)
    .expect(200, { status: "ready" });
});
it("maps probe failures without leaking details", async () => {
  const result = await client(async () => {
    throw new Error("private");
  })
    .get("/api/v1/ready")
    .expect(503);
  expect(result.body).toEqual({
    code: "UNAVAILABLE",
    message: "Database unavailable",
    requestId: result.headers["x-request-id"],
  });
});
it("rejects unversioned routes and generates unique IDs", async () => {
  const first = await client().get("/health").expect(404);
  const second = await client().get("/health").expect(404);
  expect(first.headers["x-request-id"]).toBeTruthy();
  expect(first.headers["x-request-id"]).not.toBe(
    second.headers["x-request-id"],
  );
});
it("rejects malformed JSON", async () => {
  await client().post("/api/v1/health").type("json").send("{").expect(400);
});
