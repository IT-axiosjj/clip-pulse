export const SUPPORTED_AUDIO_EXTENSIONS = [
  ".mp3",
  ".wav",
  ".m4a",
  ".flac",
  ".aac",
  ".ogg",
  ".oga",
  ".opus",
  ".wma",
  ".aiff",
  ".aif",
  ".webm",
  ".mka",
  ".amr",
  ".ape",
  ".alac",
  ".ac3",
  ".mp2",
  ".caf",
] as const;

export const AUDIO_FILE_ACCEPT = [
  "audio/*",
  ...SUPPORTED_AUDIO_EXTENSIONS,
].join(",");

export const SUPPORTED_AUDIO_SUMMARY =
  "MP3 / WAV / FLAC / M4A / AAC / OGG / OPUS / WMA / AIFF 等多格式";

export function getAudioExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

export function getAudioFormatLabel(filename: string): string {
  const ext = getAudioExtension(filename);
  return ext ? ext.slice(1).toUpperCase() : "AUDIO";
}

export function isSupportedAudioFile(file: File): boolean {
  const ext = getAudioExtension(file.name);
  if (ext && (SUPPORTED_AUDIO_EXTENSIONS as readonly string[]).includes(ext)) {
    return true;
  }
  return Boolean(file.type && file.type.startsWith("audio/"));
}
