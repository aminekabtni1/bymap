import { pino, type DestinationStream } from "pino";
const sensitive = [
  "password",
  "passwordHash",
  "authorization",
  "accessToken",
  "JWT_SIGNING_SECRET",
  "SEED_ADMIN_PASSWORD",
  "SEED_MODERATOR_PASSWORD",
  "body",
];
export function createLogger(stream?: DestinationStream) {
  const redact = {
    paths: [
      ...sensitive,
      ...sensitive.map((key) => "*." + key),
      "req.headers.authorization",
      "req.headers.cookie",
      "headers.Authorization",
    ],
    remove: true,
  };
  return stream ? pino({ redact }, stream) : pino({ redact });
}
