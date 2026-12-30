/* eslint-disable max-len */
import { createLucideIcon, IconNode } from './createLucideIcon';

export const ClosedCaptionFilled = ({ color }: { color: string }) => {
  return createLucideIcon('ClosedCaptionFilled', [
    ['rect', { x: '2', y: '5', width: '20', height: '14', rx: '2', fill: color, key: 'qneu4z' }],
    ['path', { d: 'M10 9.17a3 3 0 1 0 0 5.66', stroke: 'black', key: 'h9wayk' }],
    ['path', { d: 'M17 9.17a3 3 0 1 0 0 5.66', stroke: 'black', key: '1v6zke' }],
  ]);
};

/**
 * The badge the letters sit in, matching the closed caption icon's so the two read as the
 * same kind of control when they sit next to each other in the player.
 */
const AFR_BADGE = {
  x: '2',
  y: '5',
  width: '20',
  height: '14',
  rx: '2',
} as const;

/**
 * Real type rather than hand drawn strokes: three letters in a box this size come out as
 * ~4 units wide each, where drawn glyphs turn into a blob and a font stays legible.
 *
 * `stroke: none` matters - every node inherits the icon's 2 unit stroke otherwise, which
 * on text is thicker than the letterforms themselves.
 */
const AFR_LABEL = {
  x: '12',
  // the baseline, not the centre: 5..19 has its middle at 12, and half a cap height below
  // that is where 8 unit letters look centred
  y: '14.9',
  fontSize: '8',
  fontWeight: 'bold',
  textAnchor: 'middle',
  stroke: 'none',
  children: 'AFR',
} as const;

/**
 * Auto frame rate, drawn the way the closed caption icon is: an outlined badge with solid
 * letters while it is off, and the whole badge filled with the letters knocked out of it
 * once it is on.
 *
 * Takes the colour rather than reading it off the icon's own `color` prop, because that
 * one only ever reaches `stroke` - a filled badge and filled letters both need it in
 * `fill`, which no static node can ask for. Same reason [ClosedCaptionFilled] is a
 * function.
 */
export const AutoFrameRateIcon = ({ color, isFilled }: { color: string; isFilled: boolean }) => {
  return createLucideIcon('AutoFrameRate', [
    ['rect', { ...AFR_BADGE, fill: isFilled ? color : 'none', key: 'ipm5vs' }],
    ['text', { ...AFR_LABEL, fill: isFilled ? 'black' : color, key: '1kd8ba' }],
  ]);
};

/**
 * Levels that have been evened out: four bars of nearly the same height, where an
 * untouched signal would be a tall one next to a short one.
 *
 * They sit on the same badge as [AutoFrameRateIcon] so the two read as the same kind of
 * control where they sit next to each other in the player. Drawn rather than borrowed
 * from lucide for that reason alone - `AudioLines` on its own would be the odd one out.
 */
const VOLUME_NORMALIZATION_BARS = [
  { x: 6, half: 3 },
  { x: 10, half: 4.25 },
  { x: 14, half: 4.25 },
  { x: 18, half: 3 },
] as const;

/** The badge's vertical middle, i.e. what a bar of half-height `h` is centred on. */
const BADGE_CENTER = 12;

/** Drawn as rounded rectangles rather than stroked lines, so they can also be holes. */
const BAR_WIDTH = 2;

const barGeometry = ({ x, half }: { x: number; half: number }) => ({
  x: x - BAR_WIDTH / 2,
  y: BADGE_CENTER - half,
  width: BAR_WIDTH,
  height: half * 2,
  radius: BAR_WIDTH / 2,
});

/**
 * A rounded rectangle written out as path commands.
 *
 * `rect` cannot be a subpath of anything, and the filled state below is one path made of
 * five rectangles - which is the only way to punch a hole rather than paint over one.
 */
const roundedRectPath = (x: number, y: number, width: number, height: number, radius: number) => {
  const horizontal = width - radius * 2;
  const vertical = height - radius * 2;

  return `M${ x + radius },${ y }`
    + `h${ horizontal }a${ radius },${ radius } 0 0 1 ${ radius },${ radius }`
    + `v${ vertical }a${ radius },${ radius } 0 0 1 ${ -radius },${ radius }`
    + `h${ -horizontal }a${ radius },${ radius } 0 0 1 ${ -radius },${ -radius }`
    + `v${ -vertical }a${ radius },${ radius } 0 0 1 ${ radius },${ -radius }z`;
};

/**
 * Volume normalization, drawn the way the auto frame rate icon is: an outlined badge
 * with solid bars while it is off, and the whole badge filled with the bars knocked out
 * of it once it is on.
 *
 * Knocked out literally, unlike [AutoFrameRateIcon], which paints its letters black on
 * the filled badge. Black is not what is behind this icon - the player controls sit on a
 * gradient over the film - so a black bar reads as a smudge rather than as a gap. One
 * path holding the badge and the four bars, filled `evenodd`, makes the bars holes: the
 * badge is the only thing painted, and the picture shows through the rest.
 *
 * Takes the colour rather than reading it off the icon's own `color` prop, for the reason
 * [AutoFrameRateIcon] does - that one only ever reaches `stroke`, and a filled badge
 * needs it in `fill`.
 */
export const VolumeNormalizationIcon = ({ color, isFilled }: { color: string; isFilled: boolean }) => {
  const bars = VOLUME_NORMALIZATION_BARS.map(barGeometry);

  if (isFilled) {
    const badge = roundedRectPath(2, 5, 20, 14, 2);
    const holes = bars
      .map(({ x, y, width, height, radius }) => roundedRectPath(x, y, width, height, radius))
      .join('');

    return createLucideIcon('VolumeNormalization', [
      ['path', {
        d: badge + holes,
        fill: color,
        fillRule: 'evenodd',
        stroke: 'none',
        key: 'v9ocdm',
      }],
    ]);
  }

  return createLucideIcon('VolumeNormalization', [
    ['rect', { ...AFR_BADGE, fill: 'none', key: 'v9ocdm' }],
    ...bars.map(({
      x, y, width, height, radius,
    }, index): IconNode[number] => ([
      'rect',
      {
        x: String(x),
        y: String(y),
        width: String(width),
        height: String(height),
        rx: String(radius),
        fill: color,
        stroke: 'none',
        key: `bar-${ index }`,
      },
    ])),
  ]);
};

export const GithubIcon = createLucideIcon('Github', [
  [
    'path',
    {
      d: 'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4',
      key: 'tonef',
    },
  ],
  ['path', { d: 'M9 18c-4.51 2-5-2-7-2', key: '9comsn' }],
]);
