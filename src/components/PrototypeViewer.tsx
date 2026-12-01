// Ranplan change (2026, 0.2.2): runs an HTML mock-up from the pull request in a sandboxed frame, so a
// reviewer can click through it. See services/prototype.ts for what is inlined and what is blocked.
import React, { useEffect, useRef, useState } from "react";
import { getFileBytes, getFileText, PrContext } from "../services/adoClient";
import { buildPrototypeDoc } from "../services/prototype";
import { t } from "../i18n";

interface Props {
  ctx: PrContext;
  path: string;
  onClose(): void;
}

export function PrototypeViewer({ ctx, path: firstPath, onClose }: Props) {
  const [path, setPath] = useState(firstPath);
  const [doc, setDoc] = useState<{ html: string; missing: string[] } | null>(null);
  const [error, setError] = useState<string>();
  const [run, setRun] = useState(0);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => setPath(firstPath), [firstPath]);

  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setError(undefined);
    buildPrototypeDoc(path, { text: (p) => getFileText(ctx, p), bytes: (p) => getFileBytes(ctx, p) }, new DOMParser())
      .then((d) => !cancelled && setDoc(d))
      .catch((e) => !cancelled && setError(t("prototypeFailed", { message: e?.message ?? String(e) })));
    return () => {
      cancelled = true;
    };
  }, [ctx, path, run]);

  // A link inside the page to another .html page: open it here (only messages from this frame count).
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      const next = e.data && typeof e.data.mdrPage === "string" ? (e.data.mdrPage as string) : "";
      if (/\.html?$/i.test(next)) setPath(next);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mdr-overlay" role="dialog" aria-label={t("prototypeTitle", { path })}>
      <div className="mdr-viewer">
        <div className="mdr-viewer-head">
          <div className="mdr-viewer-title">
            <strong>{t("prototypeTitle", { path: path.split("/").pop() ?? path })}</strong>
            <span className="mdr-muted">{path}</span>
          </div>
          <div className="mdr-viewer-actions">
            {path !== firstPath && (
              <button className="mdr-btn" onClick={() => setPath(firstPath)}>{t("prototypeBack")}</button>
            )}
            <button className="mdr-btn" onClick={() => setRun((n) => n + 1)}>{t("prototypeRestart")}</button>
            <button className="mdr-icon-btn" onClick={onClose} title={t("close")}>×</button>
          </div>
        </div>
        <div className="mdr-viewer-note">{t("prototypeNote")}</div>
        {doc && doc.missing.length > 0 && (
          <div className="mdr-viewer-note mdr-warn">{t("prototypeMissing", { files: doc.missing.join(", ") })}</div>
        )}
        {error ? (
          <div className="mdr-empty mdr-error">{error}</div>
        ) : !doc ? (
          <div className="mdr-empty">{t("prototypeLoading")}</div>
        ) : (
          <iframe
            ref={frameRef}
            key={`${path}#${run}`}
            className="mdr-viewer-frame"
            title={path}
            sandbox="allow-scripts allow-modals"
            referrerPolicy="no-referrer"
            srcDoc={doc.html}
          />
        )}
      </div>
    </div>
  );
}
