import { NextFunction, Request, Response } from "express";

/**
 * Drops object keys that start with "$" or contain "." from the request body and params, so
 * input like {"email": {"$gt": ""}} can't turn into a MongoDB operator. (Query strings are
 * already flat with Express 5's simple query parser.)
 */
const clean = (value: unknown, depth = 0): unknown => {
  if (depth > 20 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  if (Buffer.isBuffer(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k.startsWith("$") || k.includes(".") || k === "__proto__" || k === "constructor" || k === "prototype") continue;
    out[k] = clean(v, depth + 1);
  }
  return out;
};

export const sanitizeInput = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === "object") req.body = clean(req.body);
  if (req.params) Object.assign(req.params, clean(req.params));
  next();
};
