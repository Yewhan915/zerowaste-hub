import { useEffect, useState } from 'react';
import Icon from './Icon';

// Product photo that falls back to a painted-paper placeholder when there is no photo or the
// link is dead (vendors paste image links, and those can disappear).
export default function ProductImage({ src, alt = '', className = '', iconSize = 34, label, ...rest }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [src]);
  if (!src || broken) {
    return (
      <span className={`img-fallback ${className}`.trim()} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
        <Icon name="leaf" size={iconSize} />
        {label && <span className="img-fallback-label">{label}</span>}
      </span>
    );
  }
  return <img src={src} alt={alt} className={className} onError={() => setBroken(true)} {...rest} />;
}
