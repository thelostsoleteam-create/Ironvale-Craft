import { Shield } from 'lucide-react';
import { useEffect, useState } from 'react';

interface RealmImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  priority?: boolean;
}

export function RealmImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  priority = false,
}: RealmImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#192024] via-[#13171a] to-[#0f1315] text-[#8a939e] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Shield className="h-7 w-7 text-emerald-500/70 mb-2" />
        {fallbackLabel && (
          <span className="text-xs font-medium px-3 text-center text-[#a1a8b0]">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
