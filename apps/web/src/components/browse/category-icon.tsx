import {
  BookIcon,
  BriefcaseIcon,
  CameraIcon,
  HeadphonesIcon,
  HouseIcon,
  KeyboardIcon,
  LaptopIcon,
  MonitorIcon,
  PhoneIcon,
  ShirtIcon,
  SmartphoneIcon,
  SofaIcon,
  SparklesIcon,
  SpeakerIcon,
  SunIcon,
  TabletIcon,
  TagIcon,
  TvIcon,
  UtensilsIcon,
} from 'lucide-react';

/** By `categories.icon`. Named one by one, so that the other thousand icons stay out. */
const ICONS: Partial<Record<string, typeof TagIcon>> = {
  book: BookIcon,
  briefcase: BriefcaseIcon,
  camera: CameraIcon,
  headphones: HeadphonesIcon,
  home: HouseIcon,
  keyboard: KeyboardIcon,
  laptop: LaptopIcon,
  monitor: MonitorIcon,
  phone: PhoneIcon,
  shirt: ShirtIcon,
  smartphone: SmartphoneIcon,
  sofa: SofaIcon,
  sparkles: SparklesIcon,
  speaker: SpeakerIcon,
  sun: SunIcon,
  tablet: TabletIcon,
  tv: TvIcon,
  utensils: UtensilsIcon,
};

/** Admins may choose a name that is not here yet: then a plain tag. */
export function CategoryIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon = ICONS[name ?? ''] ?? TagIcon;
  return <Icon aria-hidden className={className} />;
}
