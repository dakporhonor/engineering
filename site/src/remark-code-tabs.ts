// Turns a group of code blocks into tabs that switch without JavaScript.
//
// Author it in a lesson as:
//
//   <div class="code-tabs">
//
//   ```ts
//   ...
//   ```
//
//   ```python
//   ...
//   ```
//
//   </div>
//
// Each block becomes a tab labelled by its language. The tabs are radio
// buttons and labels styled in custom.css. In a Markdown viewer without this
// plugin, the blocks simply show one after the other.
import type { Code, Html, Root, RootContent } from 'mdast';

const LABELS: Record<string, string> = {
  ts: 'TypeScript',
  typescript: 'TypeScript',
  js: 'JavaScript',
  javascript: 'JavaScript',
  py: 'Python',
  python: 'Python',
};

const OPEN = /^<div class="code-tabs">\s*$/;
const CLOSE = /^<\/div>\s*$/;

export function remarkCodeTabs() {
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

      // Collect the code blocks up to the closing </div>.
      const blocks: Code[] = [];
      let j = i + 1;
      for (; j < children.length; j++) {
        const next = children[j];
        if (next.type === 'html' && CLOSE.test(next.value)) break;
        if (next.type === 'code') blocks.push(next);
        else throw new Error('code-tabs may only contain fenced code blocks');
      }
      if (j === children.length) throw new Error('code-tabs is missing its closing </div>');

      group += 1;
      const name = `code-tabs-${group}`;
      const html = (value: string): Html => ({ type: 'html', value });
      out.push(html('<div class="code-tabs">'));
      blocks.forEach((block, k) => {
        const id = `${name}-${k}`;
        const label = LABELS[block.lang ?? ''] ?? block.lang ?? 'Code';
        out.push(
          html(
            `<input type="radio" class="code-tabs-input" name="${name}" id="${id}"${k === 0 ? ' checked' : ''}>` +
              `<label class="code-tabs-label" for="${id}">${label}</label>`,
          ),
        );
      });
      for (const block of blocks) {
        out.push(html('<div class="code-tabs-panel">'), block, html('</div>'));
      }
      out.push(html('</div>'));
      i = j; // skip past the closing </div>
    }

    tree.children = out;
  };
}
