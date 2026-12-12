import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Message } from "@/types";

const STYLE = `
  body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #111; margin: 24px; }
  h1 { font-size: 18pt; margin: 0 0 4px; } h2 { font-size: 14pt; } h3 { font-size: 12pt; }
  .meta { color: #666; font-size: 9pt; margin-bottom: 16px; }
  table { border-collapse: collapse; margin: 8px 0; } th, td { border: 1px solid #999; padding: 4px 8px; }
  pre, code { font-family: Consolas, monospace; background: #f3f3f3; }
  pre { padding: 8px; white-space: pre-wrap; }
  .sources { margin-top: 20px; border-top: 1px solid #ccc; padding-top: 8px; }
  .sources li { margin-bottom: 6px; } .snip { color: #555; font-size: 9pt; }
`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildHtml(message: Message, question?: string): string {
  const body = renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>,
  );
  const citations = (message.citations ?? []) as Array<{ source?: string; page?: number | string; snippet?: string }>;
  const sources = citations.length
    ? `<div class="sources"><h3>Sources</h3><ol>${citations
        .map(
          (c) =>
            `<li>${escapeHtml(c.source || "Document")}${c.page ? `, page ${escapeHtml(String(c.page))}` : ""}` +
            (c.snippet ? `<div class="snip">&ldquo;${escapeHtml(c.snippet)}&rdquo;</div>` : "") +
            `</li>`,
        )
        .join("")}</ol></div>`
    : "";
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>AUDITO answer</title><style>${STYLE}</style></head><body>` +
    `<h1>AUDITO answer</h1><div class="meta">Exported ${escapeHtml(new Date().toLocaleString())}</div>` +
    (question ? `<p><strong>Question:</strong> ${escapeHtml(question)}</p>` : "") +
    body +
    sources +
    `</body></html>`
  );
}

/** Download the answer plus its sources as a Word-compatible .doc file. */
export function exportMessageAsWord(message: Message, question?: string): void {
  const html = buildHtml(message, question);
  const blob = new Blob(["﻿", html], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `audito-answer-${new Date().toISOString().slice(0, 10)}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Open the print dialog for the answer; choose "Save as PDF" there. Returns false if the popup was blocked. */
export function exportMessageAsPdf(message: Message, question?: string): boolean {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(buildHtml(message, question));
  win.document.close();
  win.focus();
  win.onload = () => win.print();
  setTimeout(() => win.print(), 500);
  return true;
}
