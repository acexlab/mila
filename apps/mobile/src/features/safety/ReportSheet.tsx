import { ReportReason, ReportReasonLabel, type ReportContext } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, backend } from '../../api';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { Button, Cell, Group, T } from '../../components/ui';
import { brand } from '../../theme';

/**
 * Report or block. A report always blocks too (server enforces it). The other person is never told.
 * `userId` is optional because Live partners are anonymous until a match: the server resolves them
 * from the session id.
 */
export function ReportSheet({ open, onClose, userId, context, contextId, name, onDone }: {
  open: boolean; onClose: () => void; userId?: string; context: (typeof ReportContext)[number]; contextId?: string; name?: string; onDone: () => void;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<(typeof ReportReason)[number] | null>(null);
  const done = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: ['matches'] }), qc.invalidateQueries({ queryKey: ['candidates'] })]);
    onClose();
    onDone();
  };
  const report = useMutation({
    mutationFn: () => backend.report({ userId, context, contextId, reason: reason! }),
    onSuccess: done,
  });
  const block = useMutation({ mutationFn: () => backend.block(userId!), onSuccess: done });
  const err = report.error ?? block.error;
  return (
    <Sheet open={open} onClose={onClose}>
      <T v="title3" style={{ textAlign: 'center' }}>Report or block{name ? ` ${name}` : ''}</T>
      <T v="foot" style={{ textAlign: 'center' }}>They won't know it was you. A person reviews every report.</T>
      <Group>
        {ReportReason.map((r, i) => (
          <Cell key={r} first={i === 0} label={ReportReasonLabel[r]} onPress={() => setReason(r)}
            right={<View style={{ opacity: reason === r ? 1 : 0 }}><Icon name="check" size={20} color={brand.tint} /></View>} />
        ))}
      </Group>
      {err ? <T v="foot" color={brand.red}>{ApiError.message(err)}</T> : null}
      <Button kind="red" title="Report and Block" disabled={!reason} loading={report.isPending} onPress={() => report.mutate()} />
      {userId ? <Button kind="grey" title="Block Only" loading={block.isPending} onPress={() => block.mutate()} /> : null}
      <Button kind="plain" title="Cancel" onPress={onClose} />
    </Sheet>
  );
}
