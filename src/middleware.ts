import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Everything except the sign-in screen (and Stream's signed webhook) requires
// a signed-in user.
const isPublic = createRouteMatcher(["/sign-in(.*)", "/api/stream/webhook"]);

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
