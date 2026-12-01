// Ranplan changes (2026): all hooks run before the early returns (a blank tab otherwise);
// Refresh re-reads the PR and keeps the open file; the document HTML is sanitised; threads not
// on a current line go to their own list; edit/delete of own comments. 0.2.1: a jump from the
// comment list centres and flashes the block, and closing the block view returns to that card.
// 0.2.2: a click on a card selects it and jumps to its block, keeping the full list; previous/next
// (buttons, Alt+Up/Down) step through the comments in document order; pictures open at full size;
// links to .html files in the PR run in the prototype viewer.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeAnchor, resolveRepoPath, splitLines } from "../markdown/sourceMap";
import { md } from "../markdown/renderer";
import { sanitizeHtml } from "../markdown/sanitize";
import { MdFile, openInFilesTab, ReviewThread } from "../services/adoClient";
import { orderThreads, stepThread } from "../services/reviewNav";
import { isPrototypeLink } from "../services/prototype";
import { BlockPick, MarkdownPreview } from "./MarkdownPreview";
import { Lightbox } from "./Lightbox";
import { PrototypeViewer } from "./PrototypeViewer";
import { isOpen } from "./ThreadView";
import { CommentPanel } from "./CommentPanel";
import { FileList } from "./FileList";
import { Toolbar } from "./Toolbar";
import { PickState } from "../types";
import { useToast } from "../hooks/useToast";
import { usePrContext } from "../hooks/usePrContext";
import { useFileData } from "../hooks/useFileData";
import { useImageResolver } from "../hooks/useImageResolver";
import { useThreadActions } from "../hooks/useThreadActions";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { Panel, usePanel } from "../hooks/usePanel";
import { t } from "../i18n";

interface ResizerProps {
  side: "left" | "right";
  panel: Panel;
  label: string;
  badge?: number;
}

/** Drag-to-resize / click-to-collapse strip between two columns. */
function Resizer({ side, panel, label, badge }: ResizerProps) {
  // Collapsed: a full-height edge rail — click anywhere to reopen; shows what's hidden + a count.
  if (!panel.open) {
    return (
      <button type="button" className={`mdr-rail mdr-rail-${side}`} onClick={panel.toggle} title={`${t("expand")} · ${label}`}>
        <span className="mdr-rail-chevron" aria-hidden="true">{side === "left" ? "›" : "‹"}</span>
        <span className="mdr-rail-label">{label}</span>
        {badge ? <span className="mdr-rail-badge">{badge}</span> : null}
      </button>
    );
  }
  // Open: thin drag strip with a small collapse button; chevron points the way it closes.
  const h = panel.handlers;
  return (
    <div className="mdr-resizer" onPointerDown={h.onPointerDown} onPointerMove={h.onPointerMove} onPointerUp={h.onPointerUp}>
      <button
        type="button"
        className="mdr-collapse"
        onClick={panel.toggle}
        onPointerDown={(e) => e.stopPropagation()}
        title={t("collapse")}
      >
        {side === "left" ? "‹" : "›"}
      </button>
    </div>
  );
}

