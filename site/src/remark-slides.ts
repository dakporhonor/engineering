// Build-up slides: a diagram that grows one layer per slide. Author it as
//
//   <div class="slides">
//
//   ```mermaid
//   (slide 1: the simple case)
//   ```
//
//   ```mermaid
//   (slide 2: slide 1 plus one layer)
//   ```
//
//   </div>
//
// Each block is wrapped in a slide with ‹ › links and a "2 / 3" counter. The
// links point at the neighbouring slide's id, so they work without JavaScript;
// the slides container scrolls sideways with snap (see custom.css).
import type { Html, Root, RootContent } from 'mdast';

const OPEN = /^<div class="slides">\s*$/;
const CLOSE = /^<\/div>\s*$/;

export function remarkSlides() {
  return (tree: Root) => {
    let group = 0;
    const out: RootContent[] = [];
    const children = tree.children;

    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (node.type !== 'html' || !OPEN.test(node.value)) {
        out.push(node);
        continue;
      }
      const blocks: RootContent[] = [];
      let j = i + 1;
      for (; j < children.length; j++) {
        const next = children[j];
        if (next.type === 'html' && CLOSE.test(next.value)) break;
        if (next.type === 'code') blocks.push(next);
        else throw new Error('slides may only contain mermaid code blocks');
      }
      if (j === children.length) throw new Error('slides is missing its closing </div>');

      group += 1;
      const html = (value: string): Html => ({ type: 'html', value });
      const id = (k: number) => `slides-${group}-${k + 1}`;
      const n = blocks.length;
      out.push(html('<div class="slides">'));
      blocks.forEach((block, k) => {
        const prev = k > 0 ? `<a class="slide-prev" href="#${id(k - 1)}" aria-label="Previous slide">‹</a>` : '<span class="slide-prev" aria-hidden="true"></span>';
        const next = k < n - 1 ? `<a class="slide-next" href="#${id(k + 1)}" aria-label="Next slide">›</a>` : '<span class="slide-next" aria-hidden="true"></span>';
        out.push(html(`<div class="slide" id="${id(k)}">`), block);
        out.push(html(`<div class="slide-nav">${prev}<span class="slide-count">${k + 1} / ${n}</span>${next}</div></div>`));
      });
      out.push(html('</div>'));
      i = j;
    }
    tree.children = out;
  };
}
