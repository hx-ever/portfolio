// Drawn specifically for the byline. These are letterforms, not a personal signature.
export function Lettering() {
  return (
    <svg viewBox="0 0 140 70" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(-7 70 35)">
        <path d="M6 27C12 16 28 5 25 14L10 52M37 56C39 42 57 5 53 6C49 7 38 29 38 32M6 40Q31 29 64 27"/>
        <path d="M72 33C71 23 49 41 53 48C56 54 73 32 74 32C63 55 74 48 83 38L88 31L81 47C86 40 99 26 101 30S88 58 108 40"/>
        <path d="M106 48C116 28 129 3 123 11Q118 16 112 34M128 30Q121 36 109 39C116 43 120 55 135 47"/>
        <path d="M25 64Q68 54 115 58" strokeWidth="2.4"/>
      </g>
    </svg>
  );
}

const teeth = Array.from({ length: 19 }, (_, i) => 6 + i * 12);
const paper = "#fffef6";

export function Stamp({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 280 276" role="img"
      aria-label="An exploded view of one key, from the shape your finger touches to the circuit and code underneath."
      strokeLinecap="round" strokeLinejoin="round" fill="none">
      <defs>
        <mask id="profile-paper" maskUnits="userSpaceOnUse" x="0" y="0" width="192" height="228">
          <rect width="192" height="228" fill="white" />
          <g fill="black">
            {teeth.map(y => <g key={y}><circle cy={y} r="3.5"/><circle cx="192" cy={y} r="3.5"/></g>)}
            {teeth.slice(0,16).map(x => <g key={x}><circle cx={x} r="3.5"/><circle cx={x} cy="228" r="3.5"/></g>)}
          </g>
        </mask>
        <clipPath id="profile-frame"><rect width="168" height="181"/></clipPath>
        <pattern id="shade" patternUnits="userSpaceOnUse" width="3" height="3" patternTransform="rotate(35)">
          <path d="M0 0V3" stroke="#112694" strokeWidth="1.4" />
        </pattern>
        <path id="card-outline" d="M-60 -3L-6 -25Q0 -27 6 -25L60 -3Q66 0 60 3L6 25Q0 27-6 25L-60 3Q-66 0-60-3Z"/>
      </defs>
      <g transform="translate(59 22)">
        <g style={{filter:"drop-shadow(0 4px 5px rgb(23 45 120 / 16%))"}}>
          <rect width="192" height="228" fill={paper} mask="url(#profile-paper)"/>
        </g>
        <g transform="translate(12 12)" clipPath="url(#profile-frame)">
          <rect width="168" height="181" fill="currentColor"/>
          <g transform="translate(84 137)">
            {/* Firmware layer */}
            <path d="M-63 0V10Q-63 12-60 13L-6 35Q0 37 6 35L60 13Q63 12 63 10V0Z" fill="#90aeff" stroke={paper} strokeWidth="1.5"/>
            <path d="M0 35L60 11V4L0 25Z" fill="url(#shade)"/>
            <use href="#card-outline" fill="var(--fg)" stroke={paper} strokeWidth="1.8"/>
            <g transform="matrix(1 .41 -1 .41 0 0)" stroke="var(--lemon)" strokeWidth="3.2">
              <path d="M-9 -7L-17 0L-9 7M9 -7L17 0L9 7M3 -10L-3 10"/>
            </g>
          </g>
          <g stroke={paper} strokeWidth="1.2" strokeDasharray="1.6 3.6">
            {[-53,53].map(x=><path key={x} d={`M${84+x} 54V137`}/>)}
          </g>
          <g transform="translate(84 94)">
            {/* Routed board */}
            <use href="#card-outline" y="4" fill="#172584" stroke="#152575" strokeWidth="2"/>
            <use href="#card-outline" fill="var(--lemon)" stroke="var(--lemon)" strokeWidth="1.8"/>
            <g transform="matrix(1 .41 -1 .41 0 0)">
              {[0,90,180,270].map(a=><g key={a} transform={`rotate(${a})`} stroke="var(--signature-deep)" strokeWidth="1.5">
                <path d="M-10 -11V-17L-16 -23M-5 -11V-24M0 -10V-19L6 -25M5 -11V-16H15L22 -23"/>
                {[-16,-5,6,22].map(x=><circle key={x} cx={x} cy={x===6?-25:x===-5?-24:-23} r="1.7" fill="var(--signature-deep)" />)}
              </g>)}
              <rect x="-13" y="-13" width="26" height="26" rx="2" fill="var(--fg)"/>
              <rect x="-10" y="-10" width="20" height="20" rx="2" stroke="#97abff" strokeWidth="1.5"/>
              <circle cx="-6" cy="-6" r="1.7" fill={paper}/>
            </g>
          </g>
          {/* Moulded keycap with the portfolio monogram */}
          <g transform="translate(84 32)">
            <path d="M-49 -1L-58 21Q-60 26 -55 28L-7 48Q0 51 7 48L55 28Q60 26 58 21L49 -1Z" fill="#bfd2ff" stroke={paper} strokeWidth="2"/>
            <path d="M0 49L54 27Q59 25 57 21L48 -1L0 20Z" fill="url(#shade)"/>
            <path d="M0 21V48" stroke={paper} strokeWidth="1.6"/>
            <use href="#card-outline" transform="scale(.79)" fill={paper}/>
            <path d="M-42 4L-6 19Q0 21 6 19L42 4" stroke="#91a6f7" strokeWidth="1.4"/>
            <path transform="matrix(1 .41 -1 .41 0 -1)" d="M-10 -11V11M10 -11V-4M-10 11C-10 -2 10 -2 10 11" stroke="currentColor" strokeWidth="4.6" strokeLinecap="butt"/>
          </g>
          <path d="M12 11V21M7 16H17M150 163H160M155 158V168" stroke={paper} strokeWidth="1.5"/>
        </g>
        <g fill="currentColor" fontWeight="600">
          <text x="12" y="211" fontSize="14" letterSpacing="2.3" style={{fontFamily:"var(--font-mono), monospace"}}>HANK HSU</text>
          <path d="M146 206H178M155 201H178M137 211H178" stroke="currentColor" strokeWidth="1.8" strokeLinecap="butt"/>
        </g>
      </g>
      <g transform="translate(3 164) rotate(-18)" stroke="var(--fg)" opacity=".76" strokeWidth="1.85">
        {[0,9,18,27].map(y=><path key={y} transform={`translate(0 ${y})`} d="M0 0C18-12 30 12 48 0S78 12 96 0" />)}
      </g>
    </svg>
  );
}
