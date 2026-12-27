import {
  Bell,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Ellipsis,
  Folder,
  GripVertical,
  House,
  Inbox,
  KeyRound,
  Landmark,
  Lock,
  Eye,
  EyeOff,
  Mail,
  MessageSquare,
  Plus,
  Repeat,
  Search,
  Settings,
  SquareCheck,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme } from '@/theme';
import type { ColorScheme } from '@/theme';

/** Same icon names as life-app-ui/shared/icons.css (lucide). */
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
  'chevron-right': ChevronRight,
  'chevron-left': ChevronLeft,
  message: MessageSquare,
  close: X,
  download: Download,
  folder: Folder,
  key: KeyRound,
  grip: GripVertical,
  lock: Lock,
  eye: Eye,
  'eye-off': EyeOff,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 24,
  color = 'ink',
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  color?: keyof ColorScheme;
  strokeWidth?: number;
}) {
  const { colors } = useTheme();
  const Cmp = icons[name];
  return <Cmp size={size} color={colors[color]} strokeWidth={strokeWidth} accessible={false} />;
}
