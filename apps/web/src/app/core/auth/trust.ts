// Opt in only API resources that require staff authentication.
export function protectedUrl(value: string, base: string) {
  const url = new URL(value, base);
  return (
    !url.username &&
    !url.password &&
    url.origin === new URL(base).origin &&
    /^\/api\/v1\/(reports|geography|audit|stats|campaigns)(\/|$)/.test(
      url.pathname,
    )
  );
}
