import React from 'react';

export interface ExclusiveIconProps {
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Atlas 2039 Brand Mark — geometric spatial diamond + orbital beacon node.
 */
export const AtlasLogoMark2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-5 h-5',
  style,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
    style={style}
  >
    <path
      d="M12 2.4 20.6 7.4v9.2L12 21.6 3.4 16.6V7.4L12 2.4Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path
      d="M12 6.2 16.8 12 12 17.8 7.2 12 12 6.2Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      opacity="0.82"
    />
    <circle cx="12" cy="12" r="1.75" fill="currentColor" />
    <circle cx="19.2" cy="6.2" r="1.15" fill="currentColor" opacity="0.7" />
  </svg>
);

/**
 * Spatial Home Portal Arch
 */
export const IconHomePortal2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M3.5 10.6 12 3.4l8.5 7.2"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M6.2 9.4v9.8a1.4 1.4 0 0 0 1.4 1.4h8.8a1.4 1.4 0 0 0 1.4-1.4V9.4"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M10.2 20.6v-4.8a1.8 1.8 0 0 1 3.6 0v4.8"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Spatial Matrix / Game Hub Grid
 */
export const IconPortalGrid2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.65" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.65" opacity="0.8" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.65" opacity="0.8" />
    <path
      d="M17 14v6M14 17h6"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Interactive Folded Spatial Terrain Map
 */
export const IconSpatialMap2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M3.2 6.2 8.8 3.6l6.4 2.6 5.6-2.4v14l-5.6 2.6-6.4-2.6-5.6 2.4v-14Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M8.8 3.8v14" stroke="currentColor" strokeWidth="1.4" opacity="0.65" />
    <path d="M15.2 6.2v14" stroke="currentColor" strokeWidth="1.4" opacity="0.65" />
    <circle cx="12" cy="11.8" r="1.5" fill="currentColor" />
  </svg>
);

/**
 * Orbital Secrets & Discovery Compass
 */
export const IconOrbitalCompass2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <circle cx="12" cy="12" r="8.6" stroke="currentColor" strokeWidth="1.65" />
    <path
      d="M15.6 8.4 13.5 13.5 8.4 15.6l2.1-5.1 5.1-2.1Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="1.15" fill="currentColor" />
    <path d="M12 2.2v1.6M12 20.2v1.6M2.2 12h1.6M20.2 12h1.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
  </svg>
);

/**
 * Precision Telemetry Sliders (Settings)
 */
export const IconTelemetrySliders2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path d="M4 7h10M18 7h2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <circle cx="16" cy="7" r="2" stroke="currentColor" strokeWidth="1.65" />
    <path d="M4 12h4M12 12h8" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <circle cx="10" cy="12" r="2" stroke="currentColor" strokeWidth="1.65" />
    <path d="M4 17h11M19 17h1" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <circle cx="17" cy="17" r="2" stroke="currentColor" strokeWidth="1.65" />
  </svg>
);

/**
 * Live Signal Pulse Radar (News & Events)
 */
export const IconPulseRadar2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" stroke="currentColor" strokeWidth="1.65" />
    <path
      d="M6.5 13h2.6l1.7-3.8 2.4 5.6 1.8-3.4h2.5"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Community Hexagonal Comms Node (Q&A)
 */
export const IconCommsNode2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M4.5 6.8A2.8 2.8 0 0 1 7.3 4h9.4a2.8 2.8 0 0 1 2.8 2.8v6.8a2.8 2.8 0 0 1-2.8 2.8h-5.1L7 20v-3.6h-.2a2.3 2.3 0 0 1-2.3-2.3V6.8Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <circle cx="9.2" cy="10.2" r="1.05" fill="currentColor" />
    <circle cx="12" cy="10.2" r="1.05" fill="currentColor" />
    <circle cx="14.8" cy="10.2" r="1.05" fill="currentColor" />
  </svg>
);

/**
 * Precision Coordinates Reticle (Target & Ballistics / Secrets)
 */
export const IconCrosshairCoords2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <circle cx="12" cy="12" r="6.8" stroke="currentColor" strokeWidth="1.65" />
    <path
      d="M12 2.8v3.2M12 18v3.2M2.8 12H6M18 12h3.2"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="1.9" fill="currentColor" />
  </svg>
);

/**
 * Multi-Stop Exploration Route Vector
 */
export const IconRouteVector2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <circle cx="6" cy="18" r="2.2" stroke="currentColor" strokeWidth="1.65" />
    <circle cx="18" cy="6" r="2.2" stroke="currentColor" strokeWidth="1.65" />
    <circle cx="12.5" cy="12.5" r="1.5" fill="currentColor" />
    <path
      d="M7.6 16.4c1.6-1.7 2.2-2.8 3.6-2.9 1.7-.1 2.9 1 4.4-.5 1.1-1.1 1.4-2.5 1.8-4.8"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeDasharray="2.5 2.5"
    />
  </svg>
);

/**
 * Verified Sentinel Shield
 */
export const IconShieldSentinel2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M12 3 4.8 6.1v5.6c0 4.6 3.1 8.5 7.2 9.8 4.1-1.3 7.2-5.2 7.2-9.8V6.1L12 3Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path
      d="m9.2 12.1 2 2 3.8-4"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Focus Mode Expand (1-Tap Hide All Chrome)
 */
export const IconFocusExpand2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M4 8.5V5.4A1.4 1.4 0 0 1 5.4 4h3.1M15.5 4h3.1A1.4 1.4 0 0 1 20 5.4v3.1M20 15.5v3.1a1.4 1.4 0 0 1-1.4 1.4h-3.1M8.5 20H5.4A1.4 1.4 0 0 1 4 18.6v-3.1"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="2.1" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

/**
 * Focus Mode Exit (Restore HUD & Bars)
 */
export const IconFocusExit2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M8.5 4v3.1A1.4 1.4 0 0 1 7.1 8.5H4M15.5 4v3.1a1.4 1.4 0 0 0 1.4 1.4H20M8.5 20v-3.1a1.4 1.4 0 0 0-1.4-1.4H4M15.5 20v-3.1a1.4 1.4 0 0 1 1.4-1.4H20"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
  </svg>
);

/**
 * Saved & Recent Bookmark Beacon
 */
export const IconBookmarkBeacon2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <path
      d="M6.4 4.8A1.8 1.8 0 0 1 8.2 3h7.6a1.8 1.8 0 0 1 1.8 1.8v15.4l-5.6-3.3-5.6 3.3V4.8Z"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path
      d="M12 7.2v3.6M10.2 9h3.6"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Spatial Command Search (Unified Search Across All Games)
 */
export const IconCommandSearch2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <circle cx="10.8" cy="10.8" r="6.4" stroke="currentColor" strokeWidth="1.65" />
    <path d="m15.6 15.6 4.4 4.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M10.8 8.3v5M8.3 10.8h5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.75" />
  </svg>
);

/**
 * Orbital Quick-Access Dock Trigger
 */
export const IconQuickDock2039: React.FC<ExclusiveIconProps> = ({
  className = 'w-4 h-4',
  style,
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} style={style}>
    <rect x="3" y="13.5" width="18" height="6" rx="3" stroke="currentColor" strokeWidth="1.65" />
    <circle cx="8" cy="16.5" r="1.2" fill="currentColor" />
    <circle cx="12" cy="16.5" r="1.2" fill="currentColor" />
    <circle cx="16" cy="16.5" r="1.2" fill="currentColor" />
    <path d="M12 4.5v5.5M9.4 7.4 12 4.5l2.6 2.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
