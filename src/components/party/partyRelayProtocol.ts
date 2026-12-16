import type { PartyEffectItem } from '../../services/partyGameService';

export const PARTY_FRAME_SIGNAL_PREFIX = 'wanna-frame-v1:';
export const PARTY_EFFECT_SIGNAL_PREFIX = 'wanna-effect-v1:';

export function encodePartyFrameSignal(dataUrl: string): string {
  return `${PARTY_FRAME_SIGNAL_PREFIX}${dataUrl}`;
}

export function parsePartyFrameSignal(sdp: string | undefined): string | null {
  if (!sdp?.startsWith(PARTY_FRAME_SIGNAL_PREFIX)) return null;
  const dataUrl = sdp.slice(PARTY_FRAME_SIGNAL_PREFIX.length);
  return dataUrl.startsWith('data:image/jpeg;base64,') ? dataUrl : null;
}

export function encodePartyEffectSignal(id: string, item: PartyEffectItem): string {
  return `${PARTY_EFFECT_SIGNAL_PREFIX}${id}:${item}`;
}

export function parsePartyEffectSignal(
  sdp: string | undefined,
): { id: string; item: PartyEffectItem } | null {
  if (!sdp?.startsWith(PARTY_EFFECT_SIGNAL_PREFIX)) return null;
  const payload = sdp.slice(PARTY_EFFECT_SIGNAL_PREFIX.length);
  const separator = payload.lastIndexOf(':');
  if (separator <= 0) return null;
  const id = payload.slice(0, separator);
  const item = payload.slice(separator + 1);
  if (
    !id
    || (item !== 'krathong' && item !== 'lantern' && item !== 'watergun' && item !== 'bowl')
  ) return null;
  return { id, item };
}
