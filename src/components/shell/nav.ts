import type { IconName } from "./icons";

// group "course": places inside the course you're in; "global": everything
// else. The rail draws a divider between the two.
export type NavItem = { href: string; label: string; icon: IconName; exact?: boolean; group?: "course" | "global" };
