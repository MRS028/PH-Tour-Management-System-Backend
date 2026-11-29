import path from "path";
import multer from "multer";
import httpStatus from "http-status-codes";
import AppError from "../errorHelpers/AppError";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import { cloudinaryUpload } from "./cloudinary.config";

const storage = new CloudinaryStorage({
  cloudinary: cloudinaryUpload,
  params: {
    public_id: (req, file) => {
      const name = path
        .parse(file.originalname)
        .name.toLowerCase()
        .replace(/\s+/g, "-") // replace spaces with dashes
        .replace(/[^a-z0-9-]/g, ""); // remove invalid characters

      const uniqueFileName = `${Math.random().toString(36).substring(2)}-${Date.now()}-${name}`;

      return uniqueFileName;
    },
  },
});

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Images only (JPEG, PNG, WebP), 5 MB each, at most 10 per request. */
export const multerUpload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new AppError(httpStatus.BAD_REQUEST, "Only JPEG, PNG or WebP images can be uploaded"));
  },
});
