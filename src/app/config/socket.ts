/* eslint-disable no-console */
import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "./env";
import { verifyToken } from "../utils/jwt";
import { User } from "../modules/user/user.model";
import { Role } from "../modules/user/user.interface";

let io: Server | null = null;

export const userRoom = (userId: string) => `user:${userId}`;
export const ADMIN_ROOM = "admins";

/** Same origin rule as the REST API (FRONTEND_URL, plus any localhost port in development). */
const allowOrigin = (origin: string | undefined) =>
  !origin ||
  origin === envVars.FRONTEND_URL ||
  (envVars.NODE_ENV === "development" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));

const readCookie = (header: string | undefined, name: string) =>
  header
    ?.split(";")
    .map((c) => c.trim().split("="))
    .find(([k]) => k === name)?.[1];

/** Attaches Socket.IO to the HTTP server. Sockets authenticate with the same httpOnly cookie as the API. */
export const initSocket = (server: HttpServer) => {
  io = new Server(server, {
    cors: { origin: (origin, cb) => cb(null, allowOrigin(origin)), credentials: true },
  });

  io.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth?.token || readCookie(socket.handshake.headers.cookie, "accessToken");
      if (!token) return next(new Error("Unauthorized"));
      const payload = verifyToken(decodeURIComponent(token), envVars.JWT_SECRET) as JwtPayload;
      const user = await User.findById(payload.id).select("role isActive isDeleted");
      if (!user || user.isDeleted || user.isActive === "BLOCKED") return next(new Error("Unauthorized"));
      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(userRoom(socket.data.userId));
    if (socket.data.role === Role.ADMIN || socket.data.role === Role.SUPER_ADMIN) socket.join(ADMIN_ROOM);
  });

  console.log("Socket.IO ready ⚡");
  return io;
};

/** Emits to one user's open tabs/devices. No-op if sockets aren't initialised (e.g. in scripts). */
export const emitToUser = (userId: string, event: string, data: unknown) => {
  io?.to(userRoom(userId)).emit(event, data);
};
