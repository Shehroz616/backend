import multer from "multer";
import path from "path";
import crypto from "crypto";
import { ApiError } from "../utils/ApiError";

export const EMPLOYEE_DIR = path.join(process.cwd(), "uploads", "employees");

// extension comes from the verified mimetype, never from the user's filename
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export const uploadEmployeeImage = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, EMPLOYEE_DIR),
    filename: (_req, file, cb) =>
      cb(null, `${crypto.randomUUID()}${IMAGE_EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (_req, file, cb) => {
    if (IMAGE_EXT[file.mimetype]) cb(null, true);
    else cb(new ApiError(400, "Only JPG, PNG or WebP images are allowed"));
  },
});

// Used in step 4: the fingerprint Excel file is kept in memory and parsed directly,
// so no temp file needs cleaning up afterwards.
export const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    if (/\.(xls|xlsx)$/i.test(file.originalname)) cb(null, true);
    else cb(new ApiError(400, "Only .xls or .xlsx files are allowed"));
  },
});