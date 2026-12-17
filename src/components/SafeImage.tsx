import React, { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  fallbackIcon?: React.ReactNode;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
  fallbackIcon,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative overflow-hidden bg-gradient-to-br from-[#151922] via-[#0E1118] to-[#0A0C10] flex flex-col items-center justify-center p-4 text-center ${className}`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 30% 25%, rgba(212,175,55,0.34), transparent 58%), linear-gradient(to right, rgba(212,175,55,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(212,175,55,0.09) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 28px 28px, 28px 28px',
          }}
        />
        <span className="relative z-10 w-12 h-12 rounded-xl bg-[#0A0C10]/90 border border-[#D4AF37]/60 text-[#D4AF37] flex items-center justify-center mb-2 shadow-[0_0_20px_rgba(212,175,55,0.22)]">
          {fallbackIcon || <Compass className="w-6 h-6 text-[#D4AF37]" />}
        </span>
        <span className="relative z-10 text-xs font-display text-[#F5F3EE]/85 max-w-[220px] truncate">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
};
