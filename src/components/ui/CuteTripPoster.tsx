'use client';

export default function CuteTripPoster() {
  return (
    <div
      className="relative mx-auto w-full max-w-[330px] select-none overflow-hidden rounded-[26px] border-[5px] border-white bg-white shadow-[0_22px_50px_rgba(22,30,70,0.14)] transition-transform duration-300 sm:rotate-1 sm:hover:rotate-0"
      aria-label="Let's go on a TRIP! illustration"
    >
      {/* Top Band: Soft Ice-Blue Sky */}
      <div className="bg-[#D2F0F7] px-5 pt-6 pb-4 text-center">
        <p className="text-sm font-semibold tracking-wide text-[#161E46]">
          Let&apos;s go on a
        </p>

        {/* Gently Arched TRIP! Headline */}
        <svg
          viewBox="0 0 260 54"
          className="mx-auto mt-0.5 h-12 w-56 overflow-visible"
          role="img"
          aria-label="TRIP!"
        >
          <defs>
            <path id="trip-arc" d="M 24 44 Q 130 12 236 44" fill="none" />
          </defs>
          <text
            fill="#161E46"
            fontSize="36"
            fontWeight="800"
            letterSpacing="4"
            textAnchor="middle"
          >
            <textPath href="#trip-arc" startOffset="50%">
              TRIP!
            </textPath>
          </text>
        </svg>

        {/* Cute Tiny Adventure Van with Luggage */}
        <svg
          viewBox="0 0 76 48"
          className="mx-auto mt-0.5 h-10 w-16"
          aria-hidden="true"
        >
          {/* Luggage on roof */}
          <rect x="22" y="4" width="16" height="7" rx="2.5" fill="#F6BBC6" stroke="#161E46" strokeWidth="2" />
          <rect x="40" y="6" width="11" height="5" rx="2" fill="#FBE067" stroke="#161E46" strokeWidth="2" />
          <line x1="18" y1="12" x2="57" y2="12" stroke="#161E46" strokeWidth="2.2" strokeLinecap="round" />
          {/* Car body */}
          <rect x="13" y="13" width="49" height="23" rx="6" fill="#1B9C99" stroke="#161E46" strokeWidth="2.4" />
          {/* Windows */}
          <rect x="18" y="17" width="11" height="8" rx="2" fill="#D2F0F7" />
          <rect x="32" y="17" width="11" height="8" rx="2" fill="#D2F0F7" />
          <rect x="46" y="17" width="11" height="8" rx="2" fill="#D2F0F7" />
          {/* Wheels */}
          <circle cx="24" cy="38" r="5.5" fill="#161E46" />
          <circle cx="24" cy="38" r="2.2" fill="#FBE067" />
          <circle cx="52" cy="38" r="5.5" fill="#161E46" />
          <circle cx="52" cy="38" r="2.2" fill="#FBE067" />
        </svg>
      </div>

      {/* Middle + Bottom Scene (Warm Sunset + Teal Road) */}
      <svg
        viewBox="0 0 320 265"
        className="block w-full"
        aria-hidden="true"
      >
        {/* Warm Sunset Sky Band (Soft Golden Yellow) */}
        <rect x="0" y="0" width="320" height="120" fill="#FBE067" />

        {/* Soft Pastel Pink/Cream Sun */}
        <circle cx="248" cy="48" r="24" fill="#FCE8EE" opacity="0.92" />
        <circle cx="248" cy="48" r="30" fill="#FCE8EE" opacity="0.28" />

        {/* Cute Little Puffy Clouds */}
        <g fill="#FFFFFF" opacity="0.65">
          <ellipse cx="62" cy="38" rx="18" ry="8" />
          <ellipse cx="74" cy="34" rx="12" ry="7" />
          <ellipse cx="145" cy="26" rx="14" ry="6" />
        </g>

        {/* City Skyline Silhouette */}
        <path
          d="M0 120 L48 120 L48 106 L58 106 L58 112 L66 112 L66 94 L78 94 L78 108 L86 108 L86 84 L96 84 L96 105 L106 105 L106 90 L118 90 L118 110 L130 110 L130 78 L142 78 L142 104 L154 104 L154 88 L166 88 L166 106 L178 106 L178 96 L190 96 L190 111 L202 111 L202 100 L214 100 L214 114 L224 114 L224 120 L320 120 Z"
          fill="#1B9C99"
        />

        {/* Teal Horizon / Landscape Base */}
        <rect x="0" y="120" width="320" height="145" fill="#1B9C99" />

        {/* Winding Cream-Blush Road */}
        <path
          d="M 105 120 C 122 142, 198 164, 194 202 C 190 232, 148 250, 126 265 L 0 265 L 0 206 C 32 182, 92 152, 90 120 Z"
          fill="#FCE8EE"
        />

        {/* Subtle Road Center Dashes */}
        <path
          d="M 97 125 C 110 152, 134 180, 96 220 C 78 238, 62 250, 52 262"
          fill="none"
          stroke="#F6BBC6"
          strokeWidth="3"
          strokeDasharray="7 8"
          strokeLinecap="round"
        />

        {/* Car Shadow */}
        <ellipse cx="96" cy="184" rx="46" ry="11" fill="#15827F" opacity="0.45" />

        {/* Cute Front-Facing Sunny Yellow Car */}
        <g transform="translate(68, 124)">
          {/* Wheels */}
          <rect x="7" y="47" width="10" height="10" rx="3" fill="#161E46" />
          <rect x="43" y="47" width="10" height="10" rx="3" fill="#161E46" />
          {/* Side mirrors */}
          <rect x="1" y="21" width="6" height="5" rx="2" fill="#F6BBC6" />
          <rect x="53" y="21" width="6" height="5" rx="2" fill="#F6BBC6" />
          {/* Roof & Cabin */}
          <path
            d="M 11 8 C 12 3, 16 1, 22 1 L 38 1 C 44 1, 48 3, 49 8 L 53 23 L 7 23 Z"
            fill="#FBE067"
            stroke="#161E46"
            strokeWidth="2.2"
          />
          {/* Windshield */}
          <path
            d="M 14 8 L 46 8 L 49 20 L 11 20 Z"
            fill="#1B9C99"
          />
          {/* Lower Body */}
          <rect
            x="4"
            y="22"
            width="52"
            height="27"
            rx="8"
            fill="#FBE067"
            stroke="#161E46"
            strokeWidth="2.2"
          />
          {/* Cute Round Headlights */}
          <circle cx="14" cy="34" r="4.5" fill="#FFFDF5" stroke="#161E46" strokeWidth="1.5" />
          <circle cx="46" cy="34" r="4.5" fill="#FFFDF5" stroke="#161E46" strokeWidth="1.5" />
          {/* Cute Grille Smile */}
          <rect x="22" y="34" width="16" height="4.5" rx="2.2" fill="#161E46" />
          <rect x="18" y="42" width="24" height="3.5" rx="1.7" fill="#F6BBC6" />
        </g>

        {/* Cute Quote on Bottom Right */}
        <text
          x="246"
          y="212"
          fill="#FFFFFF"
          fontSize="11.5"
          fontWeight="600"
          textAnchor="middle"
          opacity="0.96"
        >
          <tspan x="246" dy="0">Life is not about</tspan>
          <tspan x="246" dy="15">the destination,</tspan>
          <tspan x="246" dy="15">but the journey.</tspan>
        </text>
      </svg>
    </div>
  );
}
