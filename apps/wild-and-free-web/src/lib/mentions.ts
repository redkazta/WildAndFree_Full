// Convierte las menciones @usuario de una bio en enlaces al perfil público.
// Se usa en el cliente para que la bio se actualice sin esperar a un redeploy.

export type MentionPart = { text: string; username?: string };

const MENTION_RE = /(^|[^\w@])@([a-zA-Z0-9._-]{2,30})/g;

export function parseMentions(input: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MENTION_RE.exec(input)) !== null) {
    const prefix = match[1];
    const username = match[2];
    const atIndex = match.index + prefix.length;

    if (atIndex > lastIndex) {
      parts.push({ text: input.slice(lastIndex, atIndex) });
    }
    parts.push({ text: `@${username}`, username });
    lastIndex = atIndex + match[0].length - prefix.length;
  }

  if (lastIndex < input.length) {
    parts.push({ text: input.slice(lastIndex) });
  }

  return parts;
}

export function renderMentions(container: HTMLElement, text: string): void {
  container.textContent = '';
  parseMentions(text).forEach((part) => {
    if (part.username) {
      const link = document.createElement('a');
      link.className = 'ig-mention';
      link.href = `/artista/${encodeURIComponent(part.username.toLowerCase())}`;
      link.textContent = part.text;
      container.appendChild(link);
    } else {
      container.appendChild(document.createTextNode(part.text));
    }
  });
}
