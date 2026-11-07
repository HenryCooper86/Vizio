import { useUi } from "../i18n/LangProvider";

export function ShareBanner({ onCopy }: { onCopy(): void }) {
  const t = useUi().banner;
  return (
    <div className="share-banner">
      <p>{t.viewing}</p>
      <button type="button" className="icon-btn" onClick={onCopy}>
        {t.makeCopy}
      </button>
    </div>
  );
}
