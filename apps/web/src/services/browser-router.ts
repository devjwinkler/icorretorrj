import { useCallback, useEffect, useState } from "react";

export interface BrowserLocation {
  pathname: string;
  search: string;
  hash: string;
}

export interface NavigateOptions {
  replace?: boolean;
}

export type Navigate = (to: string, options?: NavigateOptions) => void;

function normalizePathname(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

function readLocation(): BrowserLocation {
  return {
    pathname: normalizePathname(window.location.pathname),
    search: window.location.search,
    hash: window.location.hash,
  };
}

export function useBrowserRouter(): {
  location: BrowserLocation;
  navigate: Navigate;
} {
  const [location, setLocation] = useState(readLocation);

  useEffect(() => {
    function syncLocation() {
      setLocation(readLocation());
    }

    window.addEventListener("popstate", syncLocation);
    return () => window.removeEventListener("popstate", syncLocation);
  }, []);

  const navigate = useCallback<Navigate>((to, options = {}) => {
    const destination = new URL(to, window.location.origin);

    if (destination.origin !== window.location.origin) {
      window.location.assign(destination.href);
      return;
    }

    const nextUrl = `${destination.pathname}${destination.search}${destination.hash}`;
    if (options.replace) {
      window.history.replaceState(null, "", nextUrl);
    } else {
      window.history.pushState(null, "", nextUrl);
    }

    setLocation(readLocation());
  }, []);

  return { location, navigate };
}
