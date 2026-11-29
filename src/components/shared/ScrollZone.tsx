import React, { forwardRef } from 'react';

// Conteneur de défilement natif GPU (sans écouteur onScroll ni observateur DOM coûteux sur Android WebView)
export type ScrollZoneKind = 'list' | 'page';

export interface ScrollZoneProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'div' | 'main' | 'section' | 'aside' | 'ul';
  kind?: ScrollZoneKind;
  horizontal?: boolean;
}

const ScrollZone = forwardRef<HTMLElement, ScrollZoneProps>(function ScrollZone(
  { as = 'div', kind = 'list', horizontal = false, className = '', children, ...rest },
  ref
) {
  const Tag = as as React.ElementType;
  const axis = horizontal ? 'overflow-x-auto overflow-y-hidden' : 'overflow-y-auto overflow-x-hidden';

  return (
    <Tag
      ref={ref}
      data-scroll-zone={kind}
      className={`scroll-zone min-h-0 min-w-0 overscroll-contain ${axis} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
});

export default ScrollZone;
