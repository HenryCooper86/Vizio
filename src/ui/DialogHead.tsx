// A dialog's title row: the title and a close button that stay in view while
// the dialog's content scrolls, so a long list never has to be scrolled to
// its end to get out. Shared by the Designs, Tutorials and Pin setup dialogs.

import { X } from "lucide-react";

export function DialogHead({ id, title, closeLabel, onClose }: { id: string; title: string; closeLabel: string; onClose(): void }) {
  return (
    <header className="dialog-head">
      <h2 id={id}>{title}</h2>
      <button type="button" className="icon-btn dialog-close" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
        <X aria-hidden size={18} />
      </button>
    </header>
  );
}
