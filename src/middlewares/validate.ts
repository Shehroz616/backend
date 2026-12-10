import { RequestHandler } from "express";
import fs from "fs/promises";
import { ZodType } from "zod";

interface Schemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

export const validate =
  (schemas: Schemas): RequestHandler =>
  async (req, _res, next) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.params) schemas.params.parse(req.params);
      if (schemas.query) schemas.query.parse(req.query);
      next();
    } catch (err) {
      if (req.file?.path) await fs.unlink(req.file.path).catch(() => {});
      next(err);
    }
  };