"use client";

import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { common } from "lowlight";
import dart from "highlight.js/lib/languages/dart";
import { Code, LinkSimple, ListBullets, ListChecks, TextB, TextHOne, TextItalic } from "@phosphor-icons/react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group";

// Only fences that name a language are coloured.
const highlight = { languages: { ...common, dart } };

// Raw HTML in a ticket is not rendered: react-markdown skips it unless asked.
export const Markdown = ({ text }: { text: string }) => (
  <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, highlight]]}>{text}</ReactMarkdown></div>
);

const TOOLS = [
  { label: "Heading", Icon: TextHOne, before: "## ", after: "" },
  { label: "Bold", Icon: TextB, before: "**", after: "**" },
  { label: "Italic", Icon: TextItalic, before: "_", after: "_" },
  { label: "List", Icon: ListBullets, before: "- ", after: "" },
  { label: "Checklist", Icon: ListChecks, before: "- [ ] ", after: "" },
  { label: "Code", Icon: Code, before: "`", after: "`" },
  { label: "Link", Icon: LinkSimple, before: "[", after: "](https://)" },
];

export function Editor({ value, onChange, rows = 8, label }: { value: string; onChange: (v: string) => void; rows?: number; label: string }) {
  const [preview, setPreview] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  function wrap(before: string, after: string) {
    const el = box.current!;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    onChange(value.slice(0, a) + before + value.slice(a, b) + after + value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, b + before.length); });
  }

  return (
    <InputGroup className="h-auto">
      <InputGroupAddon align="block-start" className="flex-wrap">
        <InputGroupButton variant={preview ? "ghost" : "secondary"} onClick={() => setPreview(false)}>Write</InputGroupButton>
        <InputGroupButton variant={preview ? "secondary" : "ghost"} onClick={() => setPreview(true)}>Preview</InputGroupButton>
        <span className="flex-1" />
        {!preview && TOOLS.map(({ label: name, Icon, before, after }) => (
          <InputGroupButton key={name} size="icon-xs" title={name} aria-label={name} onClick={() => wrap(before, after)}><Icon /></InputGroupButton>
        ))}
      </InputGroupAddon>
      {preview ? (
        <div className="w-full px-3 py-2">{value.trim() ? <Markdown text={value} /> : <span className="text-muted-foreground">Nothing to preview</span>}</div>
      ) : (
        <InputGroupTextarea ref={box} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder="Markdown is supported" className="font-mono text-[13px]" />
      )}
    </InputGroup>
  );
}
