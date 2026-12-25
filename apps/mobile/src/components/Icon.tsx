import Svg, { Circle, Path, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';

/** Icons from the prototype (24px grid, stroke-based). */
export type IconName =
  | 'discover' | 'live' | 'matches' | 'you' | 'back' | 'more' | 'x' | 'heart' | 'undo' | 'info' | 'verified' | 'pin'
  | 'send' | 'check' | 'mic' | 'micoff' | 'spk' | 'flag' | 'end' | 'skip' | 'shield' | 'eye' | 'sliders' | 'help' | 'block' | 'plus' | 'lock' | 'eyeoff';

export function Icon({ name, size = 24, color = '#000' }: { name: IconName; size?: number; color?: string }) {
  const s = { stroke: color, fill: 'none' as const, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (name) {
    case 'discover':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Rect x={6} y={3} width={13} height={17} rx={3} {...s} strokeWidth={1.9} /><Path d="M4 6.5v12A2.5 2.5 0 0 0 6.5 21H15" {...s} strokeWidth={1.9} /></Svg>);
    case 'live':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" {...s} strokeWidth={1.9} /></Svg>);
    case 'matches':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.3A2.5 2.5 0 0 1 4 13.5z" {...s} strokeWidth={1.9} /></Svg>);
    case 'you':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Circle cx={12} cy={8.5} r={3.8} {...s} strokeWidth={1.9} /><Path d="M4.5 20.5c1.4-3.6 4.4-5.5 7.5-5.5s6.1 1.9 7.5 5.5" {...s} strokeWidth={1.9} /></Svg>);
    case 'back':
      return (<Svg width={size * 0.5} height={size * 0.84} viewBox="0 0 12 20"><Path d="M10 2L2 10l8 8" {...s} strokeWidth={2.6} /></Svg>);
    case 'more':
      return (<Svg width={size} height={size} viewBox="0 0 24 24" fill={color}><Circle cx={6} cy={12} r={1.7} /><Circle cx={12} cy={12} r={1.7} /><Circle cx={18} cy={12} r={1.7} /></Svg>);
    case 'x':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M6 6l12 12M18 6L6 18" {...s} strokeWidth={2.8} /></Svg>);
    case 'heart':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path fill={color} d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z" /></Svg>);
    case 'undo':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M9 14L4 9l5-5" {...s} strokeWidth={2.4} /><Path d="M4 9h10a6 6 0 0 1 0 12h-3" {...s} strokeWidth={2.4} /></Svg>);
    case 'info':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M12 11v6M12 7.5v.01" {...s} strokeWidth={2.4} /></Svg>);
    case 'verified':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path fill="#2F80ED" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3 3.2.1z" /><Path d="M8 12.2l2.7 2.7L16.2 9" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>);
    case 'pin':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path fill={color} d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z" /></Svg>);
    case 'send':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M12 19V5M5 12l7-7 7 7" {...s} strokeWidth={2.8} /></Svg>);
    case 'check':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M5 12.5l4.5 4.5L19 7" {...s} strokeWidth={2.6} /></Svg>);
    case 'mic':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Rect x={9} y={3} width={6} height={11} rx={3} {...s} strokeWidth={2} /><Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" {...s} strokeWidth={2} /></Svg>);
    case 'micoff':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.9 2.3M5.5 11a6.5 6.5 0 0 0 10.6 5M18.5 11a6.5 6.5 0 0 1-.4 2.2M12 17.5V21M3 3l18 18" {...s} strokeWidth={2} /></Svg>);
    case 'spk':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" {...s} strokeWidth={2} /><Path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" {...s} strokeWidth={2} /></Svg>);
    case 'flag':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M5 21V4M5 4h11l-2 4 2 4H5" {...s} strokeWidth={2} /></Svg>);
    case 'end':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path fill={color} d="M3.6 14.6c-.6-.6-.6-1.5 0-2.1C5.9 10.2 8.9 9 12 9s6.1 1.2 8.4 3.5c.6.6.6 1.5 0 2.1l-1.6 1.6c-.5.5-1.3.6-1.9.2l-2-1.3c-.4-.3-.7-.8-.7-1.3v-1.6a9.8 9.8 0 0 0-4.4 0v1.6c0 .5-.3 1-.7 1.3l-2 1.3c-.6.4-1.4.3-1.9-.2z" /></Svg>);
    case 'skip':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M5 5l8 7-8 7M17 5v14" {...s} strokeWidth={2.4} /></Svg>);
    case 'shield':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" {...s} strokeWidth={2} /></Svg>);
    case 'eye':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" {...s} strokeWidth={2} /><Circle cx={12} cy={12} r={3} {...s} strokeWidth={2} /></Svg>);
    case 'sliders':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 7h10M18 7h2M4 17h4M12 17h8" {...s} strokeWidth={2} /><Circle cx={16} cy={7} r={2} {...s} strokeWidth={2} /><Circle cx={10} cy={17} r={2} {...s} strokeWidth={2} /></Svg>);
    case 'help':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Circle cx={12} cy={12} r={9} {...s} strokeWidth={2} /><Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.01" {...s} strokeWidth={2} /></Svg>);
    case 'block':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Circle cx={12} cy={12} r={9} {...s} strokeWidth={2} /><Path d="M5.6 5.6l12.8 12.8" {...s} strokeWidth={2} /></Svg>);
    case 'lock':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Rect x={5} y={11} width={14} height={9.5} rx={2.5} {...s} strokeWidth={2.2} /><Path d="M8 11V8a4 4 0 0 1 8 0v3" {...s} strokeWidth={2.2} /></Svg>);
    case 'eyeoff':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 4l16 16M9.5 5.4A10 10 0 0 1 12 5c6.400 0 10 7 10 7a17 17 0 0 1-3 3.800M6.300 7.300A16.500 16.500 0 0 0 2 12s3.600 7 10 7a9.700 9.700 0 0 0 4-.9M10 10.200a3 3 0 0 0 4 4" {...s} strokeWidth={2.2} /></Svg>);
    case 'plus':
      return (<Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M12 5v14M5 12h14" {...s} strokeWidth={2.4} /></Svg>);
  }
}

/** Countdown ring used on the call screen (gradient arc). */
export function RingDefs() {
  return (
    <Defs>
      <LinearGradient id="warm" x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor="#F6A93B" />
        <Stop offset="1" stopColor="#E9573F" />
      </LinearGradient>
    </Defs>
  );
}
