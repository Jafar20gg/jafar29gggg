import React from 'react';
import { CommunityExploreMap, ExploreFocusRequest } from './CommunityExploreMap';

export type { ExploreFocusRequest };
export { CommunityExploreMap };
export type UnifiedGameMapCanvasProps = React.ComponentProps<typeof CommunityExploreMap>;

export const UnifiedGameMapCanvas: React.FC<UnifiedGameMapCanvasProps> = (props) => {
  return <CommunityExploreMap {...props} />;
};
