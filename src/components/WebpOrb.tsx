import React from 'react';

export type OrbState = 'idle' | 'listening' | 'transcribing' | 'response' | 'compute';

interface WebpOrbProps {
  state: OrbState;
  className?: string;
}

const STATE_ASSETS: Record<OrbState, string> = {
  idle: '/animations/idle.webp',
  listening: '/animations/listening.webp',
  transcribing: '/animations/transcribing.webp',
  response: '/animations/response.webp',
  compute: '/animations/compute.webp'
};

export const WebpOrb: React.FC<WebpOrbProps> = ({ state, className = '' }) => {
  const src = STATE_ASSETS[state] || STATE_ASSETS.idle;

  return (
    <div className={`relative flex items-center justify-center w-full h-full select-none pointer-events-none ${className}`}>
      <img
        key={state}
        src={src}
        alt={`Voicy ${state}`}
        className="w-[360px] h-[360px] max-w-full max-h-full object-contain drop-shadow-[0_0_28px_rgba(239,68,68,0.3)]"
      />
    </div>
  );
};
