// Ranplan change (2026, 0.2.2): a picture from the document at full size. Click the picture to switch
// between fitting the window and its real size; Esc or the backdrop closes it.
import React, { useEffect, useState } from "react";
import { t } from "../i18n";

interface Props {
  src: string;
  alt: string;
  onClose(): void;
}

export function Lightbox({ src, alt, onClose }: Props) {
  const [actual, setActual] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mdr-overlay mdr-lightbox" role="dialog" aria-label={alt || t("zoomImage")} onClick={onClose}>
      <div className="mdr-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <span>{alt}</span>
        <span className="mdr-muted">{actual ? t("zoomFit") : t("zoomActual")}</span>
        <button className="mdr-icon-btn" onClick={onClose} title={t("close")}>×</button>
      </div>
      <div className={`mdr-lightbox-body${actual ? " is-actual" : ""}`}>
        <img
          src={src}
          alt={alt}
          onClick={(e) => {
            e.stopPropagation();
            setActual((a) => !a);
          }}
        />
      </div>
    </div>
  );
}
