import "server-only";
import { createClient } from "@supabase/supabase-js";
import { auth } from "@clerk/nextjs/server";

// Accept the Project URL with or without a trailing "/rest/v1/" (the API URL
// Supabase also shows), since the client adds that path itself.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/(rest\/v1\/?)?$/, "");

// Acts as the signed-in person: Supabase verifies the Clerk session token and
// row level security decides what they can see.
export async function supabaseForUser() {
  return createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: async () => (await auth()).getToken(),
  });
}

// Server-only admin client. Bypasses row level security: use only for
// trusted server tasks such as linking a new sign-in to a person.
export function supabaseAdmin() {
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
