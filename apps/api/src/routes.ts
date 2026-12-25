import { authentication } from "./modules/auth/routes.js";
import { statisticsRoutes } from "./modules/statistics/routes.js";
import { campaignRoutes } from "./modules/campaigns/routes.js";
import { auditRoutes } from "./modules/audit/routes.js";
import { moderationRoutes } from "./modules/moderation/routes.js";
import type { AuthConfig } from "./config.js";

// Only business timestamps use the injected clock. Authentication and throttles always use real time.
export async function apiRoutes(settings: AuthConfig, now = () => new Date()) {
  const { router, requireAuth } = await authentication(settings);
  const secret = settings.JWT_SIGNING_SECRET;
  router.use(
    statisticsRoutes(requireAuth),
    campaignRoutes(requireAuth, secret, now),
    auditRoutes(requireAuth, secret),
    moderationRoutes(requireAuth, secret, now),
  );
  return router;
}
