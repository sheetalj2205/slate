import type { Platform } from "@/contracts";
import { PLATFORM } from "./format";

const line = { fill: "none", stroke: "currentColor", "aria-hidden": true } as const;
export const Chevron = () => <svg width="9" height="16" strokeWidth="2" {...line}><path d="m1 1 7 7-7 7" /></svg>;
export const BackArrow = () => <svg width="9" height="14" strokeWidth="2" {...line}><path d="M8 1 2 7l6 6" /></svg>;
export const Tick = () => <svg width="13" height="11" strokeWidth="2.2" {...line}><path d="m1 5.500 4 4L12 1" /></svg>;

const MARK: Record<Platform, React.ReactNode> = {
  instagram: <svg width="15" height="15" strokeWidth="1.6" {...line}><rect x="1" y="1" width="13" height="13" rx="3.500" /><circle cx="7.500" cy="7.500" r="3" /></svg>,
  tiktok: <svg width="14" height="15" strokeWidth="1.8" {...line}><path d="M8 1v9.200a3 3 0 1 1-3-3M8 1c.3 2.200 2 3.800 4.500 4" /></svg>,
  youtube: <svg width="16" height="15" strokeWidth="1.6" {...line}><rect x="1" y="2" width="14" height="11" rx="3" /><path d="m6.500 5.500 3.500 2-3.500 2z" /></svg>,
};
export const PlatformName = ({ platform }: { platform: Platform }) => <span className="platform">{MARK[platform]}{PLATFORM[platform]}</span>;

/** A creator's initial, or a dashed circle for a spot nobody fills yet. */
export const Avatar = ({ name, size }: { name?: string; size?: "big" | "mini" }) => (
  <span className={["avatar", size, !name && "nobody"].filter(Boolean).join(" ")} aria-hidden="true">{name?.[0]}</span>
);
