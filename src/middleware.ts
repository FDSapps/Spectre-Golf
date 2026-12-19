import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Everything except the sign-in screen, Stream's signed webhook and the
// Deacon pull endpoint (which checks its own token) and the Turflogic and
// POGO daily syncs (which check CRON_SECRET) requires a signed-in user.
const isPublic = createRouteMatcher([
  "/sign-in(.*)",
  "/api/stream/webhook",
  "/api/integrations/deacon",
  "/api/integrations/turflogic/cron",
  "/api/integrations/pogo/cron",
]);

// signInUrl sends signed-out visitors to Spectre's own sign-in screen rather
// than Clerk's hosted page.
export default clerkMiddleware(
  async (auth, req) => {
    if (!isPublic(req)) await auth.protect();
  },
  { signInUrl: "/sign-in" },
);

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
