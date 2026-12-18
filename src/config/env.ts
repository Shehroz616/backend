import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().min(1),
  SMTP_PASS: z.string().min(1),
  MAIL_FROM: z.string().min(1),
  SLACK_BOT_TOKEN: z.string().optional().transform((v) => v || undefined),
  SLACK_LEAVE_CHANNEL_ID: z.string().optional().transform((v) => v || undefined),
  TIMEZONE: z.string().default("Asia/Karachi"),
  SLACK_REPORT_CHANNEL_ID: z.string().optional().transform((v) => v || undefined),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["true", "false"]).optional()),
  TRUST_PROXY: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["true", "false"]).optional()),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;