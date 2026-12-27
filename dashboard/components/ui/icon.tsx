import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  GripVertical,
  House,
  Inbox,
  KeyRound,
  Landmark,
  Mail,
  MessageSquare,
  Plus,
  Repeat,
  Search,
  Settings,
  SquareCheck,
  Bell,
  Wallet,
  X,
  Ellipsis,
  type LucideIcon,
} from "lucide-react";
import { cx } from "@/lib/cx";

/** Icon names used in life-app-ui/shared/icons.css, mapped to lucide. */
const icons = {
  home: House,
  wallet: Wallet,
  tasks: SquareCheck,
  book: BookOpen,
  more: Ellipsis,
  plus: Plus,
  inbox: Inbox,
  mail: Mail,
  repeat: Repeat,
  calendar: Calendar,
  bell: Bell,
  settings: Settings,
  bank: Landmark,
  search: Search,
  "chevron-right": ChevronRight,
  "chevron-left": ChevronLeft,
  message: MessageSquare,
  close: X,
  download: Download,
  folder: Folder,
  key: KeyRound,
  grip: GripVertical,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

const sizes = { md: 24, sm: 18, xs: 16 } as const;

export function Icon({ name, size = "md", className }: { name: IconName; size?: keyof typeof sizes | number; className?: string }) {
  const Cmp = icons[name];
  const px = typeof size === "number" ? size : sizes[size];
  return <Cmp aria-hidden="true" width={px} height={px} strokeWidth={1.8} className={cx("icon-svg", className)} style={{ flex: "none" }} />;
}
