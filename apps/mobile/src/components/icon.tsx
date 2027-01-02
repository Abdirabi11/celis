import { Image } from 'react-native';

import back from '../../assets/icons/back.png';
import ban from '../../assets/icons/ban.png';
import book from '../../assets/icons/book.png';
import briefcase from '../../assets/icons/briefcase.png';
import camera from '../../assets/icons/camera.png';
import check from '../../assets/icons/check.png';
import chevron from '../../assets/icons/chevron.png';
import clock from '../../assets/icons/clock.png';
import close from '../../assets/icons/close.png';
import done from '../../assets/icons/done.png';
import down from '../../assets/icons/down.png';
import filters from '../../assets/icons/filters.png';
import flag from '../../assets/icons/flag.png';
import headphones from '../../assets/icons/headphones.png';
import heartFull from '../../assets/icons/heart-full.png';
import heart from '../../assets/icons/heart.png';
import home from '../../assets/icons/home.png';
import images from '../../assets/icons/images.png';
import keyboard from '../../assets/icons/keyboard.png';
import laptop from '../../assets/icons/laptop.png';
import monitor from '../../assets/icons/monitor.png';
import person from '../../assets/icons/person.png';
import phone from '../../assets/icons/phone.png';
import pin from '../../assets/icons/pin.png';
import plus from '../../assets/icons/plus.png';
import refresh from '../../assets/icons/refresh.png';
import refused from '../../assets/icons/refused.png';
import search from '../../assets/icons/search.png';
import share from '../../assets/icons/share.png';
import shield from '../../assets/icons/shield.png';
import shirt from '../../assets/icons/shirt.png';
import smartphone from '../../assets/icons/smartphone.png';
import sofa from '../../assets/icons/sofa.png';
import sparkles from '../../assets/icons/sparkles.png';
import speaker from '../../assets/icons/speaker.png';
import star from '../../assets/icons/star.png';
import sun from '../../assets/icons/sun.png';
import tablet from '../../assets/icons/tablet.png';
import tag from '../../assets/icons/tag.png';
import trash from '../../assets/icons/trash.png';
import tv from '../../assets/icons/tv.png';
import up from '../../assets/icons/up.png';
import utensils from '../../assets/icons/utensils.png';
import warning from '../../assets/icons/warning.png';
import whatsapp from '../../assets/icons/whatsapp.png';
import { colors } from '../theme';

import type { ColorName } from '../theme';
import type { ImageStyle, StyleProp } from 'react-native';

/** Made by scripts/make-icons.mjs. White pictures, coloured here. */
const ICONS = {
  back,
  clock,
  done,
  down,
  images,
  plus,
  refresh,
  refused,
  star,
  trash,
  up,
  warning,
  ban,
  book,
  briefcase,
  camera,
  check,
  chevron,
  close,
  filters,
  flag,
  headphones,
  heart,
  heartFull,
  home,
  keyboard,
  laptop,
  monitor,
  person,
  phone,
  pin,
  search,
  share,
  shield,
  shirt,
  smartphone,
  sofa,
  sparkles,
  speaker,
  sun,
  tablet,
  tag,
  tv,
  utensils,
  whatsapp,
};
export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorName;
  style?: StyleProp<ImageStyle>;
}

/** Only decoration: the text or button next to it says what it means. */
export function Icon({ name, size = 24, color = 'ink', style }: IconProps) {
  return (
    <Image
      source={ICONS[name]}
      accessible={false}
      // Android otherwise fades every picture in.
      fadeDuration={0}
      tintColor={colors[color]}
      style={[{ width: size, height: size }, style]}
    />
  );
}

/** By `categories.icon`. Admins may choose a name that is not here yet: then a plain tag. */
export const categoryIcon = (name: string | null): IconName =>
  name !== null && Object.hasOwn(ICONS, name) ? (name as IconName) : 'tag';
