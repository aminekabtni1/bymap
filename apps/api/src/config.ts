import { z } from "zod";
import { config } from "dotenv";
import { fileURLToPath } from "node:url";

export function readConfig() {
  config({
    path: fileURLToPath(new URL("../../../.env", import.meta.url)),
    quiet: true,
  });
  return z
    .object({
      PORT: z.coerce.number().int().min(1).max(65535).default(3000),
      CORS_ORIGIN: z
        .url({ protocol: /^https?$/ })
        .refine((value) => new URL(value).origin === value)
        .default("http://localhost:4200"),
      MONGODB_URI: z
        .string()
        .regex(/^mongodb(?:\+srv)?:\/\/\S+$/)
        .default(
          "mongodb://127.0.0.1:27017/bymap?replicaSet=rs0&directConnection=true",
        ),
      MONGO_POOL_SIZE: z.coerce.number().int().positive().default(20),
      LOG_LEVEL: z
        .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
        .default("info"),
    })
    .parse(process.env);
}
const limit = z.coerce.number().int().positive().max(1000000);
export const authConfig = z.object({
  JWT_SIGNING_SECRET: z
    .string()
    .regex(/^[\da-f]{64}$/i)
    .refine((value) => new Set(value.toLowerCase()).size >= 8),
  JWT_ISSUER: z.string().trim().min(1).default("bymap-api"),
  JWT_AUDIENCE: z.string().trim().min(1).default("bymap-staff"),
  LOGIN_IP_LIMIT: limit.default(30),
  LOGIN_ACCOUNT_LIMIT: limit.default(8),
  LOGIN_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(86400000)
    .default(900000),
  TRUSTED_PROXY_IP: z.ipv4().optional(),
});
export type AuthConfig = z.infer<typeof authConfig>;
