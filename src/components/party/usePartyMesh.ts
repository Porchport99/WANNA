import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  sendPartySignal,
  subscribePartySignals,
  type PartyEffectEvent,
  type PartyPlayer,
  type PartySignal,
} from '../../services/partyGameService';
import {
  encodePartyFrameSignal,
  parsePartyEffectSignal,
  parsePartyFrameSignal,
} from './partyRelayProtocol';

const MAX_REMOTE_PEERS = 4;
const ICE_GATHERING_TIMEOUT_MS = 4_000;
const FALLBACK_FRAME_INTERVAL_MS = 950;
const FALLBACK_FRAME_WIDTH = 288;
const FALLBACK_FRAME_MAX_SDP_LENGTH = 180_000;

function createRtcConfiguration(): RTCConfiguration {
  // Party mode is excluded from the study UI. No external relay configuration.
  const iceServers: RTCIceServer[] = [];
  return {
    iceServers,
    iceCandidatePoolSize: 6,
    bundlePolicy: 'max-bundle',
  };
}

function waitForIceGathering(connection: RTCPeerConnection): Promise<void> {
  if (connection.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      connection.removeEventListener('icegatheringstatechange', handleStateChange);
      resolve();
    };
    const handleStateChange = () => {
      if (connection.iceGatheringState === 'complete') finish();
    };
    const timeout = window.setTimeout(finish, ICE_GATHERING_TIMEOUT_MS);
    connection.addEventListener('icegatheringstatechange', handleStateChange);
  });
}

export interface UsePartyMeshOptions {
  roomCode: string | null;
  localUid: string;
  localStream: MediaStream | null;
  players: PartyPlayer[];
}

export interface UsePartyMeshResult {
  remoteStreams: Record<string, MediaStream>;
  remoteFrames: Record<string, string>;
  relayedEffects: PartyEffectEvent[];
  connectionStates: Record<string, RTCPeerConnectionState>;
  disconnect: () => void;
}

interface PeerRuntime {
  readonly uid: string;
  readonly connection: RTCPeerConnection;
  readonly remoteStream: MediaStream;
  pendingCandidates: RTCIceCandidateInit[];
  operation: Promise<void>;
  makingOffer: boolean;
  ignoreOffer: boolean;
  restartAttempted: boolean;
  offerRetryCount: number;
  offerRetryTimer: number | null;
  closed: boolean;
}

type ReconcilePeers = (uids: readonly string[]) => void;

function plainDescription(description: RTCSessionDescription | null): RTCSessionDescriptionInit | null {
  if (!description) return null;
  return {
    type: description.type,
    sdp: description.sdp,
  };
}

function stateFromIce(connection: RTCPeerConnection): RTCPeerConnectionState {
  if (connection.connectionState !== 'new' || connection.iceConnectionState === 'new') {
    return connection.connectionState;
  }

  switch (connection.iceConnectionState) {
    case 'checking':
      return 'connecting';
    case 'connected':
    case 'completed':
      return 'connected';
    case 'disconnected':
      return 'disconnected';
    case 'failed':
      return 'failed';
    case 'closed':
      return 'closed';
    default:
      return 'new';
  }
}

function liveVideoTrack(stream: MediaStream | null): MediaStreamTrack | null {
  return stream?.getVideoTracks().find(track => track.readyState === 'live') ?? null;
}

function currentSignalingState(connection: RTCPeerConnection): RTCSignalingState {
  return connection.signalingState;
}