export function App() {
  const { toast, flash } = useToast();
  const { ctx, files, stage, error: prError, refreshing, refresh } = usePrContext();

  const [file, setFile] = useState<MdFile>();
  // Keep the open file across a refresh when it is still in the PR.
  useEffect(() => setFile((prev) => (prev && files.find((f) => f.path === prev.path)) || files[0]), [files]);

  const { text, threads, addedLines, removedLines, loading, error: fileError, reload } = useFileData(ctx, file);
  const resolveImage = useImageResolver(ctx, file);
  const { posting, submit, reply, changeStatus, editComment, removeComment } = useThreadActions(ctx, reload, flash);

  const [pick, setPick] = useState<PickState | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  const [prototype, setPrototype] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  // Clear the selection whenever the file (or context) changes.
  useEffect(() => {
    setPick(null);
    setSelectedId(null);
  }, [ctx, file]);
  // Esc closes the block view first, then clears the selected card. (The viewers close themselves.)
  const onEscape = useCallback(() => {
    if (zoom || prototype) return;
    if (pick) setPick(null);
    else setSelectedId(null);
  }, [zoom, prototype, pick]);
  useEscapeKey(onEscape);

  const left = usePanel("mdr.left", 230, 150, 480, "left");
  const right = usePanel("mdr.right", 360, 260, 640, "right");

  const lines = useMemo(() => splitLines(text), [text]);
  const html = useMemo(() => sanitizeHtml(md.render(text)), [text]);
  const lineThreads = useMemo(() => threads.filter((th) => th.scope === "line"), [threads]);
  // In document order, so the list and previous/next follow the file.
  const visibleThreads = useMemo(
    () => orderThreads(showResolved ? lineThreads : lineThreads.filter((th) => isOpen(th.status))),
    [lineThreads, showResolved]
  );
  const looseThreads = useMemo(
    () => threads.filter((th) => th.scope !== "line" && (showResolved || isOpen(th.status))),
    [threads, showResolved]
  );
  const openThreads = useMemo(() => threads.filter((th) => isOpen(th.status)).length, [threads]);
  const pickThreads = useMemo(
    () => (pick ? visibleThreads.filter((th) => th.startLine <= pick.anchor.endLine && th.endLine >= pick.anchor.startLine) : []),
    [pick, visibleThreads]
  );
  const openCount = useCallback(
    (f: MdFile) => (f.path === file?.path ? threads.filter((th) => isOpen(th.status)).length : undefined),
    [file, threads]
  );

  const onPick = (p: BlockPick) => {
    setSelectedId(null); // picked in the document, not from the list
    const anchor = computeAnchor(lines, p.startLine, p.endLine, p.selectedText);
    setPick({ startLine: p.startLine, endLine: p.endLine, anchor });
    window.setTimeout(() => draftRef.current?.focus(), 0);
  };

  const onRelativeLink = (href: string) => {
    if (!file || !href || href.startsWith("#")) return;
    if (isPrototypeLink(href)) {
      setPrototype(resolveRepoPath(file.path, href));
      return;
    }
    const target = files.find((f) => f.path === resolveRepoPath(file.path, href));
    if (target) setFile(target);
    else flash(t("linkNotInPr"));
  };

  // A jump to a thread: centre and flash its block. From the list the list stays and the card is
  // selected; inside the block view the block view moves to the thread's lines.
  const [reveal, setReveal] = useState(0);
  const blockOf = (th: ReviewThread): PickState => ({
    startLine: th.startLine,
    endLine: th.endLine,
    anchor: computeAnchor(lines, th.startLine, th.endLine)
  });
  const focusThread = (th: ReviewThread) => {
    if (pick) setPick(blockOf(th));
    else setSelectedId(th.id);
    setReveal((n) => n + 1);
  };
  const openBlock = (th: ReviewThread) => {
    setSelectedId(th.id);
    setPick(blockOf(th));
    setReveal((n) => n + 1);
    window.setTimeout(() => draftRef.current?.focus(), 0);
  };

  // Previous / next comment, in document order.
  const block = pick ? { startLine: pick.anchor.startLine, endLine: pick.anchor.endLine } : null;
  const position = pick ? null : selectedId;
  const canStep = {
    prev: !!stepThread(visibleThreads, -1, position, block) && (position != null || !!block),
    next: !!stepThread(visibleThreads, 1, position, block)
  };
  const step = (dir: 1 | -1) => {
    if (zoom || prototype) return; // a viewer is open on top
    const target = stepThread(visibleThreads, dir, position, block);
    if (!target) {
      flash(t(dir === 1 ? "noNextComment" : "noPrevComment"));
      return;
    }
    setSelectedId(target.id);
    if (pick) setPick(blockOf(target));
    setReveal((n) => n + 1);
  };
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
      const tag = document.activeElement?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      e.preventDefault();
      stepRef.current(e.key === "ArrowDown" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectedThread = selectedId != null ? visibleThreads.find((th) => th.id === selectedId) : undefined;
  const highlighted = pick
    ? { startLine: pick.anchor.startLine, endLine: pick.anchor.endLine }
    : selectedThread
      ? { startLine: selectedThread.startLine, endLine: selectedThread.endLine }
      : null;

  const onSubmit = async () => {
    if (!file || !pick || !draft.trim()) return;
    if (await submit(file, pick.anchor, draft.trim())) setDraft("");
  };

  // Re-reads the PR (new pushes included); the file text and threads reload because ctx changes.
  const onRefresh = async () => {
    const before = ctx?.iterationId;
    const result = await refresh();
    if (result.error) flash(t("refreshFailed", { message: result.error }));
    else if (result.ctx && before !== undefined && result.ctx.iterationId !== before) flash(t("updatedToLatest"));
  };

  // Early returns only after every hook above has run, so the hook order never changes.
  if (prError && !ctx) return <div className="mdr-empty mdr-error">{prError}</div>;
  if (ctx && !files.length) return <div className="mdr-empty">{t("noMarkdownFiles")}</div>;

  const gridVars = {
    "--mdr-left": `${left.open ? left.width : 0}px`,
    "--mdr-right": `${right.open ? right.width : 0}px`,
    "--mdr-grip-l": left.open ? "6px" : "34px",
    "--mdr-grip-r": right.open ? "6px" : "34px",
  } as React.CSSProperties;

  return (
    <div className="mdr-app" style={gridVars}>
      <FileList files={files} current={file} ctx={ctx} stage={stage} openCount={openCount} onSelect={setFile} />

      <Resizer side="left" panel={left} label={t("railFiles")} badge={files.length} />

      <main className="mdr-main">
        <Toolbar
          file={file}
          ctx={ctx}
          showResolved={showResolved}
          loading={loading}
          refreshing={refreshing}
          onToggleResolved={setShowResolved}
          onRefresh={onRefresh}
          onOpenInFiles={() => ctx && file && openInFilesTab(ctx, file.path)}
        />
        <div className="mdr-hint">{t("pickHint")}</div>
        {loading ? (
          <div className="mdr-empty">{ctx ? t("loadingFile") : stage}</div>
        ) : fileError ? (
          <div className="mdr-empty mdr-error">{fileError}</div>
        ) : (
          <MarkdownPreview
            html={html}
            threads={visibleThreads}
            addedLines={addedLines}
            removedLines={removedLines}
            selected={highlighted}
            reveal={reveal}
            onPick={onPick}
            onRelativeLink={onRelativeLink}
            resolveImage={resolveImage}
            onZoom={(src, alt) => setZoom({ src, alt })}
          />
        )}
      </main>

      <Resizer side="right" panel={right} label={t("railComments")} badge={openThreads} />

      <CommentPanel
        pick={pick}
        lines={lines}
        pickThreads={pickThreads}
        visibleThreads={visibleThreads}
        looseThreads={looseThreads}
        showResolved={showResolved}
        userId={ctx?.userId}
        draft={draft}
        posting={posting}
        draftRef={draftRef}
        onClosePick={() => setPick(null)}
        onDraftChange={setDraft}
        onSubmit={onSubmit}
        onReply={reply}
        onStatus={changeStatus}
        onEdit={editComment}
        onDelete={removeComment}
        onFocus={focusThread}
        selectedThreadId={selectedId}
        onOpenBlock={openBlock}
        onStep={step}
        canStep={canStep}
      />

      {zoom && <Lightbox src={zoom.src} alt={zoom.alt} onClose={() => setZoom(null)} />}
      {prototype && ctx && <PrototypeViewer ctx={ctx} path={prototype} onClose={() => setPrototype(null)} />}
      {toast && <div className="mdr-toast">{toast}</div>}
    </div>
  );
}
