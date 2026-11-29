import { Router } from "express";
import { UserControllers } from "./user.controller";
import { registerLimiter } from "../../middlewares/rateLimiter";

import { createUserSchema, updateUserSchema } from "./user.validation";
import { multerUpload } from "../../config/multer.config";
import { validateRequest } from "../../middlewares/validateRequest";

import { Role } from "./user.interface";

import { checkAuth } from "../../middlewares/checkAuth";

const router = Router();

router.post(
  "/register",
  registerLimiter,
  validateRequest(createUserSchema),
  UserControllers.createUser
);

// current logged-in user (works with the login cookie)
router.get("/me", checkAuth(...Object.values(Role)), UserControllers.getMe);

router.get(
  "/all-users",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  UserControllers.getAllUsers
);
// JSON or multipart (field "data" + optional avatar "file")
router.patch(
  "/:id",
  checkAuth(...Object.values(Role)),
  multerUpload.single("file"),
  validateRequest(updateUserSchema),
  UserControllers.updateUser
);

export const UserRoutes = router;
