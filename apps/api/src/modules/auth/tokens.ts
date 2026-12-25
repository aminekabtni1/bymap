import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import type { AuthConfig } from "../../config.js";
export const lifetime = 900;
const algorithm = "HS256";
const claims = z.object({
  sub: z.string().regex(/^[0-9a-f]{24}$/),
  iat: z.int(),
  exp: z.int(),
  jti: z.uuid(),
});
export function tokens(config: AuthConfig) {
  const key = Buffer.from(config.JWT_SIGNING_SECRET, "hex");
  const issuer = config.JWT_ISSUER;
  const audience = config.JWT_AUDIENCE;
  return {
    issue(staffId: string) {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT()
        .setProtectedHeader({ alg: algorithm, typ: "JWT" })
        .setSubject(staffId)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt(now)
        .setExpirationTime(now + lifetime)
        .setJti(randomUUID())
        .sign(key);
    },
    async subject(token: string) {
      const { payload } = await jwtVerify(token, key, {
        algorithms: [algorithm],
        issuer,
        audience,
        typ: "JWT",
        requiredClaims: ["sub", "iat", "exp", "jti"],
        maxTokenAge: lifetime,
      });
      const { sub, iat, exp } = claims.parse(payload);
      if (exp - iat !== lifetime || iat > Math.floor(Date.now() / 1000))
        throw new Error("Invalid token lifetime");
      return sub;
    },
  };
}
export type Tokens = ReturnType<typeof tokens>;
