import { Request, Response } from "express";
import { Settings, getSettings } from "../models/Settings";
import { SettingsInput } from "../schemas/settings.schema";

// GET /api/settings
export async function getSettingsHandler(_req: Request, res: Response) {
  res.json(await getSettings());
}

// PUT /api/settings   (send the full set of rules)
export async function updateSettings(req: Request, res: Response) {
  const settings = await getSettings();
  Object.assign(settings, req.body as SettingsInput);
  await settings.save();
  res.json(settings);
}

// POST /api/settings/reset
export async function resetSettings(_req: Request, res: Response) {
  await Settings.deleteMany({});
  res.json(await getSettings()); // recreated with defaults
}