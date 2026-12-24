import type { ReactNode } from 'react';

const ink = '#12303B';
const cream = '#FFF6E3';
const sun = '#FFC83D';
const amber = '#EE9B1F';
const coral = '#FF6F52';
const brick = '#D44A30';
const mint = '#35C79C';
const pine = '#1B8F70';
const sky = '#64C8F2';
const blue = '#0B6C8C';

const face = (x: number, y: number) => (
  <>
    <circle cx={x - 8} cy={y} r="2.6" fill={ink} />
    <circle cx={x + 8} cy={y} r="2.6" fill={ink} />
    <path d={`M${x - 7} ${y + 7}q7 7 14 0`} fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
  </>
);

/** Things found at home, each in a box of 120 by 120. The second colour is always the side in the shade. */
const drawings = {
  milk: (
    <>
      <path d="M76 44l20-10v64l-20 12z" fill={sky} />
      <path d="M28 44h48v66H28z" fill={cream} />
      <path d="M28 84q12-9 24 0t24 0v26H28z" fill={sky} />
      <path d="M76 98l20-12v12l-20 12z" fill={blue} />
      <path d="M28 44l11-22h46l-9 22z" fill={coral} />
      <path d="M76 44l9-22 11 12z" fill={brick} />
      <path d="M39 10h46v12H39z" fill={brick} />
      {face(52, 60)}
    </>
  ),
  pizza: (
    <>
      <path d="M18 36q42-26 84 0l-6 10q-36-20-72 0z" fill={amber} />
      <path d="M24 46q36-20 72 0l-34 62q-2 4-4 0z" fill={sun} />
      <path d="M41 77q4 14 8 0z" fill={sun} />
      <circle cx="48" cy="54" r="8" fill={coral} />
      <circle cx="74" cy="56" r="8" fill={coral} />
      <circle cx="60" cy="80" r="7" fill={coral} />
      <path d="M58 44l6 5M84 47l-3 5M52 69l5-3" stroke={pine} strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  bulb: (
    <>
      <path d="M60 14a34 34 0 0 0-20 61q6 5 6 13h28q0-8 6-13a34 34 0 0 0-20-61z" fill={sun} />
      <path d="M60 14a34 34 0 0 1 20 61q-6 5-6 13H62q14-34-2-74z" fill={amber} />
      <path d="M46 91h28v8H46zM50 102h20v7H50z" fill={ink} />
      {face(57, 46)}
    </>
  ),
  key: (
    <>
      <path d="M70 62l34 34-6 14-10-2-2-10-10-1-1-10-14-14z" fill={brick} />
      <path d="M67 58l34 34-5 11-9-1-2-10-10-1-1-10-14-14z" fill={coral} />
      <path fillRule="evenodd" d="M46 14a30 30 0 1 0 .1 0zM38 28a9 9 0 1 1-.1 0z" fill={brick} />
      <path fillRule="evenodd" d="M42 11a30 30 0 1 0 .1 0zM34 25a9 9 0 1 1-.1 0z" fill={coral} />
    </>
  ),
  coin: (
    <>
      <circle cx="66" cy="64" r="44" fill={amber} />
      <circle cx="56" cy="58" r="44" fill={sun} />
      <circle cx="56" cy="58" r="34" fill="none" stroke={amber} strokeWidth="3" />
      <path d="M71 44a19 19 0 1 0 0 28M36 53h24M36 63h22" fill="none" stroke={ink} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  suitcase: (
    <>
      <path d="M46 34V20q0-6 6-6h18q6 0 6 6v14" fill="none" stroke={ink} strokeWidth="6" />
      <path d="M92 34h6q10 0 10 10v50q0 10-10 10h-6z" fill={pine} />
      <rect x="14" y="34" width="84" height="70" rx="10" fill={mint} />
      <path d="M30 34h8v70h-8zM76 34h8v70h-8z" fill={pine} />
      {face(57, 62)}
      <path d="M24 108h12M80 108h12" stroke={ink} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  loaf: (
    <>
      <path d="M22 50q-14-26 16-28 10-10 24-3 14-8 25 3 28 2 16 28v44q0 8-8 8H30q-8 0-8-8z" fill={brick} />
      <path d="M16 50Q2 26 30 24q10-9 23-3 13-7 23 3 28 2 14 26v44q0 8-8 8H24q-8 0-8-8z" fill={amber} />
      <path d="M24 52Q12 34 32 33q10-8 21-2 11-6 21 2 20 1 8 19v36q0 6-6 6H30q-6 0-6-6z" fill={cream} />
      {face(53, 60)}
    </>
  ),
  house: (
    <>
      <path d="M78 54l24-12v52l-24 14z" fill={amber} />
      <path d="M18 54h60v54H18z" fill={cream} />
      <path d="M10 56l38-40 38 40z" fill={coral} />
      <path d="M48 16l24-10 38 38-24 12z" fill={brick} />
      <path d="M40 108V88q0-8 8-8t8 8v20z" fill={blue} />
      {face(48, 60)}
    </>
  ),
} satisfies Record<string, ReactNode>;

export type ArtName = keyof typeof drawings;

/** A drawing for the welcome page, which only browsers show, so it can be plain SVG. Screen readers skip it. */
export function Art({ name, size }: { name: ArtName; size: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} style={{ flexShrink: 0 }} aria-hidden="true" focusable="false">
      {drawings[name]}
    </svg>
  );
}