export default function usePartyMesh({
  roomCode,
  localUid,
  localStream,
  players,
}: UsePartyMeshOptions): UsePartyMeshResult {
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteFrames, setRemoteFrames] = useState<Record<string, string>>({});
  const [relayedEffects, setRelayedEffects] = useState<PartyEffectEvent[]>([]);
  const [connectionStates, setConnectionStates] = useState<Record<string, RTCPeerConnectionState>>({});

  const peerRuntimesRef = useRef<Map<string, PeerRuntime>>(new Map());
  const allowedPeerUidsRef = useRef<Set<string>>(new Set());
  const reconcilePeersRef = useRef<ReconcilePeers>(() => {});
  const teardownRef = useRef<() => void>(() => {});
  const activeRoomCodeRef = useRef<string | null>(roomCode);
  const activeGenerationRef = useRef(0);
  const connectionStatesRef = useRef<Record<string, RTCPeerConnectionState>>({});

  const remoteUids = useMemo(() => {
    const seen = new Set<string>();
    return [...players]
      .filter(player => Boolean(player.uid) && player.uid !== localUid)
      .sort((left, right) => (
        left.joinedAtMs - right.joinedAtMs || left.uid.localeCompare(right.uid)
      ))
      .flatMap((player) => {
        if (seen.has(player.uid)) return [];
        seen.add(player.uid);
        return [player.uid];
      })
      .slice(0, MAX_REMOTE_PEERS);
  }, [localUid, players]);
  const remoteUidKey = remoteUids.join('\u0000');
  const latestRemoteUidsRef = useRef<readonly string[]>(remoteUids);
  latestRemoteUidsRef.current = remoteUids;

  const disconnect = useCallback(() => {
    const activeRoomCode = activeRoomCodeRef.current;
    const peerUids = [...peerRuntimesRef.current.keys()];

    if (activeRoomCode) {
      peerUids.forEach((peerUid) => {
        void sendPartySignal(activeRoomCode, peerUid, 'peer-left', null).catch(() => {
          // Leaving the room must still close local media even if Firestore is offline.
        });
      });
    }

    activeGenerationRef.current += 1;
    teardownRef.current();
    teardownRef.current = () => {};
    reconcilePeersRef.current = () => {};
    allowedPeerUidsRef.current = new Set();
    peerRuntimesRef.current = new Map();
    setRemoteStreams({});
    setRemoteFrames({});
    setRelayedEffects([]);
    setConnectionStates({});
  }, []);

  useEffect(() => {
    connectionStatesRef.current = connectionStates;
  }, [connectionStates]);

  useEffect(() => {
    const cleanRoomCode = roomCode?.trim() ?? '';
    activeRoomCodeRef.current = cleanRoomCode || null;
    const generation = activeGenerationRef.current + 1;
    activeGenerationRef.current = generation;

    const peerRuntimes = new Map<string, PeerRuntime>();
    peerRuntimesRef.current = peerRuntimes;
    let disposed = false;
    let unsubscribeSignals: (() => void) | null = null;
    const retryTimers = new Set<number>();

    // A changed room or camera stream creates a new RTC generation. Never expose
    // MediaStreams whose tracks were removed by the previous generation cleanup.
    setRemoteStreams({});
    setRemoteFrames({});
    setRelayedEffects([]);
    setConnectionStates({});

    const isCurrent = () => (
      !disposed && activeGenerationRef.current === generation
    );

    const updateConnectionState = (peerUid: string, state: RTCPeerConnectionState) => {
      if (!isCurrent()) return;
      setConnectionStates(current => (
        current[peerUid] === state
          ? current
          : { ...current, [peerUid]: state }
      ));
    };

    const removeRemoteStream = (peerUid: string) => {
      if (!isCurrent()) return;
      setRemoteStreams((current) => {
        if (!(peerUid in current)) return current;
        const next = { ...current };
        delete next[peerUid];
        return next;
      });
    };

    const removeRemoteFrame = (peerUid: string) => {
      if (!isCurrent()) return;
      setRemoteFrames((current) => {
        if (!(peerUid in current)) return current;
        const next = { ...current };
        delete next[peerUid];
        return next;
      });
    };

    const publishRemoteStream = (peerUid: string, stream: MediaStream) => {
      if (!isCurrent()) return;
      removeRemoteFrame(peerUid);
      setRemoteStreams(current => (
        current[peerUid] === stream
          ? current
          : { ...current, [peerUid]: stream }
      ));
    };

    const closePeer = (peerUid: string, finalState: RTCPeerConnectionState = 'closed') => {
      const runtime = peerRuntimes.get(peerUid);
      if (runtime) {
        runtime.closed = true;
        if (runtime.offerRetryTimer !== null) {
          window.clearTimeout(runtime.offerRetryTimer);
          retryTimers.delete(runtime.offerRetryTimer);
          runtime.offerRetryTimer = null;
        }
        runtime.connection.onicecandidate = null;
        runtime.connection.ontrack = null;
        runtime.connection.onconnectionstatechange = null;
        runtime.connection.oniceconnectionstatechange = null;
        runtime.remoteStream.getTracks().forEach((track) => {
          track.onended = null;
          runtime.remoteStream.removeTrack(track);
        });
        runtime.connection.close();
        peerRuntimes.delete(peerUid);
      }
      removeRemoteStream(peerUid);
      removeRemoteFrame(peerUid);
      updateConnectionState(peerUid, finalState);
    };

    const sendDescription = async (
      peerUid: string,
      type: 'offer' | 'answer',
      description: RTCSessionDescription | null,
    ) => {
      const payload = plainDescription(description);
      if (!payload || !isCurrent()) return;
      await sendPartySignal(cleanRoomCode, peerUid, type, payload);
    };

    const sendOffer = async (runtime: PeerRuntime, iceRestart = false) => {
      if (
        !isCurrent()
        || runtime.closed
        || runtime.makingOffer
        || runtime.connection.signalingState !== 'stable'
      ) return;

      runtime.makingOffer = true;
      try {
        const offer = await runtime.connection.createOffer({ iceRestart });
        if (!isCurrent() || runtime.closed) return;
        await runtime.connection.setLocalDescription(offer);
        await waitForIceGathering(runtime.connection);
        if (!isCurrent() || runtime.closed) return;
        await sendDescription(runtime.uid, 'offer', runtime.connection.localDescription);

        if (runtime.offerRetryTimer !== null) {
          window.clearTimeout(runtime.offerRetryTimer);
          retryTimers.delete(runtime.offerRetryTimer);
        }
        if (
          currentSignalingState(runtime.connection) === 'have-local-offer'
          && runtime.offerRetryCount < 3
        ) {
          const retryTimer = window.setTimeout(() => {
            retryTimers.delete(retryTimer);
            runtime.offerRetryTimer = null;
            if (!isCurrent() || runtime.closed || stateFromIce(runtime.connection) === 'connected') return;

            runtime.offerRetryCount += 1;
            runtime.operation = runtime.operation.then(async () => {
              if (runtime.connection.signalingState === 'have-local-offer') {
                await runtime.connection.setLocalDescription({ type: 'rollback' });
              }
              await sendOffer(runtime, iceRestart);
            }).catch(() => {
              updateConnectionState(runtime.uid, 'failed');
            });
          }, 2_500);
          runtime.offerRetryTimer = retryTimer;
          retryTimers.add(retryTimer);
        }
      } catch {
        updateConnectionState(runtime.uid, 'failed');
      } finally {
        runtime.makingOffer = false;
      }
    };

    const createPeer = (peerUid: string): PeerRuntime | null => {
      const existing = peerRuntimes.get(peerUid);
      if (existing && !existing.closed) return existing;
      if (!isCurrent() || typeof RTCPeerConnection === 'undefined') {
        updateConnectionState(peerUid, 'failed');
        return null;
      }

      const connection = new RTCPeerConnection(createRtcConfiguration());
      const remoteStream = new MediaStream();
      const runtime: PeerRuntime = {
        uid: peerUid,
        connection,
        remoteStream,
        pendingCandidates: [],
        operation: Promise.resolve(),
        makingOffer: false,
        ignoreOffer: false,
        restartAttempted: false,
        offerRetryCount: 0,
        offerRetryTimer: null,
        closed: false,
      };
      peerRuntimes.set(peerUid, runtime);
      updateConnectionState(peerUid, 'new');

      const localVideoTrack = liveVideoTrack(localStream);
      if (localVideoTrack && localStream) {
        localVideoTrack.contentHint = 'motion';
        const sender = connection.addTrack(localVideoTrack, localStream);
        const parameters = sender.getParameters();
        parameters.encodings = parameters.encodings?.length ? parameters.encodings : [{}];
        parameters.encodings[0].maxBitrate = 320_000;
        parameters.encodings[0].maxFramerate = 20;
        parameters.encodings[0].scaleResolutionDownBy = 1.15;
        void sender.setParameters(parameters).catch(() => {
          // Some older browsers reject encoding hints; WebRTC still continues
          // with its built-in congestion controller in that case.
        });
      } else {
        connection.addTransceiver('video', { direction: 'recvonly' });
      }

      connection.onicecandidate = (event) => {
        if (!event.candidate || runtime.closed || !isCurrent()) return;
        void sendPartySignal(
          cleanRoomCode,
          peerUid,
          'ice-candidate',
          event.candidate.toJSON(),
        ).catch(() => {
          // Other candidates may still establish the connection. The state handler
          // will expose a failed placeholder if ICE ultimately cannot connect.
        });
      };

      connection.ontrack = (event) => {
        if (event.track.kind !== 'video' || runtime.closed || !isCurrent()) return;
        if (!remoteStream.getTracks().some(track => track.id === event.track.id)) {
          remoteStream.addTrack(event.track);
        }
        publishRemoteStream(peerUid, remoteStream);
        event.track.onended = () => {
          remoteStream.removeTrack(event.track);
          if (remoteStream.getVideoTracks().length === 0) removeRemoteStream(peerUid);
        };
      };

      const handleConnectionState = () => {
        if (runtime.closed || !isCurrent()) return;
        const nextState = stateFromIce(connection);
        updateConnectionState(peerUid, nextState);

        if (nextState === 'connected') {
          runtime.restartAttempted = false;
          runtime.offerRetryCount = 0;
          if (runtime.offerRetryTimer !== null) {
            window.clearTimeout(runtime.offerRetryTimer);
            retryTimers.delete(runtime.offerRetryTimer);
            runtime.offerRetryTimer = null;
          }
          return;
        }
        if (nextState !== 'failed') return;

        removeRemoteStream(peerUid);
        const localIsInitiator = localUid.localeCompare(peerUid) < 0;
        if (!localIsInitiator || runtime.restartAttempted) return;
        runtime.restartAttempted = true;
        const retryTimer = window.setTimeout(() => {
          retryTimers.delete(retryTimer);
          void sendOffer(runtime, true);
        }, 900);
        retryTimers.add(retryTimer);
      };
      connection.onconnectionstatechange = handleConnectionState;
      connection.oniceconnectionstatechange = handleConnectionState;

      return runtime;
    };

    const flushPendingCandidates = async (runtime: PeerRuntime) => {
      if (!runtime.connection.remoteDescription) return;
      const pending = runtime.pendingCandidates.splice(0);
      for (const candidate of pending) {
        if (!isCurrent() || runtime.closed) return;
        try {
          await runtime.connection.addIceCandidate(candidate);
        } catch {
          if (!runtime.ignoreOffer) updateConnectionState(runtime.uid, 'failed');
        }
      }
    };

    const processSignal = async (signal: PartySignal) => {
      if (
        !isCurrent()
        || signal.toUid !== localUid
        || signal.fromUid === localUid
        || !allowedPeerUidsRef.current.has(signal.fromUid)
      ) return;

      if (signal.type === 'offer') {
        const fallbackFrame = parsePartyFrameSignal(signal.payload.sdp);
        if (fallbackFrame) {
          setRemoteFrames(current => ({ ...current, [signal.fromUid]: fallbackFrame }));
          return;
        }
        const relayedEffect = parsePartyEffectSignal(signal.payload.sdp);
        if (relayedEffect) {
          const receivedAtMs = Date.now();
          setRelayedEffects(current => (
            current.some(effect => effect.id === relayedEffect.id)
              ? current
              : [...current.slice(-19), {
                  ...relayedEffect,
                  roomCode: cleanRoomCode,
                  fromUid: signal.fromUid,
                  createdAtMs: receivedAtMs,
                  expiresAtMs: receivedAtMs + 5_000,
                }]
          ));
          return;
        }
      }

      if (signal.type === 'peer-left') {
        closePeer(signal.fromUid, 'closed');

        // A peer can briefly send peer-left while reloading. If this browser is
        // the deterministic offerer, give the new page a moment to subscribe and
        // then offer again without requiring a room roster change.
        if (localUid.localeCompare(signal.fromUid) < 0) {
          const retryTimer = window.setTimeout(() => {
            retryTimers.delete(retryTimer);
            if (!isCurrent() || !allowedPeerUidsRef.current.has(signal.fromUid)) return;
            const replacement = createPeer(signal.fromUid);
            if (replacement) void sendOffer(replacement);
          }, 650);
          retryTimers.add(retryTimer);
        }
        return;
      }

      const runtime = createPeer(signal.fromUid);
      if (!runtime) return;

      if (signal.type === 'ice-candidate') {
        if (runtime.ignoreOffer) return;
        if (!runtime.connection.remoteDescription) {
          runtime.pendingCandidates.push(signal.payload);
          return;
        }
        try {
          await runtime.connection.addIceCandidate(signal.payload);
        } catch {
          if (!runtime.ignoreOffer) updateConnectionState(runtime.uid, 'failed');
        }
        return;
      }

      const offerCollision = signal.type === 'offer' && (
        runtime.makingOffer || runtime.connection.signalingState !== 'stable'
      );
      const polite = localUid.localeCompare(signal.fromUid) > 0;
      runtime.ignoreOffer = !polite && offerCollision;
      if (runtime.ignoreOffer) return;

      try {
        if (offerCollision) {
          await runtime.connection.setLocalDescription({ type: 'rollback' });
        }

        if (signal.type === 'offer' && runtime.offerRetryTimer !== null) {
          window.clearTimeout(runtime.offerRetryTimer);
          retryTimers.delete(runtime.offerRetryTimer);
          runtime.offerRetryTimer = null;
          runtime.offerRetryCount = 0;
        }

        if (signal.type === 'answer' && runtime.connection.signalingState !== 'have-local-offer') {
          // Ignore a delayed answer belonging to an earlier peer connection.
          return;
        }

        await runtime.connection.setRemoteDescription(signal.payload);
        if (signal.type === 'answer' && runtime.offerRetryTimer !== null) {
          window.clearTimeout(runtime.offerRetryTimer);
          retryTimers.delete(runtime.offerRetryTimer);
          runtime.offerRetryTimer = null;
          runtime.offerRetryCount = 0;
        }
        await flushPendingCandidates(runtime);

        if (signal.type === 'offer') {
          const answer = await runtime.connection.createAnswer();
          if (!isCurrent() || runtime.closed) return;
          await runtime.connection.setLocalDescription(answer);
          await waitForIceGathering(runtime.connection);
          if (!isCurrent() || runtime.closed) return;
          await sendDescription(runtime.uid, 'answer', runtime.connection.localDescription);
        }
      } catch {
        updateConnectionState(runtime.uid, 'failed');
      }
    };

    const queueSignal = (signal: PartySignal) => {
      if (
        signal.toUid !== localUid
        || signal.fromUid === localUid
        || !allowedPeerUidsRef.current.has(signal.fromUid)
      ) return;
      if (
        signal.type === 'offer'
        && (parsePartyFrameSignal(signal.payload.sdp) || parsePartyEffectSignal(signal.payload.sdp))
      ) {
        void processSignal(signal);
        return;
      }
      const runtime = signal.type === 'peer-left' ? null : createPeer(signal.fromUid);
      if (!runtime) {
        void processSignal(signal);
        return;
      }
      runtime.operation = runtime.operation
        .then(() => processSignal(signal))
        .catch(() => {
          updateConnectionState(signal.fromUid, 'failed');
        });
    };

    const reconcilePeers: ReconcilePeers = (uids) => {
      if (!isCurrent()) return;
      const nextAllowed = new Set(uids.slice(0, MAX_REMOTE_PEERS));
      allowedPeerUidsRef.current = nextAllowed;

      [...peerRuntimes.keys()].forEach((peerUid) => {
        if (!nextAllowed.has(peerUid)) closePeer(peerUid);
      });

      setConnectionStates((current) => {
        const next: Record<string, RTCPeerConnectionState> = {};
        nextAllowed.forEach((peerUid) => {
          next[peerUid] = current[peerUid] ?? 'new';
        });
        return next;
      });
      setRemoteStreams((current) => {
        const next: Record<string, MediaStream> = {};
        nextAllowed.forEach((peerUid) => {
          if (current[peerUid]) next[peerUid] = current[peerUid];
        });
        return next;
      });
      setRemoteFrames((current) => {
        const next: Record<string, string> = {};
        nextAllowed.forEach((peerUid) => {
          if (current[peerUid]) next[peerUid] = current[peerUid];
        });
        return next;
      });

      nextAllowed.forEach((peerUid) => {
        const existed = peerRuntimes.has(peerUid);
        const runtime = createPeer(peerUid);
        if (
          runtime
          && !existed
          && localUid.localeCompare(peerUid) < 0
        ) {
          void sendOffer(runtime);
        }
      });
    };

    reconcilePeersRef.current = reconcilePeers;

    const teardown = () => {
      if (disposed) return;
      disposed = true;
      unsubscribeSignals?.();
      unsubscribeSignals = null;
      retryTimers.forEach(timer => window.clearTimeout(timer));
      retryTimers.clear();
      [...peerRuntimes.keys()].forEach(peerUid => closePeer(peerUid));
      peerRuntimes.clear();
      if (peerRuntimesRef.current === peerRuntimes) peerRuntimesRef.current = new Map();
      if (reconcilePeersRef.current === reconcilePeers) reconcilePeersRef.current = () => {};
    };
    teardownRef.current = teardown;

    if (!cleanRoomCode || !localUid) {
      allowedPeerUidsRef.current = new Set();
      setRemoteStreams({});
      setConnectionStates({});
      return teardown;
    }

    if (typeof RTCPeerConnection === 'undefined') {
      const unsupportedStates: Record<string, RTCPeerConnectionState> = {};
      latestRemoteUidsRef.current.forEach((peerUid) => {
        unsupportedStates[peerUid] = 'failed';
      });
      allowedPeerUidsRef.current = new Set(latestRemoteUidsRef.current);
      setRemoteStreams({});
      setConnectionStates(unsupportedStates);
      return teardown;
    }

    unsubscribeSignals = subscribePartySignals(
      cleanRoomCode,
      queueSignal,
      () => {
        if (!isCurrent()) return;
        setConnectionStates((current) => {
          const next = { ...current };
          allowedPeerUidsRef.current.forEach((peerUid) => {
            if (next[peerUid] !== 'connected') next[peerUid] = 'failed';
          });
          return next;
        });
      },
    );
    reconcilePeers(latestRemoteUidsRef.current);

    return teardown;
  }, [localStream, localUid, roomCode]);

  useEffect(() => {
    reconcilePeersRef.current(latestRemoteUidsRef.current);
  }, [remoteUidKey]);

  useEffect(() => {
    const cleanRoomCode = roomCode?.trim() ?? '';
    const videoTrack = liveVideoTrack(localStream);
    if (!cleanRoomCode || !localStream || !videoTrack || remoteUids.length === 0) return undefined;

    const video = document.createElement('video');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = localStream;
    let disposed = false;
    let sending = false;

    const sendFallbackFrame = async () => {
      if (disposed || sending || video.readyState < 2 || video.videoWidth < 1 || video.videoHeight < 1) return;
      const fallbackPeerUids = latestRemoteUidsRef.current.filter(
        peerUid => connectionStatesRef.current[peerUid] !== 'connected',
      );
      if (fallbackPeerUids.length === 0) return;

      sending = true;
      try {
        const aspectRatio = video.videoHeight / video.videoWidth;
        canvas.width = FALLBACK_FRAME_WIDTH;
        canvas.height = Math.max(180, Math.round(FALLBACK_FRAME_WIDTH * aspectRatio));
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.38);
        let encodedSdp = encodePartyFrameSignal(dataUrl);
        if (encodedSdp.length > FALLBACK_FRAME_MAX_SDP_LENGTH) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.27);
          encodedSdp = encodePartyFrameSignal(dataUrl);
        }
        if (encodedSdp.length > FALLBACK_FRAME_MAX_SDP_LENGTH) return;
        await Promise.allSettled(fallbackPeerUids.map(peerUid => sendPartySignal(
          cleanRoomCode,
          peerUid,
          'offer',
          { type: 'offer', sdp: encodedSdp },
        )));
      } finally {
        sending = false;
      }
    };

    void video.play().catch(() => {});
    const firstFrameTimer = window.setTimeout(() => void sendFallbackFrame(), 420);
    const interval = window.setInterval(() => void sendFallbackFrame(), FALLBACK_FRAME_INTERVAL_MS);
    return () => {
      disposed = true;
      window.clearTimeout(firstFrameTimer);
      window.clearInterval(interval);
      video.pause();
      video.srcObject = null;
    };
  }, [localStream, remoteUidKey, roomCode]);

  return {
    remoteStreams,
    remoteFrames,
    relayedEffects,
    connectionStates,
    disconnect,
  };
}
