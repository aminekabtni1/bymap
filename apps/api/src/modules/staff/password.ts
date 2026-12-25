import { argon2id, hash, verify } from "argon2";
export function hashPassword(password: string) {
  return hash(password, { type: argon2id });
}
export function verifyPassword(encoded: string, password: string) {
  return verify(encoded, password);
}
