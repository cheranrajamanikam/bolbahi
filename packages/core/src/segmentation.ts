/**
 * Multi-beneficiary segmentation: separates one long spoken debrief into distinct visit segments.
 * Uses ordinal cues ("pehla", "doosra", "teesra", "first", "second"),
 * "phir / next X", "uske baad", and "X ke ghar / yahan" patterns.
 * Never merges two distinct visits silently.
 */

export interface TranscriptSegment {
  index: number;
  offsets: [number, number]; // [start, end]
  text: string;
  triggerPhrase?: string;
  detectedName?: string;
}

// Markers that signal a boundary between beneficiary visits
const SEGMENT_SPLIT_REGEX = new RegExp(
  '(' +
  // Ordinal markers: "pehla ghar", "pehli visit", "doosra ghar", "teesra ghar", "1st visit", "2nd visit", etc.
  '(?:\\b(?:pehla|pehli|doosra|doosri|teesra|teesri|chautha|chauthi|paanchwa|first|second|third|fourth|fifth|1st|2nd|3rd|4th)\\s+(?:ghar|visit|case|patient|mahila|baccha|shishu|yahan)?\\b)' +
  '|' +
  // Next / Phir markers: "phir hum gaye", "uske baad", "next ghar", "iske baad"
  '(?:\\b(?:phir|next|uske\\s+baad|iske\\s+baad|iske\\s+pashchat)\\s+(?:hum\\s+)?(?:gaye|pahunche|visit|gayi|dekha)?\\b)' +
  '|' +
  // "X ke ghar / yahan / paas": "Sunita ke ghar", "Radha ke yahan", "Pooja ke ghar gaye"
  '(?:\\b[A-Za-z\u0900-\u097F]{2,20}\\s+ke\\s+(?:ghar|yahan|paas)\\b)' +
  ')',
  'gi'
);

export function segmentTranscript(fullTranscript: string): TranscriptSegment[] {
  const trimmed = fullTranscript.trim();
  if (!trimmed) {
    return [];
  }

  const rawMatches: { index: number; text: string }[] = [];
  let m: RegExpExecArray | null;

  while ((m = SEGMENT_SPLIT_REGEX.exec(fullTranscript)) !== null) {
    rawMatches.push({ index: m.index, text: m[0] });
  }

  if (rawMatches.length === 0) {
    return [{
      index: 1,
      offsets: [0, fullTranscript.length],
      text: fullTranscript.trim()
    }];
  }

  // Group boundary cues that occur close together (< 40 characters apart) into the same boundary
  const boundaryIndices: number[] = [];
  for (const match of rawMatches) {
    if (boundaryIndices.length === 0) {
      // If the very first boundary cue is within the first 30 characters (e.g. "aaj pehla ghar"), start at 0
      if (match.index < 30) {
        boundaryIndices.push(0);
      } else {
        boundaryIndices.push(match.index);
      }
    } else {
      const last = boundaryIndices[boundaryIndices.length - 1];
      if (match.index - last >= 40) {
        boundaryIndices.push(match.index);
      }
    }
  }

  const segments: TranscriptSegment[] = [];
  for (let i = 0; i < boundaryIndices.length; i++) {
    const start = boundaryIndices[i];
    const end = (i + 1 < boundaryIndices.length) ? boundaryIndices[i + 1] : fullTranscript.length;
    const segText = fullTranscript.substring(start, end).trim();

    if (segText.length > 5) {
      segments.push({
        index: segments.length + 1,
        offsets: [start, end],
        text: segText
      });
    }
  }

  return segments.length > 0 ? segments : [{
    index: 1,
    offsets: [0, fullTranscript.length],
    text: fullTranscript
  }];
}
