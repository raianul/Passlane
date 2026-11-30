import { lindenau } from '../towns/eu-de.ts';

/** The town on its own (not a level): open with ?map=town to look around. Free driving from the west entrance. */
export default function build(): Record<string, unknown> {
  return lindenau().start('l1100-w', 'fwd', 1, 20).finish('b27', 'fwd', 1, 1300).build();
}
