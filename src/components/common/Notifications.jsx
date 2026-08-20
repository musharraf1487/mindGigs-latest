import React from 'react';
import { X } from 'lucide-react';

/**
 * The toast stack. Each toast still clears itself after a few seconds (see
 * `notify` in App), but it now also carries a dismiss button: a long message
 * lands over the top-right of the page, which is where the profile menu and
 * the topbar controls live, and waiting out the timer to reach them is the
 * kind of small tax that adds up. Dismissing early just removes it from the
 * list — the pending timeout then filters an id that's already gone, which is
 * a no-op.
 */
export function Notifications({ notifs, onDismiss }) {
  return (
    <div className="notif">
      {notifs.map((n) => (
        <div
          key={n.id}
          className={`notif-item ${
            n.type === 'error'
              ? 'notif-item-rd'
              : n.type === 'warn'
              ? 'notif-item-gd'
              : ''
          }`}
          role="status"
        >
          {n.msg}
          {onDismiss && (
            <button
              type="button"
              className="notif-close"
              onClick={() => onDismiss(n.id)}
              title="Dismiss"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
