import { ClipboardList, FileText, Heart, Repeat, ShieldCheck, Truck, type LucideIcon } from "lucide-react";

/**
 * One icon and two colors per journey phase, by position. `color` is for the dark rail. `accent` is the same hue deep enough
 * to read on the explainer's white card. They are shell chrome, so they are not brand colors.
 */
export const PHASE_STYLE: { icon: LucideIcon; color: string; accent: string }[] = [
  { icon: FileText, color: "#AFA9EC", accent: "#6D63D6" },
  { icon: ClipboardList, color: "rgba(255,255,255,.85)", accent: "#475569" },
  { icon: ShieldCheck, color: "#60A5FA", accent: "#2563EB" },
  { icon: Truck, color: "#FAC775", accent: "#B45309" },
  { icon: Heart, color: "#97C459", accent: "#4D7C0F" },
  { icon: Repeat, color: "#F09595", accent: "#B91C1C" },
];

export const phaseStyle = (i: number) => PHASE_STYLE[i % PHASE_STYLE.length];
