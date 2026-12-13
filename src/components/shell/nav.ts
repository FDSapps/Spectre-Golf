import type { IconName } from "./icons";

// group "course": the course and its modules; "tools": the course's chat,
// people and settings; "global": everything else. The rail draws a divider
// wherever the group changes.
export type NavItem = { href: string; label: string; icon: IconName; exact?: boolean; group?: "course" | "tools" | "global" };
