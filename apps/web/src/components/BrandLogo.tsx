import { useState } from "react";

import type { LogotipoMetadadosApi } from "../services/logotipo-api";
import Icon from "./Icon";

interface BrandLogoProps {
  logotipo: LogotipoMetadadosApi | null;
  className?: string;
  imageClassName?: string;
  fallbackClassName?: string;
  iconClassName?: string;
  alt?: string;
}

export default function BrandLogo({
  logotipo,
  className = "size-10",
  imageClassName = "",
  fallbackClassName = "bg-secondary text-on-secondary shadow-lg shadow-primary-strong/15",
  iconClassName = "size-[21px]",
  alt = "Logotipo da imobiliária",
}: BrandLogoProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (logotipo && failedUrl !== logotipo.url) {
    return (
      <img
        src={logotipo.url}
        alt={alt}
        width={logotipo.width}
        height={logotipo.height}
        onError={() => setFailedUrl(logotipo.url)}
        className={`block object-contain ${className} ${imageClassName}`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={`flex shrink-0 items-center justify-center rounded-xl ${className} ${fallbackClassName}`}
    >
      <Icon name="building" className={iconClassName} strokeWidth={1.9} />
    </div>
  );
}
