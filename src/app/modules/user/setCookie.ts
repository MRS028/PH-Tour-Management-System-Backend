import { CookieOptions, Response } from "express";
import { envVars } from "../../config/env";

export interface AuthTokens {
  accessToken?: string;
  refreshToken?: string;
}

/**
 * In production the frontend and the API live on different sites (e.g. Vercel + Render), so the
 * browser only sends the auth cookies on cross-site requests if they are Secure + SameSite=None.
 * Locally everything is http://localhost, where Secure cookies wouldn't be stored.
 */
export const authCookieOptions = (): CookieOptions =>
  envVars.NODE_ENV === "production"
    ? { httpOnly: true, secure: true, sameSite: "none" }
    : { httpOnly: true, secure: false, sameSite: "lax" };

export const setAuthCookie = (res: Response, tokenInfo: AuthTokens) => {
  if (tokenInfo.accessToken) res.cookie("accessToken", tokenInfo.accessToken, authCookieOptions());
  if (tokenInfo.refreshToken) res.cookie("refreshToken", tokenInfo.refreshToken, authCookieOptions());
};

export const clearAuthCookies = (res: Response) => {
  // must match the options used when setting them, or the browser keeps them
  res.clearCookie("accessToken", authCookieOptions());
  res.clearCookie("refreshToken", authCookieOptions());
};
