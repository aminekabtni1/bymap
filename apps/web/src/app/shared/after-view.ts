import { afterNextRender, inject, Injector } from "@angular/core";

// Schedule focus only after Angular creates the target, scoped to the host lifetime.
export function injectAfterView() {
  const injector = inject(Injector);
  return (callback: () => void) => afterNextRender(callback, { injector });
}
