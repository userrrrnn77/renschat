import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useChatStore } from "../../store/chatStore";
import { UserMessage } from "./UserMessage";
import { AssistantMessage } from "./AssistantMessage";
import { Skeleton } from "../ui/Skeleton";
import { useStickToBottom } from "../../hooks/useStickToBottom";
import { SelectionReplyButton } from "./SelectionReplyButton";
import { cn } from "../../lib/cn";

export function MessageList({ sessionId }: { sessionId: string }) {
  const session = useChatStore((s) => s.bySession[sessionId]);

  if (!session?.loaded) {
    return (
      <div className="min-h-0 overflow-hidden flex-1 p-8 space-y-6 max-w-3xl mx-auto w-full">
        <Skeleton className="h-20 w-2/3 ml-auto" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-20 w-1/2 ml-auto" />
      </div>
    );
  }

  return <MessageListContent key={sessionId} sessionId={sessionId} />;
}

function MessageListContent({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const session = useChatStore((s) => s.bySession[sessionId]);
  const loadOlder = useChatStore((s) => s.loadOlder);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const messages = session?.messages || [];
  const firstId = messages[0]?.id ?? null;

  const turnRef = useRef<HTMLDivElement>(null);
  let turnStart = messages.length;
  if (session?.lastSendId) {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        turnStart = i;
        break;
      }
    }
  }

  const { useNative } = useStickToBottom(wrapperRef, contentRef, [messages], {
    firstId,
    turnRef,
    lastSendId: session?.lastSendId,
  });

  const rows = messages.map((msg, i) =>
    msg.role === "user" ? (
      <UserMessage key={msg.id} message={msg} sessionId={sessionId} />
    ) : (
      <AssistantMessage key={msg.id} message={msg} sessionId={sessionId} isLast={i === messages.length - 1} />
    ),
  );

  return (
    <div
      ref={wrapperRef}
      className={cn(
        "min-h-0 flex-1 overscroll-contain relative [container-type:size]",
        useNative ? "overflow-y-auto" : "overflow-hidden",
      )}>
      <div ref={contentRef} className="px-4 py-6 sm:px-6 md:py-10">
        <SelectionReplyButton
          key={sessionId}
          sessionId={sessionId}
          containerRef={wrapperRef}
        />

        <div className="max-w-3xl mx-auto w-full">
          {session?.nextCursor && (
            <div className="flex justify-center mb-6">
              <button
                onClick={() => loadOlder(sessionId)}
                className="text-xs text-muted hover:text-ink px-3 py-1 bg-surface2 rounded-full border border-line">
                {t("chat.loadOlder")}
              </button>
            </div>
          )}

          <div className="flex min-w-0 flex-col gap-8 md:gap-10">
            {rows.slice(0, turnStart)}
            {turnStart < messages.length && (
              <div ref={turnRef} className="flex min-h-[calc(100cqh-0.75rem-1.5rem)] flex-col gap-8 md:min-h-[calc(100cqh-0.75rem-2.5rem)] md:gap-10">
                {rows.slice(turnStart)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
