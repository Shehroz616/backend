import readline from "node:readline";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "../config/db";
import { User } from "../models/User";
import { passwordRule } from "../schemas/auth.schema";
import { hashPassword } from "../services/auth.service";

const schema = z.object({
  name: z.string().trim().min(2, "Name is too short"),
  email: z.string().trim().toLowerCase().email("That is not a valid email"),
  password: passwordRule,
});

// Run:  npm run create-admin
// Creates an admin account. Run it again with the same email to RESET that person's password.
async function main() {
  // reads one line at a time, so it behaves the same when you type and when input is piped in
  const rl = readline.createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (label: string) => {
    process.stdout.write(label);
    const { value } = await lines.next();
    return value ?? "";
  };

  const name = await ask("Name: ");
  const email = await ask("Email: ");
  const password = await ask("Password (10-72 characters): ");
  rl.close();

  const parsed = schema.safeParse({ name, email, password });
  if (!parsed.success) {
    console.error("\n❌ " + parsed.error.issues.map((i) => i.message).join("\n❌ "));
    process.exit(1);
  }

  await connectDB();
  const passwordHash = await hashPassword(parsed.data.password);
  const existing = await User.findOne({ email: parsed.data.email });

  if (existing) {
    existing.name = parsed.data.name;
    existing.passwordHash = passwordHash;
    existing.isActive = true;
    existing.tokenVersion += 1; // signs this person out everywhere
    await existing.save();
    console.log(`\n✅ Password reset for ${parsed.data.email}. They were signed out on all devices.`);
  } else {
    await User.create({ name: parsed.data.name, email: parsed.data.email, passwordHash });
    console.log(`\n✅ Admin created: ${parsed.data.email}`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});