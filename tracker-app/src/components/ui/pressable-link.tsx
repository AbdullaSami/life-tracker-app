import { useState } from 'react';
import { Pressable, StyleSheet, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import { Link, type Href } from 'expo-router';

type Props = Omit<PressableProps, 'style'> & {
  href: Href;
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
};

/**
 * A Pressable that navigates like <Link>. Its pressed style is resolved here, because Link's
 * asChild slot drops function styles on the web (the row would lose its layout there).
 */
export function PressableLink({ href, style, onPressIn, onPressOut, ...rest }: Props) {
  const [pressed, setPressed] = useState(false);
  // One flat object: Link's slot hands arrays straight to the DOM on the web.
  const resolved = StyleSheet.flatten(typeof style === 'function' ? style({ pressed, hovered: false } as PressableStateCallbackType) : style);
  return (
    <Link href={href} asChild>
      <Pressable
        {...rest}
        onPressIn={(e) => {
          setPressed(true);
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          setPressed(false);
          onPressOut?.(e);
        }}
        style={resolved}
      />
    </Link>
  );
}
