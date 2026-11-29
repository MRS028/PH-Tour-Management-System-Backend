import { JwtPayload } from "jsonwebtoken";
import httpStatus from "http-status-codes";
import AppError from "../../errorHelpers/AppError";
import { IAuthProvider, IUser, Role } from "./user.interface";
import { User } from "./user.model";
import bcryptjs from "bcryptjs";
import { envVars } from "../../config/env";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { deleteFromCloudinary } from "../../config/cloudinary.config";

const isAdmin = (role?: string) => role === Role.ADMIN || role === Role.SUPER_ADMIN;

/** Fields a traveler/guide may change on their own profile. */
const SELF_EDITABLE: (keyof IUser)[] = ["name", "phone", "address", "picture"];
/** Fields an admin may change on someone else's account (no password, sign-in providers or internal fields). */
const ADMIN_EDITABLE: (keyof IUser)[] = ["name", "phone", "address", "picture", "email", "role", "isActive", "isVerified", "isDeleted"];

const createUser = async (payload: Partial<IUser>) => {
  const { password, ...rest } = payload;
  const email = payload.email?.toLowerCase().trim();

  if (await User.exists({ email })) {
    throw new AppError(httpStatus.BAD_REQUEST, "User with this email already exists");
  }

  const hashedPassword = await bcryptjs.hash(password as string, Number(envVars.BCRYPT_SALT_ROUNDS) || 10);

  const authProvider: IAuthProvider = {
    provider: "credentials",
    providerId: email as string,
  };

  // `email` comes after `rest` so the normalized (lowercase) address wins
  return User.create({
    ...rest,
    email,
    password: hashedPassword,
    auths: [authProvider],
  });
};

const updateUser = async (userId: string, payload: Partial<IUser>, decodedToken: JwtPayload) => {
  const target = await User.findById(userId);
  if (!target) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  const requesterIsAdmin = isAdmin(decodedToken.role);
  const isSelf = String(target._id) === decodedToken.id;

  if (!requesterIsAdmin && !isSelf) {
    throw new AppError(httpStatus.FORBIDDEN, "You can only update your own profile");
  }

  let update: Partial<IUser> = payload;

  if (!requesterIsAdmin) {
    // travelers and guides: profile fields only (role, status, email, password are off limits)
    update = Object.fromEntries(Object.entries(payload).filter(([key]) => SELF_EDITABLE.includes(key as keyof IUser)));
  } else {
    // admins may only change these fields; passwords go through the reset-link flow, never set by someone else
    update = Object.fromEntries(Object.entries(payload).filter(([key]) => ADMIN_EDITABLE.includes(key as keyof IUser)));
    payload = update;
    const isSuper = decodedToken.role === Role.SUPER_ADMIN;
    // only a super admin manages admin accounts and hands out admin roles
    if ((target.role === Role.SUPER_ADMIN || target.role === Role.ADMIN) && !isSuper && !isSelf) {
      throw new AppError(httpStatus.FORBIDDEN, "Only the super admin can change another admin's account");
    }
    if ((payload.role === Role.SUPER_ADMIN || payload.role === Role.ADMIN) && !isSuper) {
      throw new AppError(httpStatus.FORBIDDEN, "Only the super admin can give someone an admin role");
    }
    if (isSelf && (payload.role || payload.isActive || payload.isDeleted !== undefined)) {
      throw new AppError(httpStatus.FORBIDDEN, "You can't change your own role or account status");
    }
    if (payload.email) {
      payload.email = payload.email.toLowerCase().trim();
      if (await User.exists({ email: payload.email, _id: { $ne: userId } })) {
        throw new AppError(httpStatus.BAD_REQUEST, "Another account already uses this email");
      }
    }
  }

  if (Object.keys(update).length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Nothing to update");
  }

  const updated = await User.findByIdAndUpdate(userId, update, { new: true, runValidators: true }).select("-password");

  // new avatar uploaded → remove the old one from Cloudinary
  if (update.picture && target.picture && update.picture !== target.picture) {
    await deleteFromCloudinary(target.picture);
  }
  return updated;
};

const getMe = async (userId: string) => {
  const user = await User.findById(userId).select("-password");
  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }
  return user;
};

/** searchTerm (name/email/phone), filters like role=ADMIN&isActive=BLOCKED, sort, page, limit */
const getAllUsers = async (query: Record<string, string>) => {
  const queryBuilder = new QueryBuilder(User.find({ isDeleted: { $ne: true } }).select("-password"), query);
  const users = queryBuilder.search(["name", "email", "phone"]).filter().sort().fields().paginate();
  const [data, meta] = await Promise.all([users.build(), queryBuilder.getMeta()]);
  return { data, meta };
};

export const UserServices = {
  createUser,
  getMe,
  getAllUsers,
  updateUser,
};
