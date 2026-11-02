export function ShareBanner({ onCopy }: { onCopy(): void }) {
  return (
    <div className="share-banner">
      <p>You're viewing a shared design.</p>
      <button type="button" className="icon-btn" onClick={onCopy}>
        Make my own copy
      </button>
    </div>
  );
}
