import { useMediaQuery } from './use-media-query'

/** จอที่แคบกว่านี้เมนูจะเป็นแผงที่เลื่อนออกมา ต้องตรงกับ breakpoint lg ใน ui/sidebar */
export const useIsMobile = () => useMediaQuery('(max-width: 1023px)')
