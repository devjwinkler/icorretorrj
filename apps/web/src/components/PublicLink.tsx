import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";

import type { Navigate } from "../services/browser-router";

interface PublicLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
  navigate: Navigate;
  children: ReactNode;
}

export default function PublicLink({
  to,
  navigate,
  children,
  onClick,
  target,
  ...props
}: PublicLinkProps) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (target && target !== "_self")
    ) {
      return;
    }

    event.preventDefault();
    navigate(to);
  }

  return (
    <a href={to} target={target} onClick={handleClick} {...props}>
      {children}
    </a>
  );
}
