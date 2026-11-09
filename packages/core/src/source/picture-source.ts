// Spec 006, contracts/core-pictures.md: file metadata and thumbnails from the wiki.

export interface FileInfo {
  fileName: string; // normalized, without "File:"
  url: string;
  thumbUrl: string; // 128 px wide, or the original when smaller
  descriptionUrl: string;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
  mime: string; // of the original
  sha1: string;
  uploadedAt: string; // ISO-8601
}

export interface PictureSource {
  /** Up to 50 names per call; missing files are left out. Throws WikiSourceError. */
  fetchFileInfo(fileNames: string[]): Promise<FileInfo[]>;
  /** Throws WikiSourceError on HTTP or network failure. */
  fetchThumbnail(url: string): Promise<Uint8Array>;
}
