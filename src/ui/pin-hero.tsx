import type { ReactNode } from "react";

export type Callout = { value: ReactNode; label: string; chip?: ReactNode };

const figure = "M185 88C225 84 257 110 259 148C260 158 265 166 271 176C273 180 269 184 264 185C266 190 265 194 262 196C264 202 262 207 257 210C251 222 239 226 227 224C225 244 231 266 249 280C285 294 355 306 415 366L415 404L-25 404L-25 380C25 334 105 300 143 284C153 270 153 248 147 230C127 214 119 184 123 152C127 114 151 90 185 88Z";
const pins: Array<[number, number]> = [[168, 322], [262, 318]];

/**
 * The home screen's centrepiece: a soft drawn head-and-shoulders figure with two readings pinned to it.
 * The drawing and the callouts share one 390×400 box, so the leaders always meet their text.
 */
export function PinHero({ left, right, caption }: { left: Callout; right: Callout; caption?: string }) {
  return <div className="pin-hero">
    <svg className="pin-figure" viewBox="0 0 390 400" aria-hidden="true">
      <defs>
        <linearGradient id="figure-tone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#17130e" /><stop offset=".5" stopColor="#3a2f27" /><stop offset=".78" stopColor="#6d6156" /><stop offset="1" stopColor="#a39a8e" /></linearGradient>
        {/* Light falls from the right, along the profile and the near shoulder. */}
        <linearGradient id="figure-rim" gradientUnits="userSpaceOnUse" x1="196" y1="0" x2="304" y2="0"><stop offset="0" stopColor="#d2b294" stopOpacity="0" /><stop offset=".25" stopColor="#d2b294" stopOpacity=".08" /><stop offset=".6" stopColor="#d2b294" stopOpacity=".42" /><stop offset="1" stopColor="#ecd9c4" stopOpacity=".75" /></linearGradient>
        <radialGradient id="figure-neck" cx="226" cy="258" r="46" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#c9a88c" stopOpacity=".6" /><stop offset="1" stopColor="#b79a82" stopOpacity="0" /></radialGradient>
        <radialGradient id="figure-crown" cx="166" cy="158" r="92" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#0b0907" stopOpacity=".9" /><stop offset=".45" stopColor="#0b0907" stopOpacity=".6" /><stop offset=".8" stopColor="#0b0907" stopOpacity=".16" /><stop offset="1" stopColor="#0b0907" stopOpacity="0" /></radialGradient>
        <linearGradient id="figure-fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".52" stopColor="#fff" /><stop offset=".9" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id="figure-edge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" /><stop offset=".16" stopColor="#000" stopOpacity="0" /><stop offset=".84" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" /></linearGradient>
        <mask id="figure-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="390" height="400"><rect width="390" height="400" fill="url(#figure-fade)" /><rect width="390" height="400" fill="url(#figure-edge)" /></mask>
        {/* Blur for softness, then grain inside the shape so the long tonal ramp does not band. */}
        <filter id="figure-soft" colorInterpolationFilters="sRGB" filterUnits="userSpaceOnUse" x="-40" y="40" width="470" height="380">
          <feGaussianBlur stdDeviation="5" result="soft" />
          <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="3" seed="7" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 .92  0 0 0 0 .84  0 0 0 0 .74  0 0 0 .12 0" result="grain" />
          <feComposite in="grain" in2="soft" operator="in" result="grained" />
          <feMerge><feMergeNode in="soft" /><feMergeNode in="grained" /></feMerge>
        </filter>
        <radialGradient id="pin-glow"><stop offset=".35" stopColor="#d8f20a" stopOpacity=".5" /><stop offset="1" stopColor="#d8f20a" stopOpacity="0" /></radialGradient>
        <radialGradient id="pin-bead" cx=".36" cy=".3" r=".8"><stop offset="0" stopColor="#fff" /><stop offset=".55" stopColor="#f0f1d6" stopOpacity=".92" /><stop offset="1" stopColor="#cfd0b0" stopOpacity=".85" /></radialGradient>
      </defs>
      <g mask="url(#figure-mask)"><g filter="url(#figure-soft)">
        <path d={figure} fill="url(#figure-tone)" />
        <path d={figure} fill="url(#figure-rim)" />
        <path d={figure} fill="url(#figure-neck)" />
        <path d={figure} fill="url(#figure-crown)" />
      </g></g>
      <path className="pin-leader" d="M168 322L196 232H24" />
      <path className="pin-leader" d="M262 318L280 226H366" />
      {pins.map(([x, y]) => <g className="pin" key={x}>
        <circle cx={x} cy={y} r="27" fill="url(#pin-glow)" />
        <circle className="pin-bead" cx={x} cy={y} r="15" fill="url(#pin-bead)" />
        <circle className="pin-dot" cx={x} cy={y} r="4.5" />
      </g>)}
    </svg>
    <div className="callout callout-left"><strong>{left.value}</strong><span>{left.label}</span>{left.chip && <small>{left.chip}</small>}</div>
    <div className="callout callout-right"><strong>{right.value}</strong><span>{right.label}</span>{right.chip && <small>{right.chip}</small>}</div>
    {caption && <p className="pin-caption">{caption}</p>}
  </div>;
}
