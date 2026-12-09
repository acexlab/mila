import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { brand, dark, light, type Palette } from './tokens';

export * from './tokens';

interface Theme {
  c: Palette;
  b: typeof brand;
  isDark: boolean;
  reduceMotion: boolean;
}
const Ctx = createContext<Theme>({ c: light, b: brand, isDark: false, reduceMotion: false });

export function ThemeProvider({ children, scheme }: { children: ReactNode; scheme?: 'light' | 'dark' }) {
  const sys = useColorScheme();
  const reduceMotion = useReducedMotion();
  const isDark = (scheme ?? sys) === 'dark';
  return <Ctx.Provider value={{ c: isDark ? dark : light, b: brand, isDark, reduceMotion }}>{children}</Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);
