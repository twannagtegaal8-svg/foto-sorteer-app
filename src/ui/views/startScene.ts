import eten1 from '../../assets/start/eten1.jpg';
import eten2 from '../../assets/start/eten2.jpg';
import eten3 from '../../assets/start/eten3.jpg';
import hond1 from '../../assets/start/hond1.jpg';
import hond2 from '../../assets/start/hond2.jpg';
import hond3 from '../../assets/start/hond3.jpg';
import stad1 from '../../assets/start/stad1.jpg';
import stad2 from '../../assets/start/stad2.jpg';
import stad3 from '../../assets/start/stad3.jpg';
import strand1 from '../../assets/start/strand1.jpg';
import strand2 from '../../assets/start/strand2.jpg';
import strand3 from '../../assets/start/strand3.jpg';
import { h } from '../dom';
import { icon } from '../icons';

const FOLDERS = [
  { name: 'Strand', photos: [strand1, strand2, strand3] },
  { name: 'Hond', photos: [hond1, hond2, hond3] },
  { name: 'Eten', photos: [eten1, eten2, eten3] },
  { name: 'Stad', photos: [stad1, stad2, stad3] },
];

/*
 * Positions are in hundredths of the scene's width (cqw), so the scene scales as one picture.
 * PILE is where each print lies in the messy heap before it is sorted: x, y, rotation.
 */
const PILE: [number, number, number][] = [
  [22, 26, -21], [47, 20, 14], [33, 45, 7], [55, 41, -12], [18, 44, 18], [41, 31, -4],
  [60, 27, 23], [29, 18, -9], [48, 50, 16], [26, 36, 27], [52, 33, -24], [37, 39, 3],
];
const CORNERS = [[1, 1], [52, 1], [1, 48], [52, 48]];
const SLOTS: [number, number, number][] = [[5, 7, -8], [15, 4, 1], [25, 7, 9]];

let played = false;

/** A heap of loose prints that sorts itself into four labelled folders, once per visit. Decoration: described for screen readers. */
export function startScene(): HTMLElement {
  const scene = h('div', { class: `scene${played ? '' : ' play'}`, role: 'img', 'aria-label': 'Voorbeeld: losse foto’s worden gesorteerd in de mapjes Strand, Hond, Eten en Stad' });
  played = true;
  FOLDERS.forEach((folder, f) => {
    const [cx, cy] = CORNERS[f];
    const at = `--x:${cx};--y:${cy};--f:${f}`;
    scene.append(
      h('i', { class: 'f-back', style: at }),
      ...folder.photos.map((src, i) => {
        const [sx, sy, sr] = PILE[i * 4 + f];
        const [x, y, r] = SLOTS[i];
        // One print per folder per round, so all four folders fill up together.
        return h('img', { class: 'print', src, alt: '', draggable: 'false', style: `--x:${cx + x};--y:${cy + y};--r:${r}deg;--sx:${sx};--sy:${sy};--sr:${sr}deg;--n:${i * 4 + f}` });
      }),
      h('div', { class: 'f-front', style: at }, h('b', {}, icon('folderFill'), folder.name), h('span', {}, '3 foto’s')),
    );
  });
  return scene;
}
