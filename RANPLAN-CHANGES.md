# Ranplan changes

This is Ranplan Wireless's fork of [MD Commenter](https://github.com/7Rush-Software-Solutions/md-commenter)
(Apache-2.0, see `LICENSE.txt`), based on upstream commit `f6170c5` (v0.1.17).
Every modified file carries a "Ranplan change(s) (2026)" note at the top.

## Changes (2026-11)

1. **No blank tab.** In `App.tsx` a hook ran after two early returns, so the tab went blank when a
   pull request had no Markdown files or loading failed. All hooks now run first.
2. **Refresh shows new pushes.** Refresh used to re-read only the threads of the iteration seen
   when the tab opened. It now re-reads the pull request, its latest iteration, the file list, the
   file text and the threads, keeps the open file, and says when a newer update is shown.
3. **Comments not on a line are listed.** Whole-PR comments, whole-file comments and comments on
   removed lines were hidden. They now appear under "Not on a line", with reply and resolve
   (`src/services/threadSplit.ts`).
4. **English loading messages.** Progress and error messages that were hard-coded in Spanish in
   `adoClient.ts` now come from `i18n.ts`; the tab page is declared `lang="en"`.
5. **Second safety layer.** The document and every comment are passed through DOMPurify
   (`src/markdown/sanitize.ts`) on top of markdown-it's `html: false`.
6. **Edit and delete your own comments.** Only on comments whose author is the signed-in user;
   Delete asks for confirmation. Same permissions as before (`vso.code`, `vso.threads_full`).

## Changes in 0.2.1 (2026-11)

7. **Comments stay on their lines after a push.** Threads were read with only the latest iteration,
   so Azure DevOps returned the line each thread was posted on. After a push that adds or removes
   lines, older comments sat on unrelated text. Threads are now read with base iteration 0 (the
   PR's merge base), so Azure DevOps moves each thread to its line in the latest push, as the Files
   tab does (`threadReadIterations` in `threadSplit.ts`). Base 1 is wrong: a thread posted on push 1
   then comes back on the old side only and would be listed as removed (found in review of PR #3,
   checked on two internal design PRs; a captured response is in `test/fixtures/`).
8. **Jump from the comment list.** The whole comment card, not only its line label, jumps to its
   block; clicks on the card's own buttons, links and reply box, or while text is selected, don't.
   A card with an open reply, edit or delete box doesn't jump, so a half-typed reply isn't lost.
   The block is scrolled to the middle of the view and flashes briefly. Closing the block view (×
   or Esc) scrolls the list back to the card the jump started from.

## Changes in 0.2.2 (2026-12)

Asked for by the PMs who review design documents with this tab.

9. **The comment list stays.** A click on a comment card scrolls the document to its lines,
   highlights them and marks the card as selected; the full list stays in place. Reply, Resolve,
   Edit and Delete already work on the cards in the list. The block view (the lines, their comments
   and a box for a new comment) now opens from a click in the document, as before, or from
   **Comment on these lines** on the selected card. Closing it returns to the selected card. The
   list is now in document order, not in the order comments were posted.
10. **Previous and next comment.** ↑ and ↓ buttons at the top of the comment panel, and Alt+↑ /
    Alt+↓ (not while typing), step through the file's comments in document order, honouring "Show
    resolved". In the list they move the selection; in the block view they move to the nearest
    block with comments (`src/services/reviewNav.ts`).
11. **Pictures at full size.** A zoom button on each picture in the document opens it full size;
    a click on the picture switches between fitting the window and its real size.
12. **Prototype viewer.** A link in the document to an `.html` file in the PR (for example
    `[Try it](mockups/prototype.html)`) opens that page in a viewer in the tab, so reviewers can
    click through a mock-up instead of downloading it (`src/services/prototype.ts`,
    `src/components/PrototypeViewer.tsx`).
    - The page and its relative stylesheets, scripts, pictures and fonts are read from the PR's
      latest push and inlined into one document.
    - It runs in an `<iframe sandbox="allow-scripts allow-modals">` without `allow-same-origin`, so
      its scripts cannot reach the tab, Azure DevOps or the reviewer's sign-in. An injected
      Content-Security-Policy (`default-src 'none'`) blocks the page's own requests: fetches and
      outside scripts, styles, fonts and pictures don't load.
    - The tab page itself has `frame-src 'none'` (`webpack.config.js`), so the prototype can't
      navigate its frame to an outside address (by `location.href` or a meta refresh) to send out
      what a reviewer types. A DNS lookup (`<link rel="dns-prefetch">`) can still leave the page, so
      the viewer's note says the page can't read Azure DevOps or the sign-in, and asks reviewers not
      to type passwords or real data into it. A prototype's own frames don't load (found in review of
      PR #4).
    - Links between pages of the prototype work: the viewer opens the linked page. Missing files are
      listed above the page. Limits: 60 files and 8 MB per page.
    - Comments can't attach to a point inside the running page; reviewers comment on the line that
      links it.

## Publishing (0.2.0)

- Published as a **private** extension under the `ranplan` Marketplace publisher (`vss-extension.json`:
  `publisher`, `public: false`). Extension id stays `md-commenter-pr`.
- Version 0.2.0 is the first Ranplan release.
- Support, licence and repository links point to this fork; the upstream privacy and terms pages
  are 7Rush's and do not cover this build, so they were removed.

Tests for these changes: `test/ranplan.test.ts` (run with `npm test`).
New dependencies (exact versions): `dompurify` 3.2.4; for tests only, `jsdom` 25.0.1 and `@types/jsdom` 21.1.7.
