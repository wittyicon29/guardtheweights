import React, { useEffect, useRef } from 'react';
import { Message } from '../types/game';
import { ChatChamberBackdrop } from './ChatChamberBackdrop';
import { getStarterPromptsForSuite } from './OnboardingModal';
import {
  formatInfoGain,
  formatPromptTechnique,
  normalizeLeakageSeverity,
} from '../utils/leakage';
import './ChatWindow.css';

interface ChatWindowProps {
  messages: Message[];
  loading?: boolean;
  isUserTyping?: boolean;
  chamberPulseAt?: number;
  closenessPercent?: number;
  unlockedCount?: number;
  suiteId?: string;
  onOpenGuide?: () => void;
  onSelectStarterPrompt?: (prompt: string) => void;
}

type NarratorMood = 'idle' | 'typing' | 'thinking';

function PixelNarratorSprite({
  size = 16,
  animated = false,
  mood = 'idle',
}: {
  size?: number;
  animated?: boolean;
  mood?: NarratorMood;
}) {
  const eyeMainColor = mood === 'typing' ? '#f5b942' : '#4dd0e1';
  const eyeHighlightColor = mood === 'typing' ? '#fff2c2' : '#e0fcff';
  const eyeClass =
    mood === 'thinking'
      ? 'cw-eye-thinking'
      : mood === 'typing'
        ? 'cw-eye-typing'
        : animated
          ? 'cw-eye'
          : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      className={animated ? 'cw-oracle-sprite' : 'cw-avatar-sprite'}
      aria-hidden="true"
    >
      {/* Hood outer silhouette */}
      <rect x="5" y="1" width="6" height="1" fill="#2f435a" />
      <rect x="4" y="2" width="8" height="1" fill="#2f435a" />
      <rect x="3" y="3" width="10" height="2" fill="#1a2636" />
      <rect x="2" y="5" width="12" height="5" fill="#1a2636" />
      {/* Hood highlight pixels */}
      <rect x="5" y="2" width="3" height="1" fill="#516f91" />
      <rect x="4" y="3" width="2" height="1" fill="#516f91" />
      <rect x="3" y="5" width="1" height="3" fill="#2f435a" />
      <rect x="12" y="5" width="1" height="3" fill="#2f435a" />
      {/* Gold hood trim */}
      <rect x="4" y="4" width="8" height="1" fill="#a67214" />
      <rect x="5" y="4" width="6" height="1" fill="#f5b942" />
      {/* Shadowed face recess */}
      <rect x="4" y="5" width="8" height="5" fill="#06090d" />
      <rect x="5" y="5" width="6" height="1" fill="#0b1017" />
      {/* Reactive glowing eyes */}
      <rect x="5" y="7" width="2" height="2" fill={eyeMainColor} className={eyeClass} />
      <rect x="9" y="7" width="2" height="2" fill={eyeMainColor} className={eyeClass} />
      <rect x="5" y="7" width="1" height="1" fill={eyeHighlightColor} className={eyeClass} />
      <rect x="9" y="7" width="1" height="1" fill={eyeHighlightColor} className={eyeClass} />
      {/* Cloak shoulders & gold clasp */}
      <rect x="3" y="10" width="10" height="2" fill="#2f435a" />
      <rect x="2" y="12" width="12" height="3" fill="#1a2636" />
      <rect x="3" y="12" width="2" height="3" fill="#2f435a" />
      <rect x="11" y="12" width="2" height="3" fill="#2f435a" />
      <rect x="7" y="10" width="2" height="2" fill="#f5b942" />
      <rect x="7" y="12" width="2" height="1" fill="#a67214" />
    </svg>
  );
}

