import { Request, Response } from "express";
import fs from "fs/promises";
import path from "path";
import { Employee } from "../models/Employee";
import { EMPLOYEE_DIR } from "../middlewares/upload";
import { ApiError } from "../utils/ApiError";
import { CreateEmployeeInput, UpdateEmployeeInput } from "../schemas/employee.schema";
import { Leave } from "../models/Leave";

const imageUrl = (filename: string) => `/uploads/employees/${filename}`;

// delete a stored photo by its URL path; ignore errors if it's already gone
async function removeStoredImage(url?: string | null) {
  if (!url) return;
  await fs.unlink(path.join(EMPLOYEE_DIR, path.basename(url))).catch(() => {});
}

async function removeUploadedFile(file?: Express.Multer.File) {
  if (file?.path) await fs.unlink(file.path).catch(() => {});
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/employees?search=ali&active=true
export async function listEmployees(req: Request, res: Response) {
  const { search, active } = req.query;
  const filter: Record<string, unknown> = {};

  if (typeof search === "string" && search.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [{ name: rx }, { email: rx }, { machineId: rx }];
  }
  if (active === "true" || active === "false") filter.isActive = active === "true";

  const employees = await Employee.find(filter).sort({ name: 1 });
  res.json(employees);
}

// GET /api/employees/:id
export async function getEmployee(req: Request, res: Response) {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, "Employee not found");
  res.json(employee);
}

// POST /api/employees   (multipart/form-data)
export async function createEmployee(req: Request, res: Response) {
  const body = req.body as CreateEmployeeInput;
  try {
    const employee = await Employee.create({
      ...body,
      image: req.file ? imageUrl(req.file.filename) : undefined,
    });
    res.status(201).json(employee);
  } catch (err) {
    await removeUploadedFile(req.file);
    throw err;
  }
}

// PUT /api/employees/:id   (multipart/form-data, all fields optional)
export async function updateEmployee(req: Request, res: Response) {
  const body = req.body as UpdateEmployeeInput;

  const employee = await Employee.findById(req.params.id);
  if (!employee) {
    await removeUploadedFile(req.file);
    throw new ApiError(404, "Employee not found");
  }

  const oldImage = employee.image;
  Object.assign(employee, body);
  if (req.file) employee.image = imageUrl(req.file.filename);

  try {
    await employee.save();
  } catch (err) {
    await removeUploadedFile(req.file);
    throw err;
  }

  if (req.file) await removeStoredImage(oldImage);
  res.json(employee);
}

// DELETE /api/employees/:id
export async function deleteEmployee(req: Request, res: Response) {
  const employee = await Employee.findByIdAndDelete(req.params.id);
  if (!employee) throw new ApiError(404, "Employee not found");
  await Leave.deleteMany({ employee: employee._id });
  await removeStoredImage(employee.image);
  res.json({ message: "Employee deleted" });
}