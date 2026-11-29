import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app";

// these routes don't touch the database, so no MongoDB is needed
describe("app", () => {
  it("answers on / with security headers and no X-Powered-By", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("returns JSON 404s for unknown routes", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
  });

  it("rejects admin-only routes without a token", async () => {
    const res = await request(app).get("/api/v1/inquiry");
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it("reports whether the AI assistant is enabled", async () => {
    const res = await request(app).get("/api/v1/assistant/status");
    expect(res.status).toBe(200);
    expect(typeof res.body.data.enabled).toBe("boolean");
  });

  it("validates the assistant request before calling any model", async () => {
    const res = await request(app).post("/api/v1/assistant/chat").send({ messages: [{ role: "system", content: "x" }] });
    expect([400, 503]).toContain(res.status); // 503 when no AI key is configured
  });
});
