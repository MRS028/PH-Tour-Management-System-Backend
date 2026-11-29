import { Request, Response, Router } from "express";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../../config/env";
import { assistantLimiter } from "../../middlewares/rateLimiter";
import { catchAsync } from "../../utils/catchAsync";
import { verifyToken } from "../../utils/jwt";
import { sendResponse } from "../../utils/sendResponse";
import { chat } from "./assistant.service";

const router = Router();

/** Signed-in user id if the request carries a valid token (the chat also works for guests). */
const optionalUserId = (req: Request) => {
  try {
    let token: string | undefined = req.headers.authorization || req.cookies?.accessToken;
    if (!token) return undefined;
    if (token.startsWith("Bearer ")) token = token.slice(7);
    return (verifyToken(token, envVars.JWT_SECRET) as JwtPayload).id as string;
  } catch {
    return undefined;
  }
};

// GET /assistant/status → whether the chat is available (the widget hides itself when it isn't)
router.get("/status", (_req: Request, res: Response) => {
  sendResponse(res, { statusCode: 200, success: true, message: "Assistant status", data: { enabled: !!envVars.AI.API_KEY } });
});

// POST /assistant/chat { messages: [{ role: "user" | "assistant", content }] } → { reply, tours }
router.post(
  "/chat",
  assistantLimiter,
  catchAsync(async (req: Request, res: Response) => {
    const data = await chat(req.body?.messages, { userId: optionalUserId(req) });
    sendResponse(res, { statusCode: 200, success: true, message: "Assistant reply", data });
  }),
);

export const AssistantRoutes = router;
