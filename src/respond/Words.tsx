import { PersonText } from "../quoted.tsx";

/** What a person wrote, in the paragraphs they wrote it in. */
export function Words({ children }: { children: string }) {
  return (
    <blockquote className="words">
      <PersonText>{children}</PersonText>
    </blockquote>
  );
}
