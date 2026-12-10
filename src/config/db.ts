import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env";

// Some ISPs/routers refuse SRV lookups, which mongodb+srv:// needs
dns.setServers(["8.8.8.8", "1.1.1.1"]);

export async function connectDB() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log("✅ MongoDB connected");
}