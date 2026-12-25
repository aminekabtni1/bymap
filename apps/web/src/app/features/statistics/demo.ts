// Last inclusive day of the documented local seed. Adjust for a different fixture.
export const demoEnd = ["localhost", "127.0.0.1", "[::1]"].includes(
  location.hostname,
)
  ? "2026-12-23"
  : null;
