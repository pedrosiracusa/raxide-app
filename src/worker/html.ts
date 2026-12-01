function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Substitui o `<title>` e injeta meta tags Open Graph no `index.html` da SPA
 * para que crawlers (ex.: WhatsApp) exibam o nome do evento ao compartilhar `/e/:eventId`.
 */
export function injectEventMetaTags(
  html: string,
  event: { title: string; description: string | null },
  url: string,
): string {
  const safeTitle = escapeHtml(`Raxide - ${event.title}`);
  const safeDescription = escapeHtml(
    event.description?.trim() || "Acesse para ver os gastos e o fechamento deste racha.",
  );
  const safeUrl = escapeHtml(url);
  const ogTags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDescription}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta name="description" content="${safeDescription}" />`,
  ].join("\n    ");

  const withTitle = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  return withTitle.replace(/<\/head>/i, `    ${ogTags}\n  </head>`);
}
