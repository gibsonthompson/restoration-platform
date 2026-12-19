// SAVE TO CAMERA ROLL
//
// A web app cannot write straight into the phone's photo library. iOS gives a PWA no API for
// it, and the in-app camera (<input capture>) hands the photo to the page without keeping a
// copy in Photos. The one door the browser does open is the native share sheet: pass it the
// real files and it offers "Save Image" / "Save X Images" (iOS) or "Save to Photos" /
// Gallery (Android). That is one tap from a button, so this is as close to automatic as a
// web app is allowed to get.
//
// share() must run inside a user tap, so it is never fired on its own after the camera
// closes. The room screen collects every shot taken in the app and offers ONE button to
// save the whole batch.

// True where the browser can put FILES into the share sheet (iOS Safari, Android Chrome,
// installed PWAs). False on most desktops, where there is no camera roll to save to anyway.
export function canSaveToCameraRoll(files: File[]): boolean {
  if (!files.length || typeof navigator === 'undefined') return false;
  const n = navigator as any;
  if (typeof n.share !== 'function' || typeof n.canShare !== 'function') return false;
  try { return !!n.canShare({ files }); } catch { return false; }
}

// Opens the share sheet with the photos attached. Resolves 'saved' when the sheet completed,
// 'cancelled' when the tech closed it (not an error, the batch stays queued), and throws on
// a real failure.
export async function saveToCameraRoll(files: File[]): Promise<'saved' | 'cancelled'> {
  try {
    await (navigator as any).share({ files });
    return 'saved';
  } catch (err: any) {
    if (err && err.name === 'AbortError') return 'cancelled';
    throw err;
  }
}

// A desktop or laptop: a fine pointer that can hover. On these the `capture` attribute is
// ignored and "Take photo" would just open a file picker, so the app opens the webcam in its
// own camera screen instead. Phones and tablets keep the native camera.
export function isDesktopPointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}
