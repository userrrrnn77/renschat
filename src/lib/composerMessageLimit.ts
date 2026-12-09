// src/lib/composerMessageLimit.ts

import { encodeUserTurn, type ReplyQuote } from "./userTurn";

export const MAX_ENCODED_USER_TURN_CHARS = 100_000;

export type ComposerSubmitTextError = "messageTooLong" | "totalTooLong";

export type ComposerSubmitTextPlan =
  | { action: "send"; encodedText: string }
  | { action: "error"; error: ComposerSubmitTextError; encodedText: string }
  | {
      action: "convertPastes";
      encodedText: string;
      encodedTextWithoutPastes: string;
      pasteFiles: File[];
    };

export interface ComposerSubmitTextInput {
  text: string;
  pastes: readonly string[];
  reply?: ReplyQuote;
}

function encodeWithPastes(
  input: ComposerSubmitTextInput,
  pastes: readonly string[],
): string {
  return encodeUserTurn({
    text: input.text,
    pastes: [...pastes],
    ...(input.reply ? { reply: input.reply } : {}),
  });
}

export function didAcceptAllPasteFiles(
  expectedCount: number,
  receivedCount: number,
): boolean {
  return receivedCount === expectedCount;
}

export function planComposerSubmitText(
  input: ComposerSubmitTextInput,
): ComposerSubmitTextPlan {
  const encodedTextWithoutPastes = encodeWithPastes(input, []);

  if (encodedTextWithoutPastes.length > MAX_ENCODED_USER_TURN_CHARS) {
    return {
      action: "error",
      error: "messageTooLong",
      encodedText: encodedTextWithoutPastes,
    };
  }

  const encodedText = encodeWithPastes(input, input.pastes);

  if (encodedText.length <= MAX_ENCODED_USER_TURN_CHARS) {
    return { action: "send", encodedText };
  }

  if (input.pastes.length === 0) {
    return { action: "error", error: "totalTooLong", encodedText };
  }

  const pasteFiles = input.pastes.map(
    (text, index) =>
      new File(
        [text],
        input.pastes.length === 1 ? "paste.txt" : `paste-${index + 1}.txt`,
        { type: "text/plain" },
      ),
  );

  return {
    action: "convertPastes",
    encodedText,
    encodedTextWithoutPastes,
    pasteFiles,
  };
}
