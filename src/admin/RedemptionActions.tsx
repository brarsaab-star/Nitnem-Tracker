// Revoke / Restore / Release for one redemption, with an in-page confirm for the first and last.

import React, { useState } from 'react';
import { RotateCcw, Ban, Undo2 } from 'lucide-react';
import { errorMessage, type AdminApi } from './api';
import { phoneId, redemptionState, type Redemption } from './model';
import { Button, useConfirm, useToast } from './ui';

export function RedemptionActions({
  api,
  redemption,
  code,
  onDone,
  wrap = true,
}: {
  api: AdminApi;
  redemption: Redemption;
  code?: string;
  /** After a change: `released` means the redemption is gone and the code has its use back. */
  onDone: (change: { released: boolean }) => void;
  /** False in a table row, where the buttons stay on one line. */
  wrap?: boolean;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState<'revoke' | 'restore' | 'release' | null>(null);
  const phone = phoneId(redemption.install_hash);
  const state = redemptionState(redemption);
  const what = code ? `${code} on phone ${phone}` : `phone ${phone}`;

  async function run(kind: 'revoke' | 'restore' | 'release') {
    if (kind === 'revoke') {
      const ok = await confirm({
        title: 'Revoke this redemption?',
        body: (
          <>
            Phone <span className="font-mono">{phone}</span> loses the time this code gave it at its next check. You can
            restore it later.
          </>
        ),
        confirmLabel: 'Revoke',
        danger: true,
      });
      if (!ok) return;
    }
    if (kind === 'release') {
      const ok = await confirm({
        title: 'Release this redemption?',
        body: (
          <>
            This deletes the redemption for phone <span className="font-mono">{phone}</span> and gives the use back to
            the code, so it can be entered again (for example after a reinstall). The phone loses the time it gave.
            This can't be undone.
          </>
        ),
        confirmLabel: 'Release',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(kind);
    try {
      if (kind === 'release') await api.releaseRedemption(redemption.id);
      else await api.setRedemptionRevoked(redemption.id, kind === 'revoke');
      toast.show(
        kind === 'revoke' ? `Revoked ${what}.` : kind === 'restore' ? `Restored ${what}.` : `Released ${what}. The code has its use back.`,
      );
      onDone({ released: kind === 'release' });
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={wrap ? 'flex flex-wrap gap-2' : 'flex gap-2'}>
      {state === 'revoked' ? (
        <Button size="sm" icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />} loading={busy === 'restore'} disabled={!!busy} onClick={() => run('restore')}>
          Restore
        </Button>
      ) : (
        <Button size="sm" variant="danger" icon={<Ban className="w-3.5 h-3.5" aria-hidden="true" />} loading={busy === 'revoke'} disabled={!!busy} onClick={() => run('revoke')}>
          Revoke
        </Button>
      )}
      <Button size="sm" variant="danger" icon={<Undo2 className="w-3.5 h-3.5" aria-hidden="true" />} loading={busy === 'release'} disabled={!!busy} onClick={() => run('release')}>
        Release
      </Button>
    </div>
  );
}
