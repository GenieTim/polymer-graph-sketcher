/**
 * What is needed to cite this application
 */
export interface Citation {
  title: string;
  author: { given: string; family: string };
  /** The repository */
  url: string;
  /** Where the application runs */
  appUrl: string;
  /** Without `https://doi.org/`; null as long as none has been assigned */
  doi: string | null;
}

export const CITATION: Citation = {
  title: "Polymer Graph Sketcher",
  author: { given: "Tim", family: "Bernhard" },
  url: "https://github.com/GenieTim/polymer-graph-sketcher",
  appUrl: "https://genietim.github.io/polymer-graph-sketcher/",
  doi: null,
};

/** The local date as YYYY-MM-DD */
function formatDate(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Get the citation as BibTeX entry
 *
 * @param accessed - When the application was used. There is no year of publication to state instead.
 */
export function toBibTeX(accessed: Date = new Date(), citation: Citation = CITATION): string {
  const fields = [
    `author = {${citation.author.family}, ${citation.author.given}}`,
    `title = {{${citation.title}}}`,
    ...(citation.doi ? [`doi = {${citation.doi}}`] : []),
    `url = {${citation.url}}`,
    `note = {Web application: ${citation.appUrl}, accessed ${formatDate(accessed)}}`,
  ];
  return `@misc{polymer-graph-sketcher,\n${fields.map((field) => `  ${field}`).join(",\n")}\n}`;
}

/**
 * Get the citation as plain text
 *
 * @param accessed - When the application was used
 */
export function toText(accessed: Date = new Date(), citation: Citation = CITATION): string {
  const { author, title, url, doi } = citation;
  const links = doi ? `https://doi.org/${doi}, ${url}` : url;
  return `${author.given} ${author.family}, ${title}, ${links} (accessed ${formatDate(accessed)}).`;
}
