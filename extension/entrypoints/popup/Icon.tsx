import { Icon } from '@iconify/react/offline';
import puzzle from '@iconify-icons/mdi/puzzle';
import brush from '@iconify-icons/mdi/brush-variant';
import web from '@iconify-icons/mdi/web';
import compass from '@iconify-icons/mdi/compass-outline';
import plus from '@iconify-icons/mdi/plus';
import minus from '@iconify-icons/mdi/minus';
import help from '@iconify-icons/mdi/help-circle-outline';
import cog from '@iconify-icons/mdi/cog';
import back from '@iconify-icons/mdi/chevron-left';
import search from '@iconify-icons/mdi/magnify';
import upload from '@iconify-icons/mdi/cloud-upload-outline';
import warning from '@iconify-icons/mdi/alert';
import check from '@iconify-icons/mdi/check';
import system from '@iconify-icons/mdi/sync';
import close from '@iconify-icons/mdi/close';
import bookmarks from '@iconify-icons/mdi/bookmark-multiple-outline';
import trash from '@iconify-icons/mdi/delete-outline';
import source from '@iconify-icons/mdi/code-tags';
import flag from '@iconify-icons/mdi/flag-outline';
import share from '@iconify-icons/mdi/share-variant-outline';
import external from '@iconify-icons/mdi/open-in-new';

const discord = {
  width: 24,
  height: 24,
  body: '<path d="M0 0h24v24H0z" fill="none"/>' +
    '<path fill="currentColor" d="M20.317 4.492c-1.53-.69-3.17-1.2-4.885-1.49a.075.075 0 0 0-.079.036c-.21.369-.444.85-.608 1.23a18.6 18.6 0 0 0-5.487 0a12 12 0 0 0-.617-1.23A.08.08 0 0 0 8.562 3c-1.714.29-3.354.8-4.885 1.491a.1.1 0 0 0-.032.027C.533 9.093-.32 13.555.099 17.961a.08.08 0 0 0 .031.055a20 20 0 0 0 5.993 2.98a.08.08 0 0 0 .084-.026a14 14 0 0 0 1.226-1.963a.074.074 0 0 0-.041-.104a13 13 0 0 1-1.872-.878a.075.075 0 0 1-.008-.125q.19-.14.372-.287a.08.08 0 0 1 .078-.01c3.927 1.764 8.18 1.764 12.061 0a.08.08 0 0 1 .079.009q.18.148.372.288a.075.075 0 0 1-.006.125q-.895.515-1.873.877a.075.075 0 0 0-.041.105c.36.687.772 1.341 1.225 1.962a.08.08 0 0 0 .084.028a20 20 0 0 0 6.002-2.981a.08.08 0 0 0 .032-.054c.5-5.094-.838-9.52-3.549-13.442a.06.06 0 0 0-.031-.028M8.02 15.278c-1.182 0-2.157-1.069-2.157-2.38c0-1.312.956-2.38 2.157-2.38c1.21 0 2.176 1.077 2.157 2.38c0 1.312-.956 2.38-2.157 2.38m7.975 0c-1.183 0-2.157-1.069-2.157-2.38c0-1.312.955-2.38 2.157-2.38c1.21 0 2.176 1.077 2.157 2.38c0 1.312-.946 2.38-2.157 2.38"/>',
};

const icons = {
  puzzle, brush, web, compass, plus, minus, help, cog, back, search, upload, warning, check, system, close, bookmarks, trash,
  source, flag, share, external, discord,
};
export type IconName = keyof typeof icons;

export function AppIcon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <Icon icon={icons[name]} width={size} height={size} aria-hidden="true" ssr />;
}
