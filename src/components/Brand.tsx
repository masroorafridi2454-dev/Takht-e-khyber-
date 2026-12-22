import { createElement } from 'react';

/** The official name of the game. */
export const GAME_NAME = 'TAKHT-E-KHYBER';

/** The game's name in its signature lettering. */
export default function Brand({ size = 'small', tag = 'div' }: { size?: 'small' | 'big'; tag?: 'div' | 'h1' }) {
  return createElement(tag, { className: `brand ${size}`, 'aria-label': 'Takht-e-Khyber' }, GAME_NAME);
}
