/**
 * Multilingual multi-beneficiary segmentation across 5 Indian languages + English:
 * Hindi, Kannada, Tamil, Telugu, Malayalam, English.
 * Splits continuous audio transcripts into individual visit segments with precise character offsets.
 */

export interface TranscriptSegment {
  index: number;
  offsets: [number, number]; // [start, end]
  text: string;
  triggerPhrase?: string;
  detectedName?: string;
}

// Multilingual visit split markers
const MULTILINGUAL_SPLIT_REGEX = new RegExp(
  '(' +
  // 1. Ordinal markers in English, Hindi, Kannada, Tamil, Telugu, Malayalam
  '(?:\\b(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th)\\s+(?:house|visit|patient|home|case)\\b)' +
  '|' +
  '(?:\\b(?:pehla|pehli|doosra|doosri|teesra|teesri|chautha|paanchwa|पहला|पहली|दूसरा|तीसरा)\\s+(?:ghar|visit|case|mahila|baccha|shishu|yahan|घर)?\\b)' +
  '|' +
  '(?:\\b(?:modala|modalane|eradane|moorane|naalkane|ಮೊದಲನೇ|ಮೊದಲು|ಎರಡನೇ|ಮೂರನೇ|ನಾಲ್ಕನೇ)\\s+(?:mane|visit|case|ಮನೆ)?\\b)' +
  '|' +
  '(?:\\b(?:muthal|irandavathu|moondravathu|naangavathu|முதல்|இரண்டாவது|மூன்றாவது|நான்காவது)\\s+(?:veedu|visit|வீடு)?\\b)' +
  '|' +
  '(?:\\b(?:modati|rendava|moodava|naalugava|మొదటి|రెండవ|మూడవ|నాలుగవ)\\s+(?:illu|visit|ఇల్లు)?\\b)' +
  '|' +
  '(?:\\b(?:onnamathe|randamathe|moonnamathe|naalamathe|ഒന്നാമത്തെ|രണ്ടാമത്തെ|മൂന്നാമത്തെ)\\s+(?:veedu|visit|വീട്)?\\b)' +
  '|' +
  // 2. Next / Then sequential markers
  '(?:\\b(?:phir|next|uske\\s+baad|iske\\s+baad|फिर|इसके\\s+बाद)\\b)' +
  '|' +
  '(?:\\b(?:aamele|nantara|ಆಮೇಲೆ|ನಂತರ)\\b)' +
  '|' +
  '(?:\\b(?:aduthu|pinbu|அடுத்து|பின்பு)\\b)' +
  '|' +
  '(?:\\b(?:taruvatha|malli|తరువాత|మళ్ళీ)\\b)' +
  '|' +
  '(?:\\b(?:pinne|shesham|പിന്നെ|ശേഷം)\\b)' +
  '|' +
  // 3. Person's home markers: "X ke ghar / yahan", "X avara mane", "X veettukku", "X intiki", "X veettil"
  '(?:\\b[A-Za-z\u0900-\u0D7F]{2,20}\\s+(?:ke\\s+ghar|ke\\s+yahan|avara\\s+mane|veettukku|veettil|intiki|intilo)\\b)' +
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

  while ((m = MULTILINGUAL_SPLIT_REGEX.exec(fullTranscript)) !== null) {
    rawMatches.push({ index: m.index, text: m[0] });
  }

  if (rawMatches.length === 0) {
    return [{
      index: 1,
      offsets: [0, fullTranscript.length],
      text: fullTranscript.trim()
    }];
  }

  // Group boundary cues that occur close together (< 35 characters apart) into the same boundary
  const boundaryIndices: number[] = [];
  for (const match of rawMatches) {
    if (boundaryIndices.length === 0) {
      if (match.index < 30) {
        boundaryIndices.push(0);
      } else {
        boundaryIndices.push(match.index);
      }
    } else {
      const last = boundaryIndices[boundaryIndices.length - 1];
      if (match.index - last >= 35) {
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
