import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password").max(200),
});

// bcrypt only uses the first 72 bytes, so longer passwords would be silently cut: cap them instead
export const passwordRule = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use at most 72 characters");

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1).max(200), newPassword: passwordRule })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "The new password must be different",
    path: ["newPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;