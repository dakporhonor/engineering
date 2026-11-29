// Wraps every rendered diagram in <div class="diagram"> and stops it shrinking
// below a readable size. A diagram wider than the column scrolls sideways
// inside its frame instead of scaling its text down to nothing.
import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';

// Text in a Mermaid SVG is about 16px; 0.7 keeps it near 11px at the smallest.
const MIN_SCALE = 0.7;

export function rehypeDiagramFrame() {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element, index, parent) => {
      if (node.tagName !== 'svg' || !parent || index === undefined) return;
      if (!node.properties?.ariaRoleDescription) return;

      const viewBox = String(node.properties.viewBox ?? '').split(/\s+/).map(Number);
      const width = viewBox[2];
      if (width > 0) {
        node.properties.style = `width: 100%; max-width: ${Math.round(width)}px; min-width: ${Math.round(width * MIN_SCALE)}px;`;
      }
      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['diagram'] },
        children: [node],
      };
    });
  };
}
