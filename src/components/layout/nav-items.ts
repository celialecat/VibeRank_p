import {
  Dumbbell,
  GraduationCap,
  LayoutDashboard,
  Scale,
  Settings2,
  Terminal,
} from "lucide-react";

export const navItems = [
  { href: "/", label: "Dashboard", short: "Home", icon: LayoutDashboard },
  {
    href: "/vibe-coding",
    label: "Agentic & Vibe Coding",
    short: "Vibe Coding",
    icon: Terminal,
  },
  { href: "/ai-judge", label: "AI Judge Mode", short: "AI Judge", icon: Scale },
  { href: "/practice", label: "Practice", short: "Practice", icon: Dumbbell },
  {
    href: "/learning",
    label: "Learning",
    short: "Learning",
    icon: GraduationCap,
  },
  {
    href: "/settings",
    label: "Employer Settings",
    short: "Settings",
    icon: Settings2,
  },
] as const;
