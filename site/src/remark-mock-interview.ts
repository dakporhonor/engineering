// Styles a scripted mock interview. Author it in a lesson as:
//
//   <div class="mock-interview">
//
//   #### ① Requirements · 00:00–05:00
//
//   **Interviewer:** Design a leaderboard.
//
//   **Candidate:** Before I draw anything, can I ask who reads it?
//
//   > **Why this works:** states the question before the answer.
//
//   </div>
//
// The format is plain Markdown on purpose: a program (the course's future AI
// interviewer) can split it into steps, turns and coaching notes. This plugin
// only adds classes, so each speaker's turns can be styled apart.
import type { Paragraph, Root } from 'mdast';

const OPEN = /^<div class="mock-interview">\s*$/;
const CLOSE = /^<\/div>\s*$/;
const SPEAKER = /^(Interviewer|Candidate):\s*$/;

function speakerOf(node: Paragraph): string | undefined {
  const first = node.children[0];
  if (first?.type !== 'strong') return undefined;
  const text = first.children[0];
  if (text?.type !== 'text') return undefined;
  return text.value.match(SPEAKER)?.[1].toLowerCase();
}

export function remarkMockInterview() {
  return (tree: Root) => {
    let inside = false;
    for (const node of tree.children) {
      if (node.type === 'html' && OPEN.test(node.value)) inside = true;
      else if (node.type === 'html' && CLOSE.test(node.value)) inside = false;
      else if (inside && node.type === 'paragraph') {
        const speaker = speakerOf(node);
        if (speaker) {
          node.data = { ...node.data, hProperties: { className: ['turn', `turn--${speaker}`] } };
        }
      }
    }
  };
}
