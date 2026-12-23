export function downloadFilename(title: string): { ascii: string; encoded: string } {
  const slug = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 80);
  return {
    ascii: `${slug || "buku"}.epub`,
    encoded: encodeURIComponent(`${title}.epub`),
  };
}
