// Turns ```mermaid fences into <pre class="mermaid"> before Expressive Code
// (Starlight's code-block renderer) can claim them as code. rehype-mermaid
// then replaces each <pre class="mermaid"> with an inline SVG at build time.
import type { Code, Paragraph, Root } from 'mdast';
import { visit } from 'unist-util-visit';

export function remarkMermaidPre() {
  return (tree: Root) => {
    visit(tree, 'code', (node: Code, index, parent) => {
      if (node.lang !== 'mermaid' || !parent || index === undefined) return;
      const pre: Paragraph = {
        type: 'paragraph',
        children: [],
        data: {
          hName: 'pre',
          hProperties: { className: ['mermaid'] },
          hChildren: [{ type: 'text', value: node.value }],
        },
      };
      parent.children[index] = pre;
    });
  };
}
