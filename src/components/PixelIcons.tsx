import React from 'react';

export const Crosshair: React.FC = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    className="pointer-events-none select-none"
    style={{ filter: 'drop-shadow(0 0 1px rgba(0,0,0,0.85))' }}
  >
    <rect x="9" y="3" width="2" height="14" fill="#ffffff" fillOpacity="0.9" />
    <rect x="3" y="9" width="14" height="2" fill="#ffffff" fillOpacity="0.9" />
  </svg>
);

export const HeartIcon: React.FC<{ state: 'full' | 'half' | 'empty' }> = ({ state }) => (
  <svg width="18" height="18" viewBox="0 0 9 9" className="pixelated">
    {/* Dark outline */}
    <path
      d="M1 2h2v1h1v1h1V3h1V2h2v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2z"
      fill="#181818"
      stroke="#181818"
      strokeWidth="0.6"
    />
    {/* Empty background */}
    <path d="M1 2h2v1h1v1h1V3h1V2h2v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2z" fill="#3a2323" />
    {state !== 'empty' && (
      <>
        {/* Left half red */}
        <path d="M1 2h2v1h1v4H3V6H2V5H1V2z" fill="#e02424" />
        {/* Shine pixel */}
        <rect x="2" y="3" width="1" height="1" fill="#ff9b9b" />
      </>
    )}
    {state === 'full' && (
      <>
        {/* Right half red */}
        <path d="M4 4h1V3h1V2h2v3H7v1H6v1H5v1H4V4z" fill="#c81919" />
        <rect x="6" y="3" width="1" height="2" fill="#e02424" />
      </>
    )}
  </svg>
);

export const HungerIcon: React.FC<{ state: 'full' | 'half' | 'empty' }> = ({ state }) => (
  <svg width="18" height="18" viewBox="0 0 9 9" className="pixelated">
    {/* Dark outline */}
    <path
      d="M4 1h3v1h1v3H7v1H5v1H3v1H2V7H1V6h1V5h1V4h1V1z"
      fill="#181818"
      stroke="#181818"
      strokeWidth="0.6"
    />
    {/* Empty drumstick */}
    <path d="M4 1h3v1h1v3H7v1H5V5H4V1z" fill="#36281c" />
    <path d="M2 6h2v1H3v1H2V7H1V6h1z" fill="#9c9487" />
    {state !== 'empty' && (
      <>
        {/* Meat lower/left */}
        <path d="M4 3h2v3H5V5H4V3z" fill="#9c5a2b" />
        <rect x="5" y="4" width="2" height="1" fill="#b86c36" />
      </>
    )}
    {state === 'full' && (
      <>
        <path d="M4 1h3v1h1v3H6V3H4V1z" fill="#c87a40" />
        <rect x="5" y="2" width="1" height="1" fill="#e5a066" />
      </>
    )}
  </svg>
);

export const RecipeBookIcon: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 16 16" className="pixelated">
    <rect x="3" y="2" width="10" height="12" fill="#1b4d1b" />
    <rect x="4" y="3" width="8" height="10" fill="#3c9e3c" />
    <rect x="4" y="3" width="2" height="10" fill="#2c752c" />
    <rect x="7" y="5" width="4" height="2" fill="#d9f2d9" />
    <rect x="4" y="11" width="9" height="2" fill="#e8e2cf" />
    <rect x="3" y="2" width="1" height="12" fill="#143314" />
  </svg>
);

export const PlayerAvatarPortrait: React.FC = () => (
  <svg width="80" height="104" viewBox="0 0 16 22" className="pixelated">
    {/* Head */}
    <rect x="5" y="1" width="6" height="6" fill="#c6906b" />
    {/* Hair */}
    <rect x="5" y="1" width="6" height="2" fill="#3b2618" />
    <rect x="5" y="3" width="1" height="1" fill="#3b2618" />
    <rect x="10" y="3" width="1" height="1" fill="#3b2618" />
    {/* Eyes */}
    <rect x="6" y="4" width="1" height="1" fill="#ffffff" />
    <rect x="7" y="4" width="1" height="1" fill="#2a5c8a" />
    <rect x="9" y="4" width="1" height="1" fill="#ffffff" />
    <rect x="8" y="4" width="1" height="1" fill="#2a5c8a" />
    {/* Torso */}
    <rect x="5" y="7" width="6" height="7" fill="#2692a6" />
    <rect x="7" y="7" width="2" height="2" fill="#1d7485" />
    {/* Arms */}
    <rect x="3" y="7" width="2" height="3" fill="#2692a6" />
    <rect x="3" y="10" width="2" height="4" fill="#c6906b" />
    <rect x="11" y="7" width="2" height="3" fill="#2692a6" />
    <rect x="11" y="10" width="2" height="4" fill="#c6906b" />
    {/* Legs */}
    <rect x="5" y="14" width="3" height="6" fill="#2e4170" />
    <rect x="8" y="14" width="3" height="6" fill="#283862" />
    {/* Boots */}
    <rect x="5" y="20" width="3" height="2" fill="#45454a" />
    <rect x="8" y="20" width="3" height="2" fill="#36363b" />
  </svg>
);
