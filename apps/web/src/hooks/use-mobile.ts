import { useMediaQuery } from './use-media-query'

/** Below this width the menu is a sliding panel. Must match the lg breakpoint in ui/sidebar. */
export const useIsMobile = () => useMediaQuery('(max-width: 1023px)')