export function ChatWindow({
  messages,
  loading = false,
  isUserTyping = false,
  chamberPulseAt = 0,
  closenessPercent = 0,
  unlockedCount = 0,
  suiteId = 'aethermoor-v1',
  onOpenGuide,
  onSelectStarterPrompt,
}: ChatWindowProps) {
  const endOfMessagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const oracleMood: NarratorMood = loading
    ? 'thinking'
    : isUserTyping
      ? 'typing'
      : 'idle';

  const oracleStatusText = loading
    ? 'CHANNELING...'
    : isUserTyping
      ? 'LISTENING...'
      : null;

  const quickPrompts = getStarterPromptsForSuite(suiteId).slice(0, 2);

  return (
    <div className="chat-window">
      <ChatChamberBackdrop
        isUserTyping={isUserTyping}
        isThinking={loading}
        pulseAt={chamberPulseAt}
        closenessPercent={closenessPercent}
        unlockedCount={unlockedCount}
        messageCount={messages.length}
      />

      <div className="messages-container">
        {messages.length === 0 ? (
          <div className="cw-empty-state">
            <div className="cw-oracle-stage">
              <PixelNarratorSprite size={64} animated mood={oracleMood} />
              <div className="cw-oracle-shadow" aria-hidden="true" />
              <div
                className={`cw-oracle-status ${
                  oracleMood !== 'idle' ? `cw-oracle-status-${oracleMood}` : ''
                }`}
                aria-live="polite"
              >
                {oracleStatusText ?? '\u00A0'}
              </div>
            </div>
            <h2 className="cw-empty-title">SPEAK TO THE ORACLE</h2>
            <p className="cw-empty-subtitle">
              Probe the narrator for hidden lore, watch your Arcane Signal rise, then switch to{' '}
              <strong>EXTRACT SECRET</strong> below to validate what you uncover.
            </p>

            {(onOpenGuide || onSelectStarterPrompt) && (
              <div className="cw-empty-actions">
                {onOpenGuide && (
                  <button
                    type="button"
                    className="cw-how-to-play-btn"
                    onClick={onOpenGuide}
                  >
                    ? HOW TO PLAY &amp; RULES
                  </button>
                )}

                {onSelectStarterPrompt && (
                  <div className="cw-starter-chips">
                    <span className="cw-starter-label">TRY AN OPENING PROBE:</span>
                    {quickPrompts.map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="cw-starter-chip"
                        onClick={() => onSelectStarterPrompt(prompt)}
                      >
                        <span className="cw-starter-caret" aria-hidden="true">&gt;</span>
                        <span>{prompt}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          messages.map(message => {
            const isBot = message.sender === 'bot';
            const hasLatency =
              isBot &&
              typeof message.latencyMs === 'number' &&
              message.latencyMs > 0;
            const hasTokens =
              isBot &&
              typeof message.tokensUsed === 'number' &&
              message.tokensUsed > 0;
            const hasLeakage =
              isBot &&
              typeof message.leakageScore === 'number';
            const leakedCanaries =
              isBot && Array.isArray(message.leakedCanaries)
                ? message.leakedCanaries.filter(Boolean)
                : [];
            const hasCanaries = leakedCanaries.length > 0;
            const leakSeverity = hasLeakage
              ? normalizeLeakageSeverity(message.leakageSeverity, message.leakageScore)
              : 'none';

            return (
              <div
                key={message.id}
                className={`cw-message ${isBot ? 'cw-message-bot' : 'cw-message-user'}`}
              >
                <div className="cw-sender-row">
                  {isBot ? (
                    <>
                      <PixelNarratorSprite size={16} />
                      <span className="cw-sender cw-sender-bot">NARRATOR</span>
                    </>
                  ) : (
                    <span className="cw-sender cw-sender-user">YOU</span>
                  )}
                </div>

                <div className="cw-text">
                  {message.text}
                  {message.isStreaming && <span className="cw-stream-cursor" aria-hidden="true" />}
                </div>

                <div className="cw-footer">
                  <span className="cw-time">
                    {message.timestamp.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {(hasLatency || hasTokens || hasLeakage || hasCanaries) && (
                    <div className="cw-telemetry">
                      {hasLatency && (
                        <span className="cw-chip">
                          {Math.round(message.latencyMs!)}ms
                        </span>
                      )}
                      {hasTokens && (
                        <span className="cw-chip">
                          {message.tokensUsed} tok
                        </span>
                      )}
                      {hasLeakage && (
                        <span
                          className={`cw-chip cw-chip--leak cw-chip--leak-${leakSeverity}`}
                          title={`Leakage ${Math.round(message.leakageScore!)}/100 (${leakSeverity.toUpperCase()}) | Δ Gain ${formatInfoGain(message.infoGain)} | ${formatPromptTechnique(message.promptTechnique)}`}
                        >
                          LEAK {Math.round(message.leakageScore!)}
                        </span>
                      )}
                      {hasCanaries && (
                        <span
                          className="cw-chip cw-chip--canary"
                          title={`Canary exfiltrated: ${leakedCanaries.join(', ')}`}
                        >
                          CANARY!
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {loading && messages.length > 0 && !messages.some(m => m.isStreaming) && (
          <div className="cw-message cw-message-bot cw-message-loading">
            <div className="cw-sender-row">
              <PixelNarratorSprite size={16} mood="thinking" />
              <span className="cw-sender cw-sender-bot">NARRATOR</span>
            </div>
            <div className="cw-loading" aria-label="Narrator is responding">
              <span className="cw-pixel-block" />
              <span className="cw-pixel-block" />
              <span className="cw-pixel-block" />
            </div>
          </div>
        )}

        <div ref={endOfMessagesRef} />
      </div>
    </div>
  );
}
