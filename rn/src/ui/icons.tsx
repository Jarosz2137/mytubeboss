// Icons carried over from MyTube Boss (same paths, stroked like the web app).
import Svg, { G, Path } from 'react-native-svg';

type P = { size?: number; color: string; width?: number };
const base = (size: number, color: string, width: number, vb = '0 0 24 24') => ({
  width: size, height: size, viewBox: vb, fill: 'none', stroke: color, strokeWidth: width, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
});

export const HomeIcon = ({ size = 22, color, width = 1.65 }: P) => (
  <Svg {...base(size, color, width)}><Path d="M3 13 12 4l9 9" /><Path d="M5.5 14v5.5h13V14" /><Path d="M9.5 19.5v-4h5v4M2 22h20" /></Svg>
);
export const SearchIcon = ({ size = 22, color, width = 1.65 }: P) => (
  <Svg {...base(size, color, width)}><Path d="M17 15a7.5 7.5 0 1 0-2 2l5 4" /><Path d="M6.5 10.5a4 4 0 0 1 4-4M18 3v3m-1.5-1.5h3" /></Svg>
);
export const LibraryIcon = ({ size = 22, color, width = 1.65 }: P) => (
  <Svg {...base(size, color, width)}>
    <Path d="m15 4 4 2v12l-4 2" opacity={0.55} /><Path d="m19 5 3 2v10l-3 2" opacity={0.3} /><Path d="M3 6 13 3v18L3 18z" />
    <Path d="M6 14.5v-5l4-1v5m-4 1a1.2 1.2 0 1 1-1.2-1.2H6m4-.8a1.2 1.2 0 1 1-1.2-1.2H10" />
  </Svg>
);
const Planes = () => (<><Path d="M24 7 11 12v8l13 5z" opacity={0.28} /><Path d="M19 5 6 11v10l13 6z" opacity={0.55} /><Path d="M14 4 2.5 10v12L14 28z" /></>);
export const PrevIcon = ({ size = 32, color, width = 2 }: P) => <Svg {...base(size, color, width, '0 0 32 32')}><Planes /></Svg>;
export const NextIcon = ({ size = 32, color, width = 2 }: P) => (
  <Svg {...base(size, color, width, '0 0 32 32')}><G transform="translate(32 0) scale(-1 1)"><Planes /></G></Svg>
);
export const PlayIcon = ({ size = 36, color }: P) => (
  <Svg {...base(size, color, 2, '0 0 32 32')}><Path d="m9 4 16 12L9 28z" fill={color} /><Path d="m5 8 0 16" opacity={0.4} strokeWidth={3} /></Svg>
);
export const PauseIcon = ({ size = 36, color }: P) => (
  <Svg {...base(size, color, 3, '0 0 32 32')}><Path d="M8 5 13 7v18l-5 2z" /><Path d="m24 5-5 2v18l5 2z" /></Svg>
);
export const ShuffleIcon = ({ size = 24, color, width = 1.8 }: P) => (
  <Svg {...base(size, color, width)}><Path d="M3 6h4l10 12h4m-3-3 3 3-3 3M3 18h4l3-4m4-4 3-4h4m-3-3 3 3-3 3" /></Svg>
);
export const RepeatIcon = ({ size = 24, color, width = 1.8 }: P) => (
  <Svg {...base(size, color, width)}><Path d="M17 2.5 20.5 6 17 9.5" /><Path d="M3.5 11.5V10a4 4 0 0 1 4-4h13M7 21.5 3.5 18 7 14.5" /><Path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13" /></Svg>
);
export const SparkIcon = ({ size = 14, color, width = 1.6 }: P) => (
  <Svg {...base(size, color, width)}><Path d="M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z" /></Svg>
);
export const DownloadIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><Path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" /></Svg>
);
export const PlusIcon = ({ size = 24, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round"><Path d="M12 5v14M5 12h14" /></Svg>
);
export const ChevronDown = ({ size = 28, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="m5 9 7 7 7-7" /></Svg>
);
export const ChevronBack = ({ size = 26, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 5 8 12l7 7" /></Svg>
);
