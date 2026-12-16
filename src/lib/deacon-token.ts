import "server-only";
import { createHash, randomBytes } from "node:crypto";

// The Deacon pull token: shown once on the Integrations page, kept only as a
// SHA-256 hash.
export const hashToken = (t: string) =>
  createHash("sha256").update(t).digest("hex");

export const newToken = () => `sdp_${randomBytes(24).toString("base64url")}`;
