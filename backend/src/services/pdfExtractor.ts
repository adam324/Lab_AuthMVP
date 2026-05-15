import fs from "fs";
import pdfParse from "pdf-parse";

export interface RawPdfContent {
  text: string;
  numPages: number;
  info: Record<string, unknown>;
}

/**
 * Reads a PDF file from disk and returns its full extracted text
 * and metadata. All downstream parsing works from this raw text.
 */
export async function extractRawText(filePath: string): Promise<RawPdfContent> {
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  return {
    text: data.text,
    numPages: data.numpages,
    info: data.info as Record<string, unknown>,
  };
}
