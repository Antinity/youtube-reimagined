import { youtubePlayerMatches } from '@/youtube';
import { parsePerformanceFlags, performanceModeKey, shouldRejectType } from '@/plugins/shared/performance-mode';

export default defineContentScript({
  matches: youtubePlayerMatches,
  allFrames: true,
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(performanceModeKey);
    } catch {
      return;
    }
    // Without the flag written by the Performance Mode plugin, nothing is patched at all.
    const flags = parsePerformanceFlags(raw);
    if (!flags) return;

    if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported) {
      const original = MediaSource.isTypeSupported.bind(MediaSource);
      MediaSource.isTypeSupported = (type: string) => !shouldRejectType(type, flags) && original(type);
    }

    const canPlayType = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (type: string) {
      return shouldRejectType(type, flags) ? '' : canPlayType.call(this, type);
    };

    // Newer players ask MediaCapabilities before falling back to isTypeSupported.
    const capabilities = navigator.mediaCapabilities;
    if (capabilities?.decodingInfo) {
      const decodingInfo = capabilities.decodingInfo.bind(capabilities);
      capabilities.decodingInfo = (configuration: MediaDecodingConfiguration) => {
        const video = configuration?.video;
        if (video && shouldRejectType(video.contentType, flags, video.framerate)) {
          return Promise.resolve({ supported: false, smooth: false, powerEfficient: false } as MediaCapabilitiesDecodingInfo);
        }
        return decodingInfo(configuration);
      };
    }
  },
});
