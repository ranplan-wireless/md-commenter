// Ranplan changes (2026): a "Not on a line" section lists whole-PR, whole-file and removed-line
// threads; edit/delete handlers and the user id are passed to each thread. 0.2.1: closing the block
// view after a jump scrolls the list back to the card it started from. 0.2.2: clicking a card keeps
// the full list (the card is marked as selected); previous/next buttons step through the comments,
// in the list and in the block view; "Comment on these lines" on a selected card opens the block view.
import React, { Ref, useEffect, useRef } from "react";
import { flash } from "./MarkdownPreview";
import { CommentThreadStatus } from "azure-devops-extension-api/Git/Git";
import { ReviewThread } from "../services/adoClient";
import { PickState } from "../types";
import { Excerpt } from "./Excerpt";
import { ThreadView } from "./ThreadView";
import { t } from "../i18n";

interface Props {
  pick: PickState | null;
  lines: string[];
  pickThreads: ReviewThread[];
  visibleThreads: ReviewThread[];
  /** Threads not on a current line (already filtered by "Show resolved"). */
  looseThreads: ReviewThread[];
  showResolved: boolean;
  userId?: string;
  draft: string;
  posting: boolean;
  draftRef: Ref<HTMLTextAreaElement>;
  onClosePick(): void;
  onDraftChange(value: string): void;
  onSubmit(): void;
  onReply(threadId: number, parentCommentId: number, text: string): Promise<void>;
  onStatus(threadId: number, status: CommentThreadStatus): Promise<void>;
  onEdit(threadId: number, commentId: number, text: string): Promise<boolean>;
  onDelete(threadId: number, commentId: number): Promise<void>;
  onFocus(thread: ReviewThread): void;
  /** The card selected in the list; it is marked, and kept in view. */
  selectedThreadId?: number | null;
  onOpenBlock(thread: ReviewThread): void;
  onStep(dir: 1 | -1): void;
  canStep: { prev: boolean; next: boolean };
}

function StepButtons({ onStep, canStep }: Pick<Props, "onStep" | "canStep">) {
  return (
    <span className="mdr-step">
      <button className="mdr-icon-btn" onClick={() => onStep(-1)} disabled={!canStep.prev} title={t("prevComment")}>↑</button>
      <button className="mdr-icon-btn" onClick={() => onStep(1)} disabled={!canStep.next} title={t("nextComment")}>↓</button>
    </span>
  );
}

/** Right panel: either the picked block (excerpt + its threads + a new-comment draft) or the file's full thread list. */
export function CommentPanel({
  pick, lines, pickThreads, visibleThreads, looseThreads, showResolved, userId,
  draft, posting, draftRef, onClosePick, onDraftChange, onSubmit, onReply, onStatus, onEdit, onDelete, onFocus,
  selectedThreadId, onOpenBlock, onStep, canStep
}: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const hadPick = useRef(false);

  // In the list, keep the selected card in view; coming back from the block view, also flash it.
  useEffect(() => {
    const back = hadPick.current && !pick;
    hadPick.current = !!pick;
    if (pick || selectedThreadId == null) return;
    const card = panelRef.current?.querySelector<HTMLElement>(`[data-thread-id="${selectedThreadId}"]`);
    if (!card) return;
    card.scrollIntoView({ block: back ? "center" : "nearest", behavior: "smooth" });
    if (back) flash(card);
  }, [pick, selectedThreadId]);

  const threadView = (thread: ReviewThread) => (
    <ThreadView
      key={thread.id}
      thread={thread}
      userId={userId}
      onReply={onReply}
      onStatus={onStatus}
      onEdit={onEdit}
      onDelete={onDelete}
      onFocus={onFocus}
      selected={!pick && thread.id === selectedThreadId}
      onOpenBlock={pick ? undefined : onOpenBlock}
    />
  );

  return (
    <aside className="mdr-panel" ref={panelRef}>
      {pick ? (
        <>
          <div className="mdr-panel-head">
            <div className="mdr-section-title">
              {pick.anchor.startLine === pick.anchor.endLine
                ? t("line", { line: pick.anchor.startLine })
                : t("lines", { start: pick.anchor.startLine, end: pick.anchor.endLine })}
            </div>
            <span className="mdr-panel-head-actions">
              <StepButtons onStep={onStep} canStep={canStep} />
              <button className="mdr-icon-btn" onClick={onClosePick} title={t("backToList")}>×</button>
            </span>
          </div>
          <Excerpt lines={lines} anchor={pick.anchor} />
          {pickThreads.map(threadView)}
          <div className="mdr-new">
            <textarea
              ref={draftRef}
              value={draft}
              placeholder={t("draftPlaceholder")}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) onSubmit();
              }}
            />
            <div className="mdr-actions">
              <button className="mdr-btn primary" onClick={onSubmit} disabled={posting || !draft.trim()}>
                {posting ? t("posting") : t("comment")}
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="mdr-panel-head">
            <div className="mdr-section-title">{t("fileComments", { count: visibleThreads.length })}</div>
            {visibleThreads.length > 0 && <StepButtons onStep={onStep} canStep={canStep} />}
          </div>
          {visibleThreads.length === 0 && <div className="mdr-muted">{t("noComments", { scope: showResolved ? "" : t("scopeActive") })}</div>}
          {visibleThreads.map(threadView)}
          {looseThreads.length > 0 && (
            <>
              <div className="mdr-section-title mdr-section-gap">{t("notOnLine", { count: looseThreads.length })}</div>
              {looseThreads.map(threadView)}
            </>
          )}
        </>
      )}
    </aside>
  );
}
