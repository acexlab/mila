import type { NoticeDto } from '@mila/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, backend } from '../../api';
import { Button, Group, Input, T } from '../../components/ui';
import { dayMonth } from '../../lib/format';
import { qk } from '../../state/queries';
import { brand } from '../../theme';

const TEXT: Record<NoticeDto['kind'], [title: string, body: string]> = {
  all: ['Your account is restricted', "You can't use Discover or Live"],
  live: ['Live is off for your account', "You can't join audio matches or random chats"],
  warning: ['You have a warning', 'Something on your account broke the Community Guidelines. If it happens again, your account may be restricted.'],
  photo: ['We removed a photo', "It didn't follow the Community Guidelines. You can add a different one."],
};

/** A moderation decision, in plain words, with the way to appeal it. */
export function NoticeCard({ notice: n }: { notice: NoticeDto }) {
  const qc = useQueryClient();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () => backend.appeal(text.trim()),
    onSuccess: () => { setWriting(false); void qc.invalidateQueries({ queryKey: qk.me }); },
  });
  const [title, body] = TEXT[n.kind];
  const restricted = n.kind === 'all' || n.kind === 'live';
  const sentence = restricted ? `${body}${n.until ? ` until ${dayMonth(n.until)}` : ' for now'}.` : body;
  return (
    <Group style={{ padding: 18, gap: 10 }}>
      <T v="headline" accessibilityRole="header">{title}</T>
      <T v="sub">{sentence}</T>
      {n.appeal === 'open' ? <T v="sub">A person is reviewing your appeal.</T> : null}
      {n.appeal === 'upheld' ? <T v="sub">We reviewed your appeal and kept the decision.</T> : null}
      {n.appeal === 'none' && !writing ? <Button kind="grey" title="Appeal This Decision" onPress={() => setWriting(true)} /> : null}
      {writing ? (
        <>
          <Input value={text} onChangeText={setText} multiline maxLength={2000} placeholder="Tell us why this is wrong" accessibilityLabel="Your appeal"
            style={{ minHeight: 100, paddingTop: 14, textAlignVertical: 'top' }} />
          {send.error ? <T v="foot" color={brand.red}>{ApiError.message(send.error)}</T> : null}
          <Button kind="warm" title="Send Appeal" disabled={text.trim().length < 10} loading={send.isPending} onPress={() => send.mutate()} />
        </>
      ) : null}
    </Group>
  );
}
