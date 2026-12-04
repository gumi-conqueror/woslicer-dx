import type { BandName } from '../core/bands';
import type { Theme } from './preferences';

export interface Palette {
  app: string;
  panel: string;
  surface1: string;
  surface2: string;
  surface3: string;
  text2: string;
  text3: string;
  /** Markers of the current track only, the cursor and the overview viewport. */
  accent: string;
  /** Markers that are linked to markers on other tracks. */
  linked: string;
  selection: string;
  playhead: string;
  danger: string;
  /* Waveform: the min/max envelope with the RMS band inside it. Marker colors keep
     at least 2:1 against both, so a marker line stays visible where it crosses the
     waveform; the waveform keeps 3:1 against the background. */
  wave: string;
  waveBright: string;
  waveRms: string;
  waveRmsBright: string;
  /* Low-alpha fills derived from the tokens above. */
  waveDim: string;
  waveBrightDim: string;
  waveRmsDim: string;
  waveRmsBrightDim: string;
  selectionFill: string;
  ghost: string;
  viewportFill: string;
  /* Band overlay: violet, green (drawn dashed) and pink. */
  bandLow: string;
  bandMid: string;
  bandHigh: string;
  /* The second color of the checkerboard over timeline without audio; the first is `panel`. */
  checker: string;
}

const DARK: Palette = {
  app: '#1c1e26',
  panel: '#2b2d36',
  surface1: '#22242d',
  surface2: '#2b2d36',
  surface3: '#3b3d48',
  text2: '#c6c9ce',
  text3: '#a5a9b1',
  accent: '#ffad56',
  linked: '#b59bfd',
  selection: '#f3b8e5',
  playhead: '#f0f1f5',
  danger: '#f66d64',
  wave: '#227a7e',
  waveBright: '#357b95',
  waveRms: '#145154',
  waveRmsBright: '#265769',
  waveDim: 'rgba(34, 122, 126, 0.4)',
  waveBrightDim: 'rgba(53, 123, 149, 0.4)',
  waveRmsDim: 'rgba(20, 81, 84, 0.45)',
  waveRmsBrightDim: 'rgba(38, 87, 105, 0.45)',
  selectionFill: 'rgba(243, 184, 229, 0.12)',
  ghost: 'rgba(240, 241, 245, 0.3)',
  viewportFill: 'rgba(255, 173, 86, 0.18)',
  bandLow: '#9a7de3',
  bandMid: '#7de8ad',
  bandHigh: '#f496bb',
  checker: '#363842',
};

const LIGHT: Palette = {
  app: '#e9ebef',
  panel: '#dcdee3',
  surface1: '#e9ebef',
  surface2: '#dadce1',
  surface3: '#babec4',
  text2: '#2f333a',
  text3: '#51555d',
  accent: '#773400',
  linked: '#3a3990',
  selection: '#631c50',
  playhead: '#171b21',
  danger: '#a92321',
  wave: '#3f9296',
  waveBright: '#4287a1',
  waveRms: '#86c0c3',
  waveRmsBright: '#85b7cb',
  waveDim: 'rgba(63, 146, 150, 0.4)',
  waveBrightDim: 'rgba(66, 135, 161, 0.4)',
  waveRmsDim: 'rgba(134, 192, 195, 0.5)',
  waveRmsBrightDim: 'rgba(133, 183, 203, 0.5)',
  selectionFill: 'rgba(99, 28, 80, 0.1)',
  ghost: 'rgba(23, 27, 33, 0.3)',
  viewportFill: 'rgba(119, 52, 0, 0.16)',
  bandLow: '#583797',
  bandMid: '#358e61',
  bandHigh: '#a84078',
  checker: '#d2d4da',
};

/** The light canvas on the white window color and gray face of classic Windows. */
const CLASSIC: Palette = {
  ...LIGHT,
  app: '#ffffff',
  panel: '#d4d0c8',
  surface1: '#ffffff',
  surface2: '#e6e6e6',
  surface3: '#c0c0c0',
  text2: '#000000',
  text3: '#404040',
  playhead: '#000000',
  checker: '#bdb9b0',
};

/** How the timeline draws each band, and how the band detection panel shows it as a legend. */
export const BAND_LINES: Readonly<
  Record<BandName, { color: 'bandLow' | 'bandMid' | 'bandHigh'; dash: readonly number[] }>
> = {
  low: { color: 'bandLow', dash: [] },
  mid: { color: 'bandMid', dash: [4, 2] },
  high: { color: 'bandHigh', dash: [] },
};

const PALETTES: Readonly<Record<Theme, Palette>> = { dark: DARK, light: LIGHT, classic: CLASSIC };
export function paletteFor(theme: Theme): Readonly<Palette> {
  return PALETTES[theme];
}
