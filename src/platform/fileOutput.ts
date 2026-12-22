import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export async function configureNativeChrome(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setBackgroundColor({ color: '#0b2c86' });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // Ignore on platforms/devices that don't expose StatusBar styling
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode file for saving'));
    reader.readAsDataURL(blob);
  });
}

function browserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Saves or shares an exported PDF/CSV seamlessly across Web PWA and Capacitor Android APK.
 */
export async function saveOrShareFile(
  blob: Blob,
  filename: string,
  mimeType: string,
  preferShare: boolean,
): Promise<'shared' | 'saved' | 'downloaded'> {
  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(blob);
    const directory = preferShare ? Directory.Cache : Directory.Documents;
    const saved = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory,
      recursive: true,
    });

    if (preferShare) {
      await Share.share({
        title: filename,
        url: saved.uri,
        dialogTitle: `Share ${filename}`,
      });
      return 'shared';
    }
    return 'saved';
  }

  if (preferShare && typeof navigator !== 'undefined' && navigator.share) {
    const file = new File([blob], filename, { type: mimeType });
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  }

  browserDownload(blob, filename);
  return 'downloaded';
}
